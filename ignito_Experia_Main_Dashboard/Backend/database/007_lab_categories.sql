-- 007: Lab Categories Management (owner database, e.g. ignito_experia_owner).
--
-- Creates the `lab_categories` table and adds a nullable `CategoryId` foreign key
-- column to `labs` for a clean one-category-per-lab relationship.
-- Existing labs remain intact with `CategoryId = NULL` (Uncategorized until assigned).
-- Idempotent. config/db.js also verifies these structures at startup.

CREATE TABLE IF NOT EXISTS `lab_categories` (
    `CategoryId`   BIGINT       AUTO_INCREMENT PRIMARY KEY,
    `CategoryName` VARCHAR(150) NOT NULL UNIQUE,
    `Description`  TEXT         NULL,
    `Image`        VARCHAR(500) NULL,
    `DisplayOrder` INT          NOT NULL DEFAULT 0,
    `IsActive`     TINYINT(1)   NOT NULL DEFAULT 1,
    `CreatedBy`    BIGINT       NULL,
    `UpdatedBy`    BIGINT       NULL,
    `CreatedAt`    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `UpdatedAt`    DATETIME     NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
    INDEX `IDX_lab_categories_IsActive` (`IsActive`),
    INDEX `IDX_lab_categories_DisplayOrder` (`DisplayOrder`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
