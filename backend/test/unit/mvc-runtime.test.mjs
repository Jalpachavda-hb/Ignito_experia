/**
 * ASP.NET Core MVC lab runtime: Build / Run / Stop / status state machine, the container scripts
 * and their output parsers. The lab container is simulated by a fake `exec` that answers each
 * script the way the real script prints its facts (@@MVC key=value). No AWS, ECS, SSM, MySQL.
 * Run with: node --test --experimental-test-module-mocks
 */
import test from "node:test";
import assert from "node:assert/strict";
import {
  buildScript,
  runScript,
  stopScript,
  statusScript,
  parseScriptOutput,
  parseBuildDiagnostics,
} from "../../services/mvc/mvcScripts.js";
import { createMvcRuntime, resolveConfiguredAppPort, APP_STATUS, BUILD_STATUS } from "../../services/mvc/MvcRuntimeService.js";

// ------------------------------------------------------------------ fake container output

const ROOT = "/tmp/workspace/workspace";
const discovery = `@@MVC root=${ROOT}\n@@MVC project=MyWebApp/MyWebApp.csproj\n`;
const BUILD_OK = `${discovery}@@MVC-BUILD-BEGIN
  Determining projects to restore...
  All projects are up-to-date for restore.
  MyWebApp -> ${ROOT}/MyWebApp/bin/Debug/net8.0/MyWebApp.dll

Build succeeded.
    0 Warning(s)
    0 Error(s)
@@MVC-BUILD-END
@@MVC build_exit=0
`;
const BUILD_COMPILE_ERR = `${discovery}@@MVC-BUILD-BEGIN
${ROOT}/MyWebApp/Controllers/HomeController.cs(12,10): error CS1002: ; expected [${ROOT}/MyWebApp/MyWebApp.csproj]
${ROOT}/MyWebApp/Models/ErrorViewModel.cs(5,16): warning CS8618: Non-nullable property 'RequestId' must contain a non-null value. [${ROOT}/MyWebApp/MyWebApp.csproj]

Build FAILED.

${ROOT}/MyWebApp/Models/ErrorViewModel.cs(5,16): warning CS8618: Non-nullable property 'RequestId' must contain a non-null value. [${ROOT}/MyWebApp/MyWebApp.csproj]
${ROOT}/MyWebApp/Controllers/HomeController.cs(12,10): error CS1002: ; expected [${ROOT}/MyWebApp/MyWebApp.csproj]
    1 Warning(s)
    1 Error(s)
@@MVC-BUILD-END
@@MVC build_exit=1
`;
const BUILD_RESTORE_ERR = `${discovery}@@MVC-BUILD-BEGIN
  Determining projects to restore...
${ROOT}/MyWebApp/MyWebApp.csproj : error NU1101: Unable to find package Foo.Bar. No packages exist with this id in source(s): nuget.org
  Failed to restore ${ROOT}/MyWebApp/MyWebApp.csproj (in 1.2 sec).
@@MVC-BUILD-END
@@MVC build_exit=1
`;
const BUILD_REUSED = `${discovery}@@MVC build_reused=1\n@@MVC build_exit=0\n`;
const APP_LOG = "info: Microsoft.Hosting.Lifetime[14]\n      Now listening on: http://0.0.0.0:5000\ninfo: Microsoft.Hosting.Lifetime[0]\n      Application started.";
const RUN_OK = `@@MVC root=${ROOT}\n@@MVC project=MyWebApp/MyWebApp.csproj\n@@MVC fingerprint=abc\n@@MVC build_reused=1\n@@MVC pid=4242\n@@MVC http_status=200\n@@MVC app_state=running\n@@MVC-LOG-BEGIN\n${APP_LOG}\n@@MVC-LOG-END\n`;
const RUN_ALREADY = `@@MVC root=${ROOT}\n@@MVC project=MyWebApp/MyWebApp.csproj\n@@MVC fingerprint=abc\n@@MVC app_state=already_running\n@@MVC pid=4242\n@@MVC http_status=200\n@@MVC-LOG-BEGIN\n${APP_LOG}\n@@MVC-LOG-END\n`;
const RUN_CRASH = `@@MVC root=${ROOT}\n@@MVC project=MyWebApp/MyWebApp.csproj\n@@MVC build_reused=1\n@@MVC pid=4242\n@@MVC exit_code=134\n@@MVC app_state=crashed\n@@MVC-LOG-BEGIN\nUnhandled exception. System.InvalidOperationException: No service for type 'IFoo' has been registered.\n@@MVC-LOG-END\n`;
const RUN_BIND_CRASH = `@@MVC root=${ROOT}\n@@MVC project=MyWebApp/MyWebApp.csproj\n@@MVC pid=4242\n@@MVC exit_code=1\n@@MVC app_state=crashed\n@@MVC-LOG-BEGIN\ncrit: Microsoft.AspNetCore.Server.Kestrel[0]\n      Unable to start Kestrel.\n      System.IO.IOException: Failed to bind to address http://0.0.0.0:5000: address already in use.\n@@MVC-LOG-END\n`;
const RUN_PORT_IN_USE = `@@MVC root=${ROOT}\n@@MVC project=MyWebApp/MyWebApp.csproj\n@@MVC fingerprint=abc\n@@MVC error=PORT_IN_USE\nLISTEN 0 512 0.0.0.0:5000 users:(("python3",pid=77))\n`;
const RUN_TIMEOUT = `@@MVC root=${ROOT}\n@@MVC project=MyWebApp/MyWebApp.csproj\n@@MVC pid=4242\n@@MVC app_state=timeout\n@@MVC-LOG-BEGIN\ninfo: still starting\n@@MVC-LOG-END\n`;

const result = (output, exitCode = 0) => ({ success: exitCode === 0, output, exitCode, error: exitCode === 0 ? null : output });

/** Fake lab: answers per script kind, records every call. */
const makeLab = (answers = {}) => {
  const calls = [];
  const lab = {
    calls,
    answers: { build: result(BUILD_OK), run: result(RUN_OK), stop: result("@@MVC was_running=1\n@@MVC app_state=stopped\n"), status: result(`@@MVC pid=4242\n@@MVC http_status=200\n@@MVC app_state=running\n@@MVC-LOG-BEGIN\n${APP_LOG}\n@@MVC-LOG-END\n`), ...answers },
    gate: null, // a promise the next exec waits for (to hold an operation open)
    exec: async (session, script, { kind }) => {
      calls.push({ kind, script, at: calls.length });
      if (lab.gate) await lab.gate;
      const a = lab.answers[kind];
      return typeof a === "function" ? a(script, calls) : a;
    },
  };
  return lab;
};

const makeRuntime = (lab, overrides = {}) => {
  const order = [];
  const persisted = [];
  const deps = {
    exec: (...args) => { order.push(`exec:${args[2].kind}`); return lab.exec(...args); },
    writeProbe: async (session, rel, content) => { order.push(`probe:${rel}`); },
    syncPending: async () => { order.push("sync"); return { pending: [] }; },
    resolvePort: async () => 5000,
    probeReachable: async () => ({ ok: true, status: 200 }),
    persist: async (id, patch) => { persisted.push(patch); },
    startTimeoutMs: 90000,
    ...overrides,
  };
  return { rt: createMvcRuntime(deps), order, persisted, deps };
};

const SESSION = { sessionId: "mvc-1", userId: "7", taskArn: "arn:task/1", status: "running" };

// ------------------------------------------------------------------ scripts

test("build script compiles the discovered project and never starts the application", () => {
  const s = buildScript({ probe: "n1" });
  assert.match(s, /dotnet build "\$PROJ_FILE" --nologo/);
  assert.doesNotMatch(s, /dotnet run/);
  assert.doesNotMatch(s, /MyWebApp/, "the project name is discovered, not hard-coded");
  assert.match(s, /-name '\*\.csproj'/);
  assert.match(s, /Microsoft\.NET\.Sdk\.Web/, "several projects: the single web project is chosen");
  assert.match(s, /emit error NO_PROJECT/);
  assert.match(s, /emit error MULTIPLE_PROJECTS/);
});

test("run script binds Kestrel to 0.0.0.0:<configured port>, ignores launchSettings, waits for HTTP", () => {
  const s = runScript({ port: 5000, root: ROOT });
  assert.match(s, /ASPNETCORE_URLS="http:\/\/0\.0\.0\.0:\$PORT"/);
  assert.match(s, /^PORT=5000$/m);
  assert.match(s, /--no-launch-profile/);
  assert.match(s, /--no-build/);
  assert.match(s, /setsid sh -c 'dotnet run/);
  assert.match(s, /http_status "http:\/\/127\.0\.0\.1:\$CHECK_PORT\/"/, "readiness is an HTTP request, not a process check");
  assert.match(s, /CHECK_PORT=\$\(listen_port\)/, "uses the port the app reports listening on");
  assert.match(s, /\[ -n "\$CHECK_PORT" \] \|\| CHECK_PORT=\$PORT/);
  assert.match(s, /emit error PORT_IN_USE/);
  // Only its own process group is stopped: a console run / build server is never killed.
  assert.doesNotMatch(s, /pkill -f|killall|pgrep -f "dotnet"/);
  assert.throws(() => runScript({ port: "abc" }), /Invalid application port/);
  assert.throws(() => runScript({ port: 70000 }), /Invalid application port/);
});

test("run script restarts on demand and when sources change; already-running needs the same fingerprint and port", () => {
  assert.match(runScript({ port: 5000, restart: true }), /\[ "1" = "0" \]/);
  const s = runScript({ port: 5000 });
  assert.match(s, /\[ "0" = "0" \] && \[ "\$\(cat "\$STATE\/app\.fingerprint" 2>\/dev\/null\)" = "\$FP" \] && \[ "\$\(cat "\$STATE\/app\.cfgport"/);
});

test("stop and status scripts touch only the recorded process group", () => {
  assert.match(stopScript(), /kill -TERM -"\$P"/);
  assert.doesNotMatch(stopScript(), /pkill -f|killall/);
  // Probes the port the app really listens on (recorded by the run script), else the given one.
  assert.match(statusScript({ port: 5000 }), /LP=\$\(cat "\$STATE\/app\.port"/);
  assert.match(statusScript({ port: 5000 }), /\) LP=5000 ;;/);
  assert.match(statusScript({ port: 5000 }), /http:\/\/127\.0\.0\.1:\$LP\//);
});

test("script output parser separates facts, build output and application logs", () => {
  const p = parseScriptOutput(`noise\n${BUILD_COMPILE_ERR}@@MVC candidate=a/A.csproj\n@@MVC-LOG-BEGIN\nline1\nline2\n@@MVC-LOG-END\n`);
  assert.equal(p.facts.root, ROOT);
  assert.equal(p.facts.project, "MyWebApp/MyWebApp.csproj");
  assert.equal(p.facts.build_exit, "1");
  assert.match(p.buildOutput, /error CS1002/);
  assert.doesNotMatch(p.buildOutput, /@@MVC/);
  assert.equal(p.logs, "line1\nline2");
  assert.deepEqual(p.candidates, ["a/A.csproj"]);
  assert.equal(p.other, "noise");
});

test("build diagnostics: errors/warnings with file and line, de-duplicated; restore failures flagged", () => {
  const d = parseBuildDiagnostics(parseScriptOutput(BUILD_COMPILE_ERR).buildOutput, ROOT);
  assert.equal(d.errors.length, 1, "MSBuild's summary repeats each diagnostic");
  assert.equal(d.warnings.length, 1);
  assert.deepEqual(d.errors[0], { severity: "error", code: "CS1002", message: "; expected", file: "MyWebApp/Controllers/HomeController.cs", line: 12, column: 10 });
  assert.equal(d.restoreFailed, false);
  const r = parseBuildDiagnostics(parseScriptOutput(BUILD_RESTORE_ERR).buildOutput, ROOT);
  assert.equal(r.restoreFailed, true);
  assert.equal(r.errors[0].code, "NU1101");
});

test("application port: lab appPort, then DOTNET_MVC_APP_PORT, then the internal default (no configuration needed)", () => {
  assert.equal(resolveConfiguredAppPort({ labAppPort: null, envPort: null, containerApiPort: 8080 }), 5000);
  assert.equal(resolveConfiguredAppPort({ labAppPort: null, envPort: null, containerApiPort: 5000 }), 5001, "never the agent port");
  assert.equal(resolveConfiguredAppPort({ labAppPort: 5050, envPort: 5000, containerApiPort: 8080 }), 5050);
  assert.equal(resolveConfiguredAppPort({ labAppPort: null, envPort: 5000, containerApiPort: 8080 }), 5000);
  assert.throws(() => resolveConfiguredAppPort({ labAppPort: 8080, envPort: null, containerApiPort: 8080 }), (e) => e.extra.code === "MVC_PORT_CONFLICT");
  assert.throws(() => resolveConfiguredAppPort({ labAppPort: 8888, envPort: null, containerApiPort: 8080 }), (e) => e.extra.code === "MVC_PORT_CONFLICT");
  assert.throws(() => resolveConfiguredAppPort({ labAppPort: 80, envPort: null, containerApiPort: 8080 }), (e) => e.extra.code === "MVC_PORT_INVALID");
});

// ------------------------------------------------------------------ Build

test("Build: syncs saved files into the container BEFORE building, then reports real success (app not started)", async () => {
  const lab = makeLab();
  const { rt, order } = makeRuntime(lab);
  const op = rt.build(SESSION);
  const v = await op.promise;
  assert.deepEqual(order, ["sync", "probe:.vlab-mvc-root", "exec:build"]);
  assert.equal(v.build.status, BUILD_STATUS.SUCCEEDED);
  assert.equal(v.build.exitCode, 0);
  assert.equal(v.build.errorCount, 0);
  assert.equal(v.project, "MyWebApp/MyWebApp.csproj");
  assert.match(v.build.output, /Build succeeded/);
  assert.equal(v.app.status, APP_STATUS.NOT_STARTED, "a successful build does not mean running");
  assert.equal(v.previewAvailable, false);
  assert.equal(lab.calls.filter((c) => c.kind === "run").length, 0);
  // The probe nonce written through the save path is handed to the script.
  assert.match(lab.calls[0].script, /^PROBE='[0-9a-f]{24}'$/m);
  // Second build: the workspace root is known, no probe write.
  await rt.build(SESSION).promise;
  assert.deepEqual(order.slice(3), ["sync", "exec:build"]);
  assert.match(lab.calls[1].script, new RegExp(`^ROOT='${ROOT}'$`, "m"));
});

test("Build: compilation errors are reported as Build Failed with the compiler diagnostics", async () => {
  const { rt } = makeRuntime(makeLab({ build: result(BUILD_COMPILE_ERR, 1) }));
  const v = await rt.build(SESSION).promise;
  assert.equal(v.build.status, BUILD_STATUS.FAILED);
  assert.equal(v.build.errorCode, "COMPILATION_FAILED");
  assert.equal(v.build.errorCount, 1);
  assert.equal(v.build.warningCount, 1);
  assert.equal(v.build.errors[0].file, "MyWebApp/Controllers/HomeController.cs");
  assert.match(v.build.message, /1 error/);
});

test("Build: package restore failure is reported as such", async () => {
  const { rt } = makeRuntime(makeLab({ build: result(BUILD_RESTORE_ERR, 1) }));
  const v = await rt.build(SESSION).promise;
  assert.equal(v.build.status, BUILD_STATUS.FAILED);
  assert.equal(v.build.errorCode, "RESTORE_FAILED");
});

test("Build: exit code 0 with an error line is still a failure (never 'Build Successful' on errors)", async () => {
  const out = BUILD_OK.replace("Build succeeded.", `${ROOT}/MyWebApp/Program.cs(1,1): error CS0246: The type or namespace name 'Foo' could not be found`);
  const { rt } = makeRuntime(makeLab({ build: result(out, 0) }));
  const v = await rt.build(SESSION).promise;
  assert.equal(v.build.status, BUILD_STATUS.FAILED);
});

test("Build: missing .csproj and ambiguous projects give clear errors", async () => {
  const { rt } = makeRuntime(makeLab({ build: result(`@@MVC root=${ROOT}\n@@MVC error=NO_PROJECT\n`, 3) }));
  let v = await rt.build(SESSION).promise;
  assert.equal(v.build.status, BUILD_STATUS.FAILED);
  assert.equal(v.build.errorCode, "NO_PROJECT");
  assert.match(v.build.message, /No \.csproj/);

  const { rt: rt2 } = makeRuntime(makeLab({ build: result(`@@MVC root=${ROOT}\n@@MVC error=MULTIPLE_PROJECTS\n@@MVC candidate=A/A.csproj\n@@MVC candidate=B/B.csproj\n`, 3) }));
  v = await rt2.build(SESSION).promise;
  assert.equal(v.build.errorCode, "MULTIPLE_PROJECTS");
  assert.deepEqual(v.build.candidates, ["A/A.csproj", "B/B.csproj"]);
  assert.match(v.build.message, /A\/A\.csproj, B\/B\.csproj/);
});

test("Build: files that could not be synced into the container block the build (no stale code is built)", async () => {
  const lab = makeLab();
  const { rt } = makeRuntime(lab, { syncPending: async () => ({ pending: ["/workspace/MyWebApp/Views/Home/Index.cshtml"] }) });
  const v = await rt.build(SESSION).promise;
  assert.equal(v.build.status, BUILD_STATUS.FAILED);
  assert.equal(v.build.errorCode, "WORKSPACE_SYNC_FAILED");
  assert.match(v.build.message, /Index\.cshtml/);
  assert.equal(lab.calls.length, 0);
});

test("Build: a second click while building is refused (409), only one dotnet build runs", async () => {
  const lab = makeLab();
  let release;
  lab.gate = new Promise((r) => { release = r; });
  const { rt } = makeRuntime(lab);
  const op = rt.build(SESSION);
  assert.throws(() => rt.build(SESSION), (e) => e.statusCode === 409 && e.extra.code === "MVC_OPERATION_IN_PROGRESS");
  assert.throws(() => rt.run(SESSION), (e) => e.statusCode === 409 && e.extra.operation === "build");
  await new Promise((r) => setImmediate(r));
  assert.equal(rt.view("mvc-1").operation.kind, "build");
  assert.equal(rt.view("mvc-1").operation.phase, "building");
  release();
  lab.gate = null;
  await op.promise;
  assert.equal(lab.calls.filter((c) => c.kind === "build").length, 1);
  assert.equal(rt.view("mvc-1").operation, null);
  await rt.build(SESSION).promise; // allowed again after completion
  assert.equal(lab.calls.filter((c) => c.kind === "build").length, 2);
});

test("Build: an unreachable container is reported, not a success", async () => {
  const { rt } = makeRuntime(makeLab({ build: { success: false, output: "", exitCode: null, error: "Container unreachable" } }));
  const v = await rt.build(SESSION).promise;
  assert.equal(v.build.status, BUILD_STATUS.FAILED);
  assert.equal(v.build.errorCode, "CONTAINER_UNAVAILABLE");
  assert.match(v.build.message, /Container unreachable/);
});

// ------------------------------------------------------------------ Run

test("Run: sync -> build -> start -> HTTP readiness -> reachability; Running only at the end", async () => {
  const lab = makeLab();
  const phases = [];
  let rtRef;
  const { rt, order } = makeRuntime(lab, {
    probeReachable: async () => { phases.push(rtRef.view("mvc-1").app.status); return { ok: true, status: 200 }; },
  });
  rtRef = rt;
  const v = await rt.run(SESSION).promise;
  assert.deepEqual(order, ["sync", "probe:.vlab-mvc-root", "exec:build", "exec:run"]);
  assert.deepEqual(phases, [APP_STATUS.STARTING], "not reported Running before the reachability check");
  assert.equal(v.app.status, APP_STATUS.RUNNING);
  assert.equal(v.app.httpStatus, 200);
  assert.match(v.app.logs, /Now listening on: http:\/\/0\.0\.0\.0:5000/);
  assert.equal(v.previewAvailable, true);
  assert.equal(v.build.status, BUILD_STATUS.SUCCEEDED);
  assert.match(lab.calls[0].script, /\[ "1" = "1" \]/, "Run builds only when sources changed (ifStale)");
  assert.match(lab.calls[1].script, /^PORT=5000$/m);
  assert.deepEqual(rt.previewTarget(SESSION), { port: 5000, transport: "direct" });
  assert.doesNotMatch(JSON.stringify(v), /"port"|5000"|127\.0\.0\.1/, "no internal port or address in the client view");
});

test("Run: a failed build never starts the application", async () => {
  const lab = makeLab({ build: result(BUILD_COMPILE_ERR, 1) });
  const { rt } = makeRuntime(lab);
  const v = await rt.run(SESSION).promise;
  assert.equal(v.app.status, APP_STATUS.FAILED);
  assert.equal(v.app.errorCode, "COMPILATION_FAILED");
  assert.match(v.app.message, /not started/);
  assert.equal(lab.calls.filter((c) => c.kind === "run").length, 0);
  assert.equal(v.previewAvailable, false);
});

test("Run: clicking Run again with unchanged code keeps the running instance (no duplicate process)", async () => {
  const lab = makeLab();
  const { rt } = makeRuntime(lab);
  const first = await rt.run(SESSION).promise;
  lab.answers.build = result(BUILD_REUSED);
  lab.answers.run = result(RUN_ALREADY);
  const second = await rt.run(SESSION).promise;
  assert.equal(second.app.status, APP_STATUS.RUNNING);
  assert.equal(second.app.alreadyRunning, true);
  assert.equal(second.app.startedAt, first.app.startedAt, "same instance");
  assert.match(second.app.message, /already running/);
  assert.match(lab.calls.at(-1).script, /\[ "0" = "0" \]/, "no forced restart");
});

test("Run: restart=true is passed to the container (the old instance is stopped first)", async () => {
  const lab = makeLab();
  const { rt } = makeRuntime(lab);
  await rt.run(SESSION, { restart: true }).promise;
  assert.match(lab.calls.at(-1).script, /\[ "1" = "0" \]/);
});

test("Run: duplicate Run is refused while starting; one start only", async () => {
  const lab = makeLab();
  let release;
  lab.gate = new Promise((r) => { release = r; });
  const { rt } = makeRuntime(lab);
  const op = rt.run(SESSION);
  assert.throws(() => rt.run(SESSION), (e) => e.extra.code === "MVC_OPERATION_IN_PROGRESS");
  release();
  lab.gate = null;
  await op.promise;
  assert.equal(lab.calls.filter((c) => c.kind === "run").length, 1);
});

test("Run: crash during startup -> Application Failed with exit code and the exception in the logs", async () => {
  const { rt } = makeRuntime(makeLab({ run: result(RUN_CRASH, 5) }));
  const v = await rt.run(SESSION).promise;
  assert.equal(v.app.status, APP_STATUS.FAILED);
  assert.equal(v.app.errorCode, "APP_START_CRASHED");
  assert.equal(v.app.exitCode, 134);
  assert.match(v.app.logs, /No service for type 'IFoo'/);
  assert.equal(v.previewAvailable, false);
});

test("Run: port conflicts are detected before start and from Kestrel's bind error", async () => {
  let { rt } = makeRuntime(makeLab({ run: result(RUN_PORT_IN_USE, 4) }));
  let v = await rt.run(SESSION).promise;
  assert.equal(v.app.status, APP_STATUS.FAILED);
  assert.equal(v.app.errorCode, "PORT_IN_USE");
  ({ rt } = makeRuntime(makeLab({ run: result(RUN_BIND_CRASH, 5) })));
  v = await rt.run(SESSION).promise;
  assert.equal(v.app.errorCode, "PORT_IN_USE");
});

test("Run: no HTTP answer within the start timeout -> STARTUP_TIMEOUT (the script stopped it)", async () => {
  const { rt } = makeRuntime(makeLab({ run: result(RUN_TIMEOUT, 5) }), { startTimeoutMs: 45000 });
  const v = await rt.run(SESSION).promise;
  assert.equal(v.app.status, APP_STATUS.FAILED);
  assert.equal(v.app.errorCode, "STARTUP_TIMEOUT");
  assert.match(v.app.message, /45 s/);
});

test("Run: when the API server cannot connect to the app port, the preview uses the container tunnel", async () => {
  const changed = [];
  const { rt } = makeRuntime(makeLab(), {
    probeReachable: async () => ({ ok: false, error: "timed out connecting to port 5000" }),
    onAppChanged: (id) => changed.push(id),
  });
  const v = await rt.run(SESSION).promise;
  assert.equal(v.app.status, APP_STATUS.RUNNING);
  assert.equal(v.previewAvailable, true);
  assert.deepEqual(rt.previewTarget(SESSION), { port: 5000, transport: "tunnel" });
  assert.ok(changed.length >= 1, "caches are dropped when the app (re)starts");
  assert.doesNotMatch(JSON.stringify(v), /tunnel|direct/, "transport is internal");
});

test("Run: over the tunnel, Running is reported only after the preview connection itself answered", async () => {
  const probes = [];
  const ok = makeRuntime(makeLab(), {
    probeReachable: async () => ({ ok: false }),
    probeTunnel: async (_s, port) => { probes.push(port); return { ok: true, status: 200 }; },
  });
  const v = await ok.rt.run(SESSION).promise;
  assert.equal(v.app.status, APP_STATUS.RUNNING);
  assert.deepEqual(probes, [5000]);

  const bad = makeRuntime(makeLab(), {
    probeReachable: async () => ({ ok: false }),
    probeTunnel: async () => ({ ok: false, error: "The lab container did not return a response." }),
  });
  const w = await bad.rt.run(SESSION).promise;
  assert.equal(w.app.status, APP_STATUS.UNREACHABLE);
  assert.equal(w.app.errorCode, "PREVIEW_UNREACHABLE");
  assert.equal(w.previewAvailable, false);
  assert.equal(bad.rt.previewTarget(SESSION), null);
});

test("Run: the port the app reports in its log wins (Program.cs may choose its own URL)", async () => {
  const lab = makeLab({ run: { success: true, exitCode: 0, output: "@@MVC pid=1\n@@MVC listen_port=5123\n@@MVC http_status=200\n@@MVC app_state=running\n" } });
  const probed = [];
  const { rt } = makeRuntime(lab, { probeReachable: async (_s, port) => { probed.push(port); return { ok: false }; } });
  const v = await rt.run(SESSION).promise;
  assert.equal(v.app.status, APP_STATUS.RUNNING);
  assert.deepEqual(probed, [5123]);
  assert.deepEqual(rt.previewTarget(SESSION), { port: 5123, transport: "tunnel" });
});

test("Run: the container must confirm the start; a cut-off result is not success", async () => {
  const { rt } = makeRuntime(makeLab({ run: { success: false, output: "@@MVC pid=1\n", exitCode: null, error: "The runtime did not report an exit status" } }));
  const v = await rt.run(SESSION).promise;
  assert.equal(v.app.status, APP_STATUS.FAILED);
  assert.equal(v.app.errorCode, "START_UNCONFIRMED");
});

test("Status refresh: an application that died after starting becomes Runtime Error", async () => {
  const lab = makeLab();
  const { rt } = makeRuntime(lab);
  await rt.run(SESSION).promise;
  lab.answers.status = result("@@MVC exit_code=139\n@@MVC app_state=crashed\n@@MVC-LOG-BEGIN\nSegmentation fault\n@@MVC-LOG-END\n");
  const v = await rt.refresh(SESSION);
  assert.equal(v.app.status, APP_STATUS.RUNTIME_ERROR);
  assert.equal(v.app.errorCode, "APP_CRASHED");
  assert.equal(v.app.exitCode, 139);
  assert.equal(v.logs, "Segmentation fault");
  assert.equal(rt.previewTarget(SESSION), null);
});

test("Logs: refresh returns the live application log while running", async () => {
  const lab = makeLab();
  const { rt } = makeRuntime(lab);
  await rt.run(SESSION).promise;
  lab.answers.status = result(`@@MVC pid=4242\n@@MVC http_status=200\n@@MVC app_state=running\n@@MVC-LOG-BEGIN\n${APP_LOG}\ninfo: GET /Home/Privacy 200\n@@MVC-LOG-END\n`);
  const v = await rt.refresh(SESSION, { logBytes: 4096 });
  assert.equal(v.app.status, APP_STATUS.RUNNING);
  assert.match(v.logs, /GET \/Home\/Privacy 200/);
  assert.match(lab.calls.at(-1).script, /tail -c 4096/);
});

test("Stop: stops the application; the preview is no longer available", async () => {
  const lab = makeLab();
  const { rt } = makeRuntime(lab);
  await rt.run(SESSION).promise;
  const v = await rt.stop(SESSION).promise;
  assert.equal(v.app.status, APP_STATUS.STOPPED);
  assert.equal(rt.previewTarget(SESSION), null);
});

test("State survives an API restart through the session record; interrupted starts are not 'running'", () => {
  const { rt } = makeRuntime(makeLab());
  assert.deepEqual(rt.previewTarget({ ...SESSION, sessionId: "r1", mvcApp: { status: "running", port: 5000 } }), { port: 5000, transport: "tunnel" });
  rt.hydrate({ ...SESSION, sessionId: "r2", mvcApp: { status: "starting", port: 5000 } });
  assert.equal(rt.view("r2").app.status, APP_STATUS.FAILED);
  assert.equal(rt.view("r2").app.errorCode, "INTERRUPTED");
});

test("Run persists only small app state (status/port) to the session record, never logs", async () => {
  const { rt, persisted } = makeRuntime(makeLab());
  await rt.run(SESSION).promise;
  const last = persisted.at(-1).mvcApp;
  assert.equal(last.status, "running");
  assert.equal(last.port, 5000);
  assert.equal(JSON.stringify(persisted).includes("Now listening"), false);
});
