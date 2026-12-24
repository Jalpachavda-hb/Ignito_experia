// Outcome and status line of a console Run (one click = compile + execute for .NET).
// The backend reports a compile error as { buildFailed: true, phase: "build", diagnostics }
// (backend/services/dotnetConsoleResult.js); the program never ran then. Pure functions
// (tests/consoleRun.test.ts).

export interface RunDiagnostic {
  severity: 'error' | 'warning';
  code: string;
  message: string;
  file: string | null;
  line: number | null;
  column: number | null;
}

export type RunOutcome = 'build_failed' | 'success' | 'error' | 'timeout';

export interface RunResponseLike {
  success?: boolean;
  status?: string;
  exitCode?: number | null;
  timedOut?: boolean;
  buildFailed?: boolean;
  phase?: string;
  diagnostics?: unknown;
  error?: string | null;
  output?: string | null;
}

const isDiagnostic = (d: unknown): d is RunDiagnostic =>
  !!d && typeof d === 'object' && ((d as RunDiagnostic).severity === 'error' || (d as RunDiagnostic).severity === 'warning');

export const diagnosticsOf = (res: RunResponseLike | null | undefined): RunDiagnostic[] =>
  Array.isArray(res?.diagnostics) ? (res!.diagnostics as unknown[]).filter(isDiagnostic) : [];

// Same shape as an MSBuild line, used when an older backend sends no `buildFailed` flag.
const COMPILER_ERROR_RE = /(?:^|\n)\s*\S.*?\(\d+,\d+\):\s+error\s+[A-Z]+\d+\s*:/;

/** Build failure: the backend says so, or (older backend) the text holds a compiler error. */
export const isBuildFailure = (res: RunResponseLike | null | undefined): boolean => {
  if (!res) return false;
  if (typeof res.buildFailed === 'boolean') return res.buildFailed;
  if (res.phase === 'build') return true;
  if (res.success) return false;
  return COMPILER_ERROR_RE.test(`${res.error || ''}\n${res.output || ''}`);
};

export const runOutcomeOf = (res: RunResponseLike | null | undefined): RunOutcome => {
  if (!res) return 'error';
  if (isBuildFailure(res)) return 'build_failed';
  if (res.timedOut || res.status === 'TIMEOUT') return 'timeout';
  if (res.success || res.status === 'COMPLETED') return 'success';
  return 'error';
};

/** "Program.cs(12,5): error CS1002: ; expected" */
export const formatRunDiagnostic = (d: RunDiagnostic): string => {
  const where = d.file ? `${d.file}${d.line ? `(${d.line}${d.column ? `,${d.column}` : ''})` : ''}: ` : '';
  return `${where}${d.severity} ${d.code}: ${d.message}`;
};

/**
 * Status line under the output. While a .NET run is in flight it is compiling and then running,
 * and the request does not say which, so the label names both rather than guessing.
 */
export const runStatusLabel = ({
  running,
  compiled,
  outcome,
  exitCode,
}: {
  running: boolean;
  compiled: boolean;
  outcome: RunOutcome | null;
  exitCode?: number | null;
}): string | null => {
  if (running) return compiled ? 'Building & running...' : 'Running...';
  switch (outcome) {
    case 'build_failed':
      return 'Build failed';
    case 'timeout':
      return 'Timed out';
    case 'success':
      return typeof exitCode === 'number' ? `Exited (code ${exitCode})` : 'Completed';
    case 'error':
      return typeof exitCode === 'number' ? `Exited (code ${exitCode})` : 'Run failed';
    default:
      return null;
  }
};
