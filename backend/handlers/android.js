import path from "path";
import { ok } from "../lib/apigw.js";
import { badRequest, notFound, HttpError } from "../lib/errors.js";
import { authorizeLabSession } from "../lib/sessionAccess.js";
import { AndroidBuildService } from "../services/AndroidBuildService.js";
import { readBinaryFromContainer } from "../services/containerClient.js";
import { isWorkspaceReady } from "../lib/workspaceState.js";

const getSessionId = (event) =>
  event.headers?.["x-session-id"] ||
  event.queryStringParameters?.sessionId ||
  event.body?.sessionId;

const assertSessionAccess = async (event) => {
  const sessionId = getSessionId(event);
  const { session } = await authorizeLabSession(event.auth, sessionId);
  if (!session) throw notFound("Session not found");
  return { sessionId, session };
};

export const androidBuildHandler = async (event) => {
  const { session } = await assertSessionAccess(event);

  // The build reads the container workspace; before the starter bootstrap is READY it would
  // build a half-extracted project (or miss files saved during the bootstrap).
  if (session.taskArn && !isWorkspaceReady(session)) {
    throw new HttpError("The Android workspace is still initializing. Try again in a moment.", 409, { code: "WORKSPACE_INITIALIZING", retryable: true });
  }

  if (session.build?.status === "RUNNING") {
    const containerStatus = await AndroidBuildService.readBuildStatusFile(session);
    const startedAt = session.build?.startedAt ? Date.parse(session.build.startedAt) : 0;
    const ageMs = Number.isFinite(startedAt) ? Date.now() - startedAt : Infinity;
    // Reject while an active build is in progress (allow restart only if stuck > 25 min)
    if (ageMs < 25 * 60 * 1000 && (containerStatus === "RUNNING" || ageMs < 2 * 60 * 1000)) {
      throw new HttpError("Build already running. Wait for it to finish before starting another.", 409);
    }
  }

  const isValid = await AndroidBuildService.validateWorkspace(session);
  if (!isValid) {
    throw badRequest("Android workspace validation failed. Ensure gradlew and build.sh exist.");
  }

  await AndroidBuildService.startBuild(session);

  return ok({
    success: true,
    buildId: session.sessionId,
    status: "RUNNING",
  });
};

export const androidBuildStatusHandler = async (event) => {
  let { session } = await assertSessionAccess(event);
  const offset = parseInt(event.queryStringParameters?.offset || "0", 10);

  let currentStatus = session.build?.status || "IDLE";
  let logs = "";
  let logOffset = offset;

  if (currentStatus === "RUNNING") {
    const result = await AndroidBuildService.getBuildStatusAndLogs(session, offset);
    const statusFile = result.status;
    logs = result.logs;
    logOffset = result.offset;

    if (statusFile === "SUCCESS") {
      const apkPath = await AndroidBuildService.locateLatestApk(session);
      if (apkPath) {
        session.build = {
          status: "SUCCESS",
          apkPath,
        };
        const { updateSession } = await import("../services/sessionRepository.js");
        await updateSession(session.sessionId, { build: session.build });
        currentStatus = "SUCCESS";
      } else {
        session.build = { status: "FAILED" };
        const { updateSession } = await import("../services/sessionRepository.js");
        await updateSession(session.sessionId, { build: session.build });
        currentStatus = "FAILED";
      }
    } else if (statusFile === "FAILED") {
      session.build = { status: "FAILED" };
      const { updateSession } = await import("../services/sessionRepository.js");
      await updateSession(session.sessionId, { build: session.build });
      currentStatus = "FAILED";
    }
  } else {
    // If not running, retrieve remaining logs
    const logChunk = await AndroidBuildService.readLogChunk(session, offset);
    logs = logChunk.logs;
    logOffset = logChunk.offset;
  }

  return ok({
    status: currentStatus,
    offset: logOffset,
    logs: logs,
    apkReady: currentStatus === "SUCCESS",
    downloadUrl: currentStatus === "SUCCESS" ? `/api/android/download?sessionId=${session.sessionId}` : null,
  });
};

export const androidDownloadHandler = async (event) => {
  const { session } = await assertSessionAccess(event);

  let apkPath = session.build?.apkPath;

  if (!apkPath) {
    apkPath = await AndroidBuildService.locateLatestApk(session);
    if (apkPath) {
      session.build = {
        ...(session.build || {}),
        status: "SUCCESS",
        apkPath,
      };
      const { updateSession } = await import("../services/sessionRepository.js");
      await updateSession(session.sessionId, { build: session.build });
    }
  }

  if (!apkPath) {
    throw new HttpError("APK file not found on container. Please ensure build completed successfully.", 404);
  }

  const buffer = await readBinaryFromContainer(session, apkPath);
  if (!buffer) {
    throw notFound("APK file not found on container");
  }

  return {
    statusCode: 200,
    headers: {
      "Content-Type": "application/vnd.android.package-archive",
      "Content-Disposition": `attachment; filename="${path.basename(apkPath) || "app-debug.apk"}"`,
      "Content-Length": buffer.length.toString(),
      "Access-Control-Allow-Origin": "*",
    },
    body: buffer,
  };
};
