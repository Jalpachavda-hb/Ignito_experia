// Run: node --test tests/sessionEnd.test.ts   (Node >= 22.18 strips the types natively)
// Lab session end on the lab page: what counts as "ended", which reason shows the token-expiry
// dialog, and the monitor that detects it (poll, expiry burst, once only, never on errors).
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import {
  classifySessionStatus,
  suggestsSessionGone,
  msUntilExpiry,
  sessionEndCopy,
  SessionEndMonitor,
  SESSION_POLL_MS,
  EXPIRY_BURST_INTERVAL_MS,
  TOKENS_EXPIRED_MESSAGE,
} from '../src/pages/compute/sessionEnd.ts';

test('classifySessionStatus: live sessions are not ended', () => {
  assert.equal(classifySessionStatus({ status: 'running', endReason: null }), null);
  assert.equal(classifySessionStatus({ status: 'expiring_soon' }), null);
  assert.equal(classifySessionStatus({ status: 'starting' }), null);
  assert.equal(classifySessionStatus(null), null);
  assert.equal(classifySessionStatus('oops'), null);
});

test('classifySessionStatus: only TOKENS_EXHAUSTED is token expiry; a manual stop and unknown reasons are not', () => {
  assert.deepEqual(classifySessionStatus({ status: 'expired', endReason: 'TOKENS_EXHAUSTED' }), { kind: 'tokens_exhausted', status: 'expired', reason: 'TOKENS_EXHAUSTED' });
  assert.equal(classifySessionStatus({ status: 'stopping', endReason: 'TOKENS_EXHAUSTED' })?.kind, 'tokens_exhausted');
  assert.equal(classifySessionStatus({ status: 'stopped', endReason: 'USER_STOPPED' })?.kind, 'user_stopped');
  assert.equal(classifySessionStatus({ status: 'stopped', endReason: 'IDLE_TIMEOUT' })?.kind, 'idle_timeout');
  assert.equal(classifySessionStatus({ status: 'stopped', endReason: null })?.kind, 'ended');
  assert.equal(classifySessionStatus({ status: 'stopped', endReason: 'CONTAINER_STOPPED' })?.kind, 'ended');
  // Heartbeat shape
  assert.equal(classifySessionStatus({ ended: true, status: 'expired', endReason: 'TOKENS_EXHAUSTED' })?.kind, 'tokens_exhausted');
  assert.equal(classifySessionStatus({ ended: false, status: 'running' }), null);
  // Raw DB status wins when the runtime status still says running
  assert.equal(classifySessionStatus({ status: 'running', Status: 'STOPPING', endReason: 'TOKENS_EXHAUSTED' })?.kind, 'tokens_exhausted');
});

test('sessionEndCopy: the token dialog says exactly the required message and offers Top up; others do not', () => {
  const tokens = sessionEndCopy('tokens_exhausted');
  assert.equal(tokens.message, 'Your lab session has ended because your tokens have expired.');
  assert.equal(tokens.message, TOKENS_EXPIRED_MESSAGE);
  assert.equal(tokens.offerTopUp, true);
  for (const kind of ['user_stopped', 'idle_timeout', 'ended'] as const) {
    assert.equal(sessionEndCopy(kind).offerTopUp, false);
    assert.notEqual(sessionEndCopy(kind).message, TOKENS_EXPIRED_MESSAGE);
  }
});

test('suggestsSessionGone: only session-gone signals trigger a check; network / server errors do not', () => {
  assert.equal(suggestsSessionGone({ status: 503, payload: { code: 'EXECUTION_ENVIRONMENT_UNAVAILABLE' } }), true);
  assert.equal(suggestsSessionGone({ status: 409, payload: { code: 'CONTAINER_NOT_RUNNING' } }), true);
  assert.equal(suggestsSessionGone({ status: 404, message: 'Session not found' }), true);
  assert.equal(suggestsSessionGone(new TypeError('Failed to fetch')), false);
  assert.equal(suggestsSessionGone({ status: 500, message: 'Internal Server Error' }), false);
  assert.equal(suggestsSessionGone({ status: 409, payload: { code: 'RUN_IN_PROGRESS' } }), false);
  assert.equal(suggestsSessionGone(null), false);
});

test('msUntilExpiry: ISO and MySQL (UTC, no zone) timestamps', () => {
  const now = Date.parse('2026-11-30T10:00:00Z');
  assert.equal(msUntilExpiry('2026-11-30T10:01:00Z', now), 60_000);
  assert.equal(msUntilExpiry('2026-11-30 10:01:00', now), 60_000);
  assert.equal(msUntilExpiry('2026-11-30T09:59:00.000Z', now), -60_000);
  assert.equal(msUntilExpiry(null, now), null);
  assert.equal(msUntilExpiry('not a date', now), null);
});

// ---------------------------------------------------------------- monitor
const flush = async () => {
  for (let i = 0; i < 5; i += 1) await Promise.resolve();
};

const setup = (statusSequence: Array<unknown | Error>, opts: { enabled?: () => boolean; visible?: () => boolean } = {}) => {
  const calls: string[] = [];
  const ended: unknown[] = [];
  let i = 0;
  const monitor = new SessionEndMonitor({
    sessionId: 's1',
    fetchStatus: async (id) => {
      calls.push(id);
      const next = statusSequence[Math.min(i, statusSequence.length - 1)];
      i += 1;
      if (next instanceof Error) throw next;
      return next;
    },
    onEnded: (info) => ended.push(info),
    isEnabled: opts.enabled,
    isVisible: opts.visible,
  });
  return { monitor, calls, ended };
};

test('tokens run out: detected by the poll without any click, reported exactly once', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout'] });
  const { monitor, calls, ended } = setup([{ status: 'running' }, { status: 'expired', endReason: 'TOKENS_EXHAUSTED' }]);
  monitor.start(null);
  t.mock.timers.tick(SESSION_POLL_MS);
  await flush();
  assert.equal(ended.length, 0);
  t.mock.timers.tick(SESSION_POLL_MS);
  await flush();
  assert.equal(ended.length, 1);
  assert.equal((ended[0] as { kind: string }).kind, 'tokens_exhausted');
  // No further polling or repeated dialogs for the same session.
  const callsAfter = calls.length;
  t.mock.timers.tick(SESSION_POLL_MS * 4);
  await monitor.check();
  await flush();
  assert.equal(ended.length, 1);
  assert.equal(calls.length, callsAfter);
  monitor.dispose();
});

test('expiry burst: at the expiry time the page checks every few seconds until the backend confirms', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout'] });
  const now = Date.now();
  // Billing stops the lab a little after the countdown reaches zero.
  const { monitor, ended } = setup([{ status: 'running' }, { status: 'running' }, { status: 'stopping', endReason: 'TOKENS_EXHAUSTED' }]);
  monitor.start(new Date(now + 2_000).toISOString(), now);
  t.mock.timers.tick(3_000); // expiry + 1 s grace: first check
  await flush();
  assert.equal(ended.length, 0);
  t.mock.timers.tick(EXPIRY_BURST_INTERVAL_MS);
  await flush();
  assert.equal(ended.length, 0);
  t.mock.timers.tick(EXPIRY_BURST_INTERVAL_MS);
  await flush();
  assert.equal(ended.length, 1, 'detected ~10 s after expiry, well before the next regular poll');
  monitor.dispose();
});

test('network errors and 5xx never end the session on the page', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout'] });
  const { monitor, calls, ended } = setup([new TypeError('Failed to fetch'), Object.assign(new Error('Internal Server Error'), { status: 500 })]);
  monitor.start(null);
  for (let i = 0; i < 3; i += 1) {
    t.mock.timers.tick(SESSION_POLL_MS);
    await flush();
  }
  assert.equal(calls.length, 3, 'keeps checking after failures');
  assert.equal(ended.length, 0);
  monitor.dispose();
});

test('manual Stop in this page: nothing is reported while it is in progress', async () => {
  let stopping = true;
  const { monitor, calls, ended } = setup([{ status: 'stopped', endReason: 'USER_STOPPED' }], { enabled: () => stopping });
  stopping = false; // the page started its own Stop
  await monitor.check();
  assert.equal(calls.length, 0, 'no status request while stopping');
  assert.equal(ended.length, 0);
  // A Stop that begins while a check is in flight is not reported either.
  stopping = true;
  const racing = setup([{ status: 'stopped', endReason: 'USER_STOPPED' }], { enabled: () => stopping });
  const p = racing.monitor.check();
  stopping = false;
  await p;
  assert.equal(racing.ended.length, 0);
  monitor.dispose();
  racing.monitor.dispose();
});

test('background tab: no polling; checkNow (heartbeat / failed request) still works', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout'] });
  const { monitor, calls, ended } = setup([{ status: 'expired', endReason: 'TOKENS_EXHAUSTED' }], { visible: () => false });
  monitor.start(null);
  t.mock.timers.tick(SESSION_POLL_MS * 3);
  await flush();
  assert.equal(calls.length, 0);
  await monitor.check();
  assert.equal(ended.length, 1);
  monitor.dispose();
});

test('dispose stops everything', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout'] });
  const { monitor, calls } = setup([{ status: 'running' }]);
  monitor.start(new Date(Date.now() + 1000).toISOString());
  monitor.dispose();
  t.mock.timers.tick(SESSION_POLL_MS * 5);
  await flush();
  assert.equal(calls.length, 0);
  void mock;
});
