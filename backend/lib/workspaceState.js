// Shared rules for "is this lab workspace safe to read from / write to".
//
// A RUNNING ECS task is not proof that the workspace is ready: handlers/sessions.js stores the
// task networking (status "running") just before the S3 starter bootstrap starts, and the
// bootstrap then extracts the starter archive over the workspace. Container file I/O before
// the bootstrap reaches READY can be overwritten by that extraction.

export const isWorkspaceReady = (session) => {
  if (!session) return false;
  const state = String(session.bootstrapState || "").toUpperCase();
  if (state) return state === "READY";
  // Sessions that never went through the bootstrap service (hydrated from MySQL after a restart,
  // local runs): the previous behaviour treated a running session as ready.
  return String(session.status || "").toLowerCase() === "running";
};

export const hasLiveContainer = (session) =>
  String(session?.status || "").toLowerCase() === "running" &&
  Boolean(session?.taskArn || session?.apiBaseUrl);

/** Container I/O is allowed only when the task is up AND the workspace bootstrap is finished. */
export const canUseContainerWorkspace = (session) =>
  hasLiveContainer(session) && isWorkspaceReady(session);

// Sessions whose .NET project (Console <-> MVC) is being switched right now. File writes are
// refused meanwhile (409 WORKSPACE_SWITCHING): a save meant for the project being left must never
// land in the project being entered. In-process, like withSessionLock below.
const switchingSessions = new Set();
export const isWorkspaceSwitching = (sessionId) => switchingSessions.has(String(sessionId || ""));
export const runWhileSwitching = async (sessionId, fn) => {
  const key = String(sessionId || "");
  if (switchingSessions.has(key)) {
    const err = new Error("A project switch is already in progress for this lab.");
    err.code = "WORKSPACE_SWITCHING";
    throw err;
  }
  switchingSessions.add(key);
  try {
    return await fn();
  } finally {
    switchingSessions.delete(key);
  }
};

// Per-session async mutex (in-process). Serializes read-modify-write of session.files so two
// saves cannot drop each other's entry, and lets the bootstrap finish atomically w.r.t. saves.
// The lock is released whether fn resolves or throws (see test/unit/execution-and-limits).
//
// NOT A DISTRIBUTED LOCK. The same holds for the other in-process guards that rely on one backend
// process: bootstrapsInFlight (workspaceBootstrapService.js) and activeRuns (handlers/runs.js).
// Production runs ONE pm2 process in fork mode (.github/workflows/ci.yml: `pm2 start index.js`),
// which these guards fully cover. Do NOT enable pm2 cluster mode / several instances / several
// hosts without first replacing them with store-level coordination, e.g. DynamoDB conditional
// writes (a `version` attribute on the session item; `attribute_not_exists` claims for runs).
const sessionLocks = new Map();

export const withSessionLock = (sessionId, fn) => {
  const key = String(sessionId || "");
  const previous = sessionLocks.get(key) || Promise.resolve();
  const run = previous.catch(() => {}).then(fn);
  const tail = run.catch(() => {});
  sessionLocks.set(key, tail);
  tail.then(() => {
    if (sessionLocks.get(key) === tail) sessionLocks.delete(key);
  });
  return run;
};
