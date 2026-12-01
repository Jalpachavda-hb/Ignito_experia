// .NET Console run results: one Run = compile + execute ("dotnet run").
//
// Whatever transport ran it (the container agent over HTTP, or the SSM runner), the raw result
// mixes MSBuild output with the program's output, and a compile error comes back as plain text
// (each error printed twice: once while building, once in the "Build FAILED." summary). This
// module turns that into one clear contract:
//
//   phase: "build" | "run"     where the run stopped ("build" = the program never started)
//   buildFailed: boolean
//   diagnostics: [{ severity, code, message, file, line, column }]   (de-duplicated)
//   output: the program's own output (build failure: the formatted compiler errors)
//   error:  readable error text, never a raw MSBuild dump
//
// Pure functions only; test/unit/dotnet-console-result.test.mjs covers them.

import { parseBuildDiagnostics } from "./mvc/mvcScripts.js";

// Directories the console runner compiles in. The active file is copied to
// <snippet>/Program.cs, so a diagnostic there belongs to the file the student ran.
const SNIPPET_DIR_RE = /\/(?:opt\/)?dotnet[-_]snippet\//i;
const WORKSPACE_PREFIXES = ["/tmp/workspace/workspace/", "/workspace/"];

// MSBuild / SDK lines that are never useful to a student. Diagnostic lines are handled separately.
const NOISE_PATTERNS = [
  /^\s*Determining projects to restore\.\.\.\s*$/i,
  /^\s*All projects are up-to-date for restore\.\s*$/i,
  /^\s*Restored .+\(in [\d.,]+ m?s(ec)?\)\.\s*$/i,
  /^\s*Restore (succeeded|complete)/i,
  /^\s*MSBuild version .+$/i,
  /^\s*Microsoft \(R\) Build Engine/i,
  /^\s*Copyright \(C\) Microsoft Corporation/i,
  /^\s*\S+ -> \/.+\.(dll|exe)\s*$/i,
  /^\s*Build succeeded\.\s*$/i,
  /^\s*Build FAILED\.\s*$/i,
  /^\s*\d+ Warning\(s\)\s*$/i,
  /^\s*\d+ Error\(s\)\s*$/i,
  /^\s*Time Elapsed [\d:.]+\s*$/i,
  /^\s*The build failed\. Fix the build errors and run again\.\s*$/i,
  /^\s*Workload updates are available/i,
  /^\s*Welcome to \.NET/i,
];

const DIAGNOSTIC_LINE_RE = /:\s+(error|warning)\s+[A-Z]+\d+\s*:/;

const toPosix = (p) => String(p || "").replace(/\\/g, "/");

/** Workspace-relative path of the file the student ran ("/workspace/src/Program.cs" -> "src/Program.cs"). */
export const relativeWorkspacePath = (filePath) => {
  let p = toPosix(filePath).trim();
  for (const prefix of WORKSPACE_PREFIXES) {
    if (p.startsWith(prefix)) return p.slice(prefix.length);
  }
  if (p.startsWith("workspace/")) return p.slice("workspace/".length);
  return p.replace(/^\/+/, "");
};

/**
 * File a diagnostic should point at, relative to the workspace (what the editor's file tree and
 * "click to open" use). Absolute container paths never reach the student.
 */
export const mapDiagnosticFile = (rawFile, activeFile) => {
  const file = toPosix(rawFile).trim();
  if (!file) return null;
  const active = activeFile ? relativeWorkspacePath(activeFile) : "";
  if (SNIPPET_DIR_RE.test(file)) {
    // The snippet project only compiles <snippet>/Program.cs = the active file.
    if (/\/Program\.cs$/i.test(file) && active) return active;
    return file.split("/").pop();
  }
  for (const prefix of WORKSPACE_PREFIXES) {
    if (file.startsWith(prefix)) return file.slice(prefix.length);
  }
  if (active && (file === active || file.endsWith(`/${active}`))) return active;
  if (file.startsWith("/")) return file.split("/").pop();
  return file;
};

/** "Program.cs(12,5): error CS1002: ; expected" */
export const formatDiagnostic = (d) => {
  const where = d.file ? `${d.file}${d.line ? `(${d.line}${d.column ? `,${d.column}` : ""})` : ""}: ` : "";
  return `${where}${d.severity} ${d.code}: ${d.message}`;
};

/** Output with MSBuild noise and diagnostic lines removed; real line breaks are kept. */
export const stripBuildNoise = (text) => {
  const lines = String(text || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
  const kept = lines.filter((line) => !DIAGNOSTIC_LINE_RE.test(line) && !NOISE_PATTERNS.some((re) => re.test(line)));
  // Collapse the blank lines MSBuild leaves behind, and trim leading/trailing blank lines.
  const collapsed = [];
  for (const line of kept) {
    if (line.trim() === "" && collapsed.length && collapsed[collapsed.length - 1].trim() === "") continue;
    collapsed.push(line);
  }
  while (collapsed.length && collapsed[0].trim() === "") collapsed.shift();
  while (collapsed.length && collapsed[collapsed.length - 1].trim() === "") collapsed.pop();
  return collapsed.join("\n");
};

const looksLikeBuildFailure = (text) =>
  /^\s*Build FAILED\.\s*$/im.test(text) || /The build failed\. Fix the build errors and run again\./i.test(text);

/**
 * Shape a raw console run result. `filePath` is the file the student ran.
 * The run is a build failure when the compiler reported an error (or MSBuild said the build
 * failed): then it never counts as a successful execution, whatever the transport reported.
 */
export const shapeDotnetConsoleResult = (result, { filePath = "" } = {}) => {
  const raw = result || {};
  const combined = [raw.output, raw.error, raw.syntaxError, raw.runtimeError, raw.stderr]
    .filter((v) => typeof v === "string" && v)
    .join("\n");

  const { errors, warnings } = parseBuildDiagnostics(combined);
  const fix = (d) => ({ ...d, file: mapDiagnosticFile(d.file, filePath) });
  const dedupe = (list) => {
    const seen = new Set();
    return list.map(fix).filter((d) => {
      const key = `${d.severity}|${d.file}|${d.line}|${d.column}|${d.code}|${d.message}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  };
  const errorDiags = dedupe(errors);
  const warningDiags = dedupe(warnings);
  const diagnostics = [...errorDiags, ...warningDiags];

  const buildFailed = errorDiags.length > 0 || (!raw.success && looksLikeBuildFailure(combined));

  if (buildFailed) {
    const lines = errorDiags.map(formatDiagnostic);
    const summary = errorDiags.length
      ? `Build failed with ${errorDiags.length} error(s). The program was not run.`
      : "Build failed. The program was not run.";
    const text = lines.length ? lines.join("\n") : stripBuildNoise(combined) || summary;
    return {
      ...raw,
      success: false,
      status: "FAILED",
      phase: "build",
      buildFailed: true,
      diagnostics,
      output: text,
      error: text,
      syntaxError: text,
      runtimeError: "",
      stderr: undefined,
      buildSummary: summary,
    };
  }

  return {
    ...raw,
    phase: "run",
    buildFailed: false,
    diagnostics,
    output: stripBuildNoise(raw.output),
    error: raw.error ? stripBuildNoise(raw.error) || null : raw.error ?? null,
    syntaxError: raw.syntaxError ? stripBuildNoise(raw.syntaxError) : "",
    runtimeError: raw.runtimeError ? stripBuildNoise(raw.runtimeError) : "",
    ...(typeof raw.stderr === "string" ? { stderr: stripBuildNoise(raw.stderr) } : {}),
  };
};

/** True for a .NET Console run (not MVC, which has its own workflow). */
export const isDotnetConsoleRun = (payload, labType) => {
  const lt = String(labType || payload?.labType || "").toLowerCase();
  const isDotnet = lt === "dotnet" || payload?.language === "csharp" || /\.cs$/i.test(String(payload?.path || ""));
  return isDotnet && String(payload?.dotnetSubtype || "").toLowerCase() !== "mvc";
};
