// Production wiring of the MVC runtime: container execution through the existing ExecuteCommand
// pipeline (direct HTTP to the task's agent, SSM fallback), the same save path as the editor,
// and the session store. See MvcRuntimeService.js for the behaviour.

import http from "node:http";
import crypto from "node:crypto";
import { createMvcRuntime, resolveConfiguredAppPort } from "./MvcRuntimeService.js";
import { ExecuteCommand } from "../../execution/ExecuteCommand.js";
import { LogStreamer } from "../../execution/LogStreamer.js";
import { saveToContainer } from "../containerClient.js";
import { syncPendingSavesToContainer } from "../fileRepository.js";
import { updateSession } from "../sessionRepository.js";
import { getContainerHost, getContainerPort } from "../../lib/labTools.js";
import { getLabById } from "../../config/labs.js";
import { ENV } from "../../config/env.js";
import { tunnelScript, parseTunnelOutput, createTunnelCache, isCacheableStatic } from "./previewTunnel.js";

const exec = async (session, script, { kind }) => {
  const opId = `mvc_${kind}_${Date.now().toString(36)}`;
  try {
    return await ExecuteCommand.execute(session, opId, {
      path: `/tmp/vlab-mvc-${kind}.sh`,
      content: script,
      language: "shell",
      labType: "linux",
      action: "run",
    });
  } finally {
    LogStreamer.completeRunLogs(opId);
  }
};

const probeReachable = (session, port) =>
  new Promise((resolve) => {
    const host = getContainerHost(session);
    if (!host) return resolve({ ok: false, error: "no container address" });
    // Short: when the port is closed by the network rules, the preview uses the tunnel instead.
    const req = http.request({ host, port, path: "/", method: "GET", timeout: 2000 }, (res) => {
      res.resume();
      resolve({ ok: true, status: res.statusCode });
    });
    req.on("timeout", () => req.destroy(new Error(`timed out connecting to port ${port}`)));
    req.on("error", (err) => resolve({ ok: false, error: err.code === "ECONNREFUSED" ? `connection refused on port ${port}` : err.message }));
    req.end();
  });

export const resolveMvcAppPort = async (session) => {
  const lab = await getLabById(session.labId).catch(() => null);
  return resolveConfiguredAppPort({
    labAppPort: lab?.appPort ?? lab?.runtime?.appPort ?? null,
    envPort: ENV.dotnetMvcAppPort,
    containerApiPort: (await getContainerPort(session.labId).catch(() => null)) || session.containerPort || 8080,
  });
};

const tunnelCache = createTunnelCache();

const tunnelOnce = async (session, { port, method, path, headers, body }) => {
  const id = crypto.randomBytes(6).toString("hex");
  const script = tunnelScript({ port, method, path, headers, body });
  const opId = `mvc_fetch_${id}`;
  let res;
  try {
    res = await ExecuteCommand.execute(session, opId, {
      path: `/tmp/vlab-mvc-fetch-${id}.sh`,
      content: script,
      language: "shell",
      labType: "linux",
      action: "run",
    });
  } finally {
    LogStreamer.completeRunLogs(opId);
  }
  const parsed = parseTunnelOutput(res?.output || "");
  if (parsed.error) {
    const err = new Error(parsed.error === "NO_RESPONSE" ? `The lab container did not return a response${res?.error ? ` (${res.error})` : ""}.` : parsed.error);
    err.code = /timed? ?out/i.test(parsed.error) ? "ETIMEDOUT" : parsed.error === "TOO_LARGE" ? "TOO_LARGE" : "ECONNREFUSED";
    throw err;
  }
  return parsed;
};

/**
 * One preview HTTP request executed inside the container against 127.0.0.1:<port>.
 * Static assets are cached per session until the application is restarted or stopped.
 */
export const tunnelFetch = (session, request) => {
  if (!isCacheableStatic(request.method, request.path)) return tunnelOnce(session, request);
  const headers = request.headers.filter(([k]) => !/^(if-none-match|if-modified-since|range|if-range)$/i.test(k));
  return tunnelCache.get(session.sessionId, `${request.port} ${request.path}`, () => tunnelOnce(session, { ...request, headers }));
};

/** Drop cached preview assets (Refresh Preview, new Run). */
export const clearPreviewCache = (sessionId) => tunnelCache.clear(sessionId);

const probeTunnel = async (session, port) => {
  try {
    const r = await tunnelOnce(session, { port, method: "GET", path: "/", headers: [["Host", `127.0.0.1:${port}`]], body: null });
    return { ok: true, status: r.status };
  } catch (err) {
    return { ok: false, error: err.message };
  }
};

export const mvcRuntime = createMvcRuntime({
  exec,
  writeProbe: (session, relativePath, content) => saveToContainer(session, { path: `/workspace/${relativePath}`, content }),
  syncPending: (sessionId) => syncPendingSavesToContainer(sessionId),
  resolvePort: resolveMvcAppPort,
  probeReachable,
  probeTunnel,
  onAppChanged: (sessionId) => tunnelCache.clear(sessionId),
  persist: (sessionId, patch) => updateSession(sessionId, patch),
  startTimeoutMs: ENV.dotnetMvcStartTimeoutMs,
});

// A failed proxy connection usually means the application died: re-check (at most every 15 s).
const lastCrashCheck = new Map();
export const noteMvcPreviewFailure = async (sessionId, getSession) => {
  const last = lastCrashCheck.get(sessionId) || 0;
  if (Date.now() - last < 15000) return;
  lastCrashCheck.set(sessionId, Date.now());
  try {
    const session = await getSession(sessionId);
    if (session && session.status === "running") await mvcRuntime.refresh(session);
  } catch (err) {
    console.warn(`[mvcRuntime] crash check failed for ${sessionId}: ${err.message}`);
  }
};
