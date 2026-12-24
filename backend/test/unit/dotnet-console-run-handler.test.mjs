/**
 * POST /runs and GET /runs/:id for a .NET Console lab, end to end through the real handler and
 * execution pipeline. A local HTTP server plays the lab container's agent and answers /execute
 * like "dotnet run" does. No AWS, ECS, SSM or MySQL (module mocks).
 * Run with: node --test --experimental-test-module-mocks
 */
import test, { mock } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";

process.env.SESSIONS_TABLE_NAME = "";
process.env.DYNAMODB_TABLE_NAME = "";
process.env.ECS_CLUSTER = "";
process.env.DISABLE_SSM = "true";
process.env.RUN_TIMEOUT_MS = "2000";
process.env.RUN_HTTP_GRACE_MS = "200";
process.env.RUN_SYNC_WAIT_MS = "1000";

const SNIP = "/opt/dotnet-snippet";
const fake = { requests: [], reply: null };
const server = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", async () => {
    if (req.url !== "/execute") return res.writeHead(404).end();
    const payload = JSON.parse(body || "{}");
    fake.requests.push(payload);
    const { status = 200, json, delayMs = 0 } = fake.reply(payload);
    if (delayMs) await new Promise((r) => setTimeout(r, delayMs));
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(json));
  });
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const PORT = server.address().port;
test.after(() => server.close());

const sessions = new Map();
mock.module("../../services/sessionRepository.js", {
  namedExports: {
    getSession: async (id) => (sessions.has(id) ? structuredClone(sessions.get(id)) : null),
    updateSession: async (id, patch) => { sessions.set(id, { ...(sessions.get(id) || {}), ...structuredClone(patch) }); return sessions.get(id); },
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
const container = new Map();
const realContainer = await import("../../services/containerClient.js");
mock.module("../../services/containerClient.js", {
  namedExports: {
    ...realContainer,
    saveToContainer: async (_s, { path, content }) => { container.set(path, content); return { success: true }; },
    readFromContainer: async (_s, p) => (container.has(p) ? container.get(p) : null),
  },
});

const { runsCreateHandler, runsGetHandler } = await import("../../handlers/runs.js");

const auth = { userId: "1" };
const consoleSession = (id) =>
  sessions.set(id, {
    sessionId: id, userId: "1", labId: "dotnet-lab", labType: "dotnet", dotnetSubtype: "console",
    status: "running", taskArn: `arn:task/${id}`, containerPort: PORT, bootstrapState: "READY", isBootstrapped: true,
  });
const run = (id, content) =>
  runsCreateHandler({ auth, body: { sessionId: id, path: "/workspace/Program.cs", content, language: "csharp", labType: "dotnet", dotnetSubtype: "console" } });
const bodyOf = (res) => res.body;

const BAD_CODE = 'using System;\nclass Program {\n  static void Main() {\n    Console.WriteLine("hi")\n  }\n}\n';
const GOOD_CODE = 'using System;\nclass Program {\n  static void Main() {\n    Console.WriteLine("Hello");\n  }\n}\n';
const COMPILE_ERROR = `  Determining projects to restore...
  All projects are up-to-date for restore.
${SNIP}/Program.cs(4,28): error CS1002: ; expected [${SNIP}/dotnet-snippet.csproj]

Build FAILED.

${SNIP}/Program.cs(4,28): error CS1002: ; expected [${SNIP}/dotnet-snippet.csproj]
    0 Warning(s)
    1 Error(s)

Time Elapsed 00:00:01.71

The build failed. Fix the build errors and run again.`;

// The fake agent compiles the way dotnet does: a missing ";" fails the build and nothing runs.
const dotnetAgent = (payload) =>
  /WriteLine\("hi"\)\n/.test(payload.content)
    ? { json: { success: false, output: "", error: COMPILE_ERROR, exitCode: 1 } }
    : { json: { success: true, output: "Hello\n", exitCode: 0 } };

test("invalid C#: the run answers a build failure with parsed diagnostics, never a successful run", async () => {
  consoleSession("c1");
  fake.reply = dotnetAgent;
  const body = bodyOf(await run("c1", BAD_CODE));
  assert.equal(body.success, false);
  assert.equal(body.status, "FAILED");
  assert.equal(body.buildFailed, true);
  assert.equal(body.phase, "build");
  assert.deepEqual(body.diagnostics, [{ severity: "error", code: "CS1002", message: "; expected", file: "Program.cs", line: 4, column: 28 }]);
  assert.equal(body.error, "Program.cs(4,28): error CS1002: ; expected");
  assert.doesNotMatch(JSON.stringify(body), /Build FAILED|Determining projects|\/opt\/dotnet-snippet/);
});

test("valid C#: compiled and run in one request; clean program output and the exit code", async () => {
  consoleSession("c2");
  fake.reply = dotnetAgent;
  const body = bodyOf(await run("c2", GOOD_CODE));
  assert.equal(body.success, true);
  assert.equal(body.status, "COMPLETED");
  assert.equal(body.buildFailed, false);
  assert.equal(body.phase, "run");
  assert.equal(body.output, "Hello");
  assert.equal(body.exitCode, 0);
  assert.deepEqual(body.diagnostics, []);
});

test("a long run (202 + polling): GET /runs/:id reports the same build failure contract", async () => {
  consoleSession("c3");
  fake.reply = (p) => ({ ...dotnetAgent(p), delayMs: 1300 });
  const first = await run("c3", BAD_CODE);
  assert.equal(first.statusCode, 202);
  const runId = first.body.runId;
  let polled;
  for (let i = 0; i < 100; i += 1) {
    polled = bodyOf(await runsGetHandler({ auth, pathParameters: { runId } }));
    if (polled.status !== "RUNNING") break;
    await new Promise((r) => setTimeout(r, 50));
  }
  assert.equal(polled.status, "FAILED");
  assert.equal(polled.success, false);
  assert.equal(polled.buildFailed, true);
  assert.equal(polled.phase, "build");
  assert.equal(polled.diagnostics.length, 1);
  assert.equal(polled.diagnostics[0].code, "CS1002");
});

test("other languages are not reshaped (no phase/diagnostics fields)", async () => {
  sessions.set("p1", { sessionId: "p1", userId: "1", labId: "python-lab", labType: "python", status: "running", taskArn: "arn:task/p1", containerPort: PORT, bootstrapState: "READY", isBootstrapped: true });
  fake.reply = () => ({ json: { success: true, output: "error CS1002: not a compiler here\n", exitCode: 0 } });
  const body = bodyOf(await runsCreateHandler({ auth, body: { sessionId: "p1", path: "/workspace/main.py", content: "print(1)\n", language: "python", labType: "python" } }));
  assert.equal(body.success, true);
  assert.equal(body.buildFailed, undefined);
  assert.equal(body.diagnostics, undefined);
});
