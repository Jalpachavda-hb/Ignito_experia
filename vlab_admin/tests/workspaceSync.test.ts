// Run: node --test tests/workspaceSync.test.ts   (Node >= 22.18 strips the types natively)
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FileSaveQueue,
  EditVersions,
  canApplyLoadedContent,
  mergeRefreshedFiles,
  canDiscardLocalState,
  waitForRunResult,
} from '../src/pages/compute/workspaceSync.ts';

const noSleep = async () => {};

test('a finished run response is returned as is (no polling)', async () => {
  let polls = 0;
  const r = await waitForRunResult({ status: 'COMPLETED', output: 'x' }, async () => { polls++; return {}; }, { sleep: noSleep });
  assert.equal(r.output, 'x');
  assert.equal(polls, 0);
});

test('a long first run (202 RUNNING) is polled until its real result; never resubmitted', async () => {
  const states = [{ status: 'RUNNING' }, { status: 'RUNNING' }, { status: 'COMPLETED', success: true, output: 'Console S3 Working', exitCode: 0 }];
  let i = 0;
  const r = await waitForRunResult({ status: 'RUNNING', runId: 'run_1', timeoutMs: 1000 }, async () => states[i++], { sleep: noSleep });
  assert.equal(r.status, 'COMPLETED');
  assert.equal(r.output, 'Console S3 Working');
  assert.equal(i, 3);
});

test('polling survives network blips and reports TIMEOUT from the backend', async () => {
  let i = 0;
  const r = await waitForRunResult({ status: 'RUNNING', runId: 'run_2', timeoutMs: 1000 }, async () => {
    i++;
    if (i < 3) throw Object.assign(new Error('Failed to fetch'), { status: undefined });
    return { status: 'TIMEOUT', success: false, timedOut: true, error: 'Execution did not finish within 360 s' };
  }, { sleep: noSleep });
  assert.equal(r.status, 'TIMEOUT');
  assert.equal(r.timedOut, true);
});

test('a lost run record (server restart) ends the wait with an honest failure', async () => {
  const r = await waitForRunResult({ status: 'RUNNING', runId: 'run_3' }, async () => { throw Object.assign(new Error('nf'), { status: 404 }); }, { sleep: noSleep });
  assert.equal(r.status, 'FAILED');
  assert.match(String(r.error), /no longer available/);
});

test('polling stops at the deadline if the backend never answers', async () => {
  let t = 0;
  const r = await waitForRunResult({ status: 'RUNNING', runId: 'run_4', timeoutMs: 1000 }, async () => ({ status: 'RUNNING' }), {
    sleep: async () => { t += 10000; },
    now: () => t,
  });
  assert.equal(r.status, 'TIMEOUT');
});

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

test('saves of one file reach the server in order even when the first request is slower', async () => {
  const server: string[] = [];
  const latency = [60, 5, 5];
  let call = 0;
  const queue = new FileSaveQueue(async (_p, content) => {
    await delay(latency[call++] ?? 1);
    server.push(content);
  }, new Map());
  await Promise.all([queue.save('/w/a.cs', 'v1'), queue.save('/w/a.cs', 'v2'), queue.save('/w/a.cs', 'v3')]);
  assert.deepEqual(server, ['v1', 'v2', 'v3']);
});

test('content the server already has is not saved again (no duplicate requests)', async () => {
  let calls = 0;
  const saved = new Map<string, string>();
  const queue = new FileSaveQueue(async () => { calls++; }, saved);
  await queue.save('/w/a.py', 'x');
  await queue.save('/w/a.py', 'x');
  await Promise.all([queue.save('/w/a.py', 'y'), queue.save('/w/a.py', 'y')]);
  assert.equal(calls, 2);
  assert.equal(saved.get('/w/a.py'), 'y');
});

test('a failed save rejects, keeps the old saved value, and later saves still run', async () => {
  let fail = true;
  const saved = new Map([['/w/a.py', 'old']]);
  const queue = new FileSaveQueue(async () => { if (fail) throw new Error('502'); }, saved);
  await assert.rejects(queue.save('/w/a.py', 'new'), /502/);
  assert.equal(saved.get('/w/a.py'), 'old');
  fail = false;
  await queue.save('/w/a.py', 'new');
  assert.equal(saved.get('/w/a.py'), 'new');
});

test('different files save independently; hasPending reflects in-flight saves', async () => {
  let release!: () => void;
  const gate = new Promise<void>((r) => { release = r; });
  const queue = new FileSaveQueue(async (p) => { if (p === '/w/slow') await gate; }, new Map());
  const slow = queue.save('/w/slow', '1');
  await queue.save('/w/fast', '1');
  assert.equal(queue.hasPending('/w/slow'), true);
  assert.equal(queue.hasPending('/w/fast'), false);
  release();
  await slow;
  assert.equal(queue.hasPending(), false);
});

test('a late content response cannot overwrite typing that happened after the request', () => {
  const versions = new EditVersions();
  const atRequest = versions.get('/w/Program.cs');
  versions.bump('/w/Program.cs'); // student types while GET is in flight
  assert.equal(
    canApplyLoadedContent({ versionAtRequest: atRequest, versionNow: versions.get('/w/Program.cs'), isDirty: true, hasPendingSave: false }),
    false,
  );
  assert.equal(canApplyLoadedContent({ versionAtRequest: 0, versionNow: 0, isDirty: false, hasPendingSave: false }), true);
  assert.equal(canApplyLoadedContent({ versionAtRequest: 0, versionNow: 0, isDirty: false, hasPendingSave: true }), false);
});

test('refresh merge keeps local bodies, keeps unsaved local files, drops files deleted elsewhere', () => {
  const prev = [
    { path: '/w/a.py', content: 'typed' },
    { path: '/w/new.py', content: 'unsaved' },
    { path: '/w/gone.py', content: 'x' },
  ];
  const incoming = [{ path: '/w/a.py' }, { path: '/w/b.py' }];
  const merged = mergeRefreshedFiles(prev, incoming, new Set(['/w/new.py']));
  assert.deepEqual(merged.map((f) => f.path), ['/w/a.py', '/w/b.py', '/w/new.py']);
  assert.equal(merged[0].content, 'typed');
  assert.equal(merged[1].content, undefined);
});

test('editor state is only discarded when nothing is dirty or saving', () => {
  assert.equal(canDiscardLocalState(0, false), true);
  assert.equal(canDiscardLocalState(1, false), false);
  assert.equal(canDiscardLocalState(0, true), false);
});
