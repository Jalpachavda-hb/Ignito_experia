/**
 * Fast HTTP workspace operations when lab_server.py only implements /execute or /api/save
 * (returning 404 on /files, /file, /download, /save), and fast non-template bootstrap (cpp-lab).
 * Run with: node --test --experimental-test-module-mocks
 */
import test, { mock } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";

process.env.SESSIONS_TABLE_NAME = "";
process.env.DYNAMODB_TABLE_NAME = "";
process.env.ECS_CLUSTER = "";
process.env.DISABLE_SSM = "true";

let serverPort = 0;
let portOverride = null;
let requests = [];
let apiSaveMode = "ok"; // "ok" | "404"
let executeReply = null;

const server = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    const urlPath = req.url.split("?")[0];
    requests.push({ method: req.method, url: req.url, body });

    if (urlPath === "/files" || urlPath === "/file" || urlPath === "/download" || urlPath === "/save") {
      res.writeHead(404, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Not found" }));
      return;
    }

    if (urlPath === "/api/save") {
      if (apiSaveMode === "404") {
        res.writeHead(404).end();
        return;
      }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ success: true }));
      return;
    }

    if (urlPath === "/execute") {
      const payload = JSON.parse(body || "{}");
      const result = executeReply ? executeReply(payload) : { success: true, output: "" };
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(result));
      return;
    }

    res.writeHead(404).end();
  });
});

await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
serverPort = server.address().port;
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

const realLabTools = await import("../../lib/labTools.js");
mock.module("../../lib/labTools.js", {
  namedExports: {
    ...realLabTools,
    getContainerHost: () => "127.0.0.1",
    getContainerPort: async () => portOverride ?? serverPort,
    isDirectContainerMode: () => false,
  },
});

const realLabs = await import("../../config/labs.js");
mock.module("../../config/labs.js", {
  namedExports: { ...realLabs, getLabById: async () => null },
});

let ssmCalls = 0;
const realExec = await import("../../services/executeCommandService.js");
mock.module("../../services/executeCommandService.js", {
  namedExports: {
    ...realExec,
    executeViaSsm: async () => { ssmCalls += 1; return { success: true, output: "" }; },
  },
});

const containerClient = await import("../../services/containerClient.js");
const { bootstrap } = await import("../../services/workspaceBootstrapService.js");

const reset = () => {
  requests = [];
  apiSaveMode = "ok";
  executeReply = null;
  ssmCalls = 0;
};

const cppSession = (id = "cpp-1") => ({
  sessionId: id,
  labId: "cpp-lab",
  labType: "cpp",
  status: "running",
  taskArn: `arn:task/${id}`,
  bootstrapState: "READY",
  isBootstrapped: true,
});

test("getFilesFromContainer uses HTTP POST /execute when GET /files returns 404 (no SSM, no circuit trip)", async () => {
  reset();
  executeReply = (payload) => {
    assert.equal(payload.language, "shell");
    assert.equal(payload.labType, "linux");
    return {
      success: true,
      output: '---FILES_START---[{"name":"main.cpp","path":"/workspace/main.cpp","type":"file"}]---FILES_END---',
    };
  };

  // Run 3 times in a row (HTTP_FAIL_THRESHOLD is 2 in local mode) to prove 404 never trips circuit breaker
  for (let i = 0; i < 3; i += 1) {
    const files = await containerClient.getFilesFromContainer(cppSession());
    assert.deepEqual(files, [{ name: "main.cpp", path: "/workspace/main.cpp", type: "file" }]);
  }
  assert.equal(ssmCalls, 0);
  assert.equal(requests.filter((r) => r.url === "/execute").length, 3);
});

test("readFromContainer and readBinaryFromContainer use HTTP POST /execute when /file and /download return 404", async () => {
  reset();
  const sampleText = "#include <iostream>\nint main() { return 0; }\n";
  const b64 = Buffer.from(sampleText).toString("base64");
  executeReply = () => ({ success: true, output: `###START###\n${b64}\n###END###\n` });

  const text = await containerClient.readFromContainer(cppSession(), "/workspace/main.cpp");
  assert.equal(text, sampleText);

  const bin = await containerClient.readBinaryFromContainer(cppSession(), "/workspace/main.cpp");
  assert.equal(Buffer.isBuffer(bin), true);
  assert.equal(bin.toString("utf8"), sampleText);

  executeReply = () => ({ success: true, output: "###NOT_FOUND###\n" });
  const missing = await containerClient.readFromContainer(cppSession(), "/workspace/missing.cpp");
  assert.equal(missing, null);
  assert.equal(ssmCalls, 0);
});

test("saveToContainer tries /api/save then POST /execute when /save returns 404", async () => {
  reset();
  await containerClient.saveToContainer(cppSession(), { path: "/workspace/main.cpp", content: "int main(){}" });
  assert.deepEqual(requests.map((r) => r.url), ["/save", "/api/save"]);

  reset();
  apiSaveMode = "404";
  executeReply = (payload) => {
    assert.ok(payload.content.includes("base64 -d"));
    return { success: true, output: "SUCCESS\n" };
  };
  await containerClient.saveToContainer(cppSession(), { path: "/workspace/main.cpp", content: "int main(){}" });
  assert.deepEqual(requests.map((r) => r.url), ["/save", "/api/save", "/execute"]);
  assert.equal(ssmCalls, 0);

  reset();
  apiSaveMode = "ok";
  executeReply = () => ({ success: true, output: "SUCCESS\n" });
  await containerClient.saveToContainer(
    { sessionId: "shell-1", labId: "shell-scripting-lab", labType: "shell-scripting", publicIp: "127.0.0.1" },
    { path: "/workspace/script.sh", content: "#!/bin/bash\r\necho hi\r\n" }
  );
  const saveReq = JSON.parse(requests.find((r) => r.url === "/api/save").body || "{}");
  assert.equal(saveReq.content, "#!/bin/bash\necho hi\n");
  const mirrorReq = JSON.parse(requests.find((r) => r.url === "/execute").body || "{}");
  assert.ok(mirrorReq.content.includes("/workspace/script.sh"));
  assert.ok(mirrorReq.content.includes("/tmp/workspace/workspace/script.sh"));
});

test("deleteFromContainer uses HTTP POST /execute when DELETE /file returns 404", async () => {
  reset();
  executeReply = () => ({ success: true, output: "SUCCESS\n" });
  await containerClient.deleteFromContainer(cppSession(), "/workspace/main.cpp");
  const execReq = requests.find((r) => r.url === "/execute");
  assert.ok(execReq, "expected /execute request for delete");
  const execBody = JSON.parse(execReq.body || "{}");
  assert.ok(execBody.content.includes("/tmp/workspace/workspace/main.cpp"));
  assert.ok(execBody.content.includes("/workspace/main.cpp"));
  assert.equal(ssmCalls, 0);
});

test("renameInContainer updates both /tmp/workspace/workspace and /workspace", async () => {
  reset();
  executeReply = () => ({ success: true, output: "SUCCESS\n" });
  const res = await containerClient.renameInContainer(cppSession(), "/workspace/old.py", "/workspace/new.py");
  assert.equal(res.success, true);
  const execReq = requests.find((r) => r.url === "/execute");
  assert.ok(execReq, "expected /execute request for rename");
  const execBody = JSON.parse(execReq.body || "{}");
  assert.ok(execBody.content.includes('for ROOT in "/tmp/workspace/workspace" "/workspace"'));
  assert.ok(execBody.content.includes('CLEAN_SRC="old.py"'));
  assert.ok(execBody.content.includes('CLEAN_DEST="new.py"'));
});

test("bootstrap on non-template lab (cpp-lab) finishes READY immediately with filesIndexed=true and no SSM", async () => {
  reset();
  sessions.set("cpp-boot", {
    sessionId: "cpp-boot",
    userId: "1",
    labId: "cpp-lab",
    labType: "cpp",
    status: "running",
    taskArn: "arn:task/cpp-boot",
    bootstrapState: "NOT_STARTED",
  });
  const t0 = Date.now();
  await bootstrap(structuredClone(sessions.get("cpp-boot")), { taskPrivateIp: "127.0.0.1" });
  const elapsed = Date.now() - t0;
  assert.equal(sessions.get("cpp-boot").bootstrapState, "READY");
  assert.equal(sessions.get("cpp-boot").filesIndexed, true);
  assert.equal(ssmCalls, 0);
  assert.ok(elapsed < 1000, `expected fast bootstrap, took ${elapsed}ms`);
});

test("bootstrap on pre-baked workspace lab (react-lab) keeps filesIndexed=false so starter dir is listed", async () => {
  reset();
  sessions.set("react-boot", {
    sessionId: "react-boot",
    userId: "1",
    labId: "react-lab",
    labType: "react",
    status: "running",
    taskArn: "arn:task/react-boot",
    bootstrapState: "NOT_STARTED",
  });
  await bootstrap(structuredClone(sessions.get("react-boot")), { taskPrivateIp: "127.0.0.1" });
  assert.equal(sessions.get("react-boot").bootstrapState, "READY");
  assert.equal(sessions.get("react-boot").filesIndexed, false);
});

test("cpp-lab specialized runner ignoring shell falls back to native C++ listing and reading", async () => {
  reset();
  const sampleText = "#include <iostream>\nint main(){return 0;}\n";
  const b64 = Buffer.from(sampleText).toString("base64");
  executeReply = (payload) => {
    if (payload.language === "shell") {
      return { success: false, output: "g++: error: shell script failed" };
    }
    if (payload.language === "cpp" && payload.path.endsWith("list_files.cpp")) {
      return {
        success: true,
        output: '---FILES_START---[{"name":"main.cpp","path":"/workspace/main.cpp","type":"file"}]---FILES_END---',
      };
    }
    if (payload.language === "cpp" && payload.path.endsWith("read_file.cpp")) {
      return { success: true, output: `###START###\n${b64}\n###END###\n` };
    }
    return { success: false, output: "" };
  };

  const files = await containerClient.getFilesFromContainer(cppSession());
  assert.deepEqual(files, [{ name: "main.cpp", path: "/workspace/main.cpp", type: "file" }]);

  const text = await containerClient.readFromContainer(cppSession(), "/workspace/main.cpp");
  assert.equal(text, sampleText);
  assert.equal(ssmCalls, 0);
});

test("cpp-lab specialized runner ignoring shell falls back to native C++ save and delete", async () => {
  reset();
  apiSaveMode = "404";
  executeReply = (payload) => {
    if (payload.language === "shell") {
      return { success: false, output: "g++: error: shell script failed" };
    }
    if (payload.language === "cpp" && (payload.path.endsWith("save_file.cpp") || payload.path.endsWith("delete_file.cpp"))) {
      return { success: true, output: "SUCCESS\n" };
    }
    return { success: false, output: "" };
  };

  await containerClient.saveToContainer(cppSession(), { path: "/workspace/main.cpp", content: "int main(){return 0;}" });
  await containerClient.deleteFromContainer(cppSession(), "/workspace/main.cpp");
  const cppDeleteReq = requests
    .filter((r) => r.url === "/execute")
    .map((r) => JSON.parse(r.body || "{}"))
    .find((p) => p.language === "cpp" && p.path?.endsWith("delete_file.cpp"));
  assert.ok(cppDeleteReq, "expected native C++ delete fallback request");
  assert.ok(cppDeleteReq.content.includes("/tmp/workspace/workspace/main.cpp"));
  assert.ok(cppDeleteReq.content.includes("/workspace/main.cpp"));
  assert.equal(ssmCalls, 0);
});

test("when DISABLE_SSM=true, a transient HTTP failure does not poison subsequent HTTP saves as unreachable", async () => {
  reset();
  const prevDisable = process.env.DISABLE_SSM;
  process.env.DISABLE_SSM = "true";
  portOverride = 1;
  try {
    // Even against a non-listening port, the second call still attempts HTTP and surfaces the
    // real network error rather than silently short-circuiting to "endpoint unreachable".
    const badSession = cppSession("bad-http");
    await assert.rejects(() => containerClient.saveToContainer(badSession, { path: "/workspace/main.cpp", content: "x" }), (err) => !/direct container HTTP endpoint unreachable/.test(err.message));
    await assert.rejects(() => containerClient.saveToContainer(badSession, { path: "/workspace/main.cpp", content: "x" }), (err) => !/direct container HTTP endpoint unreachable/.test(err.message));
  } finally {
    portOverride = null;
    process.env.DISABLE_SSM = prevDisable;
  }
});
