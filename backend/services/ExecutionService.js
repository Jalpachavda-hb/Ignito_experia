import http from "node:http";
import { getContainerPort, getContainerHost } from "../lib/labTools.js";
import { ENV } from "../config/env.js";
import { PYTHON_PLOT_HOOK_CODE } from "../lib/pythonPlotHook.js";
import { wrapOctaveCode } from "../lib/octavePlotHook.js";
import { buildOracleSqlRunnerScript, isOracleSqlPayload } from "../lib/oracleSqlRunner.js";
import { toWorkspacePath } from "../lib/workspacePath.js";
import { cleanDotnetOutput } from "./executeCommandService.js";

// POST JSON over plain http. Node's global fetch (undici) cuts responses after 300 s
// (headersTimeout/bodyTimeout), shorter than the run budget; http.request has no such limit,
// so `signal` (the run budget) is the only timeout.
const postJsonNoIdleLimit = (url, headers, payload, signal) =>
  new Promise((resolve, reject) => {
    const body = Buffer.from(JSON.stringify(payload));
    const req = http.request(url, {
      method: "POST",
      headers: { ...headers, "Content-Length": body.length },
      signal,
    }, (res) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => {
        const text = Buffer.concat(chunks).toString("utf8");
        resolve({
          ok: res.statusCode >= 200 && res.statusCode < 300,
          status: res.statusCode,
          text: async () => text,
          json: async () => JSON.parse(text),
        });
      });
      res.on("error", reject);
    });
    req.on("error", reject);
    req.end(body);
  });

// Heavy ML/DL/CNN workloads run on CPU-only Fargate tasks and can take longer than 6 minutes.
const LONG_COMPUTE_LAB_TYPES = new Set([
  "deep-learning",
  "ml",
  "ai",
  "datascience",
  "data-science",
  "data-analytics",
]);

// Container execution limit (what the student gets) and how long the backend waits for it.
export const getRunTimeouts = (labType = null) => {
  const explicit = process.env.RUN_TIMEOUT_MS || process.env.EXECUTE_COMMAND_TIMEOUT;
  const lt = String(labType || "").toLowerCase().trim();
  const defaultMs = LONG_COMPUTE_LAB_TYPES.has(lt)
    ? 1200000
    : (ENV.runTimeoutMs || ENV.executeCommandTimeout || 360000);
  const containerMs = explicit ? Number(explicit) : defaultMs;
  return { containerMs, backendMs: containerMs + (ENV.runHttpGraceMs ?? 30000) };
};

// Failures while CONNECTING mean the program never started, so another transport (SSM) may run
// it. Anything after that (reset mid-run) must not be retried: it would run the program twice.
const CONNECT_PHASE_CODES = new Set(["ECONNREFUSED", "EHOSTUNREACH", "ENETUNREACH", "ENOTFOUND", "EAI_AGAIN", "UND_ERR_CONNECT_TIMEOUT"]);
const isConnectPhaseError = (err) => {
  const code = err?.cause?.code || err?.code;
  return CONNECT_PHASE_CODES.has(code) || /ECONNREFUSED/.test(err?.message || "");
};

/**
 * Combines primary error, syntax/runtime error, and stderr without duplicating identical text,
 * so generic messages (e.g. "javac failed") never hide the compiler diagnostic in stderr/syntaxError.
 */
const mergeExecutionError = (...parts) => {
  let combined = "";
  for (const raw of parts) {
    const text = typeof raw === "string" ? raw.trim() : "";
    if (!text) continue;
    if (!combined) {
      combined = text;
    } else if (!combined.includes(text)) {
      combined = `${combined}\n${text}`;
    }
  }
  return combined || null;
};

/**
 * Maps system/network error messages to standardized structured errors.
 */
const mapExecutionError = (err) => {
  const msg = (err.message || "").toLowerCase();
  if (msg.includes("abort") || msg.includes("timeout") || msg.includes("etimedout")) {
    return "Execution timeout";
  }
  if (msg.includes("econnrefused") || msg.includes("fetch") || msg.includes("failed to fetch")) {
    return "Container unreachable";
  }
  if (msg.includes("workspace") || msg.includes("enoent")) {
    return "Workspace unavailable";
  }
  if (msg.includes("build failed") || msg.includes("compile")) {
    return "Build failed";
  }
  if (msg.includes("runtime missing") || msg.includes("not found")) {
    return "Runtime unavailable";
  }
  return err.message || "Runtime initialization failed";
};

/**
 * Standardized execution service for executing student code inside ECS containers.
 * All executions are routed via the private VPC network.
 */
export const executeCode = async (session, payload, options = {}) => {
  const runId = options.runId || payload.runId || `run_${Date.now().toString(36)}`;

  // 1. Validate session status
  if (!session || session.status !== "running") {
    return {
      success: false,
      status: "FAILED",
      runId,
      output: "",
      error: "Container not running",
    };
  }

  // 2. Resolve runtime endpoint
  const host = getContainerHost(session);
  if (!host) {
    return {
      success: false,
      status: "FAILED",
      runId,
      output: "",
      error: "Container unreachable",
    };
  }

  const port = (await getContainerPort(session.labId)) || session.containerPort || 8080;
  const baseUrl = `http://${host}:${port}`;

  // 3. Resolve the endpoint mapping based on the action
  const action = (payload.action || "").toLowerCase();
  let endpoint = "/execute";
  if (action === "build") {
    endpoint = "/build";
  } else if (action === "format") {
    endpoint = "/format";
  }

  // 4. Send request to the container via the private network
  const { containerMs, backendMs } = getRunTimeouts(payload?.labType || session?.labType);
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), backendMs);

  try {
    const headers = {
      "Content-Type": "application/json",
    };
    if (session.sessionToken) {
      headers["X-Session-Token"] = session.sessionToken;
    }

    console.log(`[ExecutionService] Sending POST request to resolved endpoint: ${baseUrl}${endpoint} (RunId: ${runId})`);

    let execContent = payload.content || payload.code || "";
    let execPath = payload.path;
    let execLanguage = payload.language;
    let execLabType = payload.labType;
    const isPython = payload.language === "python" || (payload.path && payload.path.endsWith(".py"));
    const isInternalPy =
      String(payload.path || "").includes(".vlab_tmp") ||
      payload.path === "/workspace/.hadoop_wrapper.py";
    if (isPython && !isInternalPy && !execContent.includes("_vlab_emit_html")) {
      // Run via a hidden temp runner path so lab_server.py never overwrites the student's .py file with the plot hook.
      let targetContainerPath = "/tmp/workspace/workspace/main.py";
      let targetWorkspaceFallback = "/workspace/main.py";
      try {
        const located = toWorkspacePath(payload.path || "/workspace/main.py");
        targetContainerPath = located.containerPath;
        targetWorkspaceFallback = `/workspace/${located.relative}`;
      } catch (_) {}
      execContent = [
        `exec(compile(${JSON.stringify(PYTHON_PLOT_HOOK_CODE)}, '<vlab_init>', 'exec'))`,
        `import os, sys`,
        `_vlab_target = ${JSON.stringify(targetContainerPath)}`,
        `if not os.path.isfile(_vlab_target) and os.path.isfile(${JSON.stringify(targetWorkspaceFallback)}):`,
        `    _vlab_target = ${JSON.stringify(targetWorkspaceFallback)}`,
        `_vlab_dir = os.path.dirname(_vlab_target)`,
        `if _vlab_dir and os.path.isdir(_vlab_dir):`,
        `    os.chdir(_vlab_dir)`,
        `    if _vlab_dir not in sys.path:`,
        `        sys.path.insert(0, _vlab_dir)`,
        `_vlab_ns = {"__name__": "__main__", "__file__": _vlab_target}`,
        `exec(compile(${JSON.stringify(execContent)}, _vlab_target, "exec"), _vlab_ns)`,
        "",
      ].join("\n");
      execPath = "/workspace/.vlab_tmp/run_py.py";
    }
    const isMatlab =
      payload.language === "matlab" ||
      payload.labType === "matlab" ||
      (payload.path && payload.path.toLowerCase().endsWith(".m"));
    if (isMatlab) {
      execContent = wrapOctaveCode(execContent);
    }
    const isShell =
      payload.language === "shell" ||
      payload.language === "bash" ||
      /\.(?:sh|bash|zsh|bats)$/i.test(payload.path || "");
    if (isShell && typeof execContent === "string") {
      execContent = execContent.replace(/\r\n/g, "\n");
    }
    if (isOracleSqlPayload({ labType: payload.labType || session?.labType, labId: session?.labId, language: payload.language, path: payload.path })) {
      execContent = buildOracleSqlRunnerScript(execContent);
      execPath = "/workspace/.vlab_tmp/run_oracle.sh";
      execLanguage = "shell";
      execLabType = "linux";
    }

    const response = await postJsonNoIdleLimit(`${baseUrl}${endpoint}`, headers, {
      path: execPath,
      content: execContent,
      language: execLanguage,
      stdin: payload.stdin || "",
      labType: execLabType,
      sessionId: session.sessionId,
      timeout: containerMs,
      timeoutMs: containerMs,
    }, controller.signal);

    clearTimeout(timeoutId);

    if (!response.ok) {
      const errorText = await response.text().catch(() => "");
      let parsedJson = null;
      try {
        parsedJson = JSON.parse(errorText);
      } catch (_) {}

      if (parsedJson && typeof parsedJson === "object" && (parsedJson.output !== undefined || parsedJson.error !== undefined || parsedJson.runtimeError !== undefined || parsedJson.syntaxError !== undefined || parsedJson.stderr !== undefined)) {
        const cleanErr = parsedJson.error ? cleanDotnetOutput(parsedJson.error) : "";
        const cleanSyntaxErr = parsedJson.syntaxError ? cleanDotnetOutput(parsedJson.syntaxError) : "";
        const cleanRuntimeErr = parsedJson.runtimeError ? cleanDotnetOutput(parsedJson.runtimeError) : "";
        const cleanStderr = typeof parsedJson.stderr === "string" ? cleanDotnetOutput(parsedJson.stderr) : "";
        return {
          success: false,
          status: "FAILED",
          runId,
          output: parsedJson.output || "",
          plotHtml: null,
          error: mergeExecutionError(cleanErr, cleanSyntaxErr, cleanRuntimeErr, cleanStderr) || `Execution error (HTTP ${response.status})`,
          syntaxError: cleanSyntaxErr,
          runtimeError: cleanRuntimeErr,
          ...(cleanStderr ? { stderr: cleanStderr } : {}),
        };
      }

      throw new Error(`HTTP ${response.status}: ${errorText || "Container error"}`);
    }

    const data = await response.json();

    if (data.output && data.output.includes("BUILD_STARTED")) {
      console.log(`[ExecutionService] Android background build started for session ${session.sessionId}. Starting polling loop...`);
      const startTime = Date.now();
      const timeoutMs = containerMs;
      let completed = false;
      let exitCode = 1;
      let output = "";
      
      const runHttpCmd = async (cmdPath, cmdContent) => {
        try {
          const res = await fetch(`${baseUrl}/execute`, {
            method: "POST",
            headers,
            body: JSON.stringify({
              path: cmdPath,
              content: cmdContent,
              language: "shell",
              labType: "android",
              sessionId: session.sessionId,
            }),
          });
          if (res.ok) {
            const json = await res.json();
            return json.output || "";
          }
        } catch (e) {
          console.warn("[ExecutionService] runHttpCmd failed:", e.message);
        }
        return "";
      };

      while (Date.now() - startTime < timeoutMs) {
        const statusContent = await runHttpCmd("/workspace/read_status.sh", "cat build.status");
        if (statusContent && statusContent.trim() && !statusContent.includes("No such file")) {
          const parsedCode = parseInt(statusContent.trim(), 10);
          if (!isNaN(parsedCode)) {
            exitCode = parsedCode;
            completed = true;
            break;
          }
        }
        await new Promise(resolve => setTimeout(resolve, 3000));
      }
      
      output = await runHttpCmd("/workspace/read_log.sh", "cat build.log");
      if (!output) {
        output = "Failed to read build log from container.";
      }
      
      await runHttpCmd("/workspace/clean_build.sh", "rm -f build.status build.log").catch(() => {});
      
      return {
        success: completed && exitCode === 0,
        status: completed && exitCode === 0 ? "COMPLETED" : "FAILED",
        runId,
        output: output,
        error: completed ? (exitCode === 0 ? null : `Build failed with exit code ${exitCode}`) : `Build did not finish within ${Math.round(timeoutMs / 1000)} s`,
        syntaxError: "",
        runtimeError: completed && exitCode !== 0 ? `exit code ${exitCode}` : "",
        exitCode: completed ? exitCode : null,
        timedOut: !completed,
      };
    }

    let cleanOutput = cleanDotnetOutput(data.output || "");
    let plotHtml = null;
    const plotMatch = cleanOutput.match(/<!-- VLAB_PLOT_START -->([\s\S]*?)<!-- VLAB_PLOT_END -->/);
    if (plotMatch) {
      plotHtml = plotMatch[1].trim();
      cleanOutput = cleanDotnetOutput(
        cleanOutput.replace(/<!-- VLAB_PLOT_START -->[\s\S]*?<!-- VLAB_PLOT_END -->/g, "")
      );
    }

    const cleanErr = data.error ? cleanDotnetOutput(data.error) : null;
    const cleanSyntaxErr = data.syntaxError ? cleanDotnetOutput(data.syntaxError) : "";
    const cleanRuntimeErr = data.runtimeError ? cleanDotnetOutput(data.runtimeError) : "";
    const cleanStderr = typeof data.stderr === "string" ? cleanDotnetOutput(data.stderr) : undefined;

    const timedOut = Boolean(data.timedOut || data.timed_out || data.timeout === true);
    const failed = data.success === false || timedOut;
    const mergedError = failed
      ? mergeExecutionError(cleanErr, cleanSyntaxErr, cleanRuntimeErr, cleanStderr)
      : cleanErr;
    const rawExit = data.exitCode ?? data.exit_code ?? data.returncode;
    const exitCode = Number.isInteger(rawExit) ? rawExit : (data.success !== false ? 0 : null);
    return {
      success: data.success !== false && !timedOut,
      status: timedOut ? "TIMEOUT" : data.success !== false ? "COMPLETED" : "FAILED",
      runId,
      output: cleanOutput,
      plotHtml,
      error: mergedError || (timedOut ? `Execution did not finish within ${Math.round(containerMs / 1000)} s` : null),
      syntaxError: cleanSyntaxErr,
      runtimeError: cleanRuntimeErr,
      stderr: cleanStderr,
      exitCode,
      timedOut,
    };

  } catch (err) {
    clearTimeout(timeoutId);
    console.error(`[ExecutionService] Code execution failed for session ${session.sessionId}:`, err.message);

    if (err?.name === "AbortError") {
      return {
        success: false,
        status: "TIMEOUT",
        runId,
        output: "",
        error: `Execution did not finish within ${Math.round(containerMs / 1000)} s`,
        exitCode: null,
        timedOut: true,
      };
    }
    if (isConnectPhaseError(err)) {
      // Nothing ran: the caller may use another transport.
      return { success: false, status: "FAILED", runId, output: "", error: "Container unreachable", exitCode: null };
    }
    const mappedError = mapExecutionError(err);
    const droppedMidRun =
      mappedError === "Container unreachable" ||
      ["ECONNRESET", "EPIPE"].includes(err?.code || err?.cause?.code) ||
      /socket hang up/i.test(err?.message || "");
    return {
      success: false,
      status: "FAILED",
      runId,
      output: "",
      // Connection lost after the program started: report it, never re-run it elsewhere.
      error: droppedMidRun ? `Execution interrupted: the connection to the lab container was lost (${err.message}). Run again.` : mappedError,
      exitCode: null,
      interrupted: true,
    };
  }
};
