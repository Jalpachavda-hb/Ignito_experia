/**
 * Console <-> MVC project switch (services/dotnetProjectSwitch.js), run for real with sh + tar
 * against temporary workspace folders. Template archives mirror the real S3 ones:
 *   lab-assets/dotnet/console-snippet/latest.tar.gz : Program.cs, dotnet-snippet.csproj (Sdk, Exe)
 *   lab-assets/dotnet/mvc/latest.tar.gz             : MyWebApp/{Program.cs, MyWebApp.csproj (Sdk.Web), ...}
 */
import test, { after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { spawnSync, spawn } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, readdirSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { switchProjectScript, parseSwitchOutput, dotnetStarterKey, DOTNET_STARTER_KEYS } from "../../services/dotnetProjectSwitch.js";

const HAS_TOOLS = spawnSync("sh", ["-c", "command -v tar && command -v curl"]).status === 0;
const base = mkdtempSync(join(tmpdir(), "vlab-switch-"));
const posix = (p) => {
  // Git Bash on Windows: C:\x -> /c/x
  const m = p.match(/^([A-Za-z]):\\(.*)$/);
  return m ? `/${m[1].toLowerCase()}/${m[2].replace(/\\/g, "/")}` : p;
};

const CONSOLE_PROGRAM = '// See https://aka.ms/new-console-template for more information\nConsole.WriteLine("Hello, World!");\n';
const MVC_PROGRAM = "var builder = WebApplication.CreateBuilder(args);\nbuilder.Services.AddControllersWithViews();\nvar app = builder.Build();\napp.UseRouting();\napp.MapControllerRoute(name: \"default\", pattern: \"{controller=Home}/{action=Index}/{id?}\");\napp.Run();\n";

const makeTemplate = (name, files) => {
  const dir = join(base, `tpl-${name}`);
  for (const [rel, content] of Object.entries(files)) {
    mkdirSync(join(dir, rel, ".."), { recursive: true });
    writeFileSync(join(dir, rel), content);
  }
  const out = join(base, `${name}.tar.gz`);
  const r = spawnSync("sh", ["-c", `cd "${posix(dir)}" && tar -czf "${posix(out)}" .`]);
  assert.equal(r.status, 0, String(r.stderr));
  return readFileSync(out);
};

let server;
let served = [];
const templates = {};
if (HAS_TOOLS) {
  templates.console = makeTemplate("console", {
    "Program.cs": CONSOLE_PROGRAM,
    "dotnet-snippet.csproj": '<Project Sdk="Microsoft.NET.Sdk">\n  <PropertyGroup>\n    <OutputType>Exe</OutputType>\n    <TargetFramework>net8.0</TargetFramework>\n  </PropertyGroup>\n</Project>\n',
    "obj/project.assets.json": "{}",
  });
  templates.mvc = makeTemplate("mvc", {
    "MyWebApp/Program.cs": MVC_PROGRAM,
    "MyWebApp/MyWebApp.csproj": '<Project Sdk="Microsoft.NET.Sdk.Web">\n  <PropertyGroup>\n    <TargetFramework>net8.0</TargetFramework>\n  </PropertyGroup>\n</Project>\n',
    "MyWebApp/Views/Home/Index.cshtml": "<h1>Welcome</h1>",
    "MyWebApp/wwwroot/css/site.css": "body{}",
  });
  server = http.createServer((req, res) => {
    served.push(req.url);
    const kind = req.url.includes("mvc") ? "mvc" : req.url.includes("console") ? "console" : null;
    if (!kind || req.url.includes("broken")) {
      res.writeHead(404);
      return res.end("missing");
    }
    res.writeHead(200, { "content-type": "application/gzip" });
    res.end(templates[kind]);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
}
const urlFor = (kind) => `http://127.0.0.1:${server.address().port}/${dotnetStarterKey(kind)}`;

after(async () => {
  if (server) {
    server.closeAllConnections?.();
    await new Promise((r) => server.close(r));
  }
  rmSync(base, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
});

let caseNo = 0;
const setup = ({ linked = false } = {}) => {
  const dir = join(base, `case-${++caseNo}`);
  const ws = join(dir, "tmp-workspace");
  const ws2 = join(dir, "workspace");
  const stash = join(dir, "stash");
  const snip = join(dir, "snippet");
  mkdirSync(ws, { recursive: true });
  if (linked) symlinkSync(ws, ws2, "dir");
  else mkdirSync(ws2, { recursive: true });
  return { ws, ws2, stash, snip, roots: [posix(ws), posix(ws2)] };
};
// Async on purpose: the template server runs in this process, so the event loop must stay free.
const switchTo = (c, { from, to, url, denyMove }) => {
  const script = switchProjectScript({ from, to, templateUrl: url === undefined ? urlFor(to) : url, roots: c.roots, stashDir: posix(c.stash), snippetDirs: [posix(c.snip)] });
  const file = join(base, `switch-${Date.now()}-${Math.random().toString(36).slice(2)}.sh`);
  // denyMove imitates a root-owned folder: the lab user gets "Permission denied" when moving it.
  const shim = denyMove ? `mv() { case "$1" in */${denyMove}) echo "mv: cannot move: Permission denied" >&2; return 1 ;; esac; command mv "$@"; }\n` : "";
  writeFileSync(file, script.replace("#!/bin/sh\n", () => `#!/bin/sh\n${shim}`));
  return new Promise((resolve) => {
    const child = spawn("sh", [posix(file)]);
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => { stdout += d; });
    child.stderr.on("data", (d) => { stderr += d; });
    child.on("close", (status) => resolve({ ...parseSwitchOutput(stdout), stdout, stderr, status }));
  });
};
const extract = (dir, kind) => {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(base, "seed.tar.gz"), templates[kind]);
  spawnSync("sh", ["-c", `tar -xzf "${posix(join(base, "seed.tar.gz"))}" -C "${posix(dir)}"`]);
};

test("each subtype has its own S3 template (never a shared .NET one)", () => {
  assert.equal(dotnetStarterKey("mvc"), "lab-assets/dotnet/mvc/latest.tar.gz");
  assert.equal(dotnetStarterKey("console"), "lab-assets/dotnet/console-snippet/latest.tar.gz");
  assert.equal(dotnetStarterKey("console-snippet"), DOTNET_STARTER_KEYS.console);
  assert.equal(dotnetStarterKey(null), DOTNET_STARTER_KEYS.console);
});

test("Console -> MVC -> Console -> MVC: each project comes back exactly as it was saved", { skip: !HAS_TOOLS && "needs sh + tar + curl" }, async () => {
  const c = setup();
  for (const r of [c.ws, c.ws2]) extract(r, "console");
  // The student edits the Console program and adds a file.
  writeFileSync(join(c.ws, "Program.cs"), 'Console.WriteLine("my console code");\n');
  writeFileSync(join(c.ws, "Notes.cs"), "// mine\n");

  served = [];
  let r = await switchTo(c, { from: "console", to: "mvc" });
  assert.equal(r.ok, true, `STDOUT:${r.stdout}
STDERR:${r.stderr}`);
  assert.equal(served.length, 1, "MVC template downloaded once");
  assert.match(served[0], /lab-assets\/dotnet\/mvc\/latest\.tar\.gz/);
  assert.equal(readFileSync(join(c.ws, "MyWebApp/Program.cs"), "utf8"), MVC_PROGRAM);
  assert.equal(existsSync(join(c.ws, "Program.cs")), false, "no Console file left in the MVC workspace");
  assert.equal(existsSync(join(c.ws, "dotnet-snippet.csproj")), false);
  assert.equal(existsSync(join(c.ws2, "MyWebApp/MyWebApp.csproj")), true, "both roots switched");

  // The student edits the MVC view.
  writeFileSync(join(c.ws, "MyWebApp/Views/Home/Index.cshtml"), "<h1>Welcome to Ignito Experia MVC Lab</h1>");

  served = [];
  r = await switchTo(c, { from: "mvc", to: "console" });
  assert.equal(r.ok, true, `STDOUT:${r.stdout}
STDERR:${r.stderr}`);
  assert.deepEqual(served, [], "the saved Console project is restored, not re-downloaded");
  assert.equal(readFileSync(join(c.ws, "Program.cs"), "utf8"), 'Console.WriteLine("my console code");\n', "saved Console code intact");
  assert.equal(readFileSync(join(c.ws, "Notes.cs"), "utf8"), "// mine\n");
  assert.equal(existsSync(join(c.ws, "MyWebApp")), false, "no MVC files in the Console workspace (they would be compiled with it)");
  assert.match(readFileSync(join(c.snip, "dotnet-snippet.csproj"), "utf8"), /Microsoft\.NET\.Sdk"/, "console runner gets the Console project file");

  r = await switchTo(c, { from: "console", to: "mvc", url: "" });
  assert.equal(r.ok, true, "restoring needs no download");
  assert.equal(readFileSync(join(c.ws, "MyWebApp/Views/Home/Index.cshtml"), "utf8"), "<h1>Welcome to Ignito Experia MVC Lab</h1>", "saved MVC edit intact");
  assert.equal(existsSync(join(c.ws, "Program.cs")), false);
});

test("the platform's root-owned .vlab_tmp never blocks a switch and stays in place", { skip: !HAS_TOOLS && "needs sh + tar + curl" }, async () => {
  const c = setup();
  for (const r of [c.ws, c.ws2]) extract(r, "console");
  mkdirSync(join(c.ws, ".vlab_tmp"));
  writeFileSync(join(c.ws, ".vlab_tmp/read_file.sh"), "x");
  const r = await switchTo(c, { from: "console", to: "mvc", denyMove: ".vlab_tmp" });
  assert.equal(r.ok, true, r.stdout + r.stderr);
  assert.equal(existsSync(join(c.ws, "MyWebApp/Program.cs")), true);
  assert.equal(existsSync(join(c.ws, ".vlab_tmp/read_file.sh")), true);
});

for (const [name, root] of [["first", "ws"], ["second", "ws2"]]) {
  test(`a folder that cannot be moved (${name} root): everything is put back, and retries lose nothing`, { skip: !HAS_TOOLS && "needs sh + tar + curl" }, async () => {
    const c = setup();
    for (const r of [c.ws, c.ws2]) extract(r, "console");
    writeFileSync(join(c.ws, "Program.cs"), "// my only copy\n");
    mkdirSync(join(c[root], "zlocked"));
    writeFileSync(join(c[root], "zlocked/A.cs"), "// a\n");
    for (let i = 0; i < 2; i++) {
      const r = await switchTo(c, { from: "console", to: "mvc", denyMove: "zlocked" });
      assert.equal(r.ok, false);
      assert.equal(r.error, "STASH_FAILED");
      assert.equal(r.rollback, "ok");
      assert.equal(readFileSync(join(c.ws, "Program.cs"), "utf8"), "// my only copy\n");
      assert.equal(existsSync(join(c[root], "zlocked/A.cs")), true);
      assert.equal(existsSync(join(c.ws, "MyWebApp")), false);
      assert.equal(existsSync(join(c.ws2, "MyWebApp")), false);
    }
    // Same script with sufficient rights (the root retry) succeeds.
    const r = await switchTo(c, { from: "console", to: "mvc" });
    assert.equal(r.ok, true, r.stdout + r.stderr);
    const back = await switchTo(c, { from: "mvc", to: "console" });
    assert.equal(back.ok, true, back.stdout + back.stderr);
    assert.equal(readFileSync(join(c.ws, "Program.cs"), "utf8"), "// my only copy\n");
  });
}

test("a failed template download changes nothing", { skip: !HAS_TOOLS && "needs sh + tar + curl" }, async () => {
  const c = setup();
  extract(c.ws, "console");
  writeFileSync(join(c.ws, "Program.cs"), "// keep me\n");
  const r = await switchTo(c, { from: "console", to: "mvc", url: urlFor("mvc").replace("mvc", "broken-mvc") });
  assert.equal(r.ok, false);
  assert.equal(r.error, "TEMPLATE_DOWNLOAD_FAILED");
  assert.equal(readFileSync(join(c.ws, "Program.cs"), "utf8"), "// keep me\n", "workspace untouched");
  assert.equal(existsSync(join(c.ws, "MyWebApp")), false);
});

test("a workspace that holds the wrong project (earlier failed switch) is stashed under what it really is", { skip: !HAS_TOOLS && "needs sh + tar + curl" }, async () => {
  const c = setup();
  extract(c.ws, "mvc"); // recorded as "console", but the MVC project is still there
  writeFileSync(join(c.ws, "MyWebApp/Views/Home/Index.cshtml"), "<h1>edited</h1>");
  let r = await switchTo(c, { from: "console", to: "console" });
  assert.equal(r.ok, true, `STDOUT:${r.stdout}
STDERR:${r.stderr}`);
  assert.equal(existsSync(join(c.ws, "MyWebApp")), false, "Console workspace has no MVC project");
  assert.equal(readFileSync(join(c.ws, "Program.cs"), "utf8"), CONSOLE_PROGRAM, "the real Console template");
  // The second root never held MVC, so it needs the template; the first gets its stash back.
  r = await switchTo(c, { from: "console", to: "mvc" });
  assert.equal(r.ok, true, r.stdout + r.stderr);
  assert.equal(readFileSync(join(c.ws, "MyWebApp/Views/Home/Index.cshtml"), "utf8"), "<h1>edited</h1>", "the MVC work was kept as MVC");
  assert.equal(r.restored.length, 1);
  assert.equal(r.extracted.length, 1);
});

test("a workspace root that links to the other is switched once", { skip: (!HAS_TOOLS || process.platform === "win32") && "needs sh + tar + curl and symlinks" }, async () => {
  const c = setup({ linked: true });
  extract(c.ws, "console");
  const r = await switchTo(c, { from: "console", to: "mvc" });
  assert.equal(r.ok, true, `STDOUT:${r.stdout}
STDERR:${r.stderr}`);
  assert.equal(r.extracted.length, 1);
  assert.deepEqual(readdirSync(c.ws), ["MyWebApp"]);
});

test("output parser: only SUCCESS without an error is a success", () => {
  assert.deepEqual(parseSwitchOutput("@@SWITCH kept=console:/w\n@@SWITCH extracted=mvc:/w\n@@SWITCH project=mvc\nSUCCESS\n").ok, true);
  assert.equal(parseSwitchOutput("@@SWITCH error=WRONG_PROJECT\nSUCCESS").ok, false);
  assert.equal(parseSwitchOutput("").ok, false);
  assert.equal(parseSwitchOutput("Container unreachable").ok, false);
});
