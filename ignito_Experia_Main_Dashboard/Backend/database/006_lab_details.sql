-- 006: Owner-managed lab details (owner database, e.g. ignito_experia_owner).
--
-- The short lab description stays in the existing labs.Description column (already shown on lab
-- cards). This adds the long Markdown content and supporting-file metadata. File bytes are kept in
-- S3 (LAB_DOCS_S3_BUCKET) or the private local folder (LAB_DOCS_LOCAL_DIR), never in the DB.
-- Pricing (labs.BaseTokenPrice) is not touched.
--
-- Idempotent. config/db.js runs the same statements at startup (CREATE TABLE IF NOT EXISTS).

CREATE TABLE IF NOT EXISTS `lab_details` (
    `LabId`          BIGINT       NOT NULL PRIMARY KEY,
    `DetailsContent` MEDIUMTEXT   NULL,
    `ContentFormat`  VARCHAR(20)  NOT NULL DEFAULT 'markdown',
    `UpdatedBy`      BIGINT       NULL,
    `CreatedDate`    DATETIME     DEFAULT CURRENT_TIMESTAMP,
    `UpdatedDate`    DATETIME     NULL,
    CONSTRAINT `FK_lab_details_LabId` FOREIGN KEY (`LabId`) REFERENCES `labs` (`LabId`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `lab_detail_files` (
    `FileId`        CHAR(36)      NOT NULL PRIMARY KEY,
    `LabId`         BIGINT        NOT NULL,
    `OriginalName`  VARCHAR(255)  NOT NULL,
    `MimeType`      VARCHAR(150)  NOT NULL,
    `SizeBytes`     BIGINT        NOT NULL,
    `StorageDriver` VARCHAR(10)   NOT NULL,
    `StorageKey`    VARCHAR(500)  NOT NULL,
    `Sha256`        CHAR(64)      NULL,
    `UploadedBy`    BIGINT        NULL,
    `CreatedDate`   DATETIME      DEFAULT CURRENT_TIMESTAMP,
    `UpdatedDate`   DATETIME      NULL,
    INDEX `IDX_lab_detail_files_LabId` (`LabId`),
    CONSTRAINT `FK_lab_detail_files_LabId` FOREIGN KEY (`LabId`) REFERENCES `labs` (`LabId`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
