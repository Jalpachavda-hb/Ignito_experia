// ASP.NET Core MVC lab: client-side types and rules, kept free of React so they can be unit-tested
// (vlab_admin/tests/mvcRuntime.test.ts). The backend owns the truth (handlers/mvc.js); the client
// only shows it and never invents a status.

export type MvcBuildStatus = 'not_started' | 'building' | 'succeeded' | 'failed';
export type MvcAppStatus =
  | 'not_started'
  | 'starting'
  | 'running'
  | 'stopping'
  | 'stopped'
  | 'failed'
  | 'runtime_error'
  | 'unreachable';
export type MvcOperationKind = 'build' | 'run' | 'stop';
export type MvcPhase = 'saving' | 'syncing' | 'building' | 'starting' | 'checking' | 'stopping';

export interface MvcDiagnostic {
  severity: 'error' | 'warning';
  code: string;
  message: string;
  file: string | null;
  line: number | null;
  column: number | null;
}

export interface MvcBuildState {
  status: MvcBuildStatus;
  startedAt?: string;
  finishedAt?: string;
  durationMs?: number;
  exitCode?: number | null;
  project?: string | null;
  errors?: MvcDiagnostic[];
  warnings?: MvcDiagnostic[];
  errorCount?: number;
  warningCount?: number;
  restoreFailed?: boolean;
  errorCode?: string | null;
  message?: string;
  output?: string;
  candidates?: string[];
  upToDate?: boolean;
}

export interface MvcAppState {
  status: MvcAppStatus;
  startedAt?: string;
  readyAt?: string;
  stoppedAt?: string;
  httpStatus?: number | null;
  exitCode?: number | null;
  errorCode?: string | null;
  message?: string;
  logs?: string;
  alreadyRunning?: boolean;
}

export interface MvcView {
  sessionId: string;
  project: string | null;
  operation: { id: string; kind: MvcOperationKind; phase: MvcPhase; startedAt: string } | null;
  build: MvcBuildState;
  app: MvcAppState;
  previewAvailable: boolean;
  pending?: boolean;
  logs?: string;
}

export const EMPTY_MVC_VIEW: MvcView = {
  sessionId: '',
  project: null,
  operation: null,
  build: { status: 'not_started' },
  app: { status: 'not_started' },
  previewAvailable: false,
};

export const PREVIEW_NOT_RUNNING_MESSAGE = 'Please build and run your MVC application before opening the final view.';

/** Final View state, separate from the build and the application: running is not "loaded". */
export type MvcPreviewStatus = 'not_available' | 'loading' | 'ready' | 'failed';

/** Centre pane of the MVC editor. */
export type MvcCenterMode = 'code' | 'final';

/** Final View widths: the website's own responsive layout decides the rest. */
export type MvcViewport = 'desktop' | 'tablet' | 'mobile';
export const VIEWPORT_WIDTHS: Record<MvcViewport, number | null> = { desktop: null, tablet: 768, mobile: 390 };

/** Button text while an action is in progress (the spec's exact wording). */
export const actionProgressLabel = (kind: MvcOperationKind, phase: MvcPhase | null | undefined): string => {
  if (phase === 'saving') return 'Saving...';
  if (kind === 'stop') return 'Stopping...';
  if (phase === 'starting' || phase === 'checking') return 'Starting Application...';
  if (phase === 'syncing' || phase === 'building') return 'Building...';
  return kind === 'build' ? 'Building...' : 'Starting Application...';
};

export interface StatusChip {
  label: string;
  tone: 'neutral' | 'progress' | 'success' | 'error' | 'warning';
}

export const buildStatusChip = (
  build: MvcBuildState,
  busyKind?: MvcOperationKind | null,
  phase?: MvcPhase | null,
  outdated = false,
): StatusChip => {
  if (busyKind && busyKind !== 'stop' && (phase === 'building' || phase === 'syncing' || build.status === 'building')) {
    return { label: 'Building', tone: 'progress' };
  }
  switch (build.status) {
    case 'succeeded':
      // Sources edited after the last successful build: Run will build them first.
      if (outdated) return { label: 'Build Outdated', tone: 'warning' };
      return { label: build.warningCount ? `Build Successful (${build.warningCount} warning${build.warningCount === 1 ? '' : 's'})` : 'Build Successful', tone: 'success' };
    case 'failed':
      return { label: 'Build Failed', tone: 'error' };
    case 'building':
      return { label: 'Building', tone: 'progress' };
    default:
      return { label: 'Not Built', tone: 'neutral' };
  }
};

export const appStatusChip = (app: MvcAppState, busyKind?: MvcOperationKind | null, phase?: MvcPhase | null): StatusChip => {
  if (busyKind === 'run' && (phase === 'starting' || phase === 'checking')) return { label: 'Starting', tone: 'progress' };
  if (busyKind === 'stop') return { label: 'Stopping', tone: 'progress' };
  switch (app.status) {
    case 'running':
      return { label: 'Running', tone: 'success' };
    case 'starting':
      return { label: 'Starting', tone: 'progress' };
    case 'stopping':
      return { label: 'Stopping', tone: 'progress' };
    case 'stopped':
      return { label: 'Stopped', tone: 'neutral' };
    case 'failed':
      return { label: 'Application Failed', tone: 'error' };
    case 'runtime_error':
      return { label: 'Runtime Error', tone: 'error' };
    case 'unreachable':
      return { label: 'Preview Unreachable', tone: 'warning' };
    default:
      return { label: 'Stopped', tone: 'neutral' };
  }
};

export const previewStatusChip = (status: MvcPreviewStatus): StatusChip => {
  switch (status) {
    case 'loading':
      return { label: 'Loading', tone: 'progress' };
    case 'ready':
      return { label: 'Ready', tone: 'success' };
    case 'failed':
      return { label: 'Failed', tone: 'error' };
    default:
      return { label: 'Not Available', tone: 'neutral' };
  }
};

/**
 * Build/Run/Stop answer 202 {pending, operation} while the container works (the first build
 * restores NuGet packages). Poll GET /mvc/status until no operation is in progress. Polling never
 * re-submits the action, so it can never start a second build or a second application.
 */
export const pollMvcOperation = async (
  initial: MvcView,
  fetchStatus: () => Promise<MvcView>,
  opts: {
    intervalMs?: number;
    maxMs?: number;
    sleep?: (ms: number) => Promise<void>;
    now?: () => number;
    onUpdate?: (view: MvcView) => void;
    isCancelled?: () => boolean;
  } = {},
): Promise<MvcView> => {
  if (!initial?.operation && !initial?.pending) return initial;
  const intervalMs = opts.intervalMs ?? 1500;
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const now = opts.now ?? (() => Date.now());
  const deadline = now() + (opts.maxMs ?? 15 * 60 * 1000);
  let last = initial;
  let failures = 0;
  for (;;) {
    await sleep(intervalMs);
    if (opts.isCancelled?.()) return last;
    try {
      const view = await fetchStatus();
      failures = 0;
      last = view;
      opts.onUpdate?.(view);
      if (!view.operation) return view;
    } catch (err) {
      const status = (err as { status?: number })?.status;
      if (status === 401 || status === 403 || status === 404 || status === 410) throw err;
      failures += 1; // network blip: keep waiting, never resubmit
      if (failures > 20) throw Object.assign(new Error('Lost contact with the server while the lab was working.'), { cause: err });
    }
    if (now() > deadline) throw new Error('No result was received from the lab in time.');
  }
};

/** Path the preview address box shows / accepts (the app's own route, never the proxy prefix). */
export const normalizeAppRoute = (route: string): string => {
  const r = (route || '').trim();
  if (!r) return '/';
  if (/^[a-z]+:\/\//i.test(r) || r.startsWith('//')) return '/';
  return r.startsWith('/') ? r : `/${r}`;
};

/** Preview iframe URL for a route: the signed base (ends with "/") + the route without its slash. */
export const previewUrlFor = (base: string, route: string): string => `${base.replace(/\/+$/, '')}${normalizeAppRoute(route)}`;

/** Group diagnostics by file for the Errors tab. */
export const diagnosticsOf = (build: MvcBuildState): MvcDiagnostic[] => [...(build.errors || []), ...(build.warnings || [])];
