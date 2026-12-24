import { ok } from "../lib/apigw.js";
import { badRequest, forbidden, notFound, HttpError } from "../lib/errors.js";
import { isWorkspaceReady } from "../lib/workspaceState.js";
import { getSession } from "../services/sessionRepository.js";
import { createRun, getRun, completeRun } from "../services/runRepository.js";
import { getFile, upsertFile } from "../services/fileRepository.js";
import { toWorkspacePath } from "../lib/workspacePath.js";
import { readFromContainer } from "../services/containerClient.js";
import { resolveLabType } from "../lib/labTypeMapper.js";
import { validateFile } from "../utils/validation.js";
import { ENV } from "../config/env.js";
import { getRunTimeouts } from "../services/ExecutionService.js";

// Modular Production Pipeline Imports
import { SessionManager } from "../execution/SessionManager.js";
import { FileSync } from "../execution/FileSync.js";
import { RuntimeResolver } from "../runtime/RuntimeResolver.js";
import { BrowserManager } from "../execution/BrowserManager.js";
import { LogStreamer } from "../execution/LogStreamer.js";
import { ExecuteCommand } from "../execution/ExecuteCommand.js";
import { PYTHON_PLOT_HOOK_CODE } from "../lib/pythonPlotHook.js";
import { isMvcSession } from "./mvc.js";
import { isDotnetConsoleRun, shapeDotnetConsoleResult } from "../services/dotnetConsoleResult.js";
import { isCicdYamlRun, shapeCicdRunResult } from "../services/cicdRunOutput.js";
import { isDockerRun, shapeDockerRunResult } from "../services/dockerRunOutput.js";

export const runsCreateHandler = async ({ body, auth }) => {
  const sessionId = body?.sessionId || body?.session_id;
  const filePath = body?.path || body?.filePath;
  const language = body?.language;
  const content = body?.content || body?.code;
  const executionMode = body?.executionMode === "headless" ? "headless" : "gui";

  if (!sessionId) throw badRequest("sessionId is required");

  // 1. Session & Container Validation
  const session = await SessionManager.validateSession(sessionId, auth);

  // ASP.NET Core MVC labs (by lab configuration, not by file names) have their own Build / Run /
  // Open View workflow (handlers/mvc.js). The console path would run "dotnet run" and wait for a
  // web server that never exits.
  if (isMvcSession(session)) {
    throw new HttpError("This is an ASP.NET Core MVC lab: use Build, Run and Open View.", 409, { code: "USE_MVC_WORKFLOW", retryable: false });
  }

  // ECS RUNNING is not "workspace ready": the starter bootstrap may still be extracting.
  if (session.taskArn && !isWorkspaceReady(session)) {
    throw new HttpError("The lab workspace is still initializing. Run again in a moment.", 409, { code: "WORKSPACE_INITIALIZING", retryable: true });
  }

  // 2. Resolve Lab Runtime
  const labType = resolveLabType({
    labId: session.labId,
    language,
    labType: body?.labType,
  });

  // One active run per session: a second click or a retried request never starts a duplicate.
  const slot = claimRunSlot(sessionId, labType);
  let handedOff = false;
  try {
  
  // Resolve runtime config from resolvers
  const runtimeConfig = RuntimeResolver.resolve(labType, language);

  let code = content || "";
  if (!code && filePath) {
    // (A fallback that read the backend host's own ../workspace folder was removed: code only
    // ever runs in the session's container.)
    try {
      code = await readFromContainer(session, filePath);
    } catch (err) {
      console.warn(`[runsCreateHandler] Failed to read from container: ${err.message}`);
    }
  }

  // Fallback to DB file content if not found anywhere
  if (!code && filePath) {
    const file = await getFile(sessionId, filePath);
    if (file) code = file.content;
  }

  const isAndroid = labType === "android" || session.labId === "android" || session.labId === "mobile-app-lab";
  if (!code && !isAndroid) throw badRequest("content or saved file path is required");

  // Enforce runtime-specific validation before running
  if (filePath && !isAndroid) {
    const validation = validateFile(filePath, code, labType, { isRun: true });
    if (!validation.valid) {
      return ok({
        runId: `run_err_${Date.now()}`,
        status: "FAILED",
        output: "",
        error: validation.error,
        syntaxError: validation.error,
        runtimeError: validation.error,
        success: false,
      });
    }
  }

  // 3. File Synchronization. For container sessions the code that runs is also the code that is
  // saved (session store + container + MySQL), so what ran is what reopens.
  if (filePath && code) {
    let workspacePath = null;
    try {
      workspacePath = toWorkspacePath(filePath).workspacePath;
    } catch (_) {
      workspacePath = null;
    }
    if (session.taskArn && workspacePath && labType !== "testing") {
      try {
        await upsertFile(sessionId, { path: workspacePath, content: code, language });
      } catch (err) {
        console.warn(`[runsCreateHandler] Pre-run save failed for ${sessionId}: ${err.message}`);
        return ok({
          runId: `run_err_${Date.now()}`,
          status: "FAILED",
          output: "",
          error: `Your code could not be synced to the lab workspace, so it was not run: ${err.message}`,
          syntaxError: "",
          runtimeError: "",
          success: false,
        });
      }
    } else {
      await FileSync.syncFile(session, filePath, code);
    }
  }

  const isDataScience = labType === "datascience" || labType === "data-science" || session.labId === "data-science-lab";
  const isPython = language === "python" || (filePath && filePath.endsWith(".py")) || labType === "python" || (session.labId && session.labId.includes("python"));
  if (isPython && !isDataScience) {
    await FileSync.syncFile(session, "/workspace/sitecustomize.py", PYTHON_PLOT_HOOK_CODE).catch((e) => {
      console.warn("[runsCreateHandler] Failed to sync sitecustomize.py:", e.message);
    });
  }

  // 4. Create database run record
  const run = await createRun({ sessionId, labType, userId: session.userId });
  slot.runId = run.runId;

  const resolvedDotnetSubtype = String(
    body?.dotnetSubtype || session?.dotnetSubtype || session?.subtype || session?.Subtype || ""
  ).toLowerCase().trim();

  let payload = {
    path: filePath,
    language,
    content: code,
    labType,
    action: body?.action,
    stdin: body?.stdin,
    executionMode,
    dotnetSubtype: resolvedDotnetSubtype,
  };

  // Process wrapper transformation for Hadoop (if required)
  if (labType === "big-data" && language === "java") {
    const classNameMatch = code.match(/public\s+class\s+([a-zA-Z0-9_]+)/);
    const className = classNameMatch ? classNameMatch[1] : "Main";
    const b64Code = Buffer.from(code).toString('base64');
    const wrapperContent = `
import os
import base64
import subprocess
import glob

try:
    code = base64.b64decode("${b64Code}").decode('utf-8')
    with open('/workspace/${className}.java', 'w') as f:
        f.write(code)

    print("----- COMPILING JAVA -----")
    os.environ['HADOOP_CLASSPATH'] = subprocess.check_output(['hadoop', 'classpath']).decode().strip()
    subprocess.check_output(['javac', '-classpath', os.environ['HADOOP_CLASSPATH'], '-d', '.', f'/workspace/{className}.java'], stderr=subprocess.STDOUT)
    
    print("----- CREATING HADOOP JAR -----")
    subprocess.check_output(['jar', '-cvf', 'job.jar', f'{className}.class'], stderr=subprocess.STDOUT)
    for cls in glob.glob('*.class'):
        if cls != f'{className}.class':
            subprocess.check_output(['jar', '-uvf', 'job.jar', cls], stderr=subprocess.STDOUT)

    print("----- HADOOP JOB EXECUTION START -----")
    output = subprocess.check_output(['hadoop', 'jar', 'job.jar', className], stderr=subprocess.STDOUT)
    print(output.decode())
    print("----- HADOOP JOB EXECUTION COMPLETE -----")
except subprocess.CalledProcessError as e:
    if hasattr(e, 'output') and e.output:
        print(f"\\n[EXECUTION ERROR]:\\n{e.output.decode()}")
    else:
        print(f"\\n[EXECUTION ERROR]: {e}")
except Exception as e:
    print(f"\\n[ERROR]: {str(e)}")
`;
    payload = {
      path: "/workspace/.hadoop_wrapper.py",
      language: "python",
      content: wrapperContent,
      labType: "big-data"
    };
  }

  // 5. Execution Coordination
  if (labType === "testing") {
    // Execute inside container asynchronously
    handedOff = true;
    (async () => {
      try {
        const result = await ExecuteCommand.execute(session, run.runId, payload);
        await completeRun(run.runId, result);
      } catch (err) {
        console.error("[runsCreateHandler] Async execution failed:", err);
        await completeRun(run.runId, { success: false, output: "", error: err.message || "Execution failed" }).catch(() => {});
      } finally {
        LogStreamer.completeRunLogs(run.runId);
        releaseRunSlot(sessionId, slot);
      }
    })();

    // Resolve VNC browser URL and SSE logs endpoint
    const browserUrl = BrowserManager.getBrowserUrl(session);
    return ok({
      success: true,
      runId: run.runId,
      sessionId,
      executionMode,
      viewerUrl: executionMode === "gui" ? browserUrl : null,
      browser: {
        url: browserUrl,
        connected: true,
        title: "Ignito VLab Dashboard"
      },
      logs: {
        streamUrl: `/api/runs/${run.runId}/logs`
      }
    });
  }

  // Non-Selenium execution (Java, Python, .NET, Linux, Hadoop, etc.). The execution keeps running
  // after this request returns; its result is stored on the run record.
  const execution = (async () => {
    let result;
    try {
      result = await ExecuteCommand.execute(session, run.runId, payload);
    } catch (err) {
      result = {
        success: false,
        output: "",
        error: err.message || "Execution failed",
        syntaxError: "",
        runtimeError: err.message || "Execution failed",
        exitCode: null,
      };
    }
    // .NET Console: one Run = compile + execute. A compile error is reported as a build failure
    // with parsed diagnostics (never as a successful or "running" program).
    if (isDotnetConsoleRun(payload, labType)) {
      result = shapeDotnetConsoleResult(result, { filePath: payload.path });
    }
    if (isCicdYamlRun(payload, labType)) {
      result = shapeCicdRunResult(result, { filePath: payload.path, content: payload.content });
    }
    if (isDockerRun(payload, labType)) {
      result = shapeDockerRunResult(result, { filePath: payload.path, content: payload.content });
    }
    await completeRun(run.runId, result).catch((e) => console.error("[runsCreateHandler] completeRun failed:", e.message));
    LogStreamer.completeRunLogs(run.runId);
    return result;
  })().finally(() => releaseRunSlot(sessionId, slot));
  handedOff = true;

  // Answer within runSyncWaitMs (below the usual 60 s proxy timeout). A first .NET run (NuGet
  // restore + build) can take minutes: then the client polls GET /runs/:runId instead of the
  // request being cut off by a proxy and the student clicking Run again.
  let waitTimer;
  const outcome = await Promise.race([
    execution,
    new Promise((resolve) => { waitTimer = setTimeout(() => resolve(RUN_STILL_ACTIVE), ENV.runSyncWaitMs); }),
  ]).finally(() => clearTimeout(waitTimer));

  if (outcome === RUN_STILL_ACTIVE) {
    return {
      statusCode: 202,
      headers: {},
      body: {
        success: true,
        runId: run.runId,
        status: "RUNNING",
        pollUrl: `/api/runs/${run.runId}`,
        timeoutMs: getRunTimeouts(labType).backendMs,
      },
    };
  }
  return ok(formatRunResult(run.runId, outcome));
  } finally {
    if (!handedOff) releaseRunSlot(sessionId, slot);
  }
};

const RUN_STILL_ACTIVE = Symbol("run-still-active");

const statusOf = (result) => (result.timedOut || result.status === "TIMEOUT" ? "TIMEOUT" : result.success ? "COMPLETED" : "FAILED");

const formatRunResult = (runId, result) => ({
  runId,
  status: statusOf(result),
  output: result.output,
  plotHtml: result.plotHtml || null,
  error: result.error,
  syntaxError: result.syntaxError || "",
  runtimeError: result.runtimeError || "",
  stderr: result.stderr,
  exitCode: result.exitCode ?? null,
  timedOut: Boolean(result.timedOut || result.status === "TIMEOUT"),
  success: Boolean(result.success),
  ...runPhaseFields(result),
});

// Build/run phase of a compiled-language run (.NET Console): only present when known.
export const runPhaseFields = (result) => ({
  ...(result?.phase ? { phase: result.phase } : {}),
  ...(typeof result?.buildFailed === "boolean" ? { buildFailed: result.buildFailed } : {}),
  ...(Array.isArray(result?.diagnostics) ? { diagnostics: result.diagnostics } : {}),
});

// One active run per session. In-process only: correct for the current single pm2 process; a
// multi-process deployment needs a conditional write on the runs table instead.
const activeRuns = new Map(); // sessionId -> { runId, startedAt }

const claimRunSlot = (sessionId, labType = null) => {
  const current = activeRuns.get(sessionId);
  const staleAfterMs = getRunTimeouts(labType).backendMs * 2;
  if (current && Date.now() - current.startedAt < staleAfterMs) {
    throw new HttpError("A run is already in progress for this lab. Wait for it to finish.", 409, {
      code: "RUN_IN_PROGRESS",
      runId: current.runId,
      retryable: true,
    });
  }
  const slot = { runId: null, startedAt: Date.now() };
  activeRuns.set(sessionId, slot);
  return slot;
};

const releaseRunSlot = (sessionId, slot) => {
  if (activeRuns.get(sessionId) === slot) activeRuns.delete(sessionId);
};

export const runsGetHandler = async ({ pathParameters, auth }) => {
  const runId = pathParameters?.runId;
  const run = await getRun(runId);
  if (!run) throw notFound("Run not found");

  // Ownership from the run record itself (the session record is deleted when a lab stops).
  let ownerId = run.userId;
  if (ownerId === undefined || ownerId === null) {
    const session = await getSession(run.sessionId);
    ownerId = session?.userId;
  }
  if (auth.role !== "Super Admin" && (ownerId === undefined || ownerId === null || String(ownerId) !== String(auth.userId))) {
    throw forbidden("You do not own this run");
  }

  return ok({
    runId: run.runId,
    sessionId: run.sessionId,
    status: run.status,
    success: run.success,
    output: run.output || "",
    plotHtml: run.plotHtml || null,
    error: run.error || run.runtimeError || "",
    syntaxError: run.syntaxError || "",
    runtimeError: run.runtimeError || "",
    stderr: run.stderr,
    exitCode: run.exitCode ?? null,
    timedOut: Boolean(run.timedOut),
    ...runPhaseFields(run),
  });
};

/** Legacy frontend alias: POST /run */
export const runLegacyHandler = async (parsed) => {
  const sessionId =
    parsed.headers?.["x-session-id"] || parsed.queryStringParameters?.sessionId;
  return runsCreateHandler({
    ...parsed,
    body: {
      ...(parsed.body || {}),
      sessionId,
      path: parsed.body?.path,
      language: parsed.body?.language,
      content: parsed.body?.content,
      stdin: parsed.body?.stdin,
      action: parsed.body?.action,
      dotnetSubtype: parsed.body?.dotnetSubtype,
    },
  });
};
