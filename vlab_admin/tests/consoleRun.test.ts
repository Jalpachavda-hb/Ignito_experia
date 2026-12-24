// Run: node --test tests/consoleRun.test.ts   (Node >= 22.18 strips the types natively)
// Console Run outcome + status line: a .NET compile error is a build failure (never "running"
// or a success), with the backend's diagnostics; a finished program shows its exit code.
import test from 'node:test';
import assert from 'node:assert/strict';
import { diagnosticsOf, formatRunDiagnostic, isBuildFailure, runOutcomeOf, runStatusLabel } from '../src/pages/compute/consoleRun.ts';

const BUILD_FAILED = {
  success: false,
  status: 'FAILED',
  buildFailed: true,
  phase: 'build',
  exitCode: 1,
  diagnostics: [
    { severity: 'error', code: 'CS1002', message: '; expected', file: 'Program.cs', line: 12, column: 5 },
    { severity: 'warning', code: 'CS0168', message: "The variable 'e' is declared but never used", file: 'Program.cs', line: 3, column: 13 },
    { bogus: true },
  ],
  error: 'Program.cs(12,5): error CS1002: ; expected',
};

test('build failure from the backend contract', () => {
  assert.equal(isBuildFailure(BUILD_FAILED), true);
  assert.equal(runOutcomeOf(BUILD_FAILED), 'build_failed');
  assert.equal(diagnosticsOf(BUILD_FAILED).length, 2, 'malformed entries are dropped');
  assert.equal(runStatusLabel({ running: false, compiled: true, outcome: 'build_failed', exitCode: 1 }), 'Build failed');
});

test('older backend (no flag): compiler error text is still recognised as a build failure', () => {
  const legacy = { success: false, status: 'FAILED', error: '/opt/dotnet-snippet/Program.cs(4,28): error CS1002: ; expected [/opt/x.csproj]' };
  assert.equal(isBuildFailure(legacy), true);
  assert.equal(runOutcomeOf(legacy), 'build_failed');
  // A runtime exception is not a build failure.
  const crash = { success: false, status: 'FAILED', error: 'Unhandled exception. System.Exception: boom', exitCode: 134 };
  assert.equal(isBuildFailure(crash), false);
  assert.equal(runOutcomeOf(crash), 'error');
  assert.equal(runStatusLabel({ running: false, compiled: true, outcome: 'error', exitCode: 134 }), 'Exited (code 134)');
});

test('a successful run is never reported as a build failure, even if it printed "error"', () => {
  const ok = { success: true, status: 'COMPLETED', buildFailed: false, phase: 'run', exitCode: 0, output: 'error count: 0' };
  assert.equal(runOutcomeOf(ok), 'success');
  assert.equal(runStatusLabel({ running: false, compiled: true, outcome: 'success', exitCode: 0 }), 'Exited (code 0)');
  assert.equal(runStatusLabel({ running: false, compiled: false, outcome: 'success', exitCode: null }), 'Completed');
});

test('status while running: .NET compiles and runs in one request, other languages just run', () => {
  assert.equal(runStatusLabel({ running: true, compiled: true, outcome: null }), 'Building & running...');
  assert.equal(runStatusLabel({ running: true, compiled: false, outcome: null }), 'Running...');
  assert.equal(runStatusLabel({ running: false, compiled: true, outcome: null }), null);
  assert.equal(runStatusLabel({ running: false, compiled: true, outcome: 'timeout' }), 'Timed out');
  assert.equal(runOutcomeOf({ success: false, timedOut: true }), 'timeout');
});

test('formatRunDiagnostic', () => {
  assert.equal(
    formatRunDiagnostic({ severity: 'error', code: 'CS1002', message: '; expected', file: 'Program.cs', line: 12, column: 5 }),
    'Program.cs(12,5): error CS1002: ; expected',
  );
  assert.equal(formatRunDiagnostic({ severity: 'error', code: 'NETSDK1004', message: 'x', file: null, line: null, column: null }), 'error NETSDK1004: x');
});
