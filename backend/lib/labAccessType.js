// Free / Paid lab access (owner DB labs.AccessType, see
// ignito_Experia_Main_Dashboard/Backend/database/008_lab_access_type.sql).
// No imports: safe to use from services, workers, handlers and tests.
//
// The value always comes from a database row (owner catalog or lab_sessions), never from a
// request body. Anything that is not exactly FREE (missing column, NULL, typo) counts as PAID,
// so an unknown state always falls back to the existing token-based behaviour.

export const LAB_ACCESS_TYPES = Object.freeze({ PAID: "PAID", FREE: "FREE" });

export const normalizeLabAccessType = (value) =>
  String(value ?? "").trim().toUpperCase() === LAB_ACCESS_TYPES.FREE ? LAB_ACCESS_TYPES.FREE : LAB_ACCESS_TYPES.PAID;

export const isFreeAccessType = (value) => normalizeLabAccessType(value) === LAB_ACCESS_TYPES.FREE;

/** Minutes a FREE session runs (no tokens are involved). Restarting the lab starts a new one. */
export const freeLabSessionMinutes = (lab) => {
  const fromEnv = Number(process.env.FREE_LAB_SESSION_MINUTES);
  if (Number.isFinite(fromEnv) && fromEnv > 0) return Math.floor(fromEnv);
  const fromLab = Number(lab?.durationMinutes ?? lab?.DurationMinutes);
  if (Number.isFinite(fromLab) && fromLab > 0) return Math.floor(fromLab);
  return 60; // same as the existing admin fallback duration
};
