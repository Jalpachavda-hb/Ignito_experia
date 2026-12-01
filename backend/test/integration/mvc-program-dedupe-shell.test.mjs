/**
 * Duplicate Program.cs cleanup for MVC workspaces (services/mvc/mvcScripts.js
 * dedupeRootProgramScript / DEDUPE_ROOT_PROGRAM_FN), run for real with sh against temporary
 * workspace folders. Older bootstraps copied MyWebApp/Program.cs to the workspace root; the file
 * tree then showed two Program.cs and only the project's one was compiled.
 */
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { dedupeRootProgramScript, buildScript, runScript } from "../../services/mvc/mvcScripts.js";

const HAS_SH = spawnSync("sh", ["-c", "command -v md5sum && command -v find"]).status === 0;
const base = mkdtempSync(join(tmpdir(), "vlab-dedupe-"));
after(() => rmSync(base, { recursive: true, force: true }));
const posix = (p) => {
  const m = p.match(/^([A-Za-z]):\\(.*)$/);
  return m ? `/${m[1].toLowerCase()}/${m[2].replace(/\\/g, "/")}` : p;
};

const MVC_PROGRAM = "var builder = WebApplication.CreateBuilder(args);\nbuilder.Services.AddControllersWithViews();\nvar app = builder.Build();\napp.MapControllerRoute(name: \"default\", pattern: \"{controller=Home}/{action=Index}/{id?}\");\napp.Run();\n";
const WEB_CSPROJ = '<Project Sdk="Microsoft.NET.Sdk.Web">\n  <PropertyGroup>\n    <TargetFramework>net8.0</TargetFramework>\n  </PropertyGroup>\n</Project>\n';
const CONSOLE_CSPROJ = '<Project Sdk="Microsoft.NET.Sdk">\n  <PropertyGroup>\n    <OutputType>Exe</OutputType>\n  </PropertyGroup>\n</Project>\n';

let n = 0;
const workspace = (files) => {
  const root = join(base, `ws${(n += 1)}`);
  for (const [rel, content] of Object.entries(files)) {
    mkdirSync(join(root, rel, ".."), { recursive: true });
    writeFileSync(join(root, rel), content);
  }
  return root;
};
const dedupe = (root) => {
  const r = spawnSync("sh", ["-c", dedupeRootProgramScript({ roots: [posix(root)] })], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout;
};
const read = (root, rel) => readFileSync(join(root, rel), "utf8");

test("both build and run scripts clean up the duplicate right after project discovery", () => {
  for (const script of [buildScript({}), runScript({ port: 5000 })]) {
    assert.match(script, /dedupe_root_program\(\) \{/);
    assert.match(script, /emit project "\$\{PROJ_FILE#\$ROOT\/\}"\n[\s\S]*dedupe_root_program "\$ROOT" "\$PROJ_FILE"/);
  }
});

test("untouched duplicate (identical to the project's Program.cs) is removed; the project is intact", { skip: !HAS_SH }, () => {
  const root = workspace({ "Program.cs": MVC_PROGRAM, "MyWebApp/Program.cs": MVC_PROGRAM, "MyWebApp/MyWebApp.csproj": WEB_CSPROJ, "MyWebApp/Views/Home/Index.cshtml": "<h1>Hi</h1>" });
  assert.match(dedupe(root), /@@MVC dedupe=removed/);
  assert.equal(existsSync(join(root, "Program.cs")), false);
  assert.equal(read(root, "MyWebApp/Program.cs"), MVC_PROGRAM);
  assert.equal(read(root, "MyWebApp/Views/Home/Index.cshtml"), "<h1>Hi</h1>");
});

test("edited root copy: kept as Program.cs.root-copy.txt (student text not lost), project Program.cs untouched", { skip: !HAS_SH }, () => {
  const studentEdit = MVC_PROGRAM.replace("app.Run();", "// my change\napp.Run();");
  const projectCode = MVC_PROGRAM.replace("Index", "Start");
  const root = workspace({ "Program.cs": studentEdit, "MyWebApp/Program.cs": projectCode, "MyWebApp/MyWebApp.csproj": WEB_CSPROJ });
  assert.match(dedupe(root), /@@MVC dedupe=renamed/);
  assert.equal(existsSync(join(root, "Program.cs")), false);
  assert.equal(read(root, "Program.cs.root-copy.txt"), studentEdit);
  assert.equal(read(root, "MyWebApp/Program.cs"), projectCode, "the student's project code is never overwritten");
});

test("an existing root-copy file is never overwritten", { skip: !HAS_SH }, () => {
  const root = workspace({ "Program.cs": "// second edit\n", "Program.cs.root-copy.txt": "// first\n", "MyWebApp/Program.cs": MVC_PROGRAM, "MyWebApp/MyWebApp.csproj": WEB_CSPROJ });
  dedupe(root);
  assert.equal(read(root, "Program.cs.root-copy.txt"), "// first\n");
  const copies = readdirSync(root).filter((f) => f.startsWith("Program.cs.root-copy-"));
  assert.equal(copies.length, 1);
  assert.equal(read(root, copies[0]), "// second edit\n");
});

test("Console workspace (project file at the root) is never touched", { skip: !HAS_SH }, () => {
  const root = workspace({ "Program.cs": 'Console.WriteLine("hi");\n', "dotnet-snippet.csproj": CONSOLE_CSPROJ });
  assert.doesNotMatch(dedupe(root), /dedupe=/);
  assert.equal(read(root, "Program.cs"), 'Console.WriteLine("hi");\n');
});

test("root Program.cs without a web project, or with several web projects: no change", { skip: !HAS_SH }, () => {
  const noWeb = workspace({ "Program.cs": "x", "Tool/Program.cs": "x", "Tool/Tool.csproj": CONSOLE_CSPROJ });
  assert.doesNotMatch(dedupe(noWeb), /dedupe=/);
  assert.equal(existsSync(join(noWeb, "Program.cs")), true);
  const twoWeb = workspace({ "Program.cs": MVC_PROGRAM, "A/Program.cs": MVC_PROGRAM, "A/A.csproj": WEB_CSPROJ, "B/Program.cs": MVC_PROGRAM, "B/B.csproj": WEB_CSPROJ });
  assert.doesNotMatch(dedupe(twoWeb), /dedupe=/);
  assert.equal(existsSync(join(twoWeb, "Program.cs")), true);
});

test("safe to run more than once", { skip: !HAS_SH }, () => {
  const root = workspace({ "Program.cs": MVC_PROGRAM, "MyWebApp/Program.cs": MVC_PROGRAM, "MyWebApp/MyWebApp.csproj": WEB_CSPROJ });
  assert.match(dedupe(root), /dedupe=removed/);
  const second = dedupe(root);
  assert.doesNotMatch(second, /dedupe=/);
  assert.match(second, /@@MVC dedupe_done=1/);
  assert.equal(read(root, "MyWebApp/Program.cs"), MVC_PROGRAM);
});
