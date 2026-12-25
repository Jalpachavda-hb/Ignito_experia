-- Ignito Experia — Advanced 3D Physics Virtual Laboratory (MySQL / MariaDB)
-- Strictly simulation-only schema: NO quizzes, MCQs, marks, scores, or assessments.
-- Additive only: never alters unrelated platform tables.

CREATE TABLE IF NOT EXISTS `physics_categories` (
  `Id` VARCHAR(64) NOT NULL,
  `Name` VARCHAR(120) NOT NULL,
  `Slug` VARCHAR(120) NOT NULL,
  `Description` TEXT NULL,
  `IconKey` VARCHAR(64) NULL,
  `AccentColor` VARCHAR(24) NULL DEFAULT '#0B63CE',
  `WorkstationKey` VARCHAR(64) NULL,
  `DisplayOrder` INT NOT NULL DEFAULT 0,
  `IsActive` TINYINT(1) NOT NULL DEFAULT 1,
  `SeedHash` VARCHAR(40) NULL,
  `UpdatedBy` VARCHAR(64) NULL,
  `CreatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `UpdatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`Id`),
  UNIQUE KEY `UQ_physics_categories_slug` (`Slug`),
  INDEX `IDX_physics_categories_order` (`IsActive`, `DisplayOrder`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `physics_experiments` (
  `Id` VARCHAR(96) NOT NULL,
  `CategoryId` VARCHAR(64) NOT NULL,
  `Number` INT NOT NULL,
  `Slug` VARCHAR(120) NOT NULL,
  `Title` VARCHAR(200) NOT NULL,
  `Summary` VARCHAR(500) NULL,
  `Difficulty` ENUM('Foundation', 'Intermediate', 'Advanced') NOT NULL DEFAULT 'Intermediate',
  `EngineKey` VARCHAR(96) NOT NULL,
  `SolverKey` VARCHAR(96) NOT NULL,
  `SceneKey` VARCHAR(96) NOT NULL,
  `ModelType` ENUM('EXACT_ANALYTICAL', 'NUMERICAL_INTEGRATION', 'CONCEPTUAL_MODEL') NOT NULL DEFAULT 'EXACT_ANALYTICAL',
  `DurationMinutes` INT NOT NULL DEFAULT 30,
  `Status` ENUM('DRAFT', 'PUBLISHED', 'UNPUBLISHED', 'ARCHIVED') NOT NULL DEFAULT 'PUBLISHED',
  `Version` INT NOT NULL DEFAULT 1,
  `IsFeatured` TINYINT(1) NOT NULL DEFAULT 0,
  `MetadataJson` JSON NULL,
  `SeedHash` VARCHAR(40) NULL,
  `UpdatedBy` VARCHAR(64) NULL,
  `CreatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `UpdatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`Id`),
  UNIQUE KEY `UQ_physics_experiments_slug` (`Slug`),
  INDEX `IDX_physics_experiments_cat` (`CategoryId`, `Status`, `Number`),
  INDEX `IDX_physics_experiments_engine` (`EngineKey`, `SolverKey`),
  CONSTRAINT `FK_physics_exp_category` FOREIGN KEY (`CategoryId`) REFERENCES `physics_categories` (`Id`) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `physics_equipment` (
  `Id` VARCHAR(80) NOT NULL,
  `CategoryId` VARCHAR(64) NOT NULL,
  `Name` VARCHAR(160) NOT NULL,
  `EquipmentGroup` VARCHAR(80) NOT NULL,
  `Description` TEXT NULL,
  `PhysicalPropertiesJson` JSON NULL,
  `SupportedInteractionsJson` JSON NULL,
  `SupportedExperimentTypesJson` JSON NULL,
  `DefaultParamsJson` JSON NULL,
  `ConnectionPortsJson` JSON NULL,
  `MeasurementCapabilityJson` JSON NULL,
  `IsReusable` TINYINT(1) NOT NULL DEFAULT 1,
  `IsActive` TINYINT(1) NOT NULL DEFAULT 1,
  `SeedHash` VARCHAR(40) NULL,
  `UpdatedBy` VARCHAR(64) NULL,
  `CreatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `UpdatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`Id`),
  INDEX `IDX_physics_equipment_cat` (`CategoryId`, `IsActive`),
  CONSTRAINT `FK_physics_eq_category` FOREIGN KEY (`CategoryId`) REFERENCES `physics_categories` (`Id`) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `physics_equipment_models` (
  `Id` VARCHAR(80) NOT NULL,
  `EquipmentId` VARCHAR(80) NOT NULL,
  `ModelKey` VARCHAR(96) NOT NULL,
  `ProceduralSpecJson` JSON NOT NULL,
  `BoundingBoxJson` JSON NULL,
  `MaterialPreset` VARCHAR(64) NOT NULL DEFAULT 'standard-lab',
  `SnapPointsJson` JSON NULL,
  `CreatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `UpdatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`Id`),
  UNIQUE KEY `UQ_physics_eq_model` (`EquipmentId`),
  CONSTRAINT `FK_physics_model_eq` FOREIGN KEY (`EquipmentId`) REFERENCES `physics_equipment` (`Id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `physics_instruments` (
  `Id` VARCHAR(80) NOT NULL,
  `Name` VARCHAR(160) NOT NULL,
  `InstrumentType` VARCHAR(64) NOT NULL,
  `Description` TEXT NULL,
  `Unit` VARCHAR(32) NOT NULL,
  `SecondaryUnitsJson` JSON NULL,
  `MinRange` DOUBLE NOT NULL DEFAULT 0,
  `MaxRange` DOUBLE NOT NULL DEFAULT 100,
  `Resolution` DOUBLE NOT NULL DEFAULT 0.01,
  `Uncertainty` DOUBLE NOT NULL DEFAULT 0.01,
  `PrecisionDigits` INT NOT NULL DEFAULT 2,
  `CalibrationOffset` DOUBLE NOT NULL DEFAULT 0,
  `SupportedCategoriesJson` JSON NULL,
  `ModelKey` VARCHAR(96) NULL,
  `IsActive` TINYINT(1) NOT NULL DEFAULT 1,
  `SeedHash` VARCHAR(40) NULL,
  `UpdatedBy` VARCHAR(64) NULL,
  `CreatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `UpdatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`Id`),
  INDEX `IDX_physics_instruments_type` (`InstrumentType`, `IsActive`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `physics_experiment_equipment` (
  `Id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `ExperimentId` VARCHAR(96) NOT NULL,
  `EquipmentId` VARCHAR(80) NOT NULL,
  `Role` VARCHAR(64) NOT NULL DEFAULT 'REQUIRED',
  `Quantity` INT NOT NULL DEFAULT 1,
  `DefaultPositionJson` JSON NULL,
  `DefaultRotationJson` JSON NULL,
  `IsSnappable` TINYINT(1) NOT NULL DEFAULT 1,
  PRIMARY KEY (`Id`),
  UNIQUE KEY `UQ_physics_exp_eq` (`ExperimentId`, `EquipmentId`),
  INDEX `IDX_physics_exp_eq_eq` (`EquipmentId`),
  CONSTRAINT `FK_physics_ee_exp` FOREIGN KEY (`ExperimentId`) REFERENCES `physics_experiments` (`Id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `FK_physics_ee_eq` FOREIGN KEY (`EquipmentId`) REFERENCES `physics_equipment` (`Id`) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `physics_experiment_steps` (
  `Id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `ExperimentId` VARCHAR(96) NOT NULL,
  `StepNumber` INT NOT NULL,
  `Title` VARCHAR(160) NULL,
  `Instruction` TEXT NOT NULL,
  `MeasurementHint` VARCHAR(300) NULL,
  PRIMARY KEY (`Id`),
  UNIQUE KEY `UQ_physics_exp_step` (`ExperimentId`, `StepNumber`),
  CONSTRAINT `FK_physics_step_exp` FOREIGN KEY (`ExperimentId`) REFERENCES `physics_experiments` (`Id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `physics_experiment_theory` (
  `ExperimentId` VARCHAR(96) NOT NULL,
  `Introduction` TEXT NOT NULL,
  `Objective` TEXT NOT NULL,
  `TheoryText` MEDIUMTEXT NOT NULL,
  `PhysicalLawsJson` JSON NULL,
  `SetupDescription` TEXT NULL,
  `MeasurementInstructions` TEXT NULL,
  `ModelCaveats` TEXT NULL,
  `CreatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `UpdatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`ExperimentId`),
  CONSTRAINT `FK_physics_theory_exp` FOREIGN KEY (`ExperimentId`) REFERENCES `physics_experiments` (`Id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `physics_simulation_configs` (
  `ExperimentId` VARCHAR(96) NOT NULL,
  `TimeStepSeconds` DOUBLE NOT NULL DEFAULT 0.0166667,
  `MaxDurationSeconds` DOUBLE NOT NULL DEFAULT 60,
  `DefaultSpeed` DOUBLE NOT NULL DEFAULT 1,
  `InitialConditionsJson` JSON NOT NULL,
  `BoundaryConditionsJson` JSON NULL,
  `VisualizationFlagsJson` JSON NULL,
  `InstrumentsJson` JSON NULL,
  `CreatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `UpdatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`ExperimentId`),
  CONSTRAINT `FK_physics_simcfg_exp` FOREIGN KEY (`ExperimentId`) REFERENCES `physics_experiments` (`Id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `physics_simulation_parameters` (
  `Id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `ExperimentId` VARCHAR(96) NOT NULL,
  -- Case-sensitive: an experiment may use both `t` (thickness) and `T` (temperature).
  `ParamKey` VARCHAR(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
  `Label` VARCHAR(120) NOT NULL,
  `Unit` VARCHAR(32) NOT NULL DEFAULT '',
  `InputType` ENUM('slider', 'number', 'select', 'toggle') NOT NULL DEFAULT 'slider',
  `DefaultValue` DOUBLE NOT NULL DEFAULT 0,
  `MinValue` DOUBLE NULL,
  `MaxValue` DOUBLE NULL,
  `StepValue` DOUBLE NULL,
  `OptionsJson` JSON NULL,
  `Description` VARCHAR(300) NULL,
  `DisplayOrder` INT NOT NULL DEFAULT 0,
  PRIMARY KEY (`Id`),
  UNIQUE KEY `UQ_physics_exp_param` (`ExperimentId`, `ParamKey`),
  CONSTRAINT `FK_physics_param_exp` FOREIGN KEY (`ExperimentId`) REFERENCES `physics_experiments` (`Id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `physics_physical_constants` (
  `Symbol` VARCHAR(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
  `Name` VARCHAR(120) NOT NULL,
  `Value` DOUBLE NOT NULL,
  `Unit` VARCHAR(64) NOT NULL,
  `Uncertainty` DOUBLE NOT NULL DEFAULT 0,
  `Source` VARCHAR(120) NULL DEFAULT 'CODATA 2022',
  `Category` VARCHAR(64) NOT NULL DEFAULT 'Universal',
  `SeedHash` VARCHAR(40) NULL,
  `UpdatedBy` VARCHAR(64) NULL,
  `CreatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `UpdatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`Symbol`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `physics_equations` (
  `Id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `ExperimentId` VARCHAR(96) NOT NULL,
  `Label` VARCHAR(120) NOT NULL,
  `Formula` VARCHAR(255) NOT NULL,
  `Description` VARCHAR(300) NULL,
  `DisplayOrder` INT NOT NULL DEFAULT 0,
  PRIMARY KEY (`Id`),
  INDEX `IDX_physics_eq_exp` (`ExperimentId`, `DisplayOrder`),
  CONSTRAINT `FK_physics_eqn_exp` FOREIGN KEY (`ExperimentId`) REFERENCES `physics_experiments` (`Id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `physics_measurement_types` (
  `Id` VARCHAR(64) NOT NULL,
  `Name` VARCHAR(120) NOT NULL,
  `Symbol` VARCHAR(24) NOT NULL,
  `Unit` VARCHAR(32) NOT NULL,
  `CategoryId` VARCHAR(64) NULL,
  `PrecisionDigits` INT NOT NULL DEFAULT 3,
  `Description` VARCHAR(255) NULL,
  PRIMARY KEY (`Id`),
  INDEX `IDX_physics_mtype_cat` (`CategoryId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `physics_graph_configs` (
  `Id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `ExperimentId` VARCHAR(96) NOT NULL,
  `GraphKey` VARCHAR(64) NOT NULL,
  `Title` VARCHAR(160) NOT NULL,
  `XKey` VARCHAR(64) NOT NULL,
  `XLabel` VARCHAR(80) NOT NULL,
  `XUnit` VARCHAR(24) NOT NULL DEFAULT '',
  `YKey` VARCHAR(64) NOT NULL,
  `YLabel` VARCHAR(80) NOT NULL,
  `YUnit` VARCHAR(24) NOT NULL DEFAULT '',
  `SeriesColor` VARCHAR(24) NOT NULL DEFAULT '#0B63CE',
  `GraphType` ENUM('line', 'scatter', 'area', 'bar') NOT NULL DEFAULT 'line',
  `DisplayOrder` INT NOT NULL DEFAULT 0,
  PRIMARY KEY (`Id`),
  UNIQUE KEY `UQ_physics_exp_graph` (`ExperimentId`, `GraphKey`),
  CONSTRAINT `FK_physics_graph_exp` FOREIGN KEY (`ExperimentId`) REFERENCES `physics_experiments` (`Id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `physics_equipment_connections` (
  `Id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `ExperimentId` VARCHAR(96) NOT NULL,
  `FromEquipmentId` VARCHAR(80) NOT NULL,
  `FromPort` VARCHAR(48) NOT NULL,
  `ToEquipmentId` VARCHAR(80) NOT NULL,
  `ToPort` VARCHAR(48) NOT NULL,
  `ConnectionType` ENUM('SERIES', 'PARALLEL', 'MECHANICAL_MOUNT', 'OPTICAL_AXIS', 'SIGNAL', 'THERMAL', 'MAGNETIC_COUPLE') NOT NULL DEFAULT 'MECHANICAL_MOUNT',
  `IsRequired` TINYINT(1) NOT NULL DEFAULT 1,
  `Label` VARCHAR(120) NULL,
  PRIMARY KEY (`Id`),
  INDEX `IDX_physics_conn_exp` (`ExperimentId`),
  CONSTRAINT `FK_physics_conn_exp` FOREIGN KEY (`ExperimentId`) REFERENCES `physics_experiments` (`Id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `physics_simulation_sessions` (
  `Id` VARCHAR(64) NOT NULL,
  `TenantId` VARCHAR(64) NOT NULL,
  `UserId` INT NOT NULL,
  `ExperimentId` VARCHAR(96) NOT NULL,
  `Status` ENUM('ACTIVE', 'PAUSED', 'STOPPED', 'RESET') NOT NULL DEFAULT 'ACTIVE',
  `ParametersJson` JSON NOT NULL,
  `ApparatusLayoutJson` JSON NULL,
  `ConnectionsJson` JSON NULL,
  `SimulationTime` DOUBLE NOT NULL DEFAULT 0,
  `Speed` DOUBLE NOT NULL DEFAULT 1,
  `LastActionAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `CreatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `UpdatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`Id`),
  INDEX `IDX_physics_sess_user` (`TenantId`, `UserId`, `UpdatedAt`),
  INDEX `IDX_physics_sess_exp` (`ExperimentId`),
  CONSTRAINT `FK_physics_sess_exp` FOREIGN KEY (`ExperimentId`) REFERENCES `physics_experiments` (`Id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `physics_simulation_snapshots` (
  `Id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `SessionId` VARCHAR(64) NOT NULL,
  `TenantId` VARCHAR(64) NOT NULL,
  `SimulationTime` DOUBLE NOT NULL DEFAULT 0,
  `ParametersJson` JSON NOT NULL,
  `StateSummaryJson` JSON NOT NULL,
  `CreatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`Id`),
  INDEX `IDX_physics_snap_sess` (`SessionId`, `CreatedAt`),
  CONSTRAINT `FK_physics_snap_sess` FOREIGN KEY (`SessionId`) REFERENCES `physics_simulation_sessions` (`Id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `physics_simulation_observations` (
  `Id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `SessionId` VARCHAR(64) NOT NULL,
  `TenantId` VARCHAR(64) NOT NULL,
  `UserId` INT NOT NULL,
  `ExperimentId` VARCHAR(96) NOT NULL,
  `MeasurementKey` VARCHAR(64) NOT NULL,
  `Label` VARCHAR(120) NULL,
  `NumericValue` DOUBLE NULL,
  `FormattedValue` VARCHAR(80) NOT NULL,
  `Unit` VARCHAR(32) NOT NULL DEFAULT '',
  `Uncertainty` DOUBLE NULL,
  `SimulationTime` DOUBLE NOT NULL DEFAULT 0,
  `Note` VARCHAR(1000) NULL,
  `CreatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`Id`),
  INDEX `IDX_physics_obs_sess` (`SessionId`, `CreatedAt`),
  INDEX `IDX_physics_obs_user` (`TenantId`, `UserId`),
  CONSTRAINT `FK_physics_obs_sess` FOREIGN KEY (`SessionId`) REFERENCES `physics_simulation_sessions` (`Id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `physics_saved_simulations` (
  `Id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `TenantId` VARCHAR(64) NOT NULL,
  `UserId` INT NOT NULL,
  `ExperimentId` VARCHAR(96) NOT NULL,
  `Name` VARCHAR(160) NOT NULL,
  `Notes` VARCHAR(1000) NULL,
  `ParametersJson` JSON NOT NULL,
  `ApparatusLayoutJson` JSON NULL,
  `ConnectionsJson` JSON NULL,
  `InstrumentsJson` JSON NULL,
  `CameraStateJson` JSON NULL,
  `CreatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `UpdatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`Id`),
  INDEX `IDX_physics_saved_user` (`TenantId`, `UserId`, `UpdatedAt`),
  INDEX `IDX_physics_saved_exp` (`ExperimentId`),
  CONSTRAINT `FK_physics_saved_exp` FOREIGN KEY (`ExperimentId`) REFERENCES `physics_experiments` (`Id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `physics_scientific_references` (
  `Id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `ExperimentId` VARCHAR(96) NULL,
  `CategoryId` VARCHAR(64) NULL,
  `Title` VARCHAR(240) NOT NULL,
  `Authors` VARCHAR(240) NULL,
  `Publication` VARCHAR(240) NULL,
  `Year` INT NULL,
  `Url` VARCHAR(500) NULL,
  `SeedHash` VARCHAR(40) NULL,
  `CreatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`Id`),
  INDEX `IDX_physics_ref_exp` (`ExperimentId`),
  INDEX `IDX_physics_ref_cat` (`CategoryId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
