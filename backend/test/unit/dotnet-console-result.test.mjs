/**
 * .NET Console Run = compile + execute. The raw result of "dotnet run" (HTTP agent or SSM)
 * mixes MSBuild output with program output; services/dotnetConsoleResult.js turns it into a
 * build failure with parsed, de-duplicated diagnostics, or a clean program output.
 * Pure functions: no AWS, containers or MySQL.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {
  shapeDotnetConsoleResult,
  mapDiagnosticFile,
  formatDiagnostic,
  stripBuildNoise,
  relativeWorkspacePath,
  isDotnetConsoleRun,
} from "../../services/dotnetConsoleResult.js";

// What `dotnet run --project /opt/dotnet-snippet` prints for a missing semicolon: every error
// twice (while building and in the summary), plus MSBuild noise.
const SNIP = "/opt/dotnet-snippet";
const COMPILE_ERROR_OUTPUT = `  Determining projects to restore...
  All projects are up-to-date for restore.
${SNIP}/Program.cs(12,5): error CS1002: ; expected [${SNIP}/dotnet-snippet.csproj]
${SNIP}/Program.cs(14,9): error CS0103: The name 'x' does not exist in the current context [${SNIP}/dotnet-snippet.csproj]

Build FAILED.

${SNIP}/Program.cs(12,5): error CS1002: ; expected [${SNIP}/dotnet-snippet.csproj]
${SNIP}/Program.cs(14,9): error CS0103: The name 'x' does not exist in the current context [${SNIP}/dotnet-snippet.csproj]
    0 Warning(s)
    2 Error(s)

Time Elapsed 00:00:02.31

The build failed. Fix the build errors and run again.`;

test("compile error: build failure, never a success, diagnostics parsed once each with file/line/column/code", () => {
  const r = shapeDotnetConsoleResult(
    { success: false, status: "FAILED", output: "", error: COMPILE_ERROR_OUTPUT, exitCode: 1 },
    { filePath: "/workspace/Program.cs" },
  );
  assert.equal(r.success, false);
  assert.equal(r.status, "FAILED");
  assert.equal(r.phase, "build");
  assert.equal(r.buildFailed, true);
  assert.deepEqual(r.diagnostics, [
    { severity: "error", code: "CS1002", message: "; expected", file: "Program.cs", line: 12, column: 5 },
    { severity: "error", code: "CS0103", message: "The name 'x' does not exist in the current context", file: "Program.cs", line: 14, column: 9 },
  ]);
  assert.equal(
    r.error,
    "Program.cs(12,5): error CS1002: ; expected\nProgram.cs(14,9): error CS0103: The name 'x' does not exist in the current context",
  );
  assert.equal(r.output, r.error, "the program never ran: the only output is the compiler's");
  assert.doesNotMatch(r.error, /Determining projects|Build FAILED|Time Elapsed|Error\(s\)|\/opt\/|\.csproj/, "no MSBuild noise, no container paths");
});

test("the transport said success, but the compiler reported an error: still a build failure", () => {
  // Some agents return exit 0 / success when dotnet prints errors to stdout.
  const r = shapeDotnetConsoleResult({ success: true, status: "COMPLETED", output: COMPILE_ERROR_OUTPUT, exitCode: 0 }, { filePath: "/workspace/Program.cs" });
  assert.equal(r.success, false);
  assert.equal(r.buildFailed, true);
  assert.equal(r.diagnostics.filter((d) => d.severity === "error").length, 2);
});

test("a diagnostic in the snippet project points at the file the student ran", () => {
  assert.equal(mapDiagnosticFile(`${SNIP}/Program.cs`, "/workspace/Program1.cs"), "Program1.cs");
  assert.equal(mapDiagnosticFile("/opt/dotnet_snippet/Program.cs", "/workspace/src/Demo.cs"), "src/Demo.cs");
  assert.equal(mapDiagnosticFile("/tmp/workspace/workspace/Helpers/Util.cs", "/workspace/Program.cs"), "Helpers/Util.cs");
  assert.equal(mapDiagnosticFile("/workspace/Program.cs", "/workspace/Program.cs"), "Program.cs");
  assert.equal(mapDiagnosticFile("/some/where/else/X.cs", "/workspace/Program.cs"), "X.cs", "never an absolute container path");
  assert.equal(mapDiagnosticFile("", "/workspace/Program.cs"), null);
  assert.equal(relativeWorkspacePath("/tmp/workspace/workspace/a/b.cs"), "a/b.cs");
  assert.equal(relativeWorkspacePath("workspace/a.cs"), "a.cs");
});

test("formatDiagnostic: 'Program.cs(12,5): error CS1002: ; expected'", () => {
  assert.equal(formatDiagnostic({ severity: "error", code: "CS1002", message: "; expected", file: "Program.cs", line: 12, column: 5 }), "Program.cs(12,5): error CS1002: ; expected");
  assert.equal(formatDiagnostic({ severity: "error", code: "NETSDK1004", message: "Assets file not found.", file: null, line: null, column: null }), "error NETSDK1004: Assets file not found.");
});

test("successful run: program output only, line breaks kept, warnings reported separately", () => {
  const raw = `${SNIP}/Program.cs(3,13): warning CS0168: The variable 'e' is declared but never used [${SNIP}/dotnet-snippet.csproj]
Hello, World!

Sum = 5
  line with leading spaces`;
  const r = shapeDotnetConsoleResult({ success: true, status: "COMPLETED", output: raw, exitCode: 0 }, { filePath: "/workspace/Program.cs" });
  assert.equal(r.success, true);
  assert.equal(r.phase, "run");
  assert.equal(r.buildFailed, false);
  assert.equal(r.output, "Hello, World!\n\nSum = 5\n  line with leading spaces", "blank line and indentation preserved");
  assert.deepEqual(r.diagnostics, [
    { severity: "warning", code: "CS0168", message: "The variable 'e' is declared but never used", file: "Program.cs", line: 3, column: 13 },
  ]);
  assert.equal(r.exitCode, 0);
});

test("runtime exception after a good build: a run failure (phase run), not a build failure", () => {
  const raw = "Before crash\nUnhandled exception. System.DivideByZeroException: Attempted to divide by zero.\n   at Program.Main() in /opt/dotnet-snippet/Program.cs:line 7";
  const r = shapeDotnetConsoleResult({ success: false, status: "FAILED", output: raw, error: raw, exitCode: 134 }, { filePath: "/workspace/Program.cs" });
  assert.equal(r.buildFailed, false);
  assert.equal(r.phase, "run");
  assert.equal(r.success, false);
  assert.equal(r.exitCode, 134);
  assert.match(r.output, /DivideByZeroException/);
});

test("'Build FAILED' without parsable diagnostics is still a build failure with readable text", () => {
  const raw = "  Determining projects to restore...\nMSBUILD : error : something odd happened\n\nBuild FAILED.\n\nThe build failed. Fix the build errors and run again.";
  const r = shapeDotnetConsoleResult({ success: false, output: raw, exitCode: 1 }, { filePath: "/workspace/Program.cs" });
  assert.equal(r.buildFailed, true);
  assert.equal(r.success, false);
  assert.ok(r.error.length > 0);
  assert.doesNotMatch(r.error, /Determining projects|Build FAILED\.|Fix the build errors/);
});

test("stripBuildNoise removes MSBuild lines and duplicate blank lines only", () => {
  const text = "  Determining projects to restore...\n  All projects are up-to-date for restore.\n  dotnet-snippet -> /opt/dotnet-snippet/bin/Debug/net8.0/dotnet-snippet.dll\nA\n\n\n\nB\nBuild succeeded.\n    0 Warning(s)\n    0 Error(s)\nTime Elapsed 00:00:01.00\n";
  assert.equal(stripBuildNoise(text), "A\n\nB");
});

test("isDotnetConsoleRun: .NET Console only (MVC has its own workflow; other languages untouched)", () => {
  assert.equal(isDotnetConsoleRun({ path: "/workspace/Program.cs", language: "csharp", dotnetSubtype: "console" }, "dotnet"), true);
  assert.equal(isDotnetConsoleRun({ path: "/workspace/Program.cs", language: "csharp", dotnetSubtype: "" }, "dotnet"), true);
  assert.equal(isDotnetConsoleRun({ path: "/workspace/Program.cs", language: "csharp", dotnetSubtype: "mvc" }, "dotnet"), false);
  assert.equal(isDotnetConsoleRun({ path: "/workspace/main.py", language: "python" }, "python"), false);
});
