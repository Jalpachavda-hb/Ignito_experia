import { executeCode, getRunTimeouts } from "../services/ExecutionService.js";
import { executeViaSsm, cleanDotnetOutput } from "../services/executeCommandService.js";
import { LogStreamer } from "./LogStreamer.js";
import { getContainerHost, isDirectContainerMode } from "../lib/labTools.js";
import { BrowserManager } from "./BrowserManager.js";
import net from "net";

const checkPort = (host, port, timeout = 1500) => {
  if (!host) return Promise.resolve(false);
  return new Promise((resolve) => {
    const socket = new net.Socket();
    const timer = setTimeout(() => {
      socket.destroy();
      resolve(false);
    }, timeout);
    socket.connect(port, host, () => {
      clearTimeout(timer);
      socket.destroy();
      resolve(true);
    });
    socket.on("error", () => {
      clearTimeout(timer);
      socket.destroy();
      resolve(false);
    });
  });
};

// Remember sessions whose direct HTTP agent is unreachable so subsequent runs go straight
// to SSM instead of paying the failed-HTTP (or 1.5s port probe) penalty on every click.
const HTTP_UNREACHABLE_TTL_MS = Number(process.env.HTTP_UNREACHABLE_TTL_MS || 5 * 60 * 1000);
const httpUnreachable = new Map(); // sessionId -> markedAt

const isHttpKnownUnreachable = (sessionId) => {
  const at = httpUnreachable.get(sessionId);
  if (!at) return false;
  if (Date.now() - at > HTTP_UNREACHABLE_TTL_MS) {
    httpUnreachable.delete(sessionId);
    return false;
  }
  return true;
};
const markHttpUnreachable = (sessionId, reason) => {
  console.warn(`[ExecuteCommand] HTTP agent unreachable for ${sessionId} (${reason}); using SSM for next ${Math.round(HTTP_UNREACHABLE_TTL_MS / 1000)}s`);
  httpUnreachable.set(sessionId, Date.now());
};

export class ExecutionUnavailableError extends Error {
  constructor(message = "No lab container is running for this session, so the code cannot be executed. Restart the lab and try again.") {
    super(message);
    this.code = "EXECUTION_ENVIRONMENT_UNAVAILABLE";
  }
}

export class ExecuteCommand {
  static async execute(session, runId, payload) {
    const host = getContainerHost(session);
    // Real Container Mode if taskArn is defined (local development can connect to ECS container)
    // Mock Mode is only for local standalone testing if no container task exists
    // No ECS task = no execution environment. This used to return simulated Selenium logs and a
    // fake "Test Passed" result for every lab; it now fails honestly.
    if (!session.taskArn) {
      throw new ExecutionUnavailableError();
    }

    // Real ECS Container Execution Pipeline
    let finalPayload = payload;
    const isTesting = payload.labType === "testing";
    const executionMode = payload.executionMode || "gui";

    if (isTesting) {
      finalPayload = { ...payload };
      let code = finalPayload.content || "";

      console.log(`[ExecuteCommand] Original code:`, code);

      // 1. Robust environment-aware ChromeDriver path replacement (matches any setProperty path value)
      code = code.replace(
        /System\.setProperty\(\s*(['"])webdriver\.chrome\.driver\1\s*,\s*(['"])[^'"]+\2\s*\)/g,
        'System.setProperty("webdriver.chrome.driver", System.getenv("CHROMEDRIVER_PATH") != null ? System.getenv("CHROMEDRIVER_PATH") : "/usr/bin/chromedriver")'
      );

      // 2. Automatically maximize the Chrome window to fill the RDP display
      code = code.replace(
        /([a-zA-Z0-9_]+)\s*=\s*new\s+ChromeDriver\(([^)]*)\)/g,
        '$1 = new ChromeDriver($2);\n            $1.manage().window().maximize()'
      );

      // 3. Headless & Container compatibility options injection
      const match = code.match(/\bChromeOptions\s+([a-zA-Z0-9_]+)\s*=\s*new\s+ChromeOptions\(\)/);
      if (match) {
        const varName = match[1];
        
        // Inject required Docker sandbox settings
        if (!code.includes("--no-sandbox")) {
          const target = match[0];
          code = code.replace(target, `${target};\n            ${varName}.addArguments("--no-sandbox")`);
        }
        if (!code.includes("--disable-dev-shm-usage")) {
          const target = match[0];
          code = code.replace(target, `${target};\n            ${varName}.addArguments("--disable-dev-shm-usage")`);
        }

        // Inject Headless Mode argument if requested
        if (executionMode === "headless") {
          const target = match[0];
          code = code.replace(target, `${target};\n            ${varName}.addArguments("--headless=new")`);
        }
      }

      console.log(`[ExecuteCommand] Transformed code:`, code);
      finalPayload.content = code;
    }

    if (isTesting) {
      if (executionMode === "gui") {
        LogStreamer.sendRunLog(runId, "Execution Mode : GUI", "stdout");
        LogStreamer.sendRunLog(runId, "Display         : :99", "stdout");
        LogStreamer.sendRunLog(runId, "Viewer          : open the Browser desktop panel", "stdout");
        LogStreamer.sendRunLog(runId, "Launching Chrome...", "stdout");
      } else {
        LogStreamer.sendRunLog(runId, "Execution Mode : Headless", "stdout");
        LogStreamer.sendRunLog(runId, "Launching Chrome", "stdout");
        LogStreamer.sendRunLog(runId, "Running without GUI", "stdout");
      }
    } else {
      LogStreamer.sendRunLog(runId, "Connecting to container...", "status");
    }

    try {
      LogStreamer.sendRunLog(runId, `> Initiating execution on container: ${payload.path}...`, "stdout");
      
      const { FileSync } = await import("./FileSync.js");

      if (isTesting) {
        // Write modified code temporarily for compilation and run
        await FileSync.syncFile(session, finalPayload.path, finalPayload.content);
      }

      let result;
      const port = session.containerPort || 8080;
      const t0 = Date.now();
      let via = "http";

      const runSsm = async (reason) => {
        via = "ssm";
        console.log(`[ExecuteCommand] Using SSM for ${session.sessionId}: ${reason}`);
        const { containerMs } = getRunTimeouts(finalPayload.labType || session?.labType);
        return executeViaSsm(session, { ...finalPayload, timeoutMs: containerMs });
      };

      if (isHttpKnownUnreachable(session.sessionId)) {
        // Already proved unreachable recently: skip the probe and go straight to SSM.
        result = await runSsm("HTTP agent marked unreachable (cached)");
      } else if (!(await checkPort(host, port, isDirectContainerMode() ? 1000 : 1500))) {
        // Fast TCP probe (≤1–1.5s) instead of letting fetch hang on an unreachable private IP.
        markHttpUnreachable(session.sessionId, `port ${host}:${port} closed`);
        result = await runSsm("port probe failed");
      } else {
        try {
          console.log(`[ExecuteCommand] Direct HTTP: http://${host}:${port}`);
          result = await executeCode(session, finalPayload, { runId });
          if (!result.success && (result.error === "Container unreachable" || result.error === "Runtime initialization failed")) {
            throw new Error(result.error);
          }
        } catch (directErr) {
          markHttpUnreachable(session.sessionId, directErr.message);
          result = await runSsm(`HTTP execution failed: ${directErr.message}`);
        }
      }

      console.log(`[ExecuteCommand] [TIMING] Session: ${session.sessionId} | via=${via} | ${Date.now() - t0}ms`);

      if (result.output && !result.plotHtml && result.output.includes("<!-- VLAB_PLOT_START -->")) {
        const plotMatch = result.output.match(/<!-- VLAB_PLOT_START -->([\s\S]*?)<!-- VLAB_PLOT_END -->/);
        if (plotMatch) {
          result.plotHtml = plotMatch[1].trim();
          result.output = result.output.replace(/<!-- VLAB_PLOT_START -->[\s\S]*?<!-- VLAB_PLOT_END -->/g, "").replace(/^\n+/, "").trimEnd();
        }
      }

      if (result.output) {
        result.output = cleanDotnetOutput(result.output);
        const lines = result.output.split("\n");
        for (const line of lines) {
          if (line.trim()) {
            LogStreamer.sendRunLog(runId, line, "stdout");
          }
        }
      }

      if (result.error) {
        result.error = cleanDotnetOutput(result.error);
        if (result.error) {
          LogStreamer.sendRunLog(runId, result.error, "stderr");
        }
      }

      if (result.success !== false) {
        if (isTesting && executionMode === "headless") {
          LogStreamer.sendRunLog(runId, "Execution completed successfully", "stdout");
        }
        LogStreamer.sendRunLog(runId, "🟢 Test Completed Successfully", "status");
      } else {
        LogStreamer.sendRunLog(runId, "🔴 Test Failed", "status");
      }

      return result;
    } catch (err) {
      LogStreamer.sendRunLog(runId, `Execution error: ${err.message}`, "stderr");
      LogStreamer.sendRunLog(runId, "🔴 Test Failed", "status");
      return { success: false, error: err.message, output: "" };
    } finally {
      if (isTesting) {
        try {
          const { FileSync } = await import("./FileSync.js");
          // Restore original student code
          await FileSync.syncFile(session, payload.path, payload.content);
        } catch (restoreErr) {
          console.error("[ExecuteCommand] Failed to restore original code file:", restoreErr.message);
        }
      }
    }
  }
}
