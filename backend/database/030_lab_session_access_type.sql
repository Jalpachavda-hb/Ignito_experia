-- =============================================================================
-- 030  lab_sessions.AccessType - FREE / PAID snapshot taken when a session starts
-- =============================================================================
-- Purpose:  A lab the Owner marks FREE (owner DB labs.AccessType, owner migration
--           008) is started without tokens. The session row records that, so the
--           billing worker never deducts tokens for it, even when the student
--           also holds a token wallet for the same lab, and even if the Owner
--           switches the lab back to PAID while the session is running.
-- Change:   one nullable column; nothing else is altered. Existing rows stay NULL
--           and are billed exactly as before (NULL / PAID = existing behaviour).
-- Startup:  backend/lib/mysql.js adds the same column automatically when missing,
--           like the other lab_sessions columns. This file is for DBAs who apply
--           schema changes by hand.
-- Code:     writes are best effort; while the column is missing the billing code
--           falls back to the lab's current AccessType from the owner catalog.
-- Engine:   MySQL 8.4 (live) / MariaDB 10.4 (local). Instant/in-place ADD COLUMN.
-- =============================================================================

ALTER TABLE `lab_sessions`
  ADD COLUMN `AccessType` VARCHAR(8) NULL;

-- Rollback:
-- ALTER TABLE `lab_sessions` DROP COLUMN `AccessType`;
