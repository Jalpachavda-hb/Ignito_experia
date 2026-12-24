// ASP.NET Core MVC lab runtime: Build, Run (start Kestrel and wait until it answers), Stop,
// status and logs, per lab session. The application runs inside the session's existing ECS task
// (no new task per click) and is reached only through the authenticated preview proxy
// (mvcPreviewProxy.js): directly when the API server can connect to the application port, otherwise
// through the container execution channel ("tunnel", previewTunnel.js), so no port has to be
// opened in the task's network rules.
//
// Build state and application state are separate: a successful build never means "running",
// and "running" is only reported after the application answered HTTP inside the container.
//
// One MVC operation (build / run / stop) at a time per session; a second click gets 409
// MVC_OPERATION_IN_PROGRESS. The guard is in-process, like activeRuns in handlers/runs.js:
// correct for the single pm2 process production runs (see lib/workspaceState.js).

import crypto from "node:crypto";
import { HttpError } from "../../lib/errors.js";
import {
  buildScript,
  runScript,
  stopScript,
  statusScript,
  parseScriptOutput,
  parseBuildDiagnostics,
  SCRIPT_ERROR_MESSAGES,
  ROOT_PROBE_FILE,
} from "./mvcScripts.js";

export const BUILD_STATUS = Object.freeze({
  NOT_STARTED: "not_started",
  BUILDING: "building",
  SUCCEEDED: "succeeded",
  FAILED: "failed",
});

export const APP_STATUS = Object.freeze({
  NOT_STARTED: "not_started",
  STARTING: "starting",
  RUNNING: "running",
  STOPPING: "stopping",
  STOPPED: "stopped",
  FAILED: "failed", // could not start (build error, crash during startup, timeout, port in use)
  RUNTIME_ERROR: "runtime_error", // was running, then the process died
  UNREACHABLE: "unreachable", // legacy (before the tunnel transport); kept for stored records
});

const MAX_BUILD_OUTPUT = 200 * 1024;
const MAX_LOG_OUTPUT = 64 * 1024;
const RESERVED_PORTS = new Set([22, 5900, 6080, 8888]);
/** Port Kestrel is asked to use when nothing is configured. Internal to the container only. */
export const DEFAULT_APP_PORT = 5000;

const tail = (text, max) => {
  const s = String(text || "");
  return s.length > max ? `…(truncated)\n${s.slice(s.length - max)}` : s;
};

const freshState = () => ({
  operation: null,
  root: null,
  project: null,
  build: { status: BUILD_STATUS.NOT_STARTED },
  app: { status: APP_STATUS.NOT_STARTED },
  port: null,
  transport: null,
});

/**
 * @param deps.exec           (session, script, { kind }) => Promise<{ output, exitCode, error, success }>
 * @param deps.writeProbe     (session, relativePath, content) => Promise<void>   (same path as file saves)
 * @param deps.syncPending    (sessionId) => Promise<{ pending: string[] }>
 * @param deps.resolvePort    (session) => Promise<number>  (throws HttpError when not configured)
 * @param deps.probeReachable (session, port) => Promise<{ ok: boolean, status?: number, error?: string }>
 *                            (ok = the API server can connect directly; otherwise the tunnel is used)
 * @param deps.probeTunnel    (session, port) => Promise<{ ok, status?, error? }>   one request over the tunnel
 * @param deps.onAppChanged   (sessionId) => void   the app was (re)started or stopped (drops caches)
 * @param deps.persist        (sessionId, { mvcApp }) => Promise<void>
 * @param deps.startTimeoutMs number
 */
export const createMvcRuntime = (deps) => {
  const now = deps.now || (() => Date.now());
  const states = new Map();

  const stateOf = (sessionId) => {
    let st = states.get(sessionId);
    if (!st) {
      st = freshState();
      states.set(sessionId, st);
    }
    return st;
  };

  const persistApp = (sessionId, st) => {
    if (!deps.persist) return;
    const { status, startedAt = null, readyAt = null } = st.app;
    Promise.resolve(deps.persist(sessionId, { mvcApp: { status, port: st.port, transport: st.transport, startedAt, readyAt } })).catch((err) =>
      console.warn(`[MvcRuntime] persist failed for ${sessionId}: ${err.message}`),
    );
  };

  const setApp = (sessionId, st, patch) => {
    st.app = { ...patch };
    persistApp(sessionId, st);
  };

  /** Client view. Never contains the container host or the internal port. */
  const view = (sessionId) => {
    const st = stateOf(sessionId);
    const { operation, build, app, project } = st;
    return {
      sessionId,
      project,
      operation: operation ? { id: operation.id, kind: operation.kind, phase: operation.phase, startedAt: operation.startedAt } : null,
      build: { ...build },
      app: { ...app },
      previewAvailable: app.status === APP_STATUS.RUNNING,
    };
  };

  const beginOperation = (sessionId, kind, work) => {
    const st = stateOf(sessionId);
    if (st.operation) {
      throw new HttpError(
        st.operation.kind === kind
          ? `${kind === "build" ? "A build" : kind === "run" ? "A run" : "A stop"} is already in progress for this lab.`
          : `Wait for the current ${st.operation.kind} to finish.`,
        409,
        { code: "MVC_OPERATION_IN_PROGRESS", operation: st.operation.kind, retryable: true },
      );
    }
    const op = { id: crypto.randomUUID(), kind, phase: "syncing", startedAt: new Date(now()).toISOString() };
    st.operation = op;
    op.promise = (async () => {
      try {
        await work(st, op);
      } catch (err) {
        console.error(`[MvcRuntime] ${kind} failed for ${sessionId}:`, err);
        if (kind === "build") {
          st.build = { ...st.build, status: BUILD_STATUS.FAILED, finishedAt: new Date(now()).toISOString(), errorCode: err.code || err.extra?.code || "BUILD_ERROR", message: err.message };
        } else if (kind === "run") {
          setApp(sessionId, st, { status: APP_STATUS.FAILED, errorCode: err.code || err.extra?.code || "START_ERROR", message: err.message, finishedAt: new Date(now()).toISOString() });
        }
      } finally {
        if (st.operation === op) st.operation = null;
      }
      return view(sessionId);
    })();
    return op;
  };

  // Push saves that only reached the session store, then make sure the scripts look in the
  // folder the editor's saves are written to.
  const prepareWorkspace = async (session, st, op) => {
    op.phase = "syncing";
    const sync = await deps.syncPending(session.sessionId);
    if (sync?.pending?.length) {
      const err = new Error(`These files could not be copied into the lab container, so the project was not built: ${sync.pending.join(", ")}. Save again, then retry.`);
      err.code = "WORKSPACE_SYNC_FAILED";
      throw err;
    }
    if (st.root) return { root: st.root, probe: "" };
    const probe = crypto.randomBytes(12).toString("hex");
    try {
      await deps.writeProbe(session, ROOT_PROBE_FILE, probe);
      return { root: "", probe };
    } catch (err) {
      console.warn(`[MvcRuntime] workspace probe failed for ${session.sessionId}: ${err.message}`);
      return { root: "", probe: "" };
    }
  };

  const execScript = async (session, kind, script) => {
    const res = await deps.exec(session, script, { kind });
    const parsed = parseScriptOutput(res?.output || "");
    return { res: res || {}, parsed };
  };

  const rememberDiscovery = (st, facts) => {
    if (facts.root) st.root = facts.root;
    if (facts.project) st.project = facts.project;
  };

  const scriptProblem = (parsed, res) => {
    const code = parsed.facts.error;
    if (code) {
      let message = SCRIPT_ERROR_MESSAGES[code] || code;
      if (code === "MULTIPLE_PROJECTS" && parsed.candidates.length) message += ` Found: ${parsed.candidates.join(", ")}.`;
      return { code, message, candidates: parsed.candidates };
    }
    // Nothing at all came back from the script: it never ran.
    if (!res.success && Object.keys(parsed.facts).length === 0) {
      return {
        code: "CONTAINER_UNAVAILABLE",
        message: `The lab container could not run the command: ${res.error || "no result was returned"}`,
      };
    }
    return null;
  };

  const applyBuildResult = (st, parsed, res, startedAt) => {
    const finishedAt = new Date(now()).toISOString();
    const durationMs = now() - Date.parse(startedAt);
    const problem = scriptProblem(parsed, res);
    if (problem && parsed.facts.build_exit === undefined) {
      st.build = { status: BUILD_STATUS.FAILED, startedAt, finishedAt, durationMs, errorCode: problem.code, message: problem.message, candidates: problem.candidates, errors: [], warnings: [], errorCount: 0, warningCount: 0, output: tail(parsed.other || res.error || "", MAX_BUILD_OUTPUT), project: st.project };
      return false;
    }
    if (parsed.facts.build_reused === "1") {
      // Sources unchanged since the last successful build: keep its output.
      if (st.build.status !== BUILD_STATUS.SUCCEEDED) {
        st.build = { status: BUILD_STATUS.SUCCEEDED, startedAt, finishedAt, durationMs, exitCode: 0, errors: [], warnings: [], errorCount: 0, warningCount: 0, output: "Build is up to date (no source changes since the last successful build).", project: st.project, upToDate: true };
      }
      return true;
    }
    const exitCode = Number(parsed.facts.build_exit);
    const diagnostics = parseBuildDiagnostics(parsed.buildOutput, st.root || "");
    const ok = exitCode === 0 && diagnostics.errors.length === 0;
    let errorCode = null;
    let message = `Build succeeded${diagnostics.warnings.length ? ` with ${diagnostics.warnings.length} warning(s)` : ""}.`;
    if (!ok) {
      if (diagnostics.restoreFailed) {
        errorCode = "RESTORE_FAILED";
        message = "Package restore failed: the NuGet packages this project needs could not be downloaded or resolved.";
      } else if (diagnostics.errors.length) {
        errorCode = "COMPILATION_FAILED";
        message = `Build failed with ${diagnostics.errors.length} error(s).`;
      } else {
        errorCode = "BUILD_FAILED";
        message = `Build failed (dotnet build exit code ${Number.isFinite(exitCode) ? exitCode : "unknown"}).`;
      }
    }
    st.build = {
      status: ok ? BUILD_STATUS.SUCCEEDED : BUILD_STATUS.FAILED,
      startedAt,
      finishedAt,
      durationMs,
      exitCode: Number.isFinite(exitCode) ? exitCode : null,
      project: st.project,
      errors: diagnostics.errors,
      warnings: diagnostics.warnings,
      errorCount: diagnostics.errors.length,
      warningCount: diagnostics.warnings.length,
      restoreFailed: diagnostics.restoreFailed,
      errorCode,
      message,
      output: tail(parsed.buildOutput, MAX_BUILD_OUTPUT),
    };
    return ok;
  };

  // ------------------------------------------------------------------ public operations

  const build = (session, { projectHint = "" } = {}) => {
    const sessionId = session.sessionId;
    return beginOperation(sessionId, "build", async (st, op) => {
      const startedAt = new Date(now()).toISOString();
      const ws = await prepareWorkspace(session, st, op);
      op.phase = "building";
      st.build = { status: BUILD_STATUS.BUILDING, startedAt };
      const { res, parsed } = await execScript(session, "build", buildScript({ ...ws, projectHint }));
      rememberDiscovery(st, parsed.facts);
      applyBuildResult(st, parsed, res, startedAt);
    });
  };

  const run = (session, { restart = false, projectHint = "" } = {}) => {
    const sessionId = session.sessionId;
    return beginOperation(sessionId, "run", async (st, op) => {
      const startedAt = new Date(now()).toISOString();
      const previousApp = st.app;
      const port = await deps.resolvePort(session);
      st.port = port;
      st.transport = null;
      deps.onAppChanged?.(sessionId);
      const ws = await prepareWorkspace(session, st, op);

      // 1. Build (skipped by the container when the sources did not change since the last build).
      op.phase = "building";
      const buildStartedAt = new Date(now()).toISOString();
      const prevBuild = st.build;
      st.build = { ...prevBuild, status: BUILD_STATUS.BUILDING, startedAt: buildStartedAt };
      const built = await execScript(session, "build", buildScript({ ...ws, projectHint, ifStale: true }));
      rememberDiscovery(st, built.parsed.facts);
      if (built.parsed.facts.build_reused === "1") st.build = prevBuild.status === BUILD_STATUS.SUCCEEDED ? prevBuild : st.build;
      const buildOk = applyBuildResult(st, built.parsed, built.res, buildStartedAt);
      if (!buildOk) {
        setApp(sessionId, st, {
          status: APP_STATUS.FAILED,
          startedAt,
          finishedAt: new Date(now()).toISOString(),
          errorCode: st.build.errorCode === "RESTORE_FAILED" ? "RESTORE_FAILED" : st.build.errorCode || "BUILD_FAILED",
          message: `The application was not started: ${st.build.message}`,
        });
        return;
      }

      // 2. Start Kestrel (or keep the instance that already runs this exact code).
      op.phase = "starting";
      setApp(sessionId, st, { status: APP_STATUS.STARTING, startedAt });
      const started = await execScript(
        session,
        "run",
        runScript({ root: st.root || "", projectHint, port, restart, startTimeoutSec: Math.round((deps.startTimeoutMs || 90000) / 1000) }),
      );
      const { facts } = started.parsed;
      rememberDiscovery(st, facts);
      const logs = tail(started.parsed.logs, MAX_LOG_OUTPUT);
      const problem = scriptProblem(started.parsed, started.res);
      const finishedAt = new Date(now()).toISOString();

      if (problem && !facts.app_state) {
        setApp(sessionId, st, { status: APP_STATUS.FAILED, startedAt, finishedAt, errorCode: problem.code, message: problem.message, logs: tail(`${started.parsed.other}\n${logs}`.trim(), MAX_LOG_OUTPUT) });
        return;
      }
      // A save that landed between the two steps makes the start script build again.
      if (facts.build_exit !== undefined && !applyBuildResult(st, started.parsed, started.res, buildStartedAt)) {
        setApp(sessionId, st, { status: APP_STATUS.FAILED, startedAt, finishedAt, errorCode: "BUILD_FAILED", message: `The application was not started: ${st.build.message}` });
        return;
      }
      if (facts.app_state === "crashed") {
        const portClash = /address already in use|failed to bind/i.test(logs);
        setApp(sessionId, st, {
          status: APP_STATUS.FAILED,
          startedAt,
          finishedAt,
          exitCode: facts.exit_code && facts.exit_code !== "unknown" ? Number(facts.exit_code) : null,
          errorCode: portClash ? "PORT_IN_USE" : "APP_START_CRASHED",
          message: portClash
            ? "The application could not listen on its port because another process already uses it."
            : `The application stopped during startup${facts.exit_code && facts.exit_code !== "unknown" ? ` (exit code ${facts.exit_code})` : ""}. See the application logs for the exception.`,
          logs,
        });
        return;
      }
      if (facts.app_state === "timeout") {
        setApp(sessionId, st, {
          status: APP_STATUS.FAILED,
          startedAt,
          finishedAt,
          errorCode: "STARTUP_TIMEOUT",
          message: `The application did not answer HTTP requests within ${Math.round((deps.startTimeoutMs || 90000) / 1000)} s and was stopped.`,
          logs,
        });
        return;
      }
      if (facts.app_state !== "running" && facts.app_state !== "already_running") {
        setApp(sessionId, st, {
          status: APP_STATUS.FAILED,
          startedAt,
          finishedAt,
          errorCode: "START_UNCONFIRMED",
          message: `The lab container did not confirm that the application started${started.res.error ? ` (${started.res.error})` : ""}.`,
          logs,
        });
        return;
      }

      // 3. How the preview reaches it: directly when the API server can connect to the port the
      //    application listens on, otherwise through the container execution channel.
      op.phase = "checking";
      const listenPort = Number(facts.listen_port) || port;
      st.port = listenPort;
      const reach = await deps.probeReachable(session, listenPort).catch(() => ({ ok: false }));
      st.transport = reach?.ok ? "direct" : "tunnel";
      deps.onAppChanged?.(sessionId);
      const alreadyRunning = facts.app_state === "already_running";
      const httpStatus = facts.http_status ? Number(facts.http_status) : null;
      if (!reach?.ok && deps.probeTunnel) {
        // The exact path the Final View will use must answer before the app is called Running.
        const viaTunnel = await deps.probeTunnel(session, listenPort).catch((err) => ({ ok: false, error: err.message }));
        if (!viaTunnel.ok) {
          setApp(sessionId, st, {
            status: APP_STATUS.UNREACHABLE,
            startedAt,
            finishedAt,
            httpStatus,
            logs,
            errorCode: "PREVIEW_UNREACHABLE",
            message: `The application started inside the lab container, but the preview connection could not load it (${viaTunnel.error || "no response"}). Click Run to try again.`,
          });
          return;
        }
      }
      setApp(sessionId, st, {
        startedAt: alreadyRunning && previousApp?.startedAt ? previousApp.startedAt : startedAt,
        readyAt: alreadyRunning && previousApp?.readyAt ? previousApp.readyAt : finishedAt,
        httpStatus,
        logs,
        alreadyRunning,
        status: APP_STATUS.RUNNING,
        message: alreadyRunning
          ? "The application is already running this code (no changes since it started)."
          : `Application running (HTTP ${httpStatus ?? "?"} on /).`,
      });
    });
  };

  const stop = (session) => {
    const sessionId = session.sessionId;
    return beginOperation(sessionId, "stop", async (st, op) => {
      op.phase = "stopping";
      const before = st.app;
      setApp(sessionId, st, { ...before, status: APP_STATUS.STOPPING });
      const { res, parsed } = await execScript(session, "stop", stopScript());
      deps.onAppChanged?.(sessionId);
      if (parsed.facts.app_state === "stopped") {
        setApp(sessionId, st, { status: APP_STATUS.STOPPED, stoppedAt: new Date(now()).toISOString(), message: "Application stopped.", logs: before.logs });
      } else {
        setApp(sessionId, st, { ...before, errorCode: "STOP_FAILED", message: `The application could not be stopped: ${res.error || "no confirmation from the container"}` });
      }
    });
  };

  /** Live check in the container (process alive + HTTP), refreshing the app state and logs. */
  const refresh = async (session, { logBytes } = {}) => {
    const sessionId = session.sessionId;
    const st = stateOf(sessionId);
    if (st.operation) return { ...view(sessionId), logs: st.app.logs || "" };
    const port = st.port || session.mvcApp?.port;
    if (!port) return { ...view(sessionId), logs: st.app.logs || "" };
    const { res, parsed } = await execScript(session, "status", statusScript({ port, logBytes }));
    if (st.operation) return { ...view(sessionId), logs: tail(parsed.logs, MAX_LOG_OUTPUT) };
    const logs = tail(parsed.logs, MAX_LOG_OUTPUT);
    const appState = parsed.facts.app_state;
    if (Number(parsed.facts.listen_port)) st.port = Number(parsed.facts.listen_port);
    if (!appState) {
      return { ...view(sessionId), logs: logs || st.app.logs || "", refreshError: res.error || "The lab container did not answer." };
    }
    const was = st.app.status;
    if (appState === "running" || appState === "not_responding") {
      if (was === APP_STATUS.RUNNING || was === APP_STATUS.UNREACHABLE) {
        st.app = { ...st.app, logs, httpStatus: parsed.facts.http_status ? Number(parsed.facts.http_status) : st.app.httpStatus };
        if (appState === "not_responding") st.app = { ...st.app, message: "The application process is alive but is not answering HTTP requests right now." };
      }
    } else if (appState === "crashed") {
      if (was === APP_STATUS.RUNNING || was === APP_STATUS.UNREACHABLE || was === APP_STATUS.STARTING) {
        setApp(sessionId, st, {
          status: APP_STATUS.RUNTIME_ERROR,
          startedAt: st.app.startedAt,
          stoppedAt: new Date(now()).toISOString(),
          exitCode: parsed.facts.exit_code && /^\d+$/.test(parsed.facts.exit_code) ? Number(parsed.facts.exit_code) : null,
          errorCode: "APP_CRASHED",
          message: `The application stopped unexpectedly${parsed.facts.exit_code ? ` (exit code ${parsed.facts.exit_code})` : ""}. See the application logs.`,
          logs,
        });
      } else {
        st.app = { ...st.app, logs };
      }
    } else if (appState === "stopped") {
      if (was === APP_STATUS.RUNNING || was === APP_STATUS.UNREACHABLE) {
        setApp(sessionId, st, { status: APP_STATUS.STOPPED, stoppedAt: new Date(now()).toISOString(), message: "The application is not running.", logs });
      } else {
        st.app = { ...st.app, logs };
      }
    }
    return { ...view(sessionId), logs };
  };

  /** Container address of a running application, for the preview proxy only. */
  const previewTarget = (session) => {
    const st = states.get(session.sessionId);
    if (st) {
      return st.app.status === APP_STATUS.RUNNING && st.port ? { port: st.port, transport: st.transport || "tunnel" } : null;
    }
    // After an API restart the in-memory state is gone; the stored record still knows the port.
    const stored = session.mvcApp;
    if (stored?.status === APP_STATUS.RUNNING && stored.port) {
      const restored = stateOf(session.sessionId);
      restored.port = stored.port;
      restored.transport = stored.transport || "tunnel";
      restored.app = { status: APP_STATUS.RUNNING, startedAt: stored.startedAt, readyAt: stored.readyAt };
      return { port: stored.port, transport: restored.transport };
    }
    return null;
  };

  /** Restore what the store knows (status survives an API restart). */
  const hydrate = (session) => {
    if (states.has(session.sessionId)) return;
    const stored = session.mvcApp;
    if (!stored?.status) return;
    const st = stateOf(session.sessionId);
    st.port = stored.port || null;
    st.transport = stored.transport || null;
    const unfinished = [APP_STATUS.STARTING, APP_STATUS.STOPPING].includes(stored.status);
    st.app = unfinished
      ? { status: APP_STATUS.FAILED, errorCode: "INTERRUPTED", message: "The previous operation was interrupted (the API server restarted). Run again." }
      : { status: stored.status, startedAt: stored.startedAt, readyAt: stored.readyAt };
  };

  const forget = (sessionId) => states.delete(sessionId);

  const waitFor = (op, ms) =>
    new Promise((resolve) => {
      const timer = setTimeout(() => resolve(null), ms);
      op.promise.then((v) => {
        clearTimeout(timer);
        resolve(v);
      });
    });

  return { build, run, stop, refresh, view, previewTarget, hydrate, forget, waitFor, stateOf, resolvePortFor: deps.resolvePort };
};

/**
 * Port Kestrel is asked to listen on inside the container: the lab's `appPort`, else
 * DOTNET_MVC_APP_PORT, else DEFAULT_APP_PORT. No network rule is needed for it (the preview falls
 * back to the tunnel), and the port the application really listens on is read from its log.
 */
export const resolveConfiguredAppPort = ({ labAppPort, envPort, containerApiPort }) => {
  let candidate = labAppPort ?? envPort;
  if (candidate === null || candidate === undefined || candidate === "") {
    candidate = DEFAULT_APP_PORT === Number(containerApiPort) ? DEFAULT_APP_PORT + 1 : DEFAULT_APP_PORT;
  }
  const port = Number(candidate);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) {
    throw new HttpError(`The configured MVC application port (${candidate}) is not valid.`, 503, { code: "MVC_PORT_INVALID", retryable: false });
  }
  if (port === Number(containerApiPort) || RESERVED_PORTS.has(port)) {
    throw new HttpError(`The configured MVC application port (${port}) is already used by the lab tools.`, 503, { code: "MVC_PORT_CONFLICT", retryable: false });
  }
  return port;
};
