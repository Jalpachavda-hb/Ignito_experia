import { getWsOrigin } from '@/config/env';
import { waitForRunResult, type RunResult } from '../pages/compute/workspaceSync';
import {
  executeRequest,
  fetchFiles,
  fetchFileContent,
  fetchAndroidBuildStatus,
  fetchRunStatus,
} from '../Utils/GetApiHandler';
import {
  saveFile,
  runFile as runFileApi,
  deleteFile,
  startAndroidBuild,
  switchDotnetSubtype,
} from '../Utils/PostApiHandler';

export interface TerminalConnection {
  sessionId: string;
  runId?: string;
  onMessage?: (data: any) => void;
}

export {
  fetchFiles,
  fetchFileContent,
  saveFile,
  deleteFile,
  startAndroidBuild,
  fetchAndroidBuildStatus,
  fetchRunStatus,
  switchDotnetSubtype,
};

// The run request itself answers quickly: either the result, or 202 {status: RUNNING, runId}
// for a program that is still executing (first .NET run: NuGet restore + build). Long runs are
// then polled until the backend reports COMPLETED / FAILED / TIMEOUT. The execution time limit
// is enforced by the backend and container (RUN_TIMEOUT_MS), not by this request.
const RUN_REQUEST_TIMEOUT_MS = 90000;

export async function runFile(payload: any, sessionId: string): Promise<any> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), RUN_REQUEST_TIMEOUT_MS);

  let first: RunResult;
  try {
    first = await runFileApi(payload, sessionId, { signal: controller.signal });
  } catch (err: any) {
    if (err?.payload?.code === 'RUN_IN_PROGRESS' && err.payload.runId) {
      // A run for this lab is already executing (e.g. after a page reload): show its result
      // instead of starting a second one.
      first = { status: 'RUNNING', runId: err.payload.runId };
    } else if (err?.name === 'AbortError' || err?.code === 'ECONNABORTED') {
      throw Object.assign(
        new Error('No response from the server. Your program may still be running; wait a moment, then press Run to see its result.'),
        { cause: err },
      );
    } else {
      throw err;
    }
  } finally {
    clearTimeout(timer);
  }
  return waitForRunResult(first, (runId) => fetchRunStatus(runId));
}


export async function renamePath(oldPath: string, newPath: string, sessionId: string) {
  return executeRequest('/files/rename', {
    method: 'POST',
    headers: { 'x-session-id': sessionId },
    body: { oldPath, newPath },
    auth: true,
  });
}

export function connectTerminalStream({ sessionId, runId, onMessage }: TerminalConnection): WebSocket {
  const wsOrigin = getWsOrigin();
  const socket = new WebSocket(`${wsOrigin}/ws/terminal?sessionId=${encodeURIComponent(sessionId)}&runId=${encodeURIComponent(runId || '')}`);

  socket.onmessage = (event: MessageEvent) => {
    try {
      onMessage?.(JSON.parse(event.data));
    } catch {
      onMessage?.({ type: 'stdout', data: event.data });
    }
  };

  return socket;
}


