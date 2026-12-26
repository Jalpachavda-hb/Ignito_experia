import pool from "../lib/mysql.js";

class LabSessionRepository {
  async findActiveSessionForUser(userId, tenantId, db = pool, email = null) {
    if (!userId) return null;
    const uStr = String(userId);
    const cleanEmail = email ? String(email).trim() : null;
    const [rows] = await db.query(
      `SELECT SessionId, TenantId, UserId, LabId, AllocatedCredits, AllocatedDurationMinutes,
              FinalCreditsConsumed, StartedAt, ExpiresAt, EndedAt, Status, TenMinuteWarningSent,
              TaskArn, ContainerId, RuntimeUrl, Subtype, CreatedAt, UpdatedAt
       FROM lab_sessions
       WHERE (
         UserId = ?
         OR UserId = (SELECT UserId FROM Users WHERE Email = ? LIMIT 1)
         OR UserId = (SELECT UserId FROM Users WHERE ExternalStudentId = ? LIMIT 1)
         OR (? IS NOT NULL AND UserId = (SELECT UserId FROM Users WHERE LOWER(Email) = LOWER(?) LIMIT 1))
       )
         AND (TenantId = ? OR TenantId IS NULL OR TenantId = 'DEFAULT' OR TenantId = 'DIRECT' OR TenantId = 'PLATFORM')
         AND Status IN ('STARTING', 'RUNNING', 'EXPIRING_SOON')
       ORDER BY CreatedAt DESC LIMIT 1`,
      [uStr, uStr, uStr, cleanEmail, cleanEmail, tenantId || 'DEFAULT']
    );
    return rows[0] || null;
  }

  async getSessionById(sessionId, db = pool) {
    if (!sessionId) return null;
    const [rows] = await db.query(
      `SELECT SessionId, TenantId, UserId, LabId, AllocatedCredits, AllocatedDurationMinutes,
              FinalCreditsConsumed, StartedAt, ExpiresAt, EndedAt, Status, TenMinuteWarningSent,
              TaskArn, ContainerId, RuntimeUrl, Subtype, CreatedAt, UpdatedAt
       FROM lab_sessions
       WHERE SessionId = ?`,
      [sessionId]
    );
    return rows[0] || null;
  }

  async createSession({
    sessionId,
    tenantId,
    userId,
    labId,
    allocatedCredits,
    allocatedDurationMinutes,
    startedAt,
    expiresAt,
    tokenExpiryAt = null,
    subtype = null,
    status = 'STARTING'
  }, db = pool) {
    await db.query(
      `INSERT INTO lab_sessions
       (SessionId, TenantId, UserId, LabId, AllocatedCredits, AllocatedDurationMinutes, StartedAt, ExpiresAt, TokenExpiryAt, Subtype, Status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [sessionId, tenantId, userId, labId, allocatedCredits, allocatedDurationMinutes, startedAt, expiresAt, tokenExpiryAt || expiresAt, subtype, status]
    );
    return await this.getSessionById(sessionId, db);
  }

  async updateSession(sessionId, updates, db = pool) {
    const fields = [];
    const params = [];
    for (const [key, value] of Object.entries(updates)) {
      fields.push(`${key} = ?`);
      params.push(value);
    }
    if (fields.length === 0) return await this.getSessionById(sessionId, db);
    fields.push("UpdatedAt = CURRENT_TIMESTAMP");
    params.push(sessionId);

    try {
      await db.query(
        `UPDATE lab_sessions SET ${fields.join(", ")} WHERE SessionId = ?`,
        params
      );
    } catch (err) {
      // Fallback: If DB enum does not yet have STOPPED, fallback to COMPLETED
      if (updates.Status === 'STOPPED') {
        try {
          const fallbackUpdates = { ...updates, Status: 'COMPLETED' };
          const fbFields = [];
          const fbParams = [];
          for (const [key, value] of Object.entries(fallbackUpdates)) {
            fbFields.push(`${key} = ?`);
            fbParams.push(value);
          }
          fbFields.push("UpdatedAt = CURRENT_TIMESTAMP");
          fbParams.push(sessionId);
          await db.query(
            `UPDATE lab_sessions SET ${fbFields.join(", ")} WHERE SessionId = ?`,
            fbParams
          );
        } catch (_) {
          throw err;
        }
      } else {
        throw err;
      }
    }
    return await this.getSessionById(sessionId, db);
  }

  /**
   * Record why the session ended. First writer wins (a later, less specific stop such as the
   * ECS-task check never overwrites "tokens exhausted"). Best effort: a database without the
   * EndReason column yet must never break a stop, so errors are swallowed and false is returned.
   */
  async setEndReason(sessionId, reason, db = pool) {
    if (!sessionId || !reason) return false;
    try {
      const [res] = await db.query(
        `UPDATE lab_sessions SET EndReason = ? WHERE SessionId = ? AND (EndReason IS NULL OR EndReason = '')`,
        [String(reason).slice(0, 32), sessionId]
      );
      return Boolean(res?.affectedRows);
    } catch (err) {
      console.warn(`[LabSessionRepository] Could not record end reason for ${sessionId}: ${err.message}`);
      return false;
    }
  }

  /** Stored end reason, or null (also when the EndReason column does not exist yet). */
  async getEndReason(sessionId, db = pool) {
    if (!sessionId) return null;
    try {
      const [rows] = await db.query(`SELECT EndReason FROM lab_sessions WHERE SessionId = ?`, [sessionId]);
      return rows?.[0]?.EndReason || null;
    } catch (_) {
      return null;
    }
  }

  /**
   * Record the lab access type (FREE / PAID) the session was started with. Best effort, like
   * setEndReason: a database without the AccessType column yet must never break a start.
   */
  async setAccessType(sessionId, accessType, db = pool) {
    if (!sessionId) return false;
    try {
      const [res] = await db.query(
        `UPDATE lab_sessions SET AccessType = ? WHERE SessionId = ?`,
        [accessType === "FREE" ? "FREE" : "PAID", sessionId]
      );
      return Boolean(res?.affectedRows);
    } catch (err) {
      console.warn(`[LabSessionRepository] Could not record access type for ${sessionId}: ${err.message}`);
      return false;
    }
  }

  /** "FREE" | "PAID" as stored for the session, or null (not recorded / column missing). */
  async getAccessType(sessionId, db = pool) {
    if (!sessionId) return null;
    try {
      const [rows] = await db.query(`SELECT AccessType FROM lab_sessions WHERE SessionId = ?`, [sessionId]);
      const value = String(rows?.[0]?.AccessType || "").toUpperCase();
      return value === "FREE" || value === "PAID" ? value : null;
    } catch (_) {
      return null;
    }
  }

  async extendSession({ sessionId, additionalCredits, additionalMinutes, newExpiresAt }, db = pool) {
    await db.query(
      `UPDATE lab_sessions
       SET AllocatedCredits = AllocatedCredits + ?,
           AllocatedDurationMinutes = AllocatedDurationMinutes + ?,
           ExpiresAt = ?,
           TenMinuteWarningSent = 0,
           Status = IF(Status = 'STARTING', 'STARTING', 'RUNNING'),
           UpdatedAt = CURRENT_TIMESTAMP
       WHERE SessionId = ?`,
      [additionalCredits, additionalMinutes, newExpiresAt, sessionId]
    );
    return await this.getSessionById(sessionId, db);
  }

  async getExpiredSessions(db = pool) {
    const [rows] = await db.query(
      `SELECT SessionId, TenantId, UserId, LabId, AllocatedCredits, AllocatedDurationMinutes,
              StartedAt, ExpiresAt, TaskArn, Status
       FROM lab_sessions
       WHERE Status IN ('RUNNING', 'EXPIRING_SOON')
         AND ExpiresAt <= NOW()`
    );
    return rows;
  }
}

export const labSessionRepository = new LabSessionRepository();
export default labSessionRepository;
