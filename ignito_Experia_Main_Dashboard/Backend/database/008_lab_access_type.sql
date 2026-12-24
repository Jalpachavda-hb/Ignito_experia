-- =============================================================================
-- 008  labs.AccessType - Free / Paid lab access (owner database, e.g. ignito_experia_owner)
-- =============================================================================
-- Purpose:  The Owner decides per lab whether students need tokens (PAID, the
--           existing behaviour) or may start it without any tokens (FREE).
-- Change:   one column with a default; nothing else is altered and no row is
--           deleted. Every existing lab becomes PAID, which is exactly how it
--           behaves today.
-- Startup:  config/db.js (ensureLabAccessTypeColumn) adds the same column when it
--           is missing. This file is for DBAs who apply schema changes by hand.
-- Readers:  the student backend reads ignito_experia_owner.labs.AccessType
--           directly; while the column does not exist it treats every lab as PAID.
-- Engine:   MySQL 8.4 (live) / MariaDB 10.4 (local). In-place ADD COLUMN.
-- =============================================================================

ALTER TABLE `labs`
  ADD COLUMN `AccessType` ENUM('PAID', 'FREE') NOT NULL DEFAULT 'PAID' AFTER `BaseTokenPrice`;

-- Rollback (every lab returns to token-based access):
-- ALTER TABLE `labs` DROP COLUMN `AccessType`;
