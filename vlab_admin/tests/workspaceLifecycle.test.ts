// Run: node --test tests/workspaceLifecycle.test.ts   (Node >= 22.18 strips the types natively)
// Workspace readiness (Phase 6/7) and list-response ordering (Phase 8). These are the rules the
// lab IDE (pages/compute/Editor.tsx) uses for the file panel and New File / Upload buttons.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  deriveWorkspaceStatus,
  canModifyWorkspace,
  WorkspaceListTracker,
  mergeRefreshedFiles,
  initializingPollDelay,
  type WorkspaceStatusInput,
} from '../src/pages/compute/workspaceSync.ts';

const base: WorkspaceStatusInput = { hasReadyList: false, serverReady: null, error: null, switching: false, fileCount: 0 };
const status = (over: Partial<WorkspaceStatusInput>) => deriveWorkspaceStatus({ ...base, ...over });

// ── Status ───────────────────────────────────────────────────────────────────
test('before any response the workspace is loading, never "empty"', () => {
  assert.equal(status({}), 'loading');
  assert.equal(canModifyWorkspace('loading'), false);
});

test('container running but bootstrap not finished = initializing, even with starter files listed', () => {
  assert.equal(status({ serverReady: false }), 'initializing');
  assert.equal(status({ serverReady: false, fileCount: 3 }), 'initializing');
  assert.equal(canModifyWorkspace('initializing'), false);
});

test('a list from a READY workspace: ready with files, empty without; both allow New File / Upload', () => {
  assert.equal(status({ hasReadyList: true, serverReady: true, fileCount: 2 }), 'ready');
  assert.equal(status({ hasReadyList: true, serverReady: true, fileCount: 0 }), 'empty');
  assert.equal(canModifyWorkspace('ready'), true);
  assert.equal(canModifyWorkspace('empty'), true);
});

test('a failed load without a verified list is an error (not empty) and keeps file actions disabled', () => {
  assert.equal(status({ error: 'WORKSPACE_LIST_FAILED' }), 'error');
  assert.equal(canModifyWorkspace('error'), false);
});

test('a failed background refresh after a verified list does not take the workspace away', () => {
  assert.equal(status({ hasReadyList: true, error: 'timeout', fileCount: 1 }), 'ready');
});

test('during a Console <-> MVC switch the workspace is loading', () => {
  assert.equal(status({ hasReadyList: true, fileCount: 4, switching: true }), 'loading');
});

test('initializing polls keep going with a capped back-off (no 60 s give-up)', () => {
  assert.equal(initializingPollDelay(1), 4000);
  assert.equal(initializingPollDelay(50), 10000);
});

// ── Ordering ─────────────────────────────────────────────────────────────────
test('an older list response cannot overwrite a newer one', () => {
  const t = new WorkspaceListTracker();
  const older = t.begin();
  const newer = t.begin();
  assert.equal(t.canApply(newer), true);
  t.markApplied(newer);
  assert.equal(t.canApply(older), false);
});

test('responses requested before a session change / project switch are discarded', () => {
  const t = new WorkspaceListTracker();
  const consoleList = t.begin();
  t.reset(); // switched to MVC
  assert.equal(t.canApply(consoleList), false);
  assert.equal(t.canApply(t.begin()), true);
});

test('race: file created while the initial (empty, not-ready) list is in flight is not removed', () => {
  const t = new WorkspaceListTracker();
  const initial = t.begin(); // requested at lab start
  // Student creates a file; its save completes (no longer dirty / pending) before the response.
  t.noteLocalChange('/workspace/new.py');
  const shown = [{ path: '/workspace/new.py', content: 'print(1)' }];
  // The stale response does not know the file.
  assert.equal(t.canApply(initial), true);
  const keep = t.changedSince(initial);
  const merged = mergeRefreshedFiles(shown, [], keep);
  assert.deepEqual(merged.map((f) => f.path), ['/workspace/new.py']);
});

test('race: uploaded file survives a list requested before the upload but is not kept forever', () => {
  const t = new WorkspaceListTracker();
  const before = t.begin();
  t.noteLocalChange('/workspace/data.csv');
  const shown = [{ path: '/workspace/main.py', content: 'x' }, { path: '/workspace/data.csv', content: 'a,b' }];
  const fromServer = [{ path: '/workspace/main.py' }];
  const merged = mergeRefreshedFiles(shown, fromServer, t.changedSince(before));
  assert.deepEqual(merged.map((f) => f.path).sort(), ['/workspace/data.csv', '/workspace/main.py']);
  assert.equal(merged.find((f) => f.path === '/workspace/main.py')?.content, 'x', 'local content wins');

  // A list requested AFTER the upload is authoritative: if the file is gone there (deleted
  // elsewhere), it may disappear.
  const after = t.begin();
  assert.equal(t.changedSince(after).size, 0);
  const merged2 = mergeRefreshedFiles(merged, fromServer, t.changedSince(after));
  assert.deepEqual(merged2.map((f) => f.path), ['/workspace/main.py']);
});

test('refresh after load keeps saved code: the server list never replaces local content', () => {
  const shown = [{ path: '/workspace/Program.cs', content: '// my code' }];
  const merged = mergeRefreshedFiles(shown, [{ path: '/workspace/Program.cs' }], new Set());
  assert.equal(merged[0].content, '// my code');
});

test('restoring the same list twice does not duplicate files', () => {
  const list = [{ path: '/workspace/a.py' }, { path: '/workspace/b.py' }];
  const once = mergeRefreshedFiles([], list, new Set());
  const twice = mergeRefreshedFiles(once, list, new Set(['/workspace/a.py']));
  assert.deepEqual(twice.map((f) => f.path), ['/workspace/a.py', '/workspace/b.py']);
});

test('reset clears tracked local changes (Console and MVC workspaces stay separate)', () => {
  const t = new WorkspaceListTracker();
  const ticket = t.begin();
  t.noteLocalChange('/workspace/Program.cs');
  t.reset();
  assert.equal(t.changedSince(ticket).size, 0);
});
