/**
 * Workspace files: S3 starter templates, fresh-workspace listing, save ordering, stale reads,
 * bootstrap race (saves during bootstrap), readiness gates for run/build.
 * Every AWS/MySQL/ECS dependency is replaced with a module mock: no network, no database.
 * Run with: node --test --experimental-test-module-mocks
 */
import test, { mock } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import zlib from "node:zlib";

process.env.FILES_LIST_TIMEOUT_MS = "2000";
process.env.SESSIONS_TABLE_NAME = "";
process.env.DYNAMODB_TABLE_NAME = "";
process.env.ECS_CLUSTER = "";
process.env.DISABLE_SSM = "true";

// ---------- tar.gz builder (ustar + GNU long names) ----------
const tarHeader = (name, size, type = "0") => {
  const h = Buffer.alloc(512);
  h.write(name.slice(0, 100), 0);
  h.write("0000644\0", 100);
  h.write("0000000\0", 108);
  h.write("0000000\0", 116);
  h.write(size.toString(8).padStart(11, "0") + "\0", 124);
  h.write("00000000000\0", 136);
  h.write("        ", 148);
  h.write(type, 156);
  h.write("ustar\0", 257);
  h.write("00", 263);
  let sum = 0;
  for (const b of h) sum += b;
  h.write(sum.toString(8).padStart(6, "0") + "\0 ", 148);
  return h;
};
const padBlock = (buf) => Buffer.concat([buf, Buffer.alloc((512 - (buf.length % 512)) % 512)]);
const makeTarGz = (files) => {
  const parts = [];
  for (const [name, content] of Object.entries(files)) {
    const data = Buffer.from(content);
    if (name.length > 100) {
      const longName = Buffer.from(name + "\0");
      parts.push(tarHeader("././@LongLink", longName.length, "L"), padBlock(longName));
    }
    parts.push(tarHeader(name, data.length), padBlock(data));
  }
  parts.push(Buffer.alloc(1024));
  return zlib.gzipSync(Buffer.concat(parts));
};

const LONG_ANDROID_PATH =
  "app/src/main/java/com/ignito/experia/students/virtuallab/android/starter/ui/screens/home/MainActivity.java";
const TEMPLATES = {
  "lab-assets/dotnet/console-snippet/latest.tar.gz": makeTarGz({
    "./Program.cs": 'Console.WriteLine("starter");\n',
    "./dotnet-snippet.csproj": "<Project Sdk=\"Microsoft.NET.Sdk\"></Project>\n",
  }),
  "lab-assets/dotnet/mvc/latest.tar.gz": makeTarGz({
    "MyWebApp/Program.cs": "var app = WebApplication.Create();\n",
    "MyWebApp/Controllers/HomeController.cs": "public class HomeController {}\n",
    "MyWebApp/Views/Home/Index.cshtml": "<h1>Home</h1>\n",
    "MyWebApp/MyWebApp.csproj": "<Project Sdk=\"Microsoft.NET.Sdk.Web\"></Project>\n",
  }),
  "lab-assets/android/starter/latest.tar.gz": makeTarGz({
    "settings.gradle": "include ':app'\n",
    "gradlew": "#!/bin/sh\n",
    "app/build.gradle": "plugins { id 'com.android.application' }\n",
    "app/src/main/AndroidManifest.xml": "<manifest/>\n",
    [LONG_ANDROID_PATH]: "class MainActivity {}\n",
  }),
};

// ---------- S3 (fetch) ----------
const s3 = { downloads: 0, mode: "ok" };
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  const u = String(url);
  if (!u.startsWith("https://s3.test/")) return realFetch(url, init);
  s3.downloads += 1;
  await new Promise((r) => setTimeout(r, 20));
  if (s3.mode === "denied") {
    return new Response("<Error><Code>AccessDenied</Code><Message>Access Denied</Message></Error>", { status: 403 });
  }
  if (s3.mode === "network") throw new TypeError("fetch failed");
  const body = TEMPLATES[u.slice("https://s3.test/".length)];
  if (!body) return new Response("<Error><Code>NoSuchKey</Code></Error>", { status: 404 });
  return new Response(body, { status: 200 });
};

// ---------- session store ----------
const sessions = new Map();
mock.module("../../services/sessionRepository.js", {
  namedExports: {
    getSession: async (id) => {
      await new Promise((r) => setImmediate(r));
      return sessions.has(id) ? structuredClone(sessions.get(id)) : null;
    },
    updateSession: async (id, patch) => {
      await new Promise((r) => setImmediate(r));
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
const mysqlWrites = [];
const fakeWorkspaceService = {
  saveUserWorkspaceFile: async (userId, labId, rec) => { mysqlWrites.push({ userId, labId, path: rec.path, content: rec.content }); },
  deleteUserWorkspaceFile: async () => {},
  renameUserWorkspaceFile: async () => {},
  clearUserWorkspace: async () => {},
  getDefaultStarterFiles: () => [],
};
mock.module("../../services/UserWorkspaceService.js", {
  defaultExport: fakeWorkspaceService,
  namedExports: { userWorkspaceService: fakeWorkspaceService },
});

// ---------- container / ECS ----------
let fakeContainerPort = 0;
const realLabTools = await import("../../lib/labTools.js");
mock.module("../../lib/labTools.js", {
  namedExports: {
    ...realLabTools,
    getContainerHost: () => "127.0.0.1",
    getContainerPort: async () => fakeContainerPort,
    isDirectContainerMode: () => false,
  },
});
const realLabs = await import("../../config/labs.js");
mock.module("../../config/labs.js", { namedExports: { ...realLabs, getLabById: async () => null } });
let ssmCalls = 0;
const realExec = await import("../../services/executeCommandService.js");
mock.module("../../services/executeCommandService.js", {
  namedExports: { ...realExec, executeViaSsm: async () => { ssmCalls += 1; return { success: true, output: "SUCCESS VERIFY_SUCCESS" }; } },
});

const container = {
  files: new Map(), // path -> content (what the container holds)
  listCalls: 0,
  saves: [],
  failSaves: false,
  readDelayMs: 0,
};
const realContainer = await import("../../services/containerClient.js");
let listImpl = async () => [...container.files.keys()].map((p) => ({ name: p.split("/").pop(), path: p, type: "file" }));
mock.module("../../services/containerClient.js", {
  namedExports: {
    ...realContainer,
    getPresignedUrl: async (_bucket, key) => `https://s3.test/${key}`,
    getFilesFromContainer: async (s) => { container.listCalls += 1; return listImpl(s); },
    saveToContainer: async (_s, { path, content }) => {
      await new Promise((r) => setTimeout(r, 5));
      if (container.failSaves) throw new Error("container unreachable");
      container.saves.push({ path, content });
      container.files.set(path, content);
      return { success: true };
    },
    readFromContainer: async (_s, p) => {
      const snapshot = container.files.has(p) ? container.files.get(p) : null;
      if (container.readDelayMs) await new Promise((r) => setTimeout(r, container.readDelayMs));
      return snapshot;
    },
    deleteFromContainer: async (_s, p) => { container.files.delete(p); },
    renameInContainer: async () => ({ success: true }),
  },
});
mock.module("../../lib/sessionAccess.js", {
  namedExports: {
    authorizeLabSession: async (_auth, sessionId) => ({ session: sessions.has(sessionId) ? structuredClone(sessions.get(sessionId)) : null, dbSession: null }),
  },
});

const files = await import("../../handlers/files.js");
const repo = await import("../../services/fileRepository.js");
const { bootstrap } = await import("../../services/workspaceBootstrapService.js");
const { runsCreateHandler } = await import("../../handlers/runs.js");

const auth = { userId: 1 };
const ev = (sessionId, extra = {}) => ({ auth, headers: { "x-session-id": sessionId }, queryStringParameters: {}, ...extra });
const list = (id, q = {}) => files.filesListHandler(ev(id, { queryStringParameters: q }));
const content = (id, path) => files.filesContentHandler(ev(id, { queryStringParameters: { path, fresh: "1" } }));
const save = (id, path, body) => files.filesSaveHandler(ev(id, { body: { path, content: body } }));

const resetWorld = () => {
  container.files = new Map();
  container.listCalls = 0;
  container.saves = [];
  container.failSaves = false;
  container.readDelayMs = 0;
  s3.downloads = 0;
  s3.mode = "ok";
  ssmCalls = 0;
  mysqlWrites.length = 0;
  repo.clearStarterCache?.();
  listImpl = async () => [...container.files.keys()].map((p) => ({ name: p.split("/").pop(), path: p, type: "file" }));
};
const session = (id, extra = {}) =>
  sessions.set(id, { sessionId: id, userId: "1", labId: "python-lab", labType: "python", status: "running", taskArn: `arn:task/${id}`, bootstrapState: "READY", isBootstrapped: true, ...extra });
const bootstrapping = (id, extra = {}) => session(id, { bootstrapState: "BOOTSTRAPPING", isBootstrapped: false, ...extra });
const paths = (res) => res.body.files.map((f) => f.path).sort();

// =============================== Scenario A/D: fresh lab with starter files ===============================

test("fresh .NET Console lab: starter files come from S3 while bootstrapping, container untouched", async () => {
  resetWorld();
  bootstrapping("c1", { labId: "dotnet-lab", labType: "dotnet", dotnetSubtype: "console" });
  const res = await list("c1");
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.ready, false);
  assert.equal(res.body.bootstrapState, "BOOTSTRAPPING");
  assert.deepEqual(paths(res), ["/workspace/Program.cs"], ".csproj is hidden by the .NET filter, Program.cs shown");
  assert.equal(container.listCalls, 0, "no container listing during bootstrap");

  const file = await content("c1", "/workspace/Program.cs");
  assert.equal(file.statusCode, 200);
  assert.equal(file.body.content, 'Console.WriteLine("starter");\n');
});

test("fresh .NET MVC lab: nested Controllers/Views from S3 are preserved", async () => {
  resetWorld();
  bootstrapping("m1", { labId: "dotnet-lab", labType: "dotnet", dotnetSubtype: "mvc" });
  const res = await list("m1");
  assert.equal(res.statusCode, 200);
  assert.deepEqual(paths(res), [
    "/workspace/MyWebApp/Controllers/HomeController.cs",
    "/workspace/MyWebApp/Program.cs",
    "/workspace/MyWebApp/Views/Home/Index.cshtml",
  ]);
});

test("fresh Android lab: Gradle, manifest and a >100-char package path (GNU long name) load from S3", async () => {
  resetWorld();
  bootstrapping("a1", { labId: "mobile-app-lab", labType: "android" });
  const res = await list("a1");
  assert.equal(res.statusCode, 200);
  const p = paths(res);
  for (const expected of ["/workspace/settings.gradle", "/workspace/app/build.gradle", "/workspace/app/src/main/AndroidManifest.xml", `/workspace/${LONG_ANDROID_PATH}`]) {
    assert.ok(p.includes(expected), `missing ${expected}`);
  }
});

test("starter template is downloaded once for concurrent requests and reused (immutable cache)", async () => {
  resetWorld();
  bootstrapping("d1", { labId: "dotnet-lab", labType: "dotnet", dotnetSubtype: "console" });
  bootstrapping("d2", { labId: "dotnet-lab", labType: "dotnet", dotnetSubtype: "console" });
  await Promise.all([list("d1"), list("d2"), content("d1", "/workspace/Program.cs"), list("d1")]);
  assert.equal(s3.downloads, 1);
  await list("d2");
  assert.equal(s3.downloads, 1, "second call served from cache");
});

// =============================== Scenario B/C: fresh lab without starter files ===============================

test("fresh READY Python workspace: 200 [] and the empty result is cached (no container call per GET)", async () => {
  resetWorld();
  session("p1");
  const first = await list("p1");
  assert.equal(first.statusCode, 200);
  assert.deepEqual(first.body.files, []);
  assert.equal(first.body.ready, true);
  const second = await list("p1");
  assert.equal(second.statusCode, 200);
  assert.equal(container.listCalls, 1, "empty workspace was re-listed from the container on every GET before the fix");
});

test("explicit refresh re-lists the container (files created in the terminal appear)", async () => {
  resetWorld();
  session("p2");
  await list("p2");
  container.files.set("/workspace/made_in_terminal.py", "print(1)");
  assert.deepEqual(paths(await list("p2")), []);
  assert.deepEqual(paths(await list("p2", { refresh: "1" })), ["/workspace/made_in_terminal.py"]);
});

test("Python lab while bootstrapping: 200 [] immediately, not 503", async () => {
  resetWorld();
  bootstrapping("p3");
  const res = await list("p3");
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body.files, []);
  assert.equal(res.body.ready, false);
});

// =============================== Scenario E: real S3 failure ===============================

test("S3 AccessDenied is a 502 STARTER_FILES_UNAVAILABLE, never an empty workspace", async () => {
  resetWorld();
  s3.mode = "denied";
  bootstrapping("e1", { labId: "dotnet-lab", labType: "dotnet", dotnetSubtype: "console" });
  const res = await list("e1");
  assert.equal(res.statusCode, 502);
  assert.equal(res.body.code, "STARTER_FILES_UNAVAILABLE");
  assert.match(res.body.message, /AccessDenied/);
  assert.equal(res.body.retryable, true);
});

test("S3 network failure / timeout is reported as a failure too", async () => {
  resetWorld();
  s3.mode = "network";
  bootstrapping("e2", { labId: "mobile-app-lab", labType: "android" });
  const res = await list("e2");
  assert.equal(res.statusCode, 502);
});

test("missing template object (404) means 'no starter files': 200 []", async () => {
  resetWorld();
  bootstrapping("e3", { labId: "data-science-lab", labType: "datascience" });
  const res = await list("e3");
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body.files, []);
});

test("data-science-lab READY workspace skips container listing/saving and works offline from port 8080", async () => {
  resetWorld();
  session("ds1", { labId: "data-science-lab", labType: "datascience", runtimeType: "ide", files: null });
  container.listCalls = 0;
  container.failSave = true;
  const listed = await list("ds1", true);
  assert.equal(listed.statusCode, 200);
  assert.deepEqual(listed.body.files, []);
  assert.equal(container.listCalls, 0);

  const saved = await save("ds1", "/workspace/main.py", "import pandas as pd\nprint(1)\n");
  assert.equal(saved.statusCode, 200);
  assert.deepEqual(paths(await list("ds1", true)), ["/workspace/main.py"]);
  assert.equal((await content("ds1", "/workspace/main.py")).body.content, "import pandas as pd\nprint(1)\n");
});

// =============================== READY .NET workspace keeps the real tree ===============================

test(".NET READY workspace lists the container tree; S3 starters no longer replace it", async () => {
  resetWorld();
  session("c2", { labId: "dotnet-lab", labType: "dotnet", dotnetSubtype: "console", files: null });
  container.files.set("/workspace/Program.cs", "// student version");
  container.files.set("/workspace/Helper.cs", "class Helper {}");
  const res = await list("c2");
  assert.deepEqual(paths(res), ["/workspace/Helper.cs", "/workspace/Program.cs"]);
  assert.equal(s3.downloads, 0);
  const file = await content("c2", "/workspace/Program.cs");
  assert.equal(file.body.content, "// student version");
});

// =============================== Saves ===============================

test("save -> refresh -> reopen returns exactly the saved content (session store + container + MySQL)", async () => {
  resetWorld();
  session("s1");
  await list("s1");
  const code = 'print("persist")\n';
  const res = await save("s1", "/workspace/main.py", code);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.rev, 1);
  assert.equal(container.files.get("/workspace/main.py"), code);
  assert.deepEqual(paths(await list("s1")), ["/workspace/main.py"]);
  assert.equal((await content("s1", "/workspace/main.py")).body.content, code);
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(mysqlWrites.at(-1).content, code);
});

test("concurrent saves of two different files do not drop each other (lost update)", async () => {
  resetWorld();
  session("s2");
  await list("s2");
  await Promise.all([save("s2", "/workspace/a.py", "A"), save("s2", "/workspace/b.py", "B")]);
  assert.deepEqual(paths(await list("s2")), ["/workspace/a.py", "/workspace/b.py"]);
});

test("rapid saves of one file: the last one wins everywhere, MySQL writes stay ordered", async () => {
  resetWorld();
  session("s3");
  await list("s3");
  await Promise.all(["v1", "v2", "v3", "v4"].map((v) => save("s3", "/workspace/m.py", v)));
  assert.equal(container.files.get("/workspace/m.py"), "v4");
  assert.equal((await content("s3", "/workspace/m.py")).body.content, "v4");
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(mysqlWrites.filter((w) => w.path === "/workspace/m.py").map((w) => w.content), ["v1", "v2", "v3", "v4"]);
});

test("a slow container read cannot overwrite a newer save (stale GET protection)", async () => {
  resetWorld();
  session("s4");
  container.files.set("/workspace/x.py", "OLD");
  await list("s4");
  container.readDelayMs = 60;
  const pendingRead = content("s4", "/workspace/x.py"); // reads OLD, slowly
  await new Promise((r) => setTimeout(r, 10));
  await save("s4", "/workspace/x.py", "NEW");
  const readRes = await pendingRead;
  assert.equal(readRes.body.content, "NEW", "the late read returns the newer saved content");
  container.readDelayMs = 0;
  assert.equal(sessions.get("s4").files.find((f) => f.path === "/workspace/x.py").content, "NEW");
});

test("container write failure: 502 SAVE_SYNC_FAILED, content kept and served (not the older container copy)", async () => {
  resetWorld();
  session("s5");
  container.files.set("/workspace/y.py", "CONTAINER_OLD");
  await list("s5");
  container.failSaves = true;
  await assert.rejects(() => save("s5", "/workspace/y.py", "STUDENT_NEW"), (err) => err.statusCode === 502 && err.extra.code === "SAVE_SYNC_FAILED");
  const res = await content("s5", "/workspace/y.py");
  assert.equal(res.body.content, "STUDENT_NEW");
});

test("save rejects undefined content and empty Android resource XML", async () => {
  resetWorld();
  session("s6", { labId: "mobile-app-lab", labType: "android" });
  await assert.rejects(() => files.filesSaveHandler(ev("s6", { body: { path: "/workspace/a.py" } })), /content is required/);
  await assert.rejects(() => save("s6", "/workspace/app/src/main/res/layout/main.xml", "  "), /empty Android resource XML/);
});

test("path traversal is rejected on save and read", async () => {
  resetWorld();
  session("s7");
  await assert.rejects(() => save("s7", "/workspace/../../etc/passwd", "x"));
  await assert.rejects(() => content("s7", "../secret"));
});

// =============================== Bootstrap race ===============================

test("bootstrap: a save made while the starter archive is extracted is replayed afterwards, not lost", async () => {
  resetWorld();
  let releaseBootstrap;
  const bootstrapStarted = new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      if (req.url === "/bootstrap") {
        resolve();
        releaseBootstrap = () => {
          // The extraction writes the starter version over the workspace.
          container.files.set("/workspace/Program.cs", 'Console.WriteLine("starter");\n');
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ success: true, bootstrapped: true, verified: true }));
          server.close();
        };
      }
    });
    server.listen(0, "127.0.0.1", () => { fakeContainerPort = server.address().port; });
  });
  await new Promise((r) => setTimeout(r, 20));
  sessions.set("b1", {
    sessionId: "b1", userId: "1", labId: "dotnet-lab", labType: "dotnet", dotnetSubtype: "console",
    status: "running", taskArn: "arn:task/b1", bootstrapState: "NOT_STARTED",
  });

  const run = bootstrap(structuredClone(sessions.get("b1")), { taskPrivateIp: "127.0.0.1" });
  await bootstrapStarted;
  assert.equal(sessions.get("b1").bootstrapState, "BOOTSTRAPPING");

  const studentCode = 'Console.WriteLine("Console S3 Working");\n';
  const saveRes = await save("b1", "/workspace/Program.cs", studentCode);
  assert.equal(saveRes.statusCode, 200);
  assert.equal(container.saves.length, 0, "no container write while bootstrapping");
  assert.equal((await content("b1", "/workspace/Program.cs")).body.content, studentCode, "editor reopen during bootstrap shows the saved code");

  releaseBootstrap();
  await run;
  const after = sessions.get("b1");
  assert.equal(after.bootstrapState, "READY");
  assert.equal(container.files.get("/workspace/Program.cs"), studentCode, "saved code replayed over the starter file");
  assert.equal(after.files.find((f) => f.path === "/workspace/Program.cs").syncPending, false);
  assert.equal((await content("b1", "/workspace/Program.cs")).body.content, studentCode);
  assert.equal(ssmCalls, 0);
});

test("container listing that is empty on a bootstrapped session does NOT re-extract the starter archive", async () => {
  resetWorld();
  const server = http.createServer((req, res) => {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end("[]");
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  fakeContainerPort = server.address().port;
  const s = { sessionId: "r1", labId: "dotnet-lab", labType: "dotnet", dotnetSubtype: "console", status: "running", taskArn: "arn:task/r1", bootstrapState: "READY", isBootstrapped: true };
  const result = await realContainer.getFilesFromContainer(s);
  server.close();
  assert.deepEqual(result, []);
  assert.equal(ssmCalls, 0);
});

// =============================== Run / build gates ===============================

test("Run is refused with 409 WORKSPACE_INITIALIZING while the bootstrap runs (ECS RUNNING != ready)", async () => {
  resetWorld();
  bootstrapping("g1", { labId: "dotnet-lab", labType: "dotnet" });
  await assert.rejects(
    () => runsCreateHandler({ auth: { userId: "1" }, body: { sessionId: "g1", path: "/workspace/Program.cs", content: "x", language: "csharp" } }),
    (err) => err.statusCode === 409 && err.extra.code === "WORKSPACE_INITIALIZING",
  );
});

test("Run saves the code it runs: Program.cs reopens with the executed version", async () => {
  resetWorld();
  session("g2", { labId: "dotnet-lab", labType: "dotnet", dotnetSubtype: "console" });
  container.failSaves = true; // the run must stop and say so, not run stale code
  const res = await runsCreateHandler({ auth: { userId: "1" }, body: { sessionId: "g2", path: "/workspace/Program.cs", content: "class P{static void Main(){}}", language: "csharp", labType: "dotnet" } });
  assert.equal(res.body.success, false);
  assert.match(res.body.error, /could not be synced/);
  assert.equal(sessions.get("g2").files.find((f) => f.path === "/workspace/Program.cs").content, "class P{static void Main(){}}");
});
