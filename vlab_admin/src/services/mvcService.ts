// ASP.NET Core MVC lab API (backend handlers/mvc.js). Run / Stop never charge tokens.
import { executeRequest } from '../Utils/GetApiHandler';
import type { MvcView } from '../pages/compute/mvcRuntime';

const base = (sessionId: string) => `/lab-sessions/${encodeURIComponent(sessionId)}/mvc`;

// Each request itself answers within ~25 s (202 + polling for longer work); this only guards
// against a request that never answers.
const REQUEST_TIMEOUT_MS = 90000;

const withTimeout = async <T>(fn: (signal: AbortSignal) => Promise<T>): Promise<T> => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fn(controller.signal);
  } finally {
    clearTimeout(timer);
  }
};

// (No separate Build call: Run builds first. The backend's /mvc/build endpoint is unchanged.)
export const mvcRun = (sessionId: string, restart = false): Promise<MvcView> =>
  withTimeout((signal) => executeRequest(`${base(sessionId)}/run`, { method: 'POST', body: { restart }, auth: true, signal }));

export const mvcStop = (sessionId: string): Promise<MvcView> =>
  withTimeout((signal) => executeRequest(`${base(sessionId)}/stop`, { method: 'POST', body: {}, auth: true, signal }));

export const mvcStatus = (sessionId: string, refresh = false): Promise<MvcView> =>
  executeRequest(`${base(sessionId)}/status`, { auth: true, params: refresh ? { refresh: 1 } : undefined });

export const mvcLogs = (sessionId: string, bytes = 65536): Promise<MvcView & { logs: string }> =>
  executeRequest(`${base(sessionId)}/logs`, { auth: true, params: { bytes } });

export interface MvcPreviewLink {
  path: string;
  url: string;
  sandbox?: boolean;
}

/** Signed Final View link. `fresh` also drops the server's cached assets (Refresh Preview). */
export const mvcPreview = (sessionId: string, fresh = false): Promise<MvcPreviewLink> =>
  executeRequest(`${base(sessionId)}/preview`, { auth: true, params: fresh ? { fresh: 1 } : undefined });
