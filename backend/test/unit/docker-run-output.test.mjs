/**
 * Unit + handler integration tests for Docker & Containerization Lab output formatting.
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
  parseDockerfileSummary,
  isDockerRun,
  shapeDockerRunResult,
} = await import("../../services/dockerRunOutput.js");
const { runsCreateHandler } = await import("../../handlers/runs.js");

const SIMPLE_DOCKERFILE = `FROM python:3.11-slim
WORKDIR /app
COPY . .
CMD ["python3", "main.py"]
`;

const MULTISTAGE_DOCKERFILE = `# Build stage
FROM node:20-alpine AS builder
WORKDIR /src
RUN npm ci && \\
    npm run build

FROM nginx:alpine
EXPOSE 80 443
USER nginx
CMD ["nginx", "-g", "daemon off;"]
`;

test("parseDockerfileSummary parses single and multi-stage Dockerfiles with line continuations", () => {
  const simple = parseDockerfileSummary(SIMPLE_DOCKERFILE);
  assert.equal(simple.stages.length, 1);
  assert.equal(simple.stages[0].baseImage, "python:3.11-slim");
  assert.equal(simple.workdir, "/app");
  assert.equal(simple.cmd, 'CMD ["python3", "main.py"]');
  assert.equal(simple.instructions.length, 4);

  const multi = parseDockerfileSummary(MULTISTAGE_DOCKERFILE);
  assert.equal(multi.stages.length, 2);
  assert.deepEqual(multi.stages[0], { baseImage: "node:20-alpine", alias: "builder" });
  assert.deepEqual(multi.stages[1], { baseImage: "nginx:alpine", alias: null });
  assert.deepEqual(multi.exposedPorts, ["80", "443"]);
  assert.equal(multi.user, "nginx");
  assert.ok(multi.instructions.some((i) => i.raw.includes("npm ci && npm run build")));
});

test("shapeDockerRunResult builds a Dockerfile summary when hadolint passes with empty output", () => {
  const shaped = shapeDockerRunResult(
    { success: true, output: "", exitCode: 0 },
    { filePath: "/workspace/Dockerfile", content: SIMPLE_DOCKERFILE },
  );
  assert.equal(shaped.success, true);
  assert.equal(shaped.exitCode, 0);
  assert.match(shaped.output, /hadolint.*passed/i);
  assert.match(shaped.output, /Dockerfile Summary \(Dockerfile\)/);
  assert.match(shaped.output, /python:3\.11-slim/);
  assert.match(shaped.output, /\/app/);
  assert.match(shaped.output, /CMD \["python3", "main\.py"\]/);
});

test("shapeDockerRunResult leaves non-empty output and failed lint runs untouched", () => {
  const withOutput = shapeDockerRunResult(
    { success: true, output: "services:\n  web:\n    image: nginx\n", exitCode: 0 },
    { filePath: "/workspace/docker-compose.yml", content: "services:\n  web:\n    image: nginx\n" },
  );
  assert.match(withOutput.output, /services:/);

  const failed = shapeDockerRunResult(
    { success: false, output: "Dockerfile:1 DL3007 warning: Using latest", error: "hadolint failed", exitCode: 1 },
    { filePath: "/workspace/Dockerfile", content: "FROM python:latest\n" },
  );
  assert.equal(failed.success, false);
  assert.match(failed.output, /DL3007/);
  assert.equal(failed.error, "hadolint failed");
});

test("isDockerRun matches Dockerfiles and Compose YAML in docker lab only", () => {
  assert.equal(isDockerRun({ path: "/workspace/Dockerfile", language: "dockerfile" }, "docker"), true);
  assert.equal(isDockerRun({ path: "/workspace/Dockerfile.prod", language: "dockerfile" }, "docker"), true);
  assert.equal(isDockerRun({ path: "/workspace/docker-compose.yml", language: "yaml" }, "docker"), true);
  assert.equal(isDockerRun({ path: "/workspace/script.sh", language: "shell" }, "docker"), false);
  assert.equal(isDockerRun({ path: "/workspace/Dockerfile", language: "dockerfile" }, "linux"), false);
});

test("runsCreateHandler returns Dockerfile Summary for valid docker Dockerfile with empty container output", async () => {
  const auth = { userId: "1" };
  sessions.set("dock-1", {
    sessionId: "dock-1",
    userId: "1",
    labId: "docker-lab",
    labType: "docker",
    status: "running",
    taskArn: "arn:task/dock-1",
    containerPort: PORT,
    bootstrapState: "READY",
    isBootstrapped: true,
  });
  fake.reply = () => ({ json: { success: true, output: "", exitCode: 0 } });

  const res = await runsCreateHandler({
    auth,
    body: {
      sessionId: "dock-1",
      path: "/workspace/Dockerfile",
      content: SIMPLE_DOCKERFILE,
      language: "dockerfile",
      labType: "docker",
    },
  });

  assert.equal(res.body.success, true);
  assert.equal(res.body.status, "COMPLETED");
  assert.equal(res.body.exitCode, 0);
  assert.match(res.body.output, /hadolint.*passed/i);
  assert.match(res.body.output, /Dockerfile Summary \(Dockerfile\)/);
  assert.match(res.body.output, /python:3\.11-slim/);
});

test("runsCreateHandler preserves hadolint warnings/errors without replacing with summary", async () => {
  const auth = { userId: "1" };
  sessions.set("dock-2", {
    sessionId: "dock-2",
    userId: "1",
    labId: "docker-lab",
    labType: "docker",
    status: "running",
    taskArn: "arn:task/dock-2",
    containerPort: PORT,
    bootstrapState: "READY",
    isBootstrapped: true,
  });
  fake.reply = () => ({
    json: { success: false, output: "Dockerfile:1 DL3006 warning: Always tag the version of an image explicitly", error: "DL3006", exitCode: 1 },
  });

  const res = await runsCreateHandler({
    auth,
    body: {
      sessionId: "dock-2",
      path: "/workspace/Dockerfile",
      content: "FROM ubuntu\n",
      language: "dockerfile",
      labType: "docker",
    },
  });

  assert.equal(res.body.success, false);
  assert.equal(res.body.status, "FAILED");
  assert.match(res.body.output, /DL3006/);
});
