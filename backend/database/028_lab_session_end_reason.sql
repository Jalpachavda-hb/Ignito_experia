-- =============================================================================
-- 028  lab_sessions.EndReason - why a lab session ended
-- =============================================================================
-- Purpose:  The lab page must tell a student that their lab stopped because their
--           tokens ran out (and not, for example, because they clicked Stop or the
--           lab was idle). Values: TOKENS_EXHAUSTED, USER_STOPPED, IDLE_TIMEOUT,
--           CONTAINER_STOPPED, FAILED (backend/lib/sessionEndReason.js).
-- Change:   one nullable column; nothing else is altered. Existing rows stay NULL
--           (the API then derives the reason from Status where it is certain).
-- Startup:  backend/lib/mysql.js adds the same column automatically when missing,
--           like the other lab_sessions columns. This file is for DBAs who apply
--           schema changes by hand.
-- Code:     every write is best effort, so the application keeps working (without
--           reasons) until the column exists.
-- Engine:   MySQL 8.4 (live) / MariaDB 10.4 (local). Instant/in-place ADD COLUMN.
-- =============================================================================

ALTER TABLE `lab_sessions`
  ADD COLUMN `EndReason` VARCHAR(32) NULL;

-- Rollback:
-- ALTER TABLE `lab_sessions` DROP COLUMN `EndReason`;
