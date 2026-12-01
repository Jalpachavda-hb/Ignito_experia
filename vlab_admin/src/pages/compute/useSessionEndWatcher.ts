// React wrapper around SessionEndMonitor (sessionEnd.ts): reports, once per session, that the
// backend ended the open lab session (tokens exhausted, idle stop, container gone, stopped
// elsewhere). The monitor polls the session status while the tab is visible, checks every few
// seconds from the session's expiry time on, and offers checkNow() for the heartbeat and for
// failed lab requests. Network errors never end the session on the page.

import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchLabSessionStatus } from '@/services/labService';
import { SessionEndMonitor, type SessionEndInfo } from './sessionEnd';

interface Options {
  sessionId?: string | null;
  expiresAt?: string | null;
  /** False while this page itself is stopping the lab (a manual Stop is not "ended by the backend"). */
  enabled?: boolean;
  onEnded?: (info: SessionEndInfo) => void;
}

export function useSessionEndWatcher({ sessionId, expiresAt, enabled = true, onEnded }: Options) {
  const [ended, setEnded] = useState<SessionEndInfo | null>(null);
  const monitorRef = useRef<SessionEndMonitor | null>(null);
  const enabledRef = useRef(enabled);
  const onEndedRef = useRef(onEnded);
  // Session whose end was already reported: never reported (or cleared) twice.
  const reportedForRef = useRef<string | null>(null);
  useEffect(() => {
    enabledRef.current = enabled;
    onEndedRef.current = onEnded;
  });

  useEffect(() => {
    if (reportedForRef.current && reportedForRef.current !== sessionId) {
      reportedForRef.current = null;
      setEnded(null);
    }
    if (!sessionId || reportedForRef.current === sessionId) return;
    const monitor = new SessionEndMonitor({
      sessionId,
      fetchStatus: fetchLabSessionStatus,
      isEnabled: () => enabledRef.current,
      isVisible: () => typeof document === 'undefined' || document.visibilityState !== 'hidden',
      onEnded: (info) => {
        reportedForRef.current = sessionId;
        setEnded(info);
        onEndedRef.current?.(info);
      },
    });
    monitorRef.current = monitor;
    monitor.start(expiresAt);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void monitor.check();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      monitor.dispose();
      if (monitorRef.current === monitor) monitorRef.current = null;
    };
  }, [sessionId, expiresAt]);

  const checkNow = useCallback(async () => {
    await monitorRef.current?.check();
  }, []);

  return { ended, checkNow };
}
