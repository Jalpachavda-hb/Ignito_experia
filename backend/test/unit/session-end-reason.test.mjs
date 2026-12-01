/**
 * Why a lab session ended (lab_sessions.EndReason) and how the lab page learns it:
 *  - deriveEndReason / isTerminalStatus (lib/sessionEndReason.js);
 *  - the repository write is first-writer-wins and never breaks a stop;
 *  - billing records TOKENS_EXHAUSTED when it stops a lab whose tokens ran out;
 *  - GET /lab-sessions/:id reports status + endReason, and when it is the first to notice the
 *    token time is over it also stops the ECS task (it used to leave it running);
 *  - the heartbeat reports an ended session; a manual Stop records USER_STOPPED, but a Stop that
 *    arrives after the token time is over keeps TOKENS_EXHAUSTED.
 * No AWS, ECS or MySQL (module mocks).
 * Run with: node --test --experimental-test-module-mocks
 */
import test, { mock } from "node:test";
import assert from "node:assert/strict";
import { END_REASONS, deriveEndReason, isTerminalStatus } from "../../lib/sessionEndReason.js";

process.env.SESSIONS_TABLE_NAME = "";
process.env.DYNAMODB_TABLE_NAME = "";

// ------------------------------------------------------------------ fakes
const dbRows = new Map(); // lab_sessions rows by SessionId
const endReasons = new Map();
const ecs = { stopped: [], described: [], taskStatus: "RUNNING" };
const runtime = new Map();

const labSessionRepository = {
  getSessionById: async (id) => (dbRows.has(id) ? { ...dbRows.get(id) } : null),
  updateSession: async (id, patch) => { dbRows.set(id, { ...(dbRows.get(id) || {}), ...patch }); return dbRows.get(id); },
  findActiveSessionForUser: async () => null,
  setEndReason: async (id, reason) => {
    if (endReasons.has(id)) return false; // first writer wins
    endReasons.set(id, reason);
    return true;
  },
  getEndReason: async (id) => endReasons.get(id) ?? null,
};
mock.module("../../repositories/LabSessionRepository.js", { defaultExport: labSessionRepository, namedExports: { labSessionRepository } });

// Billing: one fake connection answering the queries billSession issues.
const billing = { sessionRow: null, statusUpdates: [] };
const fakeConnection = {
  beginTransaction: async () => {},
  commit: async () => {},
  rollback: async () => {},
  release: () => {},
  query: async (sql, params) => {
    if (/FROM lab_sessions\s+WHERE SessionId = \? FOR UPDATE/i.test(sql)) return [[billing.sessionRow]];
    if (/SELECT Role, AuthType, Email FROM Users/i.test(sql)) return [[{ Role: "Student", AuthType: "LOCAL", Email: "s@x.test" }]];
    if (/UPDATE lab_sessions SET Status = 'STOPPING'/i.test(sql)) { billing.statusUpdates.push({ sql, params }); return [{ affectedRows: 1 }]; }
    return [[]];
  },
};
mock.module("../../lib/mysql.js", {
  defaultExport: { query: async () => [[]], getConnection: async () => fakeConnection },
  namedExports: { getDbConnection: async () => null, verifyDbConnection: async () => true },
});
mock.module("../../repositories/StudentLabTokenWalletRepository.js", {
  defaultExport: { getWalletForUpdate: async () => null, getWallet: async () => null, consumeWalletTokens: async () => {} },
});
const notifications = [];
mock.module("../../services/NotificationService.js", {
  defaultExport: new Proxy({}, { get: (_t, name) => (payload) => notifications.push({ name, payload }) }),
});
const containerStops = [];
mock.module("../../services/RuntimeStopService.js", {
  defaultExport: { stopSessionContainers: async (id) => containerStops.push(id), processStop: async (id) => containerStops.push(id) },
});
mock.module("../../services/sessionRepository.js", {
  namedExports: {
    getSession: async (id) => runtime.get(id) || null,
    updateSession: async (id, patch) => { runtime.set(id, { ...(runtime.get(id) || {}), ...patch }); return runtime.get(id); },
    saveSession: async (s) => { runtime.set(s.sessionId, s); return s; },
    deleteSession: async (id) => runtime.delete(id),
    createSessionRecord: (x) => x,
    ensureSessionSecrets: (x) => x,
    toPublicSession: (s) => s,
    getAllActiveSessions: async () => [],
  },
});
const realEcs = await import("../../services/ecsService.js");
mock.module("../../services/ecsService.js", {
  namedExports: {
    ...realEcs,
    isEcsEnabled: () => true,
    stopEcsTask: async (arn) => { ecs.stopped.push(arn); },
    describeTask: async (arn) => { ecs.described.push(arn); return { lastStatus: ecs.taskStatus }; },
    resolveTaskNetworking: async () => ({ status: "running", stage: "READY" }),
  },
});
mock.module("../../services/fileRepository.js", {
  namedExports: { clearSessionFiles: () => {}, clearDiskWorkspace: () => {} },
});
const noopWorkspace = { clearUserWorkspace: async () => {} };
mock.module("../../services/UserWorkspaceService.js", { defaultExport: noopWorkspace, namedExports: { userWorkspaceService: noopWorkspace } });
mock.module("../../services/mvc/index.js", { namedExports: { mvcRuntime: { forget: () => {}, stop: async () => {} } } });
mock.module("../../services/workspaceBootstrapService.js", { namedExports: { bootstrap: async () => {}, switchDotnetSubtypeWorkspace: async () => {} } });

const { default: usageBillingService } = await import("../../services/UsageBillingService.js");
const sessions = await import("../../handlers/sessions.js");

const owner = { userId: "7", role: "Student" };
const minutesFromNow = (m) => new Date(Date.now() + m * 60000);
const addRow = (id, extra = {}) =>
  dbRows.set(id, { SessionId: id, UserId: "7", TenantId: "uniA", LabId: "dotnet-lab", Status: "RUNNING", TaskArn: `arn:${id}`, ExpiresAt: minutesFromNow(30), StartedAt: minutesFromNow(-30), AllocatedCredits: 60, ...extra });
const get = (id) => sessions.sessionsGetHandler({ pathParameters: { sessionId: id }, auth: owner }).then((r) => r.body);

// ------------------------------------------------------------------ pure rules
test("deriveEndReason: a stored reason wins; EXPIRED alone proves token expiry; anything else stays unknown", () => {
  assert.equal(deriveEndReason({ status: "STOPPED", endReason: "USER_STOPPED" }), END_REASONS.USER_STOPPED);
  assert.equal(deriveEndReason({ status: "EXPIRED", endReason: null }), END_REASONS.TOKENS_EXHAUSTED);
  assert.equal(deriveEndReason({ status: "STOPPED", endReason: null }), null, "a plain STOPPED is never guessed as token expiry");
  assert.equal(deriveEndReason({ status: "FAILED" }), END_REASONS.FAILED);
  assert.equal(deriveEndReason({ status: "STOPPED", endReason: "bogus" }), null);
  assert.equal(isTerminalStatus("STOPPING"), true);
  assert.equal(isTerminalStatus("running"), false);
});

// ------------------------------------------------------------------ billing
test("billing: zero balance after the token time ends -> STOPPING, reason TOKENS_EXHAUSTED, container stop", async () => {
  billing.sessionRow = {
    SessionId: "b1", TenantId: "uniA", UserId: "7", LabId: "dotnet-lab", Status: "RUNNING",
    BilledSeconds: 0, BilledTokens: 0, StartedAt: minutesFromNow(-61), ExpiresAt: minutesFromNow(-1),
  };
  const res = await usageBillingService.billSession("b1");
  assert.equal(res.status, "STOPPING");
  assert.equal(endReasons.get("b1"), END_REASONS.TOKENS_EXHAUSTED);
  assert.ok(containerStops.includes("b1"));
  assert.ok(notifications.some((n) => n.name === "emitTokenExhausted" && n.payload.sessionId === "b1"));
});

// ------------------------------------------------------------------ GET /lab-sessions/:id
test("GET: token time over while RUNNING -> expired + TOKENS_EXHAUSTED, and the ECS task is stopped", async () => {
  addRow("g1", { ExpiresAt: minutesFromNow(-0.5) });
  runtime.set("g1", { sessionId: "g1", status: "running" });
  const body = await get("g1");
  assert.equal(body.status, "expired");
  assert.equal(body.endReason, END_REASONS.TOKENS_EXHAUSTED);
  assert.ok(ecs.stopped.includes("arn:g1"), "the container is stopped, not left running");
  assert.equal(dbRows.get("g1").Status, "EXPIRED");
  assert.equal(runtime.has("g1"), false);
});

test("GET: a live session has no end reason", async () => {
  addRow("g2");
  runtime.set("g2", { sessionId: "g2", status: "running", bootstrapState: "READY" });
  const body = await get("g2");
  assert.equal(body.status, "running");
  assert.equal(body.endReason, null);
});

test("GET: billing's STOPPING (tokens exhausted) is reported as ended even while the runtime record says running", async () => {
  addRow("g3", { Status: "STOPPING" });
  runtime.set("g3", { sessionId: "g3", status: "running", publicIp: "1.2.3.4" });
  endReasons.set("g3", END_REASONS.TOKENS_EXHAUSTED);
  const body = await get("g3");
  assert.equal(body.status, "stopping");
  assert.equal(body.endReason, END_REASONS.TOKENS_EXHAUSTED);
});

test("GET: a stopped session keeps its stored reason; an old row without one is not called token expiry; no ECS lookup", async () => {
  addRow("g4", { Status: "STOPPED" });
  endReasons.set("g4", END_REASONS.USER_STOPPED);
  addRow("g5", { Status: "STOPPED" });
  const before = ecs.described.length;
  assert.equal((await get("g4")).endReason, END_REASONS.USER_STOPPED);
  assert.equal((await get("g5")).endReason, null);
  assert.equal(ecs.described.length, before, "ended sessions are not described again");
});

test("GET: the container disappeared -> stopped, reason CONTAINER_STOPPED (not token expiry)", async () => {
  addRow("g6");
  runtime.set("g6", { sessionId: "g6", status: "running" });
  ecs.taskStatus = "STOPPED";
  try {
    const body = await get("g6");
    assert.equal(body.status, "stopped");
    assert.equal(body.endReason, END_REASONS.CONTAINER_STOPPED);
  } finally {
    ecs.taskStatus = "RUNNING";
  }
});

test("GET: another student's session is refused (no reason leaks)", async () => {
  addRow("g7", { UserId: "99", Status: "EXPIRED" });
  await assert.rejects(get("g7"), (e) => e.statusCode === 403);
});

// ------------------------------------------------------------------ heartbeat + stop
test("heartbeat: an ended session answers ended + reason; a live one ended:false", async () => {
  addRow("h1", { Status: "EXPIRED" });
  endReasons.set("h1", END_REASONS.TOKENS_EXHAUSTED);
  const ended = (await sessions.sessionsHeartbeatHandler({ pathParameters: { sessionId: "h1" }, auth: owner })).body;
  assert.equal(ended.ended, true);
  assert.equal(ended.endReason, END_REASONS.TOKENS_EXHAUSTED);
  addRow("h2");
  const live = (await sessions.sessionsHeartbeatHandler({ pathParameters: { sessionId: "h2" }, auth: owner })).body;
  assert.equal(live.ended, false);
});

test("manual Stop of a live session records USER_STOPPED", async () => {
  addRow("s1");
  await sessions.sessionsStopHandler({ pathParameters: { sessionId: "s1" }, body: {}, auth: owner });
  assert.equal(endReasons.get("s1"), END_REASONS.USER_STOPPED);
  assert.equal(dbRows.get("s1").Status, "STOPPED");
});

test("a Stop that arrives after the token time is over keeps the token-expiry reason", async () => {
  addRow("s2", { ExpiresAt: minutesFromNow(-1) });
  await sessions.sessionsStopHandler({ pathParameters: { sessionId: "s2" }, body: {}, auth: owner });
  assert.equal(endReasons.get("s2"), END_REASONS.TOKENS_EXHAUSTED);
});

test("Stop on a session that already ended does not overwrite its reason", async () => {
  addRow("s3", { Status: "STOPPING" });
  endReasons.set("s3", END_REASONS.TOKENS_EXHAUSTED);
  await sessions.sessionsStopHandler({ pathParameters: { sessionId: "s3" }, body: {}, auth: owner });
  assert.equal(endReasons.get("s3"), END_REASONS.TOKENS_EXHAUSTED);
});
