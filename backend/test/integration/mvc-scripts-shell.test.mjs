/**
 * Executes the REAL MVC container scripts (services/mvc/mvcScripts.js) with /bin/sh against a
 * temporary workspace. `dotnet` is a fake on PATH: `build` compiles nothing but reports errors
 * the way MSBuild does, `run` starts a small HTTP server on ASPNETCORE_URLS (or crashes / hangs
 * when the source says so). This checks the process logic: project discovery, build exit codes,
 * Kestrel binding, HTTP readiness, no duplicate process, restart on change, crash, port in use,
 * startup timeout and stop.
 * Needs sh, md5sum and node; skipped where they are missing.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync, execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import net from "node:net";
import { buildScript, runScript, stopScript, statusScript, parseScriptOutput, parseBuildDiagnostics } from "../../services/mvc/mvcScripts.js";

const hasShell = (() => {
  try {
    execFileSync("sh", ["-c", "command -v md5sum >/dev/null && command -v node >/dev/null"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
})();
const isWindows = process.platform === "win32";
const toSh = (p) => (isWindows ? execFileSync("cygpath", ["-u", p]).toString().trim() : p);

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "vlab-mvc-it-"));
const ROOT_W = path.join(tmp, "workspace");
const STATE_W = path.join(tmp, "state");
const BIN_W = path.join(tmp, "bin");
const ROOT = hasShell ? toSh(ROOT_W) : "";
const STATE = hasShell ? toSh(STATE_W) : "";

const APP_JS = path.join(tmp, "fake-app.cjs");
const PIDS_W = path.join(tmp, "pids");
fs.mkdirSync(PIDS_W, { recursive: true });
// Real OS pids of every fake app, so cleanup never depends on shell signal semantics.
const killFakeApps = () => {
  for (const f of fs.readdirSync(PIDS_W)) {
    try { process.kill(Number(f.slice(4))); } catch { /* already gone */ }
    fs.rmSync(path.join(PIDS_W, f), { force: true });
  }
};
fs.writeFileSync(APP_JS, `
const http = require("http"); const fs = require("fs"); const path = require("path");
const port = Number(process.argv[2]); const dir = process.argv[3];
fs.writeFileSync(path.join(process.env.FAKE_PIDS_DIR, "app-" + process.pid), "");
const view = () => { try { return fs.readFileSync(path.join(dir, "Views/Home/Index.cshtml"), "utf8"); } catch { return "no view"; } };
const s = http.createServer((req, res) => {
  console.log("info: request " + req.method + " " + req.url);
  if (req.url === "/css/site.css") { res.writeHead(200, {"content-type":"text/css"}); return res.end(fs.readFileSync(path.join(dir, "wwwroot/css/site.css"))); }
  res.writeHead(200, {"content-type":"text/html"}); res.end("<html><body>" + view() + "</body></html>");
});
s.on("error", (e) => { console.error("crit: Unable to start Kestrel. System.IO.IOException: Failed to bind to address http://0.0.0.0:" + port + ": address already in use."); process.exit(1); });
s.listen(port, "0.0.0.0", () => { console.log("info: Microsoft.Hosting.Lifetime[14]\\n      Now listening on: http://0.0.0.0:" + port); });
`);
fs.mkdirSync(BIN_W, { recursive: true });
fs.writeFileSync(path.join(BIN_W, "dotnet"), `#!/bin/sh
cmd="$1"; shift
case "$cmd" in
  build)
    proj="$1"; dir=$(dirname "$proj")
    echo "  Determining projects to restore..."
    if grep -q "RESTORE_FAIL" "$proj"; then echo "$proj : error NU1101: Unable to find package Foo.Bar."; exit 1; fi
    bad=$(grep -rl "SYNTAX_ERROR" "$dir" --include=*.cs 2>/dev/null | head -n 1)
    if [ -n "$bad" ]; then echo "$bad(3,5): error CS1002: ; expected [$proj]"; echo "Build FAILED."; echo "$bad(3,5): error CS1002: ; expected [$proj]"; exit 1; fi
    mkdir -p "$dir/bin"; echo built > "$dir/bin/app.dll"
    echo "  app -> $dir/bin/app.dll"; echo ""; echo "Build succeeded."; echo "    0 Warning(s)"; echo "    0 Error(s)"; exit 0 ;;
  run)
    proj="$2"; dir=$(dirname "$proj")
    [ -f "$dir/bin/app.dll" ] || { echo "error: run without build"; exit 1; }
    if grep -rq "CRASH_ON_START" "$dir" --include=*.cs; then echo "Unhandled exception. System.InvalidOperationException: boom"; exit 134; fi
    if grep -rq "SLOW_START" "$dir" --include=*.cs; then sleep 60; fi
    port=\${ASPNETCORE_URLS##*:}
    exec node "${toShSafe(APP_JS)}" "$port" "$dir" ;;
esac
`);
function toShSafe(p) { return hasShell ? toSh(p) : p; }
fs.chmodSync(path.join(BIN_W, "dotnet"), 0o755);

const writeProject = (files) => {
  fs.rmSync(ROOT_W, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); // Windows: a just-killed app may still hold its cwd
  for (const [rel, content] of Object.entries(files)) {
    const p = path.join(ROOT_W, rel);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, content);
  }
};
const STARTER = {
  "MyWebApp/MyWebApp.csproj": '<Project Sdk="Microsoft.NET.Sdk.Web"><PropertyGroup><TargetFramework>net8.0</TargetFramework></PropertyGroup></Project>\n',
  "MyWebApp/Program.cs": "var builder = WebApplication.CreateBuilder(args);\nbuilder.Services.AddControllersWithViews();\n",
  "MyWebApp/Controllers/HomeController.cs": "public class HomeController : Controller { }\n",
  "MyWebApp/Views/Home/Index.cshtml": "<h1>Welcome</h1>\n",
  "MyWebApp/wwwroot/css/site.css": "h1{color:red}\n",
};

const sh = (script) => {
  const file = path.join(tmp, `script-${Date.now()}-${Math.random().toString(36).slice(2)}.sh`);
  fs.writeFileSync(file, script);
  const sep = isWindows ? ";" : ":";
  const r = spawnSync("sh", [toSh(file)], { env: { ...process.env, FAKE_PIDS_DIR: PIDS_W, PATH: `${BIN_W}${sep}${process.env.PATH}` }, encoding: "utf8", timeout: 60000 });
  return { ...parseScriptOutput(`${r.stdout}${r.stderr}`), status: r.status, raw: r.stdout };
};
const freePort = async () => {
  const s = net.createServer();
  await new Promise((r) => s.listen(0, "127.0.0.1", r));
  const p = s.address().port;
  await new Promise((r) => s.close(r));
  return p;
};
const httpGet = async (port, p = "/") => (await fetch(`http://127.0.0.1:${port}${p}`)).text();
const opts = { root: ROOT, stateDir: STATE };

test.after(async () => {
  if (hasShell) sh(stopScript({ stateDir: STATE }));
  killFakeApps();
  await new Promise((r) => setTimeout(r, 300));
  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});
test.afterEach(() => killFakeApps());

// Stopping/restarting relies on Linux process groups (setsid + kill -PGID), which Git Bash on
// Windows does not emulate for native processes: those checks run on Linux (the lab container OS).
const linuxOnly = !hasShell || isWindows ? "needs Linux process groups (runs on Linux CI)" : false;

test("project discovery: one project found by name-independent search; none / ambiguous reported", { skip: !hasShell }, () => {
  writeProject(STARTER);
  let r = sh(buildScript(opts));
  assert.equal(r.facts.project, "MyWebApp/MyWebApp.csproj");
  assert.equal(r.facts.build_exit, "0");
  assert.match(r.buildOutput, /Build succeeded/);

  writeProject({ "src/Shop.Web/Shop.Web.csproj": STARTER["MyWebApp/MyWebApp.csproj"], "src/Shop.Web/Program.cs": "x", "src/Shop.Lib/Shop.Lib.csproj": '<Project Sdk="Microsoft.NET.Sdk"></Project>' });
  r = sh(buildScript(opts));
  assert.equal(r.facts.project, "src/Shop.Web/Shop.Web.csproj", "the single web project among several");

  writeProject({ "Program.cs": "class P{}" });
  r = sh(buildScript(opts));
  assert.equal(r.facts.error, "NO_PROJECT");
  assert.equal(r.status, 3);

  writeProject({ "A/A.csproj": STARTER["MyWebApp/MyWebApp.csproj"], "B/B.csproj": STARTER["MyWebApp/MyWebApp.csproj"] });
  r = sh(buildScript(opts));
  assert.equal(r.facts.error, "MULTIPLE_PROJECTS");
  assert.deepEqual(r.candidates, ["A/A.csproj", "B/B.csproj"]);
});

test("workspace root is the folder that holds the save-path probe", { skip: !hasShell }, () => {
  writeProject({ ...STARTER, ".vlab-mvc-root": "nonce123" });
  // The scripts look in the two real container roots; here only the explicit root exists, so the
  // probe is simply cleaned up and the explicit root is used.
  const r = sh(buildScript({ ...opts, probe: "nonce123" }));
  assert.equal(r.facts.root, ROOT);
});

test("build: compiler errors and restore failures come back with a non-zero exit", { skip: !hasShell }, () => {
  writeProject({ ...STARTER, "MyWebApp/Controllers/HomeController.cs": "SYNTAX_ERROR\n" });
  let r = sh(buildScript(opts));
  assert.equal(r.facts.build_exit, "1");
  const d = parseBuildDiagnostics(r.buildOutput, ROOT);
  assert.equal(d.errors.length, 1);
  assert.equal(d.errors[0].file, "MyWebApp/Controllers/HomeController.cs");

  writeProject({ ...STARTER, "MyWebApp/MyWebApp.csproj": "<Project Sdk=\"Microsoft.NET.Sdk.Web\"><!-- RESTORE_FAIL --></Project>" });
  r = sh(buildScript(opts));
  assert.equal(r.facts.build_exit, "1");
  assert.equal(parseBuildDiagnostics(r.buildOutput).restoreFailed, true);
});

test("run: starts on the configured port and answers HTTP; Run again with unchanged code does not start a 2nd process", { skip: !hasShell, timeout: 60000 }, async () => {
  writeProject(STARTER);
  const port = await freePort();
  sh(buildScript(opts));
  let r = sh(runScript({ ...opts, port, startTimeoutSec: 20 }));
  assert.equal(r.facts.app_state, "running", r.raw);
  assert.equal(r.facts.build_reused, "1", "the build from Build is reused");
  assert.equal(r.facts.http_status, "200");
  assert.match(r.logs, new RegExp(`Now listening on: http://0\\.0\\.0\\.0:${port}`));
  assert.match(await httpGet(port), /<h1>Welcome<\/h1>/);
  const pid1 = r.facts.pid;

  r = sh(runScript({ ...opts, port, startTimeoutSec: 20 }));
  assert.equal(r.facts.app_state, "already_running");
  assert.equal(r.facts.pid, pid1);

  // A static file edit (wwwroot) needs no restart; a view edit does.
  fs.writeFileSync(path.join(ROOT_W, "MyWebApp/wwwroot/css/site.css"), "h1{color:blue}\n");
  r = sh(runScript({ ...opts, port, startTimeoutSec: 20 }));
  assert.equal(r.facts.app_state, "already_running");
  assert.equal(await httpGet(port, "/css/site.css"), "h1{color:blue}\n");
});

test("run: edited sources restart the app; restart=true restarts; Stop frees the port", { skip: linuxOnly, timeout: 60000 }, async () => {
  writeProject(STARTER);
  const port = await freePort();
  let r = sh(runScript({ ...opts, port, startTimeoutSec: 20 }));
  assert.equal(r.facts.app_state, "running", r.raw);
  const pid1 = r.facts.pid;

  fs.writeFileSync(path.join(ROOT_W, "MyWebApp/Views/Home/Index.cshtml"), "<h1>Edited heading</h1>\n");
  r = sh(runScript({ ...opts, port, startTimeoutSec: 20 }));
  assert.equal(r.facts.app_state, "running");
  assert.equal(r.facts.stopped_previous, "1");
  assert.equal(r.facts.build_exit, "0", "changed sources are rebuilt");
  assert.notEqual(r.facts.pid, pid1);
  assert.match(await httpGet(port), /Edited heading/);

  r = sh(runScript({ ...opts, port, restart: true, startTimeoutSec: 20 }));
  assert.equal(r.facts.app_state, "running");
  assert.equal(r.facts.stopped_previous, "1");

  r = sh(statusScript({ port, stateDir: STATE }));
  assert.equal(r.facts.app_state, "running");
  assert.match(r.logs, /request GET \//);

  r = sh(stopScript({ stateDir: STATE }));
  assert.equal(r.facts.app_state, "stopped");
  await new Promise((res) => setTimeout(res, 500));
  await assert.rejects(fetch(`http://127.0.0.1:${port}/`), "the port is free after Stop");
  r = sh(statusScript({ port, stateDir: STATE }));
  assert.equal(r.facts.app_state, "stopped");
});

test("run: a failing build never starts the app", { skip: !hasShell }, async () => {
  writeProject({ ...STARTER, "MyWebApp/Program.cs": "SYNTAX_ERROR\n" });
  const r = sh(runScript({ ...opts, port: await freePort() }));
  assert.equal(r.facts.build_exit, "1");
  assert.equal(r.facts.app_state, undefined);
  assert.equal(r.status, 2);
});

test("run: crash at startup is reported with its exit code and output", { skip: !hasShell, timeout: 30000 }, async () => {
  writeProject({ ...STARTER, "MyWebApp/Program.cs": "// CRASH_ON_START\n" });
  const r = sh(runScript({ ...opts, port: await freePort(), startTimeoutSec: 20 }));
  assert.equal(r.facts.app_state, "crashed");
  assert.equal(r.facts.exit_code, "134");
  assert.match(r.logs, /InvalidOperationException: boom/);
  assert.equal(r.status, 5);
});

test("run: a port already in use is detected before starting", { skip: !hasShell }, async () => {
  writeProject(STARTER);
  const blocker = net.createServer();
  await new Promise((res) => blocker.listen(0, "127.0.0.1", res));
  try {
    const r = sh(runScript({ ...opts, port: blocker.address().port }));
    assert.equal(r.facts.error, "PORT_IN_USE");
    assert.equal(r.status, 4);
  } finally {
    blocker.close();
  }
});

test("run: no HTTP answer within the start timeout -> timeout, and the process is stopped", { skip: linuxOnly, timeout: 40000 }, async () => {
  writeProject({ ...STARTER, "MyWebApp/Program.cs": "// SLOW_START\n" });
  const port = await freePort();
  const t0 = Date.now();
  const r = sh(runScript({ ...opts, port, startTimeoutSec: 5 }));
  assert.equal(r.facts.app_state, "timeout");
  assert.ok(Date.now() - t0 < 25000);
  const st = sh(statusScript({ port, stateDir: STATE }));
  assert.equal(st.facts.app_state, "stopped");
});
