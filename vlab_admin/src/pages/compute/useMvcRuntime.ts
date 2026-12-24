// ASP.NET Core MVC lab actions for the editor: Run, Final View, Stop, logs.
// Run is the only build action: it first saves all unsaved editor files (server-confirmed), then
// the backend syncs the workspace into the lab container, builds the project (skipped when the
// code did not change since the last successful build) and starts the application. A build error
// stops there (Errors tab, the app is not started). After a successful start the Final View opens
// with the fresh application. One action at a time; repeated clicks are ignored while it runs.
import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { resolveApiRelativeUrl } from '@/config/env';
import { mvcRun, mvcStop, mvcStatus, mvcLogs, mvcPreview } from '../../services/mvcService';
import {
  EMPTY_MVC_VIEW,
  PREVIEW_NOT_RUNNING_MESSAGE,
  pollMvcOperation,
  type MvcCenterMode,
  type MvcOperationKind,
  type MvcPhase,
  type MvcPreviewStatus,
  type MvcView,
} from './mvcRuntime';

/** Tabs of the Output panel (the website itself is in the centre pane's Final View). */
export type MvcTab = 'build' | 'logs' | 'errors';

interface Options {
  sessionId: string | null | undefined;
  enabled: boolean;
  /** Saves every dirty editor file; rejects when a save fails. */
  saveAll: () => Promise<void>;
}

const errorMessage = (err: unknown, fallback: string) => {
  const e = err as { message?: string; payload?: { message?: string } };
  return e?.payload?.message || e?.message || fallback;
};

export const useMvcRuntime = ({ sessionId, enabled, saveAll }: Options) => {
  const [view, setView] = useState<MvcView>(EMPTY_MVC_VIEW);
  const [busy, setBusy] = useState<MvcOperationKind | null>(null);
  const [phase, setPhase] = useState<MvcPhase | null>(null);
  const [tab, setTab] = useState<MvcTab>('build');
  const [logs, setLogs] = useState('');
  const [logsLoading, setLogsLoading] = useState(false);
  const [mode, setMode] = useState<MvcCenterMode>('code');
  const [preview, setPreview] = useState<{ base: string; sandbox: boolean } | null>(null);
  const [previewStatus, setPreviewStatus] = useState<MvcPreviewStatus>('not_available');
  const [previewMessage, setPreviewMessage] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [buildOutdated, setBuildOutdated] = useState(false);
  const busyRef = useRef(false);
  const aliveRef = useRef(true);
  // Error of the last failed action request (lets the page check whether the lab itself ended).
  const lastErrorRef = useRef<unknown>(null);
  const sessionRef = useRef(sessionId);
  useEffect(() => {
    sessionRef.current = sessionId;
  }, [sessionId]);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  const apply = useCallback((v: MvcView) => {
    if (!aliveRef.current || !v) return;
    setView(v);
    if (v.operation) setPhase(v.operation.phase);
    if (typeof v.app?.logs === 'string' && v.app.logs) setLogs(v.app.logs);
    if (!v.previewAvailable) {
      setPreview(null);
      setPreviewStatus('not_available');
    }
  }, []);

  const follow = useCallback(
    async (first: MvcView) => {
      apply(first);
      const id = sessionRef.current;
      if (!id) return first;
      const final = await pollMvcOperation(first, () => mvcStatus(id), {
        onUpdate: apply,
        isCancelled: () => !aliveRef.current || sessionRef.current !== id,
      });
      apply(final);
      return final;
    },
    [apply],
  );

  // After a page reload: show the current state and keep following an action still in progress.
  useEffect(() => {
    if (!enabled || !sessionId) return;
    let cancelled = false;
    mvcStatus(sessionId)
      .then(async (v) => {
        if (cancelled) return;
        apply(v);
        if (v.operation && !busyRef.current) {
          busyRef.current = true;
          setBusy(v.operation.kind);
          try {
            await follow(v);
          } finally {
            busyRef.current = false;
            if (aliveRef.current) {
              setBusy(null);
              setPhase(null);
            }
          }
        }
      })
      .catch(() => {
        /* the lab may still be starting; actions report their own errors */
      });
    return () => {
      cancelled = true;
    };
  }, [enabled, sessionId, apply, follow]);

  const perform = useCallback(
    async (kind: MvcOperationKind, call: (id: string) => Promise<MvcView>, { save = true } = {}) => {
      const id = sessionRef.current;
      if (!id || busyRef.current) return null;
      busyRef.current = true;
      setBusy(kind);
      setLocalError(null);
      lastErrorRef.current = null;
      try {
        if (save) {
          setPhase('saving');
          try {
            await saveAll();
          } catch (err) {
            const msg = `Your changes could not be saved, so the project was not ${kind === 'build' ? 'built' : 'run'}: ${errorMessage(err, 'save failed')}`;
            setLocalError(msg);
            setTab('errors');
            toast.error(msg);
            return null;
          }
        }
        // Everything saved so far is what this build/run compiles.
        if (kind !== 'stop') setBuildOutdated(false);
        setPhase(kind === 'stop' ? 'stopping' : 'syncing');
        let first: MvcView;
        try {
          first = await call(id);
        } catch (err) {
          const code = (err as { payload?: { code?: string } })?.payload?.code;
          if (code === 'MVC_OPERATION_IN_PROGRESS') {
            // Another tab or a reload already started one: follow it instead of starting another.
            first = await mvcStatus(id);
          } else {
            lastErrorRef.current = err;
            const msg = errorMessage(err, `${kind} failed`);
            setLocalError(msg);
            setTab(kind === 'build' ? 'build' : 'errors');
            toast.error(msg);
            return null;
          }
        }
        return await follow(first);
      } catch (err) {
        lastErrorRef.current = err;
        const msg = errorMessage(err, `${kind} failed`);
        setLocalError(msg);
        toast.error(msg);
        return null;
      } finally {
        busyRef.current = false;
        if (aliveRef.current) {
          setBusy(null);
          setPhase(null);
        }
      }
    },
    [follow, saveAll],
  );

  // Loads (or reloads) the running website into the Final View. `fresh` drops cached assets on
  // the server; every call gets a new signed link, so the browser cannot reuse old HTML/CSS/JS.
  const loadPreview = useCallback(
    async (current: MvcView, { fresh = false } = {}) => {
      const id = sessionRef.current;
      if (!id) return false;
      if (!current.previewAvailable) {
        setPreview(null);
        setPreviewStatus('not_available');
        setPreviewMessage(current.app.status === 'unreachable' && current.app.message ? current.app.message : PREVIEW_NOT_RUNNING_MESSAGE);
        return false;
      }
      setPreviewStatus('loading');
      setPreviewMessage(null);
      try {
        const link = await mvcPreview(id, fresh);
        if (!aliveRef.current) return false;
        const base = resolveApiRelativeUrl(link.url) || link.url;
        setPreview({ base, sandbox: link.sandbox !== false });
        return true;
      } catch (err) {
        if (!aliveRef.current) return false;
        setPreview(null);
        const code = (err as { payload?: { code?: string } })?.payload?.code;
        setPreviewStatus(code === 'APP_NOT_RUNNING' ? 'not_available' : 'failed');
        setPreviewMessage(errorMessage(err, PREVIEW_NOT_RUNNING_MESSAGE));
        // The application may have stopped since the last check.
        mvcStatus(id).then(apply).catch(() => {});
        return false;
      }
    },
    [apply],
  );

  const previewRef = useRef(preview);
  useEffect(() => {
    previewRef.current = preview;
  }, [preview]);

  /** Save, build (if needed) and start. Resolves true when the application is running. */
  const run = useCallback(
    async (restart = false): Promise<boolean> => {
      // The build step comes first: its output is what the student sees while Run works.
      setTab('build');
      const v = await perform('run', (id) => mvcRun(id, restart));
      if (!v) return false;
      if (v.app.status === 'running') {
        toast.success(v.app.alreadyRunning ? 'Application already running (no changes)' : 'Application running');
        setTab('logs');
        // Show the website right away, always reloaded so it is this run's output.
        setMode('final');
        await loadPreview(v, { fresh: true });
        return true;
      }
      if (v.build.status === 'failed') {
        toast.error(v.build.message || 'Build failed');
        setTab(v.build.errorCount ? 'errors' : 'build');
      } else {
        toast.error(v.app.message || 'Application failed to start');
        setTab(v.app.status === 'unreachable' ? 'errors' : 'logs');
      }
      return false;
    },
    [perform, loadPreview],
  );

  const stop = useCallback(async () => {
    const v = await perform('stop', mvcStop, { save: false });
    if (v?.app.status === 'stopped') {
      setPreview(null);
      setPreviewStatus('not_available');
      setPreviewMessage(null);
      toast.success('Application stopped');
    }
  }, [perform]);

  const logsInFlightRef = useRef(false);
  const refreshLogs = useCallback(async () => {
    const id = sessionRef.current;
    // Each read runs a command in the lab container: never stack them.
    if (!id || logsInFlightRef.current) return;
    logsInFlightRef.current = true;
    setLogsLoading(true);
    try {
      const res = await mvcLogs(id);
      if (!aliveRef.current) return;
      setLogs(res.logs || '');
      const { logs: _l, ...rest } = res;
      if (!busyRef.current) apply(rest as MvcView);
    } catch (err) {
      if (aliveRef.current) setLocalError(errorMessage(err, 'Could not read the application logs'));
    } finally {
      logsInFlightRef.current = false;
      if (aliveRef.current) setLogsLoading(false);
    }
  }, [apply]);

  /** Final View button: show the rendered website in the centre pane (never a new browser tab). */
  const openFinalView = useCallback(async () => {
    setMode('final');
    // Already showing the website: keep the page the student navigated to.
    if (previewRef.current && view.previewAvailable && previewStatus !== 'failed') return true;
    return loadPreview(view);
  }, [view, previewStatus, loadPreview]);

  /** Refresh Preview: reload the actual application with fresh assets. Editor contents untouched. */
  const refreshPreview = useCallback(() => loadPreview(view, { fresh: true }), [view, loadPreview]);

  // The iframe reports back; the proxy's error pages also "load", but they are real responses.
  const markPreviewLoaded = useCallback(() => setPreviewStatus((s) => (s === 'loading' ? 'ready' : s)), []);
  const markPreviewFailed = useCallback((message: string) => {
    setPreviewStatus('failed');
    setPreviewMessage(message);
  }, []);

  /** Any edit after a successful build makes it outdated (Run builds again first). */
  const markSourcesChanged = useCallback(() => setBuildOutdated(true), []);

  // While the logs tab is visible and the application runs, follow its output.
  useEffect(() => {
    if (!enabled || tab !== 'logs' || busy || !['running', 'unreachable'].includes(view.app.status)) return;
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') refreshLogs();
    }, 5000);
    return () => clearInterval(t);
  }, [enabled, tab, busy, view.app.status, refreshLogs]);

  return {
    view,
    busy,
    phase,
    tab,
    setTab,
    mode,
    setMode,
    logs,
    logsLoading,
    preview,
    previewStatus,
    previewMessage,
    localError,
    buildOutdated,
    run,
    getLastError: () => lastErrorRef.current,
    stop,
    openFinalView,
    refreshPreview,
    markPreviewLoaded,
    markPreviewFailed,
    markSourcesChanged,
    refreshLogs,
  };
};

export type MvcRuntimeApi = ReturnType<typeof useMvcRuntime>;
