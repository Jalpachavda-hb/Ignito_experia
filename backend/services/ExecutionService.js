import http from "node:http";
import { getContainerPort, getContainerHost } from "../lib/labTools.js";
import { ENV } from "../config/env.js";
import { PYTHON_PLOT_HOOK_CODE } from "../lib/pythonPlotHook.js";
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

// Container execution limit (what the student gets) and how long the backend waits for it.
export const getRunTimeouts = () => {
  const containerMs = ENV.runTimeoutMs || ENV.executeCommandTimeout || 360000;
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
  const { containerMs, backendMs } = getRunTimeouts();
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
    const isPython = payload.language === "python" || (payload.path && payload.path.endsWith(".py"));
    if (isPython && !execContent.includes("_vlab_emit_html")) {
      const pythonHookInline = `exec(compile(${JSON.stringify(PYTHON_PLOT_HOOK_CODE)}, '<vlab_init>', 'exec'))\n`;
      execContent = pythonHookInline + execContent;
    }

    const response = await postJsonNoIdleLimit(`${baseUrl}${endpoint}`, headers, {
      path: payload.path,
      content: execContent,
      language: payload.language,
      stdin: payload.stdin || "",
      labType: payload.labType,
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
