// When does the lab page consider its session over, and what does it tell the student?
// The backend is the only authority: GET /lab-sessions/:id (status + endReason) and the
// heartbeat (ended + endReason). A local countdown or a failed request only triggers a check;
// it never decides on its own. Pure functions (tests/sessionEnd.test.ts).

export type SessionEndKind = 'tokens_exhausted' | 'user_stopped' | 'idle_timeout' | 'ended';

export interface SessionEndInfo {
  kind: SessionEndKind;
  /** Lower-case backend status, e.g. "expired", "stopped", "stopping". */
  status: string;
  /** Backend reason code (TOKENS_EXHAUSTED, USER_STOPPED, ...) or null when unknown. */
  reason: string | null;
}

const ENDED_STATUSES = new Set(['stopping', 'stopped', 'expired', 'completed', 'failed']);

/**
 * The session's end, from a status or heartbeat response; null while it is still live.
 * Only TOKENS_EXHAUSTED is reported as token expiry: an unknown reason is a generic "ended".
 */
export const classifySessionStatus = (res: unknown): SessionEndInfo | null => {
  if (!res || typeof res !== 'object') return null;
  const r = res as { status?: unknown; Status?: unknown; ended?: unknown; endReason?: unknown };
  const status = String(r.status ?? '').toLowerCase();
  const dbStatus = String(r.Status ?? '').toLowerCase();
  const ended = r.ended === true || ENDED_STATUSES.has(status) || ENDED_STATUSES.has(dbStatus);
  if (!ended) return null;
  const reason = r.endReason ? String(r.endReason).toUpperCase() : null;
  const kind: SessionEndKind =
    reason === 'TOKENS_EXHAUSTED'
      ? 'tokens_exhausted'
      : reason === 'USER_STOPPED'
        ? 'user_stopped'
        : reason === 'IDLE_TIMEOUT'
          ? 'idle_timeout'
          : 'ended';
  return { kind, status: ENDED_STATUSES.has(status) ? status : dbStatus || status, reason };
};

const GONE_CODES = new Set(['EXECUTION_ENVIRONMENT_UNAVAILABLE', 'CONTAINER_NOT_RUNNING', 'SESSION_NOT_FOUND']);

/**
 * A failed lab request that may mean the session is gone, so the page should ask the backend
 * now instead of waiting for the next poll. Never conclusive by itself (a network error or a
 * 500 must not show the expiry dialog).
 */
export const suggestsSessionGone = (err: unknown): boolean => {
  if (!err || typeof err !== 'object') return false;
  const e = err as { status?: number; code?: string; payload?: { code?: string }; message?: string };
  const code = String(e.payload?.code || e.code || '');
  if (GONE_CODES.has(code)) return true;
  if (e.status === 404 && /session/i.test(String(e.message || ''))) return true;
  return /session not found|no lab container is running/i.test(String(e.message || ''));
};

/** Milliseconds until expiresAt (MySQL DATETIME strings without a zone are UTC); null if unknown. */
export const msUntilExpiry = (expiresAt: string | null | undefined, now: number = Date.now()): number | null => {
  if (!expiresAt) return null;
  const text = String(expiresAt);
  const hasZone = /Z$|[+-]\d\d:?\d\d$/.test(text);
  const ms = new Date(hasZone ? text : `${text.replace(' ', 'T')}Z`).getTime();
  return Number.isFinite(ms) ? ms - now : null;
};

export const SESSION_POLL_MS = 15_000;
export const EXPIRY_BURST_INTERVAL_MS = 5_000;
export const EXPIRY_BURST_DURATION_MS = 3 * 60_000;
const MAX_TIMER_MS = 2 ** 31 - 1;

interface MonitorOptions {
  sessionId: string;
  fetchStatus: (sessionId: string) => Promise<unknown>;
  onEnded: (info: SessionEndInfo) => void;
  /** False while the page itself is stopping the lab (a manual Stop is not "ended by the backend"). */
  isEnabled?: () => boolean;
  /** False for a background tab (no polling there; it checks again when it becomes visible). */
  isVisible?: () => boolean;
}

/**
 * Watches one lab session and reports its end exactly once, only after the backend confirmed it.
 *   start(expiresAt): status poll every SESSION_POLL_MS (visible tab only), plus a burst of
 *                     checks from the expiry time on (that is when billing stops a lab whose
 *                     tokens ran out), so the student is told within seconds, without clicking.
 *   check():          an immediate check (heartbeat said "ended", a lab request failed, tab shown).
 * A failed status request is never treated as an end (network error, 5xx, auth refresh).
 * Framework-free (useSessionEndWatcher wraps it); tests drive it with mock timers.
 */
export class SessionEndMonitor {
  private reported = false;
  private inFlight = false;
  private disposed = false;
  private timers: Array<ReturnType<typeof setTimeout>> = [];
  private intervals: Array<ReturnType<typeof setInterval>> = [];
  private readonly opts: Required<MonitorOptions>;

  constructor(opts: MonitorOptions) {
    this.opts = {
      ...opts,
      isEnabled: opts.isEnabled ?? (() => true),
      isVisible: opts.isVisible ?? (() => true),
    };
  }

  get hasReported() {
    return this.reported;
  }

  async check(): Promise<SessionEndInfo | null> {
    if (this.disposed || this.reported || this.inFlight || !this.opts.isEnabled()) return null;
    this.inFlight = true;
    try {
      const info = classifySessionStatus(await this.opts.fetchStatus(this.opts.sessionId));
      // Re-check after the await: a manual Stop may have begun, or another check reported it.
      if (!info || this.disposed || this.reported || !this.opts.isEnabled()) return null;
      this.reported = true;
      this.stopTimers();
      this.opts.onEnded(info);
      return info;
    } catch {
      return null; // not evidence that the session ended
    } finally {
      this.inFlight = false;
    }
  }

  start(expiresAt?: string | null, now: number = Date.now()) {
    this.intervals.push(
      setInterval(() => {
        if (this.opts.isVisible()) void this.check();
      }, SESSION_POLL_MS),
    );
    const ms = msUntilExpiry(expiresAt, now);
    if (ms !== null) {
      this.timers.push(
        setTimeout(() => {
          void this.check();
          const burst = setInterval(() => void this.check(), EXPIRY_BURST_INTERVAL_MS);
          this.intervals.push(burst);
          this.timers.push(setTimeout(() => clearInterval(burst), EXPIRY_BURST_DURATION_MS));
        }, Math.min(MAX_TIMER_MS, Math.max(0, ms + 1000))),
      );
    }
  }

  private stopTimers() {
    this.timers.forEach(clearTimeout);
    this.intervals.forEach(clearInterval);
    this.timers = [];
    this.intervals = [];
  }

  dispose() {
    this.disposed = true;
    this.stopTimers();
  }
}

export interface SessionEndCopy {
  title: string;
  message: string;
  /** Show the "Top up / Buy tokens" action. */
  offerTopUp: boolean;
}

export const TOKENS_EXPIRED_MESSAGE = 'Your lab session has ended because your tokens have expired.';

export const sessionEndCopy = (kind: SessionEndKind): SessionEndCopy => {
  switch (kind) {
    case 'tokens_exhausted':
      return { title: 'Tokens expired', message: TOKENS_EXPIRED_MESSAGE, offerTopUp: true };
    case 'idle_timeout':
      return { title: 'Lab session ended', message: 'Your lab session was stopped because it was idle for too long.', offerTopUp: false };
    case 'user_stopped':
      return { title: 'Lab session stopped', message: 'This lab session was stopped (for example from another tab or device).', offerTopUp: false };
    default:
      return { title: 'Lab session ended', message: 'Your lab session is no longer running.', offerTopUp: false };
  }
};
