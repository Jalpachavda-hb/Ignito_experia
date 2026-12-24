/**
 * Unit + handler integration tests for CI/CD workflow YAML validation output formatting.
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

const fake = { requests: [], reply: null };
const server = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    if (req.url !== "/execute") return res.writeHead(404).end();
    const payload = JSON.parse(body || "{}");
    fake.requests.push(payload);
    const { status = 200, json } = fake.reply(payload);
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
    updateSession: async (id, patch) => {
      sessions.set(id, { ...(sessions.get(id) || {}), ...structuredClone(patch) });
      return sessions.get(id);
    },
    saveSession: async (s) => { sessions.set(s.sessionId, s); return s; },
    deleteSession: async (id) => sessions.delete(id),
    toPublicSession: (s) => s,
  },
});
mock.module("../../repositories/LabSessionRepository.js", {
  defaultExport: { getSessionById: async () => null, updateSession: async () => ({}) },
});
const noopWorkspace = {
  saveUserWorkspaceFile: async () => {},
  deleteUserWorkspaceFile: async () => {},
  renameUserWorkspaceFile: async () => {},
  clearUserWorkspace: async () => {},
  getDefaultStarterFiles: () => [],
};
mock.module("../../services/UserWorkspaceService.js", {
  defaultExport: noopWorkspace,
  namedExports: { userWorkspaceService: noopWorkspace },
});
const realLabTools = await import("../../lib/labTools.js");
mock.module("../../lib/labTools.js", {
  namedExports: {
    ...realLabTools,
    getContainerHost: () => "127.0.0.1",
    getContainerPort: async () => PORT,
    isDirectContainerMode: () => false,
  },
});
const realLabs = await import("../../config/labs.js");
mock.module("../../config/labs.js", {
  namedExports: { ...realLabs, getLabById: async () => null },
});
const container = new Map();
const realContainer = await import("../../services/containerClient.js");
mock.module("../../services/containerClient.js", {
  namedExports: {
    ...realContainer,
    saveToContainer: async (_s, { path, content }) => { container.set(path, content); return { success: true }; },
    readFromContainer: async (_s, p) => (container.has(p) ? container.get(p) : null),
  },
});

const {
  parseWorkflowSummary,
  isCicdYamlRun,
  shapeCicdRunResult,
} = await import("../../services/cicdRunOutput.js");
const { runsCreateHandler } = await import("../../handlers/runs.js");

const SAMPLE_WORKFLOW = `name: CI Build
on: [push, pull_request]
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - name: Checkout code
        uses: actions/checkout@v4
      - name: Install dependencies
        run: npm install
      - name: Build application
        run: npm run build
`;

test("parseWorkflowSummary extracts workflow name, triggers, jobs, runner, and steps", () => {
  const summary = parseWorkflowSummary(SAMPLE_WORKFLOW);
  assert.equal(summary.name, "CI Build");
  assert.deepEqual(summary.triggers, ["push", "pull_request"]);
  assert.equal(summary.jobs.length, 1);
  assert.equal(summary.jobs[0].id, "build");
  assert.equal(summary.jobs[0].runsOn, "ubuntu-latest");
  assert.equal(summary.jobs[0].steps.length, 3);
  assert.match(JSON.stringify(summary.jobs[0].steps), /actions\/checkout@v4/);
  assert.match(JSON.stringify(summary.jobs[0].steps), /npm install/);
  assert.match(JSON.stringify(summary.jobs[0].steps), /npm run build/);
  assert.ok(summary.lineCount >= 12);
});

test("shapeCicdRunResult builds a pipeline summary when valid YAML produces empty stdout", () => {
  const shaped = shapeCicdRunResult(
    { success: true, output: "", exitCode: 0 },
    { filePath: "/workspace/workflow.yml", content: SAMPLE_WORKFLOW },
  );
  assert.equal(shaped.success, true);
  assert.equal(shaped.exitCode, 0);
  assert.match(shaped.output, /CI Build/);
  assert.match(shaped.output, /push, pull_request/);
  assert.match(shaped.output, /build/);
  assert.match(shaped.output, /ubuntu-latest/);
  assert.match(shaped.output, /Checkout code/);
  assert.match(shaped.output, /actions\/checkout@v4/);
  assert.match(shaped.output, /npm install/);
  assert.match(shaped.output, /npm run build/);
});

test("shapeCicdRunResult leaves non-empty outputs and failed runs untouched", () => {
  const withOutput = shapeCicdRunResult(
    { success: true, output: "custom output\n", exitCode: 0 },
    { filePath: "/workspace/workflow.yml", content: SAMPLE_WORKFLOW },
  );
  assert.equal(withOutput.output, "custom output\n");

  const failed = shapeCicdRunResult(
    { success: false, output: "", error: "line 4: syntax error", exitCode: 1 },
    { filePath: "/workspace/workflow.yml", content: SAMPLE_WORKFLOW },
  );
  assert.equal(failed.success, false);
  assert.equal(failed.output, "");
  assert.equal(failed.error, "line 4: syntax error");
});

test("shapeCicdRunResult formats generic non-workflow YAML validation summary", () => {
  const shaped = shapeCicdRunResult(
    { success: true, output: "   ", exitCode: 0 },
    { filePath: "/workspace/config.yaml", content: "env: production\nreplicas: 3\nregion: ap-south-1" },
  );
  assert.equal(shaped.success, true);
  assert.match(shaped.output, /Validated config\.yaml \(3 lines\) with 0 lint errors/i);
});

test("isCicdYamlRun matches cicd lab YAML files only", () => {
  assert.equal(isCicdYamlRun({ path: "/workspace/workflow.yml", language: "yaml" }, "cicd"), true);
  assert.equal(isCicdYamlRun({ path: "/workspace/deploy.yaml", language: "yaml" }, "cicd"), true);
  assert.equal(isCicdYamlRun({ path: "/workspace/script.sh", language: "bash" }, "cicd"), false);
  assert.equal(isCicdYamlRun({ path: "/workspace/workflow.yml", language: "yaml" }, "python"), false);
});

test("runsCreateHandler returns Pipeline Summary for valid cicd workflow.yml with empty container output", async () => {
  const auth = { userId: "1" };
  sessions.set("cicd-1", {
    sessionId: "cicd-1",
    userId: "1",
    labId: "cicd-lab",
    labType: "cicd",
    status: "running",
    taskArn: "arn:task/cicd-1",
    containerPort: PORT,
    bootstrapState: "READY",
    isBootstrapped: true,
  });
  fake.reply = () => ({ json: { success: true, output: "", exitCode: 0 } });

  const res = await runsCreateHandler({
    auth,
    body: {
      sessionId: "cicd-1",
      path: "/workspace/workflow.yml",
      content: SAMPLE_WORKFLOW,
      language: "yaml",
      labType: "cicd",
    },
  });

  assert.equal(res.body.success, true);
  assert.equal(res.body.status, "COMPLETED");
  assert.equal(res.body.exitCode, 0);
  assert.match(res.body.output, /Pipeline Summary|workflow\.yml/);
  assert.match(res.body.output, /ubuntu-latest/);
  assert.match(res.body.output, /npm run build/);
});

test("runsCreateHandler preserves lint failures without replacing with summary", async () => {
  const auth = { userId: "1" };
  sessions.set("cicd-2", {
    sessionId: "cicd-2",
    userId: "1",
    labId: "cicd-lab",
    labType: "cicd",
    status: "running",
    taskArn: "arn:task/cicd-2",
    containerPort: PORT,
    bootstrapState: "READY",
    isBootstrapped: true,
  });
  fake.reply = () => ({
    json: { success: false, output: "", error: "workflow.yml:3:1: unexpected key", exitCode: 1 },
  });

  const res = await runsCreateHandler({
    auth,
    body: {
      sessionId: "cicd-2",
      path: "/workspace/workflow.yml",
      content: SAMPLE_WORKFLOW,
      language: "yaml",
      labType: "cicd",
    },
  });

  assert.equal(res.body.success, false);
  assert.equal(res.body.status, "FAILED");
  assert.match(res.body.error, /unexpected key/);
});
