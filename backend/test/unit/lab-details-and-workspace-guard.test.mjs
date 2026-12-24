/**
 * - Lab details read API (students / tenant admins): owner internal API, DB fallback, errors are
 *   never "no details", only public fields pass through, read-only routes.
 * - Workspace write guard: ended / failed sessions and a running Console<->MVC switch refuse writes.
 * MySQL, the session store and the owner API are replaced (no DB, AWS or network).
 * Run with: node --test --experimental-test-module-mocks
 */
import test, { mock } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

process.env.SESSIONS_TABLE_NAME = "";
process.env.DYNAMODB_TABLE_NAME = "";
process.env.ECS_CLUSTER = "";

mock.module("../../lib/mysql.js", {
  defaultExport: { query: async () => { throw new Error("no database in this test"); } },
});

const sessions = new Map();
const dbSessions = new Map();
mock.module("../../services/sessionRepository.js", {
  namedExports: {
    getSession: async (id) => (sessions.has(id) ? structuredClone(sessions.get(id)) : null),
    updateSession: async (id, patch) => { sessions.set(id, { ...(sessions.get(id) || {}), ...patch }); return sessions.get(id); },
    saveSession: async (s) => { sessions.set(s.sessionId, s); return s; },
    deleteSession: async (id) => sessions.delete(id),
  },
});
mock.module("../../lib/sessionAccess.js", {
  namedExports: {
    authorizeLabSession: async (_auth, sessionId) => ({ session: sessions.get(sessionId) || null, dbSession: dbSessions.get(sessionId) || null }),
  },
});

const reads = await import("../../services/labDetailsReadService.js");
const { labDetailsHandler, labDetailFileHandler } = await import("../../handlers/labs.js");
const files = await import("../../handlers/files.js");
const { runWhileSwitching, isWorkspaceSwitching } = await import("../../lib/workspaceState.js");

const jsonRes = (status, body) => ({
  status, ok: status >= 200 && status < 300,
  json: async () => body,
  headers: new Map(),
});

const ownerDetails = {
  labId: "python-lab", dbId: 1, title: "Python", subtitle: "", shortDescription: "Learn Python",
  detailsContent: "## Objectives\n- loops", contentFormat: "markdown", hasDetails: true, updatedAt: "2026-11-30T00:00:00.000Z",
  files: [{ id: "11111111-2222-3333-4444-555555555555", name: "guide.pdf", mimeType: "application/pdf", size: 10, storageKey: "lab-1/x.pdf" }],
  // fields an upstream bug might leak; the student API must not pass them on
  updatedBy: 7, taskDefinition: "arn:aws:ecs:task/secret", storageDriver: "s3",
};

// ── Lab details read API ─────────────────────────────────────────────────────
test("details come from the owner internal API with the service token; only public fields", async () => {
  reads.resetLabDetailsCache();
  let seen;
  reads.__setDepsForTests({ fetch: async (url, opts) => { seen = { url, opts }; return jsonRes(200, { success: true, details: ownerDetails }); } });
  const res = await labDetailsHandler({ pathParameters: { labId: "python-lab" }, queryStringParameters: {} });
  assert.equal(res.statusCode, 200);
  assert.match(seen.url, /\/api\/internal\/labs\/python-lab\/details$/);
  assert.ok(seen.opts.headers["X-Internal-Service-Token"]);
  const d = res.body.details;
  assert.equal(d.shortDescription, "Learn Python");
  assert.equal(d.files[0].name, "guide.pdf");
  assert.doesNotMatch(JSON.stringify(d), /storageKey|lab-1\/|updatedBy|taskDefinition|arn:aws|storageDriver/);
});

test("each lab id gets its own details (no cross-lab cache bleed)", async () => {
  reads.resetLabDetailsCache();
  reads.__setDepsForTests({ fetch: async (url) => jsonRes(200, { details: { ...ownerDetails, labId: url.includes("java") ? "java-lab" : "python-lab", shortDescription: url.includes("java") ? "Java" : "Python" } }) });
  const a = await reads.getLabDetails("python-lab");
  const b = await reads.getLabDetails("java-lab");
  assert.equal(a.shortDescription, "Python");
  assert.equal(b.shortDescription, "Java");
});

test("unknown or inactive lab is 404; invalid ids are 400", async () => {
  reads.resetLabDetailsCache();
  reads.__setDepsForTests({ fetch: async () => jsonRes(404, { success: false }) });
  await assert.rejects(reads.getLabDetails("ghost-lab"), (e) => e.statusCode === 404);
  await assert.rejects(reads.getLabDetails("../etc/passwd"), (e) => e.statusCode === 400);
  await assert.rejects(reads.getLabDetailFile("python-lab", "not-a-uuid"), (e) => e.statusCode === 400);
});

test("owner API down: falls back to the owner database", async () => {
  reads.resetLabDetailsCache();
  const db = {
    async query(sql) {
      if (/FROM `ignito_experia_owner`.`labs`/.test(sql)) return [[{ LabId: 1, LabCode: "python-lab", Title: "Python", Description: "From DB", Status: "active" }]];
      if (/lab_details`/.test(sql)) return [[{ DetailsContent: "db content", ContentFormat: "markdown" }]];
      return [[]];
    },
  };
  reads.__setDepsForTests({ fetch: async () => { throw new Error("ECONNREFUSED"); }, db });
  const d = await reads.getLabDetails("python-lab");
  assert.equal(d.shortDescription, "From DB");
  assert.equal(d.detailsContent, "db content");
});

test("owner API and database both failing is a 503, never an empty 'no details' answer", async () => {
  reads.resetLabDetailsCache();
  reads.__setDepsForTests({
    fetch: async () => { throw new Error("ECONNREFUSED"); },
    db: { query: async () => { throw new Error("access denied"); } },
  });
  await assert.rejects(reads.getLabDetails("python-lab"), (e) => e.statusCode === 503 && e.extra?.code === "LAB_DETAILS_UNAVAILABLE");
});

test("supporting file bytes are streamed with safe headers", async () => {
  reads.__setDepsForTests({
    fetch: async (url) => ({
      status: 200, ok: true,
      headers: new Map([["content-type", "application/pdf"], ["content-disposition", 'inline; filename="guide.pdf"']]),
      arrayBuffer: async () => new TextEncoder().encode("%PDF-1.7").buffer,
      url,
    }),
  });
  const res = await labDetailFileHandler({ pathParameters: { labId: "python-lab", fileId: "11111111-2222-3333-4444-555555555555" }, queryStringParameters: { inline: "1" } });
  assert.equal(res.statusCode, 200);
  assert.equal(res.headers["Content-Type"], "application/pdf");
  assert.equal(res.headers["X-Content-Type-Options"], "nosniff");
  assert.match(res.headers["Content-Security-Policy"], /sandbox/);
  assert.equal(res.body.toString(), "%PDF-1.7");
});

test("file fetch failure is 503 (retryable), missing file 404", async () => {
  reads.__setDepsForTests({ fetch: async () => { throw new Error("timeout"); } });
  await assert.rejects(reads.getLabDetailFile("python-lab", "11111111-2222-3333-4444-555555555555"), (e) => e.statusCode === 503);
  reads.__setDepsForTests({ fetch: async () => ({ status: 404, ok: false }) });
  await assert.rejects(reads.getLabDetailFile("python-lab", "11111111-2222-3333-4444-555555555555"), (e) => e.statusCode === 404);
});

test("student API exposes lab details read-only (GET only, authenticated)", () => {
  const src = fs.readFileSync(new URL("../../router.js", import.meta.url), "utf8");
  const lines = src.split("\n").filter((l) => /"\/labs\/:labId\/details/.test(l));
  assert.equal(lines.length, 2);
  for (const line of lines) {
    assert.match(line, /method: "GET"/);
    assert.match(line, /auth: true/);
  }
});

// ── Workspace write guard ────────────────────────────────────────────────────
const auth = { userId: 1 };
const saveEvent = (id) => ({ auth, headers: { "x-session-id": id }, queryStringParameters: {}, body: { path: "/workspace/main.py", content: "print(1)" } });
const setSession = (id, runtime, db) => {
  sessions.set(id, { sessionId: id, userId: "1", labId: "python-lab", labType: "python", status: "running", bootstrapState: "READY", ...runtime });
  if (db) dbSessions.set(id, { SessionId: id, UserId: 1, ...db });
};

for (const status of ["STOPPED", "EXPIRED", "FAILED", "STOPPING"]) {
  test(`writes to a ${status} session are refused (save, delete, rename)`, async () => {
    setSession(`ended-${status}`, {}, { Status: status });
    const id = `ended-${status}`;
    const isNotActive = (e) => e.statusCode === 409 && e.extra?.code === "SESSION_NOT_ACTIVE";
    await assert.rejects(files.filesSaveHandler(saveEvent(id)), isNotActive);
    await assert.rejects(files.filesDeleteHandler({ auth, headers: { "x-session-id": id }, queryStringParameters: { path: "/workspace/main.py" } }), isNotActive);
    await assert.rejects(files.filesRenameHandler({ auth, headers: { "x-session-id": id }, queryStringParameters: {}, body: { oldPath: "/workspace/a.py", newPath: "/workspace/b.py" } }), isNotActive);
  });
}

test("writes are refused while the .NET project is being switched, and allowed again after", async () => {
  setSession("sw-1", {}, { Status: "RUNNING" });
  let release;
  const switching = runWhileSwitching("sw-1", () => new Promise((r) => { release = r; }));
  assert.equal(isWorkspaceSwitching("sw-1"), true);
  await assert.rejects(files.filesSaveHandler(saveEvent("sw-1")), (e) => e.statusCode === 409 && e.extra?.code === "WORKSPACE_SWITCHING");
  // a second switch at the same time is refused too
  await assert.rejects(runWhileSwitching("sw-1", async () => {}), (e) => e.code === "WORKSPACE_SWITCHING");
  release();
  await switching;
  assert.equal(isWorkspaceSwitching("sw-1"), false);
  assert.doesNotThrow(() => files.assertWorkspaceWritable({ session: sessions.get("sw-1"), dbSession: dbSessions.get("sw-1") }));
});

test("a running or still-bootstrapping session may write (pre-READY saves are kept and replayed)", () => {
  assert.doesNotThrow(() => files.assertWorkspaceWritable({ session: { sessionId: "a", status: "running", bootstrapState: "BOOTSTRAPPING" }, dbSession: { Status: "STARTING" } }));
  assert.doesNotThrow(() => files.assertWorkspaceWritable({ session: { sessionId: "b", status: "running", bootstrapState: "READY" }, dbSession: { Status: "RUNNING" } }));
  assert.throws(() => files.assertWorkspaceWritable({ session: { sessionId: "c", status: "failed", bootstrapState: "FAILED" }, dbSession: null }), (e) => e.statusCode === 409);
});
