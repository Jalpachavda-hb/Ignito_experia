// ASP.NET Core MVC lab endpoints (Build / Run / Stop / status / logs / preview link).
//
//   POST /lab-sessions/:sessionId/mvc/build
//   POST /lab-sessions/:sessionId/mvc/run      { restart?: boolean }
//   POST /lab-sessions/:sessionId/mvc/stop
//   GET  /lab-sessions/:sessionId/mvc/status   ?refresh=1 checks the container
//   GET  /lab-sessions/:sessionId/mvc/logs     ?bytes=32768
//   GET  /lab-sessions/:sessionId/mvc/preview
//
// Build/Run/Stop answer within RUN_SYNC_WAIT_MS with the final state, or 202 with the state so
// far (first builds restore NuGet packages); the client then polls /status. No endpoint here
// charges tokens: billing stays the per-minute session billing.

import { ok } from "../lib/apigw.js";
import { HttpError, forbidden, notFound } from "../lib/errors.js";
import { authorizeLabSession } from "../lib/sessionAccess.js";
import { isWorkspaceReady } from "../lib/workspaceState.js";
import { canonicalLabType } from "../lib/labTypeMapper.js";
import { resolveLabAlias } from "../config/labs.js";
import { signMvcPreviewToken } from "../lib/jwt.js";
import { ENV } from "../config/env.js";
import { mvcRuntime, clearPreviewCache } from "../services/mvc/index.js";

const subtypeOf = (session, dbSession) =>
  String(session?.dotnetSubtype || session?.subtype || session?.Subtype || dbSession?.Subtype || dbSession?.subtype || "").toLowerCase().trim();

/** MVC is decided by the lab configuration (lab type + session subtype), never by file names. */
export const isMvcSession = (session, dbSession) => {
  const labId = String(session?.labId || dbSession?.LabId || "").toLowerCase();
  const labType = String(session?.labType || canonicalLabType(resolveLabAlias(labId)) || "").toLowerCase();
  const isDotnet = labType === "dotnet" || labId.includes("dotnet");
  return isDotnet && subtypeOf(session, dbSession) === "mvc";
};

const loadMvcSession = async (auth, sessionId, { requireReady = true } = {}) => {
  const { session, dbSession } = await authorizeLabSession(auth, sessionId);
  if (!session) throw notFound("Lab session not found");
  // Tenant admins may inspect sessions of their tenant, but only the owner operates the lab.
  if (auth.role === "Tenant Admin" && String(session.userId) !== String(auth.userId)) {
    throw forbidden("Only the student who owns this lab can build or run it");
  }
  if (!session.dotnetSubtype && dbSession?.Subtype) session.dotnetSubtype = dbSession.Subtype;
  if (!isMvcSession(session, dbSession)) {
    throw new HttpError("This lab session is not an ASP.NET Core MVC lab.", 400, { code: "NOT_MVC_LAB" });
  }
  const status = String(session.status || "").toLowerCase();
  if (["stopped", "expired", "completed", "failed", "stopping"].includes(status)) {
    throw new HttpError("This lab session has ended. Start the lab again.", 410, { code: "SESSION_ENDED", retryable: false });
  }
  if (!session.taskArn) {
    throw new HttpError("No lab container is running for this session. Restart the lab and try again.", 503, { code: "EXECUTION_ENVIRONMENT_UNAVAILABLE", retryable: false });
  }
  if (status !== "running") {
    throw new HttpError("The lab container is not running yet. Wait until the lab is ready.", 409, { code: "CONTAINER_NOT_RUNNING", retryable: true });
  }
  if (requireReady && !isWorkspaceReady(session)) {
    throw new HttpError("The lab workspace is still initializing. Try again in a moment.", 409, { code: "WORKSPACE_INITIALIZING", retryable: true });
  }
  mvcRuntime.hydrate(session);
  return session;
};

const respondWithOperation = async (op, sessionId) => {
  const done = await mvcRuntime.waitFor(op, ENV.runSyncWaitMs);
  if (done) return ok(done);
  return { statusCode: 202, headers: {}, body: { ...mvcRuntime.view(sessionId), pending: true } };
};

export const mvcBuildHandler = async ({ pathParameters, body, auth }) => {
  const sessionId = pathParameters?.sessionId;
  const session = await loadMvcSession(auth, sessionId);
  const op = mvcRuntime.build(session, { projectHint: sanitizeHint(body?.project) });
  return respondWithOperation(op, sessionId);
};

export const mvcRunHandler = async ({ pathParameters, body, auth }) => {
  const sessionId = pathParameters?.sessionId;
  const session = await loadMvcSession(auth, sessionId);
  // Port configuration problems are reported before anything is started.
  await mvcRuntime.resolvePortFor(session);
  const op = mvcRuntime.run(session, { restart: body?.restart === true, projectHint: sanitizeHint(body?.project) });
  return respondWithOperation(op, sessionId);
};

export const mvcStopHandler = async ({ pathParameters, auth }) => {
  const sessionId = pathParameters?.sessionId;
  const session = await loadMvcSession(auth, sessionId, { requireReady: false });
  const op = mvcRuntime.stop(session);
  return respondWithOperation(op, sessionId);
};

export const mvcStatusHandler = async ({ pathParameters, queryStringParameters, auth }) => {
  const sessionId = pathParameters?.sessionId;
  const session = await loadMvcSession(auth, sessionId, { requireReady: false });
  if (["1", "true"].includes(String(queryStringParameters?.refresh || ""))) {
    const { logs, ...rest } = await mvcRuntime.refresh(session);
    return ok(rest);
  }
  return ok(mvcRuntime.view(sessionId));
};

export const mvcLogsHandler = async ({ pathParameters, queryStringParameters, auth }) => {
  const sessionId = pathParameters?.sessionId;
  const session = await loadMvcSession(auth, sessionId, { requireReady: false });
  const bytes = Number(queryStringParameters?.bytes) || 32768;
  const result = await mvcRuntime.refresh(session, { logBytes: bytes });
  return ok({ ...result, logs: result.logs || "" });
};

/** Signed preview path for the iframe. Only for a running application. */
export const mvcPreviewHandler = async ({ pathParameters, queryStringParameters, auth }) => {
  const sessionId = pathParameters?.sessionId;
  const session = await loadMvcSession(auth, sessionId, { requireReady: false });
  const view = mvcRuntime.view(sessionId);
  if (!view.previewAvailable || !mvcRuntime.previewTarget(session)) {
    throw new HttpError("Please build and run your MVC application before opening the final view.", 409, { code: "APP_NOT_RUNNING", appStatus: view.app.status });
  }
  // Refresh Preview: drop cached assets so the reload shows the files as they are now.
  if (["1", "true"].includes(String(queryStringParameters?.fresh || ""))) clearPreviewCache(sessionId);
  const token = signMvcPreviewToken(
    { sessionId, userId: session.userId, tenantId: session.tenantId || auth.tenantId || null },
    ENV.mvcPreviewTokenTtl,
  );
  const path = `/lab-sessions/${encodeURIComponent(sessionId)}/mvc-preview/${token}/`;
  let url = `${ENV.apiPrefix}${path}`;
  if (!/localhost|127\.0\.0\.1/.test(ENV.apiPublicUrl)) {
    url = `${ENV.apiPublicUrl.replace(/\/+$/, "")}${path}`;
  }
  // The iframe applies the same sandbox the proxy sends (off only for a dedicated preview domain).
  return ok({ sessionId, path, url, app: view.app.status, sandbox: process.env.MVC_PREVIEW_SANDBOX !== "false" });
};

// Optional project choice when a workspace has several .csproj files: a relative path only.
const sanitizeHint = (value) => {
  if (typeof value !== "string" || !value) return "";
  const v = value.replace(/\\/g, "/").replace(/^\/?workspace\//, "").replace(/^\/+/, "");
  if (!/^[A-Za-z0-9 _./-]+\.csproj$/.test(v) || v.split("/").some((s) => s === ".." || s === ".")) {
    throw new HttpError("Invalid project path.", 400, { code: "INVALID_PROJECT" });
  }
  return v;
};
