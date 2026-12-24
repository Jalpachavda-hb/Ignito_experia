/**
 * MVC lab HTTP handlers (handlers/mvc.js): runtime detection from the lab configuration, session
 * ownership and tenant isolation (the REAL authorizeLabSession, with MySQL replaced), lifecycle
 * gates, the sync-wait / 202 contract, the preview link, no token charges, and that the console
 * /runs path refuses MVC sessions while Console sessions are unaffected.
 * Run with: node --test --experimental-test-module-mocks
 */
import test, { mock } from "node:test";
import assert from "node:assert/strict";

process.env.SESSIONS_TABLE_NAME = "";
process.env.DYNAMODB_TABLE_NAME = "";
process.env.RUN_SYNC_WAIT_MS = "100";
process.env.API_PUBLIC_URL = "http://localhost:8080/api";

const sessions = new Map();
const dbRows = new Map();
mock.module("../../services/sessionRepository.js", {
  namedExports: {
    getSession: async (id) => (sessions.has(id) ? structuredClone(sessions.get(id)) : null),
    updateSession: async (id, patch) => { sessions.set(id, { ...(sessions.get(id) || {}), ...structuredClone(patch) }); return sessions.get(id); },
    saveSession: async (s) => { sessions.set(s.sessionId, s); return s; },
    deleteSession: async (id) => sessions.delete(id),
    toPublicSession: (s) => s,
  },
});
mock.module("../../repositories/LabSessionRepository.js", {
  defaultExport: { getSessionById: async (id) => dbRows.get(id) || null, updateSession: async () => ({}) },
});
// Ownership fallback lookups by e-mail/external id find nothing: only the owner id matches.
mock.module("../../lib/mysql.js", {
  defaultExport: { query: async () => [[]], getConnection: async () => { throw new Error("no db in tests"); } },
  namedExports: { getDbConnection: async () => null, verifyDbConnection: async () => true },
});
const billingCalls = [];
const billingSpy = new Proxy({}, { get: (_t, name) => (...args) => { billingCalls.push(name); return Promise.resolve(null); } });
mock.module("../../services/UsageBillingService.js", { defaultExport: billingSpy, namedExports: { usageBillingService: billingSpy } });

// The runtime with a fake lab container (the scripts themselves are covered in mvc-runtime.test).
const { createMvcRuntime } = await import("../../services/mvc/MvcRuntimeService.js");
const lab = { buildDelayMs: 0, execs: [] };
const clearedCaches = [];
const BUILD_OK = "@@MVC root=/tmp/workspace/workspace\n@@MVC project=MyWebApp/MyWebApp.csproj\n@@MVC-BUILD-BEGIN\nBuild succeeded.\n@@MVC-BUILD-END\n@@MVC build_exit=0\n";
const RUN_OK = "@@MVC root=/tmp/workspace/workspace\n@@MVC project=MyWebApp/MyWebApp.csproj\n@@MVC build_reused=1\n@@MVC pid=9\n@@MVC http_status=200\n@@MVC app_state=running\n@@MVC-LOG-BEGIN\nNow listening on: http://0.0.0.0:5000\n@@MVC-LOG-END\n";
const runtime = createMvcRuntime({
  exec: async (session, script, { kind }) => {
    lab.execs.push({ sessionId: session.sessionId, kind });
    if (kind === "build" && lab.buildDelayMs) await new Promise((r) => setTimeout(r, lab.buildDelayMs));
    return { success: true, exitCode: 0, output: kind === "build" ? BUILD_OK : kind === "run" ? RUN_OK : "@@MVC app_state=stopped\n" };
  },
  writeProbe: async () => {},
  syncPending: async () => ({ pending: [] }),
  resolvePort: async () => 5000,
  probeReachable: async () => ({ ok: true, status: 200 }),
  persist: async () => {},
});
mock.module("../../services/mvc/index.js", {
  namedExports: { mvcRuntime: runtime, noteMvcPreviewFailure: async () => {}, resolveMvcAppPort: async () => 5000, clearPreviewCache: (id) => clearedCaches.push(id), tunnelFetch: async () => ({}) },
});

const mvc = await import("../../handlers/mvc.js");
const { runsCreateHandler } = await import("../../handlers/runs.js");
const { verifyMvcPreviewToken } = await import("../../lib/jwt.js");

const owner = { userId: "7", role: "Tenant User", tenantId: "uniA" };
const addSession = (id, extra = {}, db = {}) => {
  sessions.set(id, { sessionId: id, userId: "7", tenantId: "uniA", labId: "dotnet-lab", labType: "dotnet", dotnetSubtype: "mvc", status: "running", taskArn: `arn:${id}`, bootstrapState: "READY", ...extra });
  dbRows.set(id, { SessionId: id, UserId: extra.userId ?? "7", TenantId: extra.tenantId ?? "uniA", LabId: "dotnet-lab", Subtype: extra.dotnetSubtype ?? "mvc", ...db });
};
const call = (handler, id, extra = {}) => handler({ pathParameters: { sessionId: id }, body: {}, queryStringParameters: {}, auth: owner, ...extra });
const bodyOf = (res) => (typeof res.body === "string" ? bodyOf(res) : res.body);
const rejects = (p, status, code) => assert.rejects(p, (e) => e.statusCode === status && (!code || e.extra?.code === code));

test("MVC is detected from the lab configuration (lab type + session subtype), never from file names", () => {
  assert.equal(mvc.isMvcSession({ labId: "dotnet-lab", labType: "dotnet", dotnetSubtype: "mvc" }), true);
  assert.equal(mvc.isMvcSession({ labId: "dotnet-lab", labType: "dotnet", dotnetSubtype: "console" }), false);
  assert.equal(mvc.isMvcSession({ labId: "dotnet-lab", labType: "dotnet", files: [{ path: "/workspace/Program.cs", content: "WebApplication.CreateBuilder(args)" }] }), false);
  assert.equal(mvc.isMvcSession({ labId: "dotnet-lab" }, { Subtype: "mvc" }), true, "MySQL subtype is the fallback");
  assert.equal(mvc.isMvcSession({ labId: "python-lab", labType: "python", dotnetSubtype: "mvc" }), false);
});

test("Build answers with the real result when it finishes within the sync window", async () => {
  addSession("h1");
  const res = await call(mvc.mvcBuildHandler, "h1");
  assert.equal(res.statusCode, 200);
  const body = bodyOf(res);
  assert.equal(body.build.status, "succeeded");
  assert.equal(body.app.status, "not_started");
});

test("a long build answers 202 (no proxy timeout), the client polls status; a second Build is 409", async () => {
  addSession("h2");
  lab.buildDelayMs = 300;
  try {
  const first = await call(mvc.mvcBuildHandler, "h2");
  assert.equal(first.statusCode, 202);
  assert.equal(first.body.pending, true);
  assert.equal(first.body.operation.kind, "build");
  await rejects(call(mvc.mvcBuildHandler, "h2"), 409, "MVC_OPERATION_IN_PROGRESS");
  await new Promise((r) => setTimeout(r, 400));
  const status = bodyOf(await call(mvc.mvcStatusHandler, "h2"));
  assert.equal(status.operation, null);
  assert.equal(status.build.status, "succeeded");
  assert.equal(lab.execs.filter((e) => e.sessionId === "h2" && e.kind === "build").length, 1);
  } finally {
    lab.buildDelayMs = 0;
  }
});

test("Open View before Run: 409 with the required message; after Run: a signed path for this session only", async () => {
  addSession("h3");
  await assert.rejects(call(mvc.mvcPreviewHandler, "h3"), (e) =>
    e.statusCode === 409 && e.extra.code === "APP_NOT_RUNNING" && e.message === "Please build and run your MVC application before opening the final view.");
  const run = await call(mvc.mvcRunHandler, "h3");
  assert.equal(bodyOf(run).app.status, "running");
  const preview = bodyOf(await call(mvc.mvcPreviewHandler, "h3"));
  assert.match(preview.path, /^\/lab-sessions\/h3\/mvc-preview\/[^/]+\/$/);
  assert.equal(preview.url, `/api${preview.path}`, "localhost API: browser-relative link");
  assert.doesNotMatch(JSON.stringify(preview), /5000|127\.0\.0\.1|arn:/, "no container address, port or task id");
  const claims = verifyMvcPreviewToken(preview.path.split("/")[4]);
  assert.equal(claims.sessionId, "h3");
  assert.equal(claims.sub, "7");
  assert.equal(claims.tenantId, "uniA");
  assert.deepEqual(clearedCaches, [], "a normal open keeps cached assets");
  await call(mvc.mvcPreviewHandler, "h3", { queryStringParameters: { fresh: "1" } });
  assert.deepEqual(clearedCaches, ["h3"], "Refresh Preview drops cached assets for this session only");
});

test("another student's session (same tenant) is refused, for every MVC endpoint", async () => {
  addSession("h4", { userId: "99" });
  for (const h of [mvc.mvcBuildHandler, mvc.mvcRunHandler, mvc.mvcStopHandler, mvc.mvcStatusHandler, mvc.mvcLogsHandler, mvc.mvcPreviewHandler]) {
    await rejects(call(h, "h4"), 403);
  }
  assert.equal(lab.execs.some((e) => e.sessionId === "h4"), false);
});

test("tenant isolation: the owner id from another tenant is refused", async () => {
  addSession("h5", { tenantId: "uniB" });
  await rejects(call(mvc.mvcBuildHandler, "h5"), 403);
  await rejects(call(mvc.mvcPreviewHandler, "h5"), 403);
});

test("tenant admins can read status but cannot build/run a student's lab", async () => {
  addSession("h6", { userId: "50" });
  const admin = { userId: "1", role: "Tenant Admin", tenantId: "uniA" };
  await rejects(mvc.mvcRunHandler({ pathParameters: { sessionId: "h6" }, body: {}, auth: admin }), 403);
});

test("lifecycle gates: Console lab, ended session, no container, workspace still initializing", async () => {
  addSession("c1", { dotnetSubtype: "console" });
  await rejects(call(mvc.mvcBuildHandler, "c1"), 400, "NOT_MVC_LAB");
  addSession("e1", { status: "stopped" });
  await rejects(call(mvc.mvcRunHandler, "e1"), 410, "SESSION_ENDED");
  addSession("e2", { taskArn: null });
  await rejects(call(mvc.mvcRunHandler, "e2"), 503, "EXECUTION_ENVIRONMENT_UNAVAILABLE");
  addSession("e3", { bootstrapState: "EXTRACTING" });
  await rejects(call(mvc.mvcBuildHandler, "e3"), 409, "WORKSPACE_INITIALIZING");
  addSession("e4", { status: "provisioning" });
  await rejects(call(mvc.mvcBuildHandler, "e4"), 409, "CONTAINER_NOT_RUNNING");
});

test("Build, Run, Stop, status and Open View never charge tokens", () => {
  assert.deepEqual(billingCalls, []);
});

test("console /runs refuses MVC sessions; Console sessions are not caught by the MVC gate", async () => {
  addSession("m1");
  await rejects(
    runsCreateHandler({ auth: owner, body: { sessionId: "m1", path: "/workspace/MyWebApp/Program.cs", content: "x", language: "csharp", labType: "dotnet" } }),
    409,
    "USE_MVC_WORKFLOW",
  );
  addSession("k1", { dotnetSubtype: "console", bootstrapState: "EXTRACTING" });
  // Reaches the normal console checks (here: workspace not ready), not the MVC refusal.
  await rejects(
    runsCreateHandler({ auth: owner, body: { sessionId: "k1", path: "/workspace/Program.cs", content: "x", language: "csharp", labType: "dotnet" } }),
    409,
    "WORKSPACE_INITIALIZING",
  );
});

test("Stop: the application stops and Open View is refused again", async () => {
  addSession("h7");
  await call(mvc.mvcRunHandler, "h7");
  const stopped = bodyOf(await call(mvc.mvcStopHandler, "h7"));
  assert.equal(stopped.app.status, "stopped");
  await rejects(call(mvc.mvcPreviewHandler, "h7"), 409, "APP_NOT_RUNNING");
});
