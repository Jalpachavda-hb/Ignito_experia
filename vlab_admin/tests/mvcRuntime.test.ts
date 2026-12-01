// Run: node --test tests/mvcRuntime.test.ts   (Node >= 22.18 strips the types natively)
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EMPTY_MVC_VIEW,
  PREVIEW_NOT_RUNNING_MESSAGE,
  actionProgressLabel,
  appStatusChip,
  buildStatusChip,
  normalizeAppRoute,
  previewStatusChip,
  VIEWPORT_WIDTHS,
  pollMvcOperation,
  previewUrlFor,
  type MvcView,
} from '../src/pages/compute/mvcRuntime.ts';

const noSleep = async () => {};
const view = (over: Partial<MvcView>): MvcView => ({ ...EMPTY_MVC_VIEW, sessionId: 's', ...over });

test('progress labels use the required wording', () => {
  assert.equal(actionProgressLabel('build', 'saving'), 'Saving...');
  assert.equal(actionProgressLabel('build', 'syncing'), 'Building...');
  assert.equal(actionProgressLabel('build', 'building'), 'Building...');
  assert.equal(actionProgressLabel('run', 'saving'), 'Saving...');
  assert.equal(actionProgressLabel('run', 'building'), 'Building...');
  assert.equal(actionProgressLabel('run', 'starting'), 'Starting Application...');
  assert.equal(actionProgressLabel('run', 'checking'), 'Starting Application...');
});

test('build and application status are independent: a successful build is not "Running"', () => {
  const v = view({ build: { status: 'succeeded' }, app: { status: 'not_started' } });
  assert.equal(buildStatusChip(v.build).label, 'Build Successful');
  assert.equal(appStatusChip(v.app).label, 'Stopped');
  assert.equal(buildStatusChip({ status: 'failed' }).label, 'Build Failed');
  assert.equal(buildStatusChip({ status: 'succeeded', warningCount: 2 }).label, 'Build Successful (2 warnings)');
  assert.equal(buildStatusChip({ status: 'succeeded' }, 'run', 'building').label, 'Building');
});

test('application chips cover every state', () => {
  const labels = Object.fromEntries(
    (['not_started', 'starting', 'running', 'stopping', 'stopped', 'failed', 'runtime_error', 'unreachable'] as const).map((s) => [s, appStatusChip({ status: s }).label]),
  );
  assert.deepEqual(labels, {
    not_started: 'Stopped',
    starting: 'Starting',
    running: 'Running',
    stopping: 'Stopping',
    stopped: 'Stopped',
    failed: 'Application Failed',
    runtime_error: 'Runtime Error',
    unreachable: 'Preview Unreachable',
  });
  assert.equal(appStatusChip({ status: 'stopped' }, 'run', 'starting').label, 'Starting');
});

test('a finished response is returned without polling', async () => {
  let polls = 0;
  const done = view({ build: { status: 'succeeded' } });
  assert.equal(await pollMvcOperation(done, async () => { polls++; return done; }, { sleep: noSleep }), done);
  assert.equal(polls, 0);
});

test('a 202 response is polled until the operation ends; nothing is re-submitted', async () => {
  const first = view({ pending: true, operation: { id: 'o', kind: 'run', phase: 'building', startedAt: '' } });
  const seq = [
    view({ operation: { id: 'o', kind: 'run', phase: 'starting', startedAt: '' } }),
    view({ operation: { id: 'o', kind: 'run', phase: 'checking', startedAt: '' } }),
    view({ operation: null, app: { status: 'running' }, previewAvailable: true }),
  ];
  const phases: string[] = [];
  const final = await pollMvcOperation(first, async () => seq.shift()!, { sleep: noSleep, onUpdate: (v) => v.operation && phases.push(v.operation.phase) });
  assert.equal(final.app.status, 'running');
  assert.deepEqual(phases, ['starting', 'checking']);
});

test('polling survives network blips but stops on auth/session errors', async () => {
  const first = view({ pending: true, operation: { id: 'o', kind: 'build', phase: 'building', startedAt: '' } });
  let n = 0;
  const final = await pollMvcOperation(first, async () => {
    n++;
    if (n < 3) throw Object.assign(new Error('offline'), { status: 0 });
    return view({ build: { status: 'failed' } });
  }, { sleep: noSleep });
  assert.equal(final.build.status, 'failed');
  await assert.rejects(
    pollMvcOperation(first, async () => { throw Object.assign(new Error('ended'), { status: 410 }); }, { sleep: noSleep }),
    /ended/,
  );
});

test('preview routes: app routes only, never another origin', () => {
  const base = 'https://api.example.com/api/lab-sessions/s/mvc-preview/TOKEN/';
  assert.equal(previewUrlFor(base, '/Home/Privacy?x=1'), 'https://api.example.com/api/lab-sessions/s/mvc-preview/TOKEN/Home/Privacy?x=1');
  assert.equal(previewUrlFor(base, 'Products/Details/5'), 'https://api.example.com/api/lab-sessions/s/mvc-preview/TOKEN/Products/Details/5');
  assert.equal(previewUrlFor(base, ''), 'https://api.example.com/api/lab-sessions/s/mvc-preview/TOKEN/');
  assert.equal(normalizeAppRoute('https://evil.example/x'), '/');
  assert.equal(normalizeAppRoute('//evil.example/x'), '/');
});

test('the not-running preview message is the required text', () => {
  assert.equal(PREVIEW_NOT_RUNNING_MESSAGE, 'Please build and run your MVC application before opening the final view.');
});

test('a build is "outdated" once sources change after it succeeded (Run will rebuild)', () => {
  assert.equal(buildStatusChip({ status: 'succeeded' }, null, null, true).label, 'Build Outdated');
  assert.equal(buildStatusChip({ status: 'succeeded' }, null, null, false).label, 'Build Successful');
  assert.equal(buildStatusChip({ status: 'failed' }, null, null, true).label, 'Build Failed', 'a failed build stays failed');
  assert.equal(buildStatusChip({ status: 'not_started' }).label, 'Not Built');
});

test('preview status is separate from the application status', () => {
  assert.deepEqual(
    (['not_available', 'loading', 'ready', 'failed'] as const).map((s) => previewStatusChip(s).label),
    ['Not Available', 'Loading', 'Ready', 'Failed'],
  );
  assert.equal(appStatusChip({ status: 'running' }).label, 'Running');
});

test('responsive viewports: desktop uses the full pane, others a fixed device width', () => {
  assert.deepEqual(VIEWPORT_WIDTHS, { desktop: null, tablet: 768, mobile: 390 });
});
