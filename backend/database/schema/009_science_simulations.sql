-- Ignito Experia: 3D Science Lab (Chemistry + Physics browser simulations).
-- Owner overrides per simulation (availability and description). Simulation code and definitions ship with the
-- frontend (backend/science/*.js); this table stores only what an owner changes. Additive only.

CREATE TABLE IF NOT EXISTS `science_simulation_settings` (
  `SimId` VARCHAR(64) NOT NULL,
  `Subject` VARCHAR(16) NOT NULL,
  `IsActive` TINYINT(1) NOT NULL DEFAULT 1,
  `Description` TEXT NULL,
  `UpdatedBy` VARCHAR(80) NULL,
  `UpdatedAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`SimId`),
  KEY `idx_science_sim_subject` (`Subject`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
