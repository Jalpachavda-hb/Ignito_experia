// Run: node --test tests/workspaceIsolation.test.ts   (Node >= 22.18 strips the types natively)
// Student A's code must never reach Student B in the same browser tab:
//  - editor models are scoped to the lab session (no shared /workspace/Program.cs model);
//  - sign-out / account switch clears lab keys in web storage and runs every registered cleanup
//    (Monaco models, query cache, lab session store), without touching unrelated keys.
import test from 'node:test';
import assert from 'node:assert/strict';
import { modelPathFor } from '../src/pages/compute/editorModels.ts';
import {
  clearClientLabState,
  registerLogoutCleanup,
  removeKeysWithPrefixes,
  LAB_LOCAL_KEY_PREFIXES,
  LAB_SESSION_KEY_PREFIXES,
} from '../src/lib/client-session-cleanup.ts';

class FakeStorage {
  map = new Map<string, string>();
  constructor(init: Record<string, string> = {}) {
    Object.entries(init).forEach(([k, v]) => this.map.set(k, v));
  }
  get length() {
    return this.map.size;
  }
  key(i: number) {
    return [...this.map.keys()][i] ?? null;
  }
  removeItem(k: string) {
    this.map.delete(k);
  }
}

test('editor model URIs differ per session, so a new session never reuses old text', () => {
  const a = modelPathFor('sess-student-a', '/workspace/Program.cs');
  const b = modelPathFor('sess-student-b', '/workspace/Program.cs');
  assert.notEqual(a, b);
  assert.equal(a, modelPathFor('sess-student-a', '/workspace/Program.cs'), 'stable within one session');
  assert.notEqual(modelPathFor('s', '/workspace/Program.cs'), modelPathFor('s', '/workspace/MyWebApp/Program.cs'));
  assert.match(a, /^inmemory:\/\/vlab\/sess-student-a\/workspace\/Program\.cs$/);
  assert.match(modelPathFor('a/b?c', 'x.cs'), /^inmemory:\/\/vlab\/a%2Fb%3Fc\/x\.cs$/, 'session ids cannot escape their segment');
});

test('sign-out removes lab code and remembered lab sessions, and nothing else', () => {
  const local = new FakeStorage({
    'vlab_backup_dotnet-lab_/workspace/Program.cs': 'student A code',
    'vlab_saved_x': '1',
    'vlab_files_x': '1',
    'lastGrade_sess1': 'A',
    'vlab.ide.outputWidth': '420', // UI preference: kept
    'labsViewMode': 'board',
  });
  const session = new FakeStorage({ 'vlab.session.dotnet-lab': 'sess-A', 'tenant-slug': 'uni' });
  clearClientLabState({ local, session });
  assert.deepEqual([...local.map.keys()].sort(), ['labsViewMode', 'vlab.ide.outputWidth']);
  assert.deepEqual([...session.map.keys()], ['tenant-slug']);
});

test('registered cleanups run on sign-out; one failing cleanup does not stop the others', () => {
  const ran: string[] = [];
  const off1 = registerLogoutCleanup(() => ran.push('monaco'));
  const off2 = registerLogoutCleanup(() => {
    throw new Error('boom');
  });
  const off3 = registerLogoutCleanup(() => ran.push('queries'));
  clearClientLabState({ local: null, session: null });
  assert.deepEqual(ran, ['monaco', 'queries']);
  off1();
  off2();
  off3();
  ran.length = 0;
  clearClientLabState({ local: null, session: null });
  assert.deepEqual(ran, [], 'unregistered cleanups no longer run');
});

test('removeKeysWithPrefixes tolerates missing or broken storage', () => {
  assert.equal(removeKeysWithPrefixes(null, LAB_LOCAL_KEY_PREFIXES), 0);
  const broken = { get length(): number { throw new Error('SecurityError'); }, key: () => null, removeItem: () => {} };
  assert.equal(removeKeysWithPrefixes(broken, LAB_SESSION_KEY_PREFIXES), 0);
});
