/**
 * Run lifecycle (long runs, timeouts, duplicate clicks, no fabricated output), DynamoDB item-size
 * safety, and workspace lock / bootstrap guarantees. A local HTTP server plays the lab container.
 * No AWS, ECS, SSM or MySQL access (all replaced by module mocks).
 * Run with: node --test --experimental-test-module-mocks
 */
import test, { mock } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";

process.env.SESSIONS_TABLE_NAME = "";
process.env.DYNAMODB_TABLE_NAME = "";
process.env.ECS_CLUSTER = "";
process.env.DISABLE_SSM = "true";
process.env.RUN_TIMEOUT_MS = "600";
process.env.RUN_HTTP_GRACE_MS = "200";
process.env.RUN_SYNC_WAIT_MS = "150";
process.env.SESSION_FILES_BUDGET_BYTES = "6000";
process.env.WORKSPACE_BOOTSTRAP_TIMEOUT_MS = "150";

// ---------- fake lab container ----------
const fake = { executes: 0, bootstraps: 0, executeHandler: null, bootstrapHandler: null };
const server = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    if (req.url === "/execute") {
      fake.executes += 1;
      return fake.executeHandler(req, res, JSON.parse(body || "{}"));
    }
    if (req.url === "/bootstrap") {
      fake.bootstraps += 1;
      return fake.bootstrapHandler(req, res);
    }
    res.writeHead(404).end();
  });
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const PORT = server.address().port;
test.after(() => server.close());
const reply = (res, obj, status = 200) => { res.writeHead(status, { "Content-Type": "application/json" }); res.end(JSON.stringify(obj)); };

// ---------- mocks ----------
const sessions = new Map();
let failNextUpdateWith = null;
mock.module("../../services/sessionRepository.js", {
  namedExports: {
    getSession: async (id) => (sessions.has(id) ? structuredClone(sessions.get(id)) : null),
    updateSession: async (id, patch) => {
      if (failNextUpdateWith) { const e = failNextUpdateWith; failNextUpdateWith = null; throw e; }
      sessions.set(id, { ...(sessions.get(id) || {}), ...structuredClone(patch) });
      return sessions.get(id);
    },
    saveSession: async (s) => { sessions.set(s.sessionId, s); return s; },
    deleteSession: async (id) => sessions.delete(id),
    toPublicSession: (s) => s,
  },
});
mock.module("../../repositories/LabSessionRepository.js", { defaultExport: { getSessionById: async () => null, updateSession: async () => ({}) } });
const noopWorkspace = { saveUserWorkspaceFile: async () => {}, deleteUserWorkspaceFile: async () => {}, renameUserWorkspaceFile: async () => {}, clearUserWorkspace: async () => {}, getDefaultStarterFiles: () => [] };
mock.module("../../services/UserWorkspaceService.js", { defaultExport: noopWorkspace, namedExports: { userWorkspaceService: noopWorkspace } });
const realLabTools = await import("../../lib/labTools.js");
mock.module("../../lib/labTools.js", {
  namedExports: { ...realLabTools, getContainerHost: () => "127.0.0.1", getContainerPort: async () => PORT, isDirectContainerMode: () => false },
});
const realLabs = await import("../../config/labs.js");
mock.module("../../config/labs.js", { namedExports: { ...realLabs, getLabById: async () => null } });
let ssmCalls = 0;
const realExec = await import("../../services/executeCommandService.js");
mock.module("../../services/executeCommandService.js", {
  namedExports: { ...realExec, executeViaSsm: async () => { ssmCalls += 1; return { success: true, output: "SUCCESS VERIFY_SUCCESS", exitCode: 0 }; } },
});
const container = new Map();
const realContainer = await import("../../services/containerClient.js");
mock.module("../../services/containerClient.js", {
  namedExports: {
    ...realContainer,
    getPresignedUrl: async (_b, key) => `https://s3.test/${key}`,
    getFilesFromContainer: async () => [...container.keys()].map((p) => ({ name: p.split("/").pop(), path: p, type: "file" })),
    saveToContainer: async (_s, { path, content }) => { container.set(path, content); return { success: true }; },
    readFromContainer: async (_s, p) => (container.has(p) ? container.get(p) : null),
    deleteFromContainer: async (_s, p) => { container.delete(p); },
    renameInContainer: async () => ({ success: true }),
  },
});
mock.module("../../lib/sessionAccess.js", {
  namedExports: { authorizeLabSession: async (_a, id) => ({ session: sessions.has(id) ? structuredClone(sessions.get(id)) : null }) },
});

const { runsCreateHandler, runsGetHandler } = await import("../../handlers/runs.js");
const { ExecuteCommand } = await import("../../execution/ExecuteCommand.js");
const files = await import("../../handlers/files.js");
const repo = await import("../../services/fileRepository.js");
const { withSessionLock, isWorkspaceReady } = await import("../../lib/workspaceState.js");
const { bootstrap } = await import("../../services/workspaceBootstrapService.js");

const auth = { userId: "1" };
const ready = (id, extra = {}) =>
  sessions.set(id, { sessionId: id, userId: "1", labId: "python-lab", labType: "python", status: "running", taskArn: `arn:task/${id}`, containerPort: PORT, bootstrapState: "READY", isBootstrapped: true, ...extra });
const run = (id, content = 'print("hi")\n') =>
  runsCreateHandler({ auth, body: { sessionId: id, path: "/workspace/main.py", content, language: "python", labType: "python" } });
const getRun = (runId) => runsGetHandler({ auth, pathParameters: { runId } });
const waitFor = async (fn, ms = 3000) => {
  const t0 = Date.now();
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() - t0 > ms) throw new Error("waitFor timed out");
    await new Promise((r) => setTimeout(r, 20));
  }
};
const reset = () => { fake.executes = 0; fake.bootstraps = 0; ssmCalls = 0; container.clear(); };

// =============================== no fabricated output ===============================

test("no ECS task: run is refused with 503 EXECUTION_ENVIRONMENT_UNAVAILABLE, no fake output", async () => {
  reset();
  ready("n1", { taskArn: undefined });
  await assert.rejects(() => run("n1"), (err) => err.statusCode === 503 && err.extra.code === "EXECUTION_ENVIRONMENT_UNAVAILABLE" && !/Test Passed|Browser Connected/.test(err.message));
  await assert.rejects(() => ExecuteCommand.execute({ sessionId: "x" }, "run_x", { content: "x" }), (err) => err.code === "EXECUTION_ENVIRONMENT_UNAVAILABLE");
  assert.equal(fake.executes, 0);
});

// =============================== short and long runs ===============================

test("short run answers in the same request with real stdout and exit code", async () => {
  reset();
  ready("r1");
  fake.executeHandler = (_q, res) => reply(res, { success: true, output: "hi\n", exitCode: 0 });
  const res = await run("r1");
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.status, "COMPLETED");
  assert.equal(res.body.output, "hi");
  assert.equal(res.body.exitCode, 0);
  assert.equal(fake.executes, 1);
});

test("first-time long run (e.g. NuGet restore): 202 RUNNING, then polled to the real result; one execution", async () => {
  reset();
  ready("r2", { labId: "dotnet-lab", labType: "dotnet" });
  let release;
  fake.executeHandler = (_q, res) => { release = () => reply(res, { success: true, output: "Console S3 Working\n", exitCode: 0 }); };
  const first = await runsCreateHandler({ auth, body: { sessionId: "r2", path: "/workspace/Program.cs", content: 'class P{static void Main(){System.Console.WriteLine("Console S3 Working");}}', language: "csharp", labType: "dotnet" } });
  assert.equal(first.statusCode, 202);
  assert.equal(first.body.status, "RUNNING");
  assert.ok(first.body.timeoutMs >= 600);

  // A second click / retried request while it runs: 409 with the SAME run, no second execution.
  await assert.rejects(() => run("r2"), (err) => err.statusCode === 409 && err.extra.code === "RUN_IN_PROGRESS" && err.extra.runId === first.body.runId);
  assert.equal((await getRun(first.body.runId)).body.status, "RUNNING");

  release();
  const done = await waitFor(async () => { const r = await getRun(first.body.runId); return r.body.status !== "RUNNING" && r; });
  assert.equal(done.body.status, "COMPLETED");
  assert.equal(done.body.output, "Console S3 Working");
  assert.equal(done.body.exitCode, 0);
  assert.equal(fake.executes, 1);

  // Subsequent run starts immediately (slot released), no warm-up click needed.
  fake.executeHandler = (_q, res) => reply(res, { success: true, output: "again\n", exitCode: 0 });
  const second = await runsCreateHandler({ auth, body: { sessionId: "r2", path: "/workspace/Program.cs", content: "class P{static void Main(){}}", language: "csharp", labType: "dotnet" } });
  assert.equal(second.statusCode, 200);
  assert.equal(second.body.output, "again");
});

test("non-zero exit code and stderr are returned as a failure, not a success", async () => {
  reset();
  ready("r3");
  fake.executeHandler = (_q, res) => reply(res, { success: false, output: "", error: "Traceback: boom", stderr: "Traceback: boom", exitCode: 1 });
  const res = await run("r3");
  assert.equal(res.body.status, "FAILED");
  assert.equal(res.body.exitCode, 1);
  assert.match(res.body.error, /boom/);
});

test("container never answers: TIMEOUT after the shared budget, not abandoned early, no duplicate via SSM", async () => {
  reset();
  ready("r4");
  fake.executeHandler = () => {}; // hangs
  const t0 = Date.now();
  const first = await run("r4");
  assert.equal(first.statusCode, 202);
  const done = await waitFor(async () => { const r = await getRun(first.body.runId); return r.body.status !== "RUNNING" && r; });
  const waited = Date.now() - t0;
  assert.equal(done.body.status, "TIMEOUT");
  assert.equal(done.body.timedOut, true);
  assert.ok(waited >= 800, `backend waited container limit + grace (${waited} ms)`);
  assert.equal(fake.executes, 1);
  assert.equal(ssmCalls, 0);
});

test("connection dropped mid-run: reported as interrupted, never re-executed through SSM", async () => {
  reset();
  ready("r5");
  fake.executeHandler = (req) => setTimeout(() => req.socket.destroy(), 20);
  const res = await run("r5");
  assert.equal(res.body.success, false);
  assert.match(res.body.error, /interrupted/i);
  assert.equal(fake.executes, 1);
  assert.equal(ssmCalls, 0);
});

test("GET /runs/:id is owner-only even after the session record is gone", async () => {
  reset();
  ready("r6");
  fake.executeHandler = (_q, res) => reply(res, { success: true, output: "x", exitCode: 0 });
  const res = await run("r6");
  sessions.delete("r6");
  assert.equal((await getRun(res.body.runId)).body.status, "COMPLETED");
  await assert.rejects(() => runsGetHandler({ auth: { userId: "2" }, pathParameters: { runId: res.body.runId } }), (e) => e.statusCode === 403);
});

test("getRunTimeouts grants 20 min default budget for CNN/deep-learning labs when env is unset", async () => {
  const { getRunTimeouts } = await import("../../services/ExecutionService.js");
  const prevRunTimeout = process.env.RUN_TIMEOUT_MS;
  const prevExecTimeout = process.env.EXECUTE_COMMAND_TIMEOUT;
  delete process.env.RUN_TIMEOUT_MS;
  delete process.env.EXECUTE_COMMAND_TIMEOUT;
  try {
    const dl = getRunTimeouts("deep-learning");
    assert.equal(dl.containerMs, 1200000);
    assert.equal(dl.backendMs, 1200200);
    const py = getRunTimeouts("python");
    assert.ok(py.containerMs < dl.containerMs);
  } finally {
    if (prevRunTimeout !== undefined) process.env.RUN_TIMEOUT_MS = prevRunTimeout;
    if (prevExecTimeout !== undefined) process.env.EXECUTE_COMMAND_TIMEOUT = prevExecTimeout;
  }
});

test("Python plot hook runs via .vlab_tmp/run_py.py so user .py file on container disk stays clean", async () => {
  reset();
  ready("r7");
  let execBody = null;
  fake.executeHandler = (_q, res, body) => {
    execBody = body;
    container.set(body.path, body.content);
    reply(res, { success: true, output: "ok\n", exitCode: 0 });
  };
  const studentCode = "import torch\nprint('ok')\n";
  const res = await runsCreateHandler({
    auth,
    body: { sessionId: "r7", path: "/workspace/cnn_mnist.py", content: studentCode, language: "python", labType: "deep-learning" },
  });
  assert.equal(res.statusCode, 200);
  assert.equal(execBody.path, "/workspace/.vlab_tmp/run_py.py");
  assert.ok(execBody.content.includes("_vlab_emit_html"));
  assert.equal(container.get("/workspace/cnn_mnist.py"), studentCode);
});

// =============================== DynamoDB item size ===============================

test("budget: cached bodies the container has are dropped, pending (store-only) bodies never", () => {
  const big = "x".repeat(2500);
  const out = repo.fitFilesToBudget([
    { path: "/w/a", content: big },
    { path: "/w/b", content: big, syncPending: true },
    { path: "/w/c", content: big },
  ]).files;
  assert.equal(out.find((f) => f.path === "/w/b").content, big);
  assert.ok(out.filter((f) => typeof f.content === "string").length < 3);
  assert.throws(() => repo.fitFilesToBudget([{ path: "/w/p", content: "y".repeat(7000), syncPending: true }]), (e) => e.code === "WORKSPACE_STATE_TOO_LARGE");
});

test("oversized save before the workspace is ready: 413, nothing written anywhere", async () => {
  reset();
  ready("z1", { bootstrapState: "BOOTSTRAPPING", isBootstrapped: false });
  const before = structuredClone(sessions.get("z1"));
  await assert.rejects(
    () => files.filesSaveHandler({ auth, headers: { "x-session-id": "z1" }, queryStringParameters: {}, body: { path: "/workspace/big.py", content: "#".repeat(8000) } }),
    (e) => e.statusCode === 413 && e.extra.code === "WORKSPACE_STATE_TOO_LARGE",
  );
  assert.deepEqual(sessions.get("z1"), before);
  assert.equal(container.size, 0);
});

test("large file in a READY workspace saves: container has it, store keeps metadata, reopen returns full content", async () => {
  reset();
  ready("z2");
  const body = "print('x')\n".repeat(900); // ~10 KB > 6 KB budget
  const res = await files.filesSaveHandler({ auth, headers: { "x-session-id": "z2" }, queryStringParameters: {}, body: { path: "/workspace/big.py", content: body } });
  assert.equal(res.statusCode, 200);
  assert.equal(container.get("/workspace/big.py"), body);
  const entry = sessions.get("z2").files.find((f) => f.path === "/workspace/big.py");
  assert.equal(entry.content, undefined, "body not kept in the item");
  const reopened = await files.filesContentHandler({ auth, headers: { "x-session-id": "z2" }, queryStringParameters: { path: "/workspace/big.py", fresh: "1" } });
  assert.equal(reopened.body.content, body);
});

test("a DynamoDB item-size rejection becomes 413 WORKSPACE_STATE_TOO_LARGE (not a generic 500)", async () => {
  reset();
  ready("z3");
  failNextUpdateWith = Object.assign(new Error("Item size has exceeded the maximum allowed size"), { name: "ValidationException" });
  await assert.rejects(
    () => files.filesSaveHandler({ auth, headers: { "x-session-id": "z3" }, queryStringParameters: {}, body: { path: "/workspace/a.py", content: "x" } }),
    (e) => e.statusCode === 413,
  );
});

// =============================== locks and bootstrap ===============================

test("withSessionLock releases after a failure and keeps order", async () => {
  const order = [];
  await assert.rejects(() => withSessionLock("L", async () => { order.push(1); throw new Error("boom"); }));
  await withSessionLock("L", async () => { order.push(2); });
  const a = withSessionLock("L", async () => { await new Promise((r) => setTimeout(r, 20)); order.push(3); });
  const b = withSessionLock("L", async () => { order.push(4); });
  await Promise.all([a, b]);
  assert.deepEqual(order, [1, 2, 3, 4]);
});

test("readiness = unpack finished: RUNNING task with BOOTSTRAPPING/FAILED workspace is not ready", () => {
  assert.equal(isWorkspaceReady({ status: "running", bootstrapState: "BOOTSTRAPPING" }), false);
  assert.equal(isWorkspaceReady({ status: "running", bootstrapState: "FAILED" }), false);
  assert.equal(isWorkspaceReady({ status: "running", bootstrapState: "READY" }), true);
  assert.equal(isWorkspaceReady({ status: "running" }), true, "legacy sessions without bootstrap state");
});

const freshDotnet = (id) =>
  sessions.set(id, { sessionId: id, userId: "1", labId: "dotnet-lab", labType: "dotnet", dotnetSubtype: "console", status: "running", taskArn: `arn:task/${id}`, bootstrapState: "NOT_STARTED" });

test("concurrent bootstrap calls (overlapping status polls) unpack exactly once", async () => {
  reset();
  freshDotnet("b1");
  fake.bootstrapHandler = (_q, res) => setTimeout(() => reply(res, { success: true, bootstrapped: true, verified: true }), 30);
  const s = structuredClone(sessions.get("b1"));
  await Promise.all([bootstrap(s, {}), bootstrap(s, {}), bootstrap(s, {})]);
  assert.equal(fake.bootstraps, 1);
  assert.equal(sessions.get("b1").bootstrapState, "READY");
});

test("slow bootstrap: no second unpack in parallel; it finishes READY within the extra window", async () => {
  reset();
  freshDotnet("b2");
  fake.bootstrapHandler = (_q, res) => setTimeout(() => reply(res, { success: true, bootstrapped: true, verified: true }), 220); // > 1 window (150 ms)
  await bootstrap(structuredClone(sessions.get("b2")), {});
  assert.equal(fake.bootstraps, 1);
  assert.equal(sessions.get("b2").bootstrapState, "READY");
});

test("failed bootstrap: state FAILED with the error, lock released, saves still answer", async () => {
  reset();
  freshDotnet("b3");
  fake.bootstrapHandler = (_q, res) => reply(res, { success: false, reason: "tar: corrupt archive" });
  await bootstrap(structuredClone(sessions.get("b3")), {});
  const s = sessions.get("b3");
  assert.equal(s.bootstrapState, "FAILED");
  assert.match(s.bootstrapError, /corrupt archive/);
  assert.equal(fake.bootstraps, 2, "one retry after a real failure");
  // The lock is free: the save answers at once (no hang). The workspace failed, so the write is
  // refused with a clear code instead of being accepted into a dead session.
  await assert.rejects(
    files.filesSaveHandler({ auth, headers: { "x-session-id": "b3" }, queryStringParameters: {}, body: { path: "/workspace/Program.cs", content: "x" } }),
    (err) => err.statusCode === 409 && err.extra?.code === "WORKSPACE_FAILED",
  );
  assert.equal(container.size, 0);
});

test("generic javac failed error preserves detailed stderr/syntaxError diagnostics", async () => {
  reset();
  ready("j1", { labId: "agile-lab", labType: "agilemethodology" });
  fake.executeHandler = (_q, res) =>
    reply(res, {
      success: false,
      output: "",
      error: "javac failed",
      stderr: "test.java:63: error: unclosed string literal",
      exitCode: 1,
    });
  const res = await runsCreateHandler({
    auth,
    body: {
      sessionId: "j1",
      path: "/workspace/test.java",
      content: "public class test { public static void main(String[] args) {} }\n",
      language: "java",
      labType: "agilemethodology",
    },
  });
  assert.equal(res.body.status, "FAILED");
  assert.match(res.body.error, /javac failed/);
  assert.match(res.body.error, /unclosed string literal/);
});
