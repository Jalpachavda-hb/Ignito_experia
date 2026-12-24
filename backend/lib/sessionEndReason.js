// Why a lab session ended. Stored in lab_sessions.EndReason (nullable; first writer wins) and
// returned by GET /lab-sessions/:id and the heartbeat, so the lab page can tell the student
// what happened (tokens used up vs. stopped by them vs. idle vs. the container went away).
// No imports: safe to use from workers, handlers and tests.

export const END_REASONS = Object.freeze({
  TOKENS_EXHAUSTED: "TOKENS_EXHAUSTED", // token balance / allocated token time used up
  USER_STOPPED: "USER_STOPPED", // the student (or an admin) clicked Stop
  IDLE_TIMEOUT: "IDLE_TIMEOUT", // no heartbeat for LAB_IDLE_TIMEOUT_MINUTES
  CONTAINER_STOPPED: "CONTAINER_STOPPED", // the ECS task stopped or disappeared on its own
  FAILED: "FAILED", // the lab never became ready
});

const KNOWN = new Set(Object.values(END_REASONS));
const TERMINAL = new Set(["STOPPING", "STOPPED", "EXPIRED", "COMPLETED", "FAILED"]);

export const isTerminalStatus = (status) => TERMINAL.has(String(status || "").toUpperCase());

/**
 * Reason reported to the client. A stored reason wins. Rows that ended before the column existed
 * (or whose best-effort write failed) fall back to what the status itself proves: EXPIRED is only
 * ever set when the session's token time ran out. Anything else stays unknown (null) rather than
 * guessed, so the client never shows the token-expiry message for an unrelated stop.
 */
export const deriveEndReason = ({ status, endReason } = {}) => {
  const stored = String(endReason || "").toUpperCase();
  if (KNOWN.has(stored)) return stored;
  const s = String(status || "").toUpperCase();
  if (s === "EXPIRED") return END_REASONS.TOKENS_EXHAUSTED;
  if (s === "FAILED") return END_REASONS.FAILED;
  return null;
};
