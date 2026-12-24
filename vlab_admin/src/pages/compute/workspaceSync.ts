// Editor <-> backend file synchronisation rules, kept free of React so they can be unit-tested
// (vlab_admin/tests/workspaceSync.test.ts).

export type SaveFn = (path: string, content: string) => Promise<unknown>;

/**
 * Serialises saves per file path so an older save can never reach the server after a newer one,
 * and skips saves whose content the server already has. `saved` is the shared
 * "last content confirmed by the server" map (the editor's lastSavedContentRef).
 */
export class FileSaveQueue {
  private readonly saveFn: SaveFn;
  private readonly saved: Map<string, string>;
  private readonly chains = new Map<string, Promise<unknown>>();
  private readonly inFlight = new Map<string, number>();

  constructor(saveFn: SaveFn, saved: Map<string, string>) {
    this.saveFn = saveFn;
    this.saved = saved;
  }

  /** Resolves once `content` is stored on the server; rejects if that save failed. */
  save(path: string, content: string): Promise<void> {
    this.inFlight.set(path, (this.inFlight.get(path) ?? 0) + 1);
    const previous = this.chains.get(path) ?? Promise.resolve();
    const run = previous
      .catch(() => undefined)
      .then(async () => {
        if (this.saved.get(path) === content) return;
        await this.saveFn(path, content);
        this.saved.set(path, content);
      })
      .finally(() => {
        const left = (this.inFlight.get(path) ?? 1) - 1;
        if (left <= 0) this.inFlight.delete(path);
        else this.inFlight.set(path, left);
      });
    this.chains.set(path, run.catch(() => undefined));
    return run;
  }

  hasPending(path?: string): boolean {
    return path === undefined ? this.inFlight.size > 0 : this.inFlight.has(path);
  }

  /** Waits for every queued save (any outcome). */
  async idle(): Promise<void> {
    await Promise.all([...this.chains.values()]);
  }
}

/** Per-path edit counter: a content response is only applied if nothing was typed since the request. */
export class EditVersions {
  private readonly versions = new Map<string, number>();

  bump(path: string): number {
    const next = (this.versions.get(path) ?? 0) + 1;
    this.versions.set(path, next);
    return next;
  }

  get(path: string): number {
    return this.versions.get(path) ?? 0;
  }

  clear(): void {
    this.versions.clear();
  }
}

/** A loaded file body may replace editor content only if the user did not edit it meanwhile. */
export const canApplyLoadedContent = (opts: {
  versionAtRequest: number;
  versionNow: number;
  isDirty: boolean;
  hasPendingSave: boolean;
}): boolean => !opts.isDirty && !opts.hasPendingSave && opts.versionAtRequest === opts.versionNow;

export interface WorkspaceFile {
  path: string;
  name?: string;
  content?: string;
  language?: string;
  [key: string]: unknown;
}

/**
 * Merge a refreshed file list into the editor's list. Local content always wins (the list
 * response carries no bodies); local files missing from the response are kept only while they
 * are unsaved or still being saved (`keepPaths`), so files deleted elsewhere can disappear.
 */
export const mergeRefreshedFiles = (
  previous: WorkspaceFile[],
  incoming: WorkspaceFile[],
  keepPaths: Set<string>,
): WorkspaceFile[] => {
  const prevByPath = new Map(previous.map((f) => [f.path, f]));
  const merged = incoming.map((file) => {
    const existing = prevByPath.get(file.path);
    if (existing && typeof existing.content === 'string') {
      return { ...file, content: existing.content, language: existing.language || file.language };
    }
    return file;
  });
  const listed = new Set(merged.map((f) => f.path));
  for (const file of previous) {
    if (!listed.has(file.path) && keepPaths.has(file.path)) merged.push(file);
  }
  return merged;
};

export const TERMINAL_RUN_STATUSES = new Set(['COMPLETED', 'FAILED', 'TIMEOUT']);

export interface RunResult {
  runId?: string;
  status?: string;
  success?: boolean;
  output?: string;
  error?: string | null;
  exitCode?: number | null;
  timedOut?: boolean;
  timeoutMs?: number;
  [key: string]: unknown;
}

/**
 * A run request answers 202 {status: RUNNING, runId} when the program is still executing
 * (e.g. the first .NET run restores packages). Poll GET /runs/:id until the real result arrives.
 * The run is never re-submitted: polling cannot start a second execution.
 */
export const waitForRunResult = async (
  initial: RunResult,
  fetchRun: (runId: string) => Promise<RunResult>,
  opts: { intervalMs?: number; sleep?: (ms: number) => Promise<void>; now?: () => number } = {},
): Promise<RunResult> => {
  if (!initial || initial.status !== 'RUNNING' || !initial.runId) return initial;
  const intervalMs = opts.intervalMs ?? 1500;
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const now = opts.now ?? (() => Date.now());
  // The backend reports TIMEOUT itself at timeoutMs; allow a margin before giving up on polling.
  const deadline = now() + (initial.timeoutMs ?? 420000) + 60000;
  let transientFailures = 0;
  for (;;) {
    await sleep(intervalMs);
    try {
      const run = await fetchRun(initial.runId);
      transientFailures = 0;
      if (run && TERMINAL_RUN_STATUSES.has(String(run.status))) return { ...run, runId: initial.runId };
    } catch (err) {
      const status = (err as { status?: number })?.status;
      if (status === 404 || status === 403) {
        return { runId: initial.runId, status: 'FAILED', success: false, error: 'The run result is no longer available. Run again.' };
      }
      transientFailures += 1; // network blip: keep waiting, never resubmit
      if (transientFailures > 20) {
        return { runId: initial.runId, status: 'FAILED', success: false, error: 'Lost contact with the server while the program was running.' };
      }
    }
    if (now() > deadline) {
      return { runId: initial.runId, status: 'TIMEOUT', success: false, timedOut: true, error: 'No result was received for this run in time.' };
    }
  }
};

// ── Workspace lifecycle ──────────────────────────────────────────────────────
// A running container is not a ready workspace: the starter bootstrap may still be extracting,
// and until a file list from a READY workspace has been applied, an empty tree means "unknown",
// not "empty".

export type WorkspaceStatus = 'initializing' | 'loading' | 'ready' | 'empty' | 'error';

export interface WorkspaceStatusInput {
  /** A file list from a READY workspace (ready !== false) has been applied to the editor. */
  hasReadyList: boolean;
  /** `ready` flag of the last list response (null: no response yet). */
  serverReady: boolean | null;
  /** The last list attempt failed and no automatic retry is scheduled. */
  error: string | null;
  /** The workspace is being reset (session change, Console <-> MVC switch). */
  switching: boolean;
  fileCount: number;
}

export const deriveWorkspaceStatus = (s: WorkspaceStatusInput): WorkspaceStatus => {
  if (s.switching) return 'loading';
  // Once a verified list is shown, a failed background refresh does not take the workspace away.
  if (s.hasReadyList) return s.fileCount > 0 ? 'ready' : 'empty';
  if (s.error) return 'error';
  if (s.serverReady === false) return 'initializing';
  return 'loading';
};

/** New File, Upload and other workspace writes are allowed only on a verified workspace. */
export const canModifyWorkspace = (status: WorkspaceStatus): boolean => status === 'ready' || status === 'empty';

export interface ListTicket {
  seq: number;
  generation: number;
  changeSeqAtStart: number;
}

/**
 * Orders file-list responses. A response is applied only if it belongs to the current workspace
 * generation (no session change / project switch since it was requested) and is newer than the
 * last applied one, so a slow, older response can never overwrite a newer state. Paths created,
 * uploaded or saved locally after a request started are reported by changedSince(): such a
 * response cannot know them, so they must be kept even if it does not list them.
 */
export class WorkspaceListTracker {
  private seq = 0;
  private lastApplied = 0;
  private generation = 0;
  private changeSeq = 0;
  private readonly changes = new Map<string, number>();

  begin(): ListTicket {
    this.seq += 1;
    return { seq: this.seq, generation: this.generation, changeSeqAtStart: this.changeSeq };
  }

  canApply(ticket: ListTicket): boolean {
    return ticket.generation === this.generation && ticket.seq > this.lastApplied;
  }

  markApplied(ticket: ListTicket): void {
    if (ticket.seq > this.lastApplied) this.lastApplied = ticket.seq;
  }

  noteLocalChange(path: string): void {
    this.changeSeq += 1;
    this.changes.set(path, this.changeSeq);
  }

  changedSince(ticket: ListTicket): Set<string> {
    const out = new Set<string>();
    for (const [path, at] of this.changes) if (at > ticket.changeSeqAtStart) out.add(path);
    return out;
  }

  /** New workspace (session change, project switch): every pending response becomes stale. */
  reset(): void {
    this.generation += 1;
    this.lastApplied = this.seq;
    this.changes.clear();
  }
}

/** Delay before re-checking a workspace that is still initializing (grows, capped). */
export const initializingPollDelay = (checks: number): number => Math.min(3000 + checks * 1000, 10000);

/** How long the editor keeps waiting for the bootstrap before showing an error with Retry. */
export const INITIALIZING_GIVE_UP_MS = 15 * 60 * 1000;

/** A full reset of editor state is only safe when nothing local could be lost. */
export const canDiscardLocalState = (dirtyCount: number, hasPendingSaves: boolean): boolean =>
  dirtyCount === 0 && !hasPendingSaves;
