-- Chemistry Virtual Laboratory (additive: creates new tables only, never alters existing ones).
-- Run automatically by lib/chemistrySchema.js at first use; safe to run by hand any number of times.
-- JSON columns hold the full definition. The child tables of experiments and reactions are
-- projections of it, rebuilt in the same transaction whenever a definition is published.
-- UserId has no foreign key: academic records must survive changes to the Users table.

CREATE TABLE IF NOT EXISTS `chemistry_categories` (
  `Id` VARCHAR(40) NOT NULL PRIMARY KEY,
  `Name` VARCHAR(120) NOT NULL,
  `Description` VARCHAR(500) NULL,
  `DisplayOrder` INT NOT NULL DEFAULT 0,
  `IsActive` TINYINT(1) NOT NULL DEFAULT 1,
  `SeedHash` CHAR(40) NULL,
  `UpdatedBy` VARCHAR(64) NULL,
  `CreatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `UpdatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `chemistry_elements` (
  `Id` INT NOT NULL PRIMARY KEY COMMENT 'Atomic number',
  `Symbol` VARCHAR(3) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
  `Name` VARCHAR(40) NOT NULL,
  `Category` VARCHAR(40) NOT NULL,
  `GroupNumber` TINYINT NULL,
  `Period` TINYINT NOT NULL,
  `AtomicMass` DECIMAL(10,5) NOT NULL,
  `Data` JSON NOT NULL,
  `SeedHash` CHAR(40) NULL,
  `UpdatedBy` VARCHAR(64) NULL,
  `CreatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `UpdatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY `UQ_ChemElements_Symbol` (`Symbol`),
  INDEX `IDX_ChemElements_Place` (`Period`, `GroupNumber`),
  INDEX `IDX_ChemElements_Category` (`Category`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `chemistry_chemicals` (
  `Id` VARCHAR(40) NOT NULL PRIMARY KEY,
  `Name` VARCHAR(160) NOT NULL,
  `Formula` VARCHAR(120) NOT NULL,
  `CasNumber` VARCHAR(20) NULL,
  `Category` VARCHAR(40) NOT NULL,
  `MolarMass` DECIMAL(10,4) NULL,
  `Status` ENUM('DRAFT','PUBLISHED','RETIRED') NOT NULL DEFAULT 'DRAFT',
  `Data` JSON NULL COMMENT 'Published record used by the engine',
  `DraftData` JSON NULL,
  `ReviewState` ENUM('NONE','DRAFT','VALIDATED','APPROVED') NOT NULL DEFAULT 'NONE',
  `ValidationReport` JSON NULL,
  `Version` INT NOT NULL DEFAULT 1,
  `SeedHash` CHAR(40) NULL,
  `UpdatedBy` VARCHAR(64) NULL,
  `ApprovedBy` VARCHAR(64) NULL,
  `ApprovedAt` DATETIME NULL,
  `CreatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `UpdatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `IDX_ChemChemicals_Status` (`Status`, `Category`),
  INDEX `IDX_ChemChemicals_Name` (`Name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `chemistry_compounds` (
  `Id` VARCHAR(40) NOT NULL PRIMARY KEY,
  `Name` VARCHAR(120) NOT NULL,
  `Formula` VARCHAR(60) NOT NULL,
  `Geometry` VARCHAR(120) NOT NULL,
  `Data` JSON NOT NULL COMMENT 'Molecular model: atoms, bonds and facts',
  `SeedHash` CHAR(40) NULL,
  `UpdatedBy` VARCHAR(64) NULL,
  `CreatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `UpdatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `chemistry_equipment` (
  `Id` VARCHAR(40) NOT NULL PRIMARY KEY,
  `Name` VARCHAR(120) NOT NULL,
  `GroupName` VARCHAR(40) NOT NULL,
  `CapacityMl` DECIMAL(10,2) NULL,
  `Description` VARCHAR(500) NULL,
  `UseType` VARCHAR(40) NOT NULL,
  `IsActive` TINYINT(1) NOT NULL DEFAULT 1,
  `SeedHash` CHAR(40) NULL,
  `UpdatedBy` VARCHAR(64) NULL,
  `CreatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `UpdatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `chemistry_reactions` (
  `Id` VARCHAR(60) NOT NULL PRIMARY KEY,
  `Name` VARCHAR(200) NOT NULL,
  `Type` VARCHAR(40) NOT NULL,
  `Equation` VARCHAR(500) NOT NULL,
  `NetEquation` VARCHAR(500) NULL,
  `Accuracy` ENUM('calculated','approximate','qualitative') NOT NULL DEFAULT 'approximate',
  `Status` ENUM('DRAFT','PUBLISHED','RETIRED') NOT NULL DEFAULT 'DRAFT',
  `Data` JSON NULL,
  `DraftData` JSON NULL,
  `ReviewState` ENUM('NONE','DRAFT','VALIDATED','APPROVED') NOT NULL DEFAULT 'NONE',
  `ValidationReport` JSON NULL,
  `Version` INT NOT NULL DEFAULT 1,
  `SeedHash` CHAR(40) NULL,
  `UpdatedBy` VARCHAR(64) NULL,
  `ApprovedBy` VARCHAR(64) NULL,
  `ApprovedAt` DATETIME NULL,
  `CreatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `UpdatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `IDX_ChemReactions_Status` (`Status`, `Type`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `chemistry_reaction_conditions` (
  `Id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `ReactionId` VARCHAR(60) NOT NULL,
  `Name` VARCHAR(40) NOT NULL,
  `Value` VARCHAR(200) NOT NULL,
  UNIQUE KEY `UQ_ChemReactionConditions` (`ReactionId`, `Name`),
  CONSTRAINT `FK_ChemReactionConditions_Reaction` FOREIGN KEY (`ReactionId`) REFERENCES `chemistry_reactions`(`Id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `chemistry_reaction_products` (
  `Id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `ReactionId` VARCHAR(60) NOT NULL,
  `Role` ENUM('REACTANT','PRODUCT') NOT NULL,
  `Species` VARCHAR(40) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
  `Coefficient` DECIMAL(10,4) NOT NULL,
  UNIQUE KEY `UQ_ChemReactionProducts` (`ReactionId`, `Role`, `Species`),
  CONSTRAINT `FK_ChemReactionProducts_Reaction` FOREIGN KEY (`ReactionId`) REFERENCES `chemistry_reactions`(`Id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `chemistry_experiments` (
  `Id` VARCHAR(60) NOT NULL PRIMARY KEY,
  `Number` INT NOT NULL,
  `CategoryId` VARCHAR(40) NOT NULL,
  `Title` VARCHAR(200) NOT NULL,
  `Objective` VARCHAR(1000) NOT NULL,
  `Level` VARCHAR(40) NOT NULL DEFAULT 'Undergraduate',
  `DurationMinutes` INT NOT NULL DEFAULT 30,
  `Status` ENUM('DRAFT','PUBLISHED','RETIRED') NOT NULL DEFAULT 'DRAFT',
  `Data` JSON NULL COMMENT 'Published definition',
  `DraftData` JSON NULL,
  `ReviewState` ENUM('NONE','DRAFT','VALIDATED','APPROVED') NOT NULL DEFAULT 'NONE',
  `ValidationReport` JSON NULL,
  `Version` INT NOT NULL DEFAULT 1,
  `SeedHash` CHAR(40) NULL,
  `UpdatedBy` VARCHAR(64) NULL,
  `ApprovedBy` VARCHAR(64) NULL,
  `ApprovedAt` DATETIME NULL,
  `CreatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `UpdatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `IDX_ChemExperiments_List` (`Status`, `CategoryId`, `Number`),
  CONSTRAINT `FK_ChemExperiments_Category` FOREIGN KEY (`CategoryId`) REFERENCES `chemistry_categories`(`Id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `chemistry_experiment_chemicals` (
  `ExperimentId` VARCHAR(60) NOT NULL,
  `ChemicalId` VARCHAR(40) NOT NULL,
  PRIMARY KEY (`ExperimentId`, `ChemicalId`),
  INDEX `IDX_ChemExperimentChemicals_Chemical` (`ChemicalId`),
  CONSTRAINT `FK_ChemExperimentChemicals_Experiment` FOREIGN KEY (`ExperimentId`) REFERENCES `chemistry_experiments`(`Id`) ON DELETE CASCADE,
  CONSTRAINT `FK_ChemExperimentChemicals_Chemical` FOREIGN KEY (`ChemicalId`) REFERENCES `chemistry_chemicals`(`Id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `chemistry_experiment_equipment` (
  `ExperimentId` VARCHAR(60) NOT NULL,
  `EquipmentId` VARCHAR(40) NOT NULL,
  PRIMARY KEY (`ExperimentId`, `EquipmentId`),
  INDEX `IDX_ChemExperimentEquipment_Equipment` (`EquipmentId`),
  CONSTRAINT `FK_ChemExperimentEquipment_Experiment` FOREIGN KEY (`ExperimentId`) REFERENCES `chemistry_experiments`(`Id`) ON DELETE CASCADE,
  CONSTRAINT `FK_ChemExperimentEquipment_Equipment` FOREIGN KEY (`EquipmentId`) REFERENCES `chemistry_equipment`(`Id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `chemistry_experiment_steps` (
  `ExperimentId` VARCHAR(60) NOT NULL,
  `StepNumber` INT NOT NULL,
  `Instruction` TEXT NOT NULL,
  PRIMARY KEY (`ExperimentId`, `StepNumber`),
  CONSTRAINT `FK_ChemExperimentSteps_Experiment` FOREIGN KEY (`ExperimentId`) REFERENCES `chemistry_experiments`(`Id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `chemistry_experiment_rules` (
  `ExperimentId` VARCHAR(60) NOT NULL,
  `RuleKey` VARCHAR(80) NOT NULL COMMENT 'step:N or calculation:id',
  `Rule` JSON NOT NULL,
  PRIMARY KEY (`ExperimentId`, `RuleKey`),
  CONSTRAINT `FK_ChemExperimentRules_Experiment` FOREIGN KEY (`ExperimentId`) REFERENCES `chemistry_experiments`(`Id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `chemistry_simulation_configs` (
  `ExperimentId` VARCHAR(60) NOT NULL PRIMARY KEY,
  `Setup` JSON NOT NULL,
  `InitialConditions` JSON NOT NULL,
  `UnknownSamples` JSON NOT NULL,
  CONSTRAINT `FK_ChemSimulationConfigs_Experiment` FOREIGN KEY (`ExperimentId`) REFERENCES `chemistry_experiments`(`Id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `chemistry_assessments` (
  `ExperimentId` VARCHAR(60) NOT NULL,
  `QuestionNumber` INT NOT NULL,
  `Question` VARCHAR(1000) NOT NULL,
  `Options` JSON NOT NULL,
  `AnswerIndex` TINYINT NOT NULL,
  `Explanation` VARCHAR(1000) NULL,
  PRIMARY KEY (`ExperimentId`, `QuestionNumber`),
  CONSTRAINT `FK_ChemAssessments_Experiment` FOREIGN KEY (`ExperimentId`) REFERENCES `chemistry_experiments`(`Id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `chemistry_attempts` (
  `Id` CHAR(36) NOT NULL PRIMARY KEY,
  `TenantId` VARCHAR(64) NOT NULL COMMENT 'PLATFORM for students without a university',
  `UserId` BIGINT NOT NULL,
  `ExperimentId` VARCHAR(60) NOT NULL,
  `ExperimentVersion` INT NOT NULL,
  `Definition` JSON NOT NULL COMMENT 'Definition used for this attempt',
  `Unknowns` JSON NOT NULL,
  `Actions` LONGTEXT NOT NULL COMMENT 'Action log, one JSON action per line; replayed by the server for grading',
  `ActionCount` INT NOT NULL DEFAULT 0,
  `Answers` JSON NULL COMMENT 'Unsubmitted answers',
  `Status` ENUM('IN_PROGRESS','SUBMITTED','REVIEWED') NOT NULL DEFAULT 'IN_PROGRESS',
  `Score` DECIMAL(5,2) NULL,
  `StartedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `SubmittedAt` DATETIME NULL,
  `DurationSeconds` INT NULL,
  `UpdatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `IDX_ChemAttempts_Student` (`UserId`, `Status`, `UpdatedAt`),
  INDEX `IDX_ChemAttempts_Tenant` (`TenantId`, `Status`, `SubmittedAt`),
  INDEX `IDX_ChemAttempts_Experiment` (`ExperimentId`, `Status`),
  CONSTRAINT `FK_ChemAttempts_Experiment` FOREIGN KEY (`ExperimentId`) REFERENCES `chemistry_experiments`(`Id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `chemistry_observations` (
  `Id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `AttemptId` CHAR(36) NOT NULL,
  `TenantId` VARCHAR(64) NOT NULL,
  `Source` ENUM('STUDENT','INSTRUMENT') NOT NULL,
  `SimulationTime` INT NOT NULL DEFAULT 0,
  `Instrument` VARCHAR(30) NULL,
  `Label` VARCHAR(200) NULL,
  `Value` DOUBLE NULL,
  `Unit` VARCHAR(20) NULL,
  `Note` VARCHAR(1000) NULL,
  `CreatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX `IDX_ChemObservations_Attempt` (`AttemptId`, `Source`, `Id`),
  CONSTRAINT `FK_ChemObservations_Attempt` FOREIGN KEY (`AttemptId`) REFERENCES `chemistry_attempts`(`Id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `chemistry_results` (
  `AttemptId` CHAR(36) NOT NULL PRIMARY KEY,
  `TenantId` VARCHAR(64) NOT NULL,
  `AutoScore` DECIMAL(5,2) NOT NULL,
  `StepsDone` INT NOT NULL,
  `StepsTotal` INT NOT NULL,
  `AssistedActions` INT NOT NULL DEFAULT 0,
  `Summary` JSON NOT NULL,
  `FacultyScore` DECIMAL(5,2) NULL,
  `FacultyFeedback` VARCHAR(2000) NULL,
  `ReviewedBy` VARCHAR(64) NULL,
  `ReviewedAt` DATETIME NULL,
  `CreatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `UpdatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `IDX_ChemResults_Tenant` (`TenantId`, `CreatedAt`),
  CONSTRAINT `FK_ChemResults_Attempt` FOREIGN KEY (`AttemptId`) REFERENCES `chemistry_attempts`(`Id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `chemistry_calculations` (
  `AttemptId` CHAR(36) NOT NULL,
  `CalculationKey` VARCHAR(40) NOT NULL,
  `Prompt` VARCHAR(500) NOT NULL,
  `Unit` VARCHAR(40) NULL,
  `StudentValue` VARCHAR(60) NULL,
  `ExpectedValue` VARCHAR(60) NULL,
  `ErrorPercent` DOUBLE NULL,
  `IsCorrect` TINYINT(1) NOT NULL,
  PRIMARY KEY (`AttemptId`, `CalculationKey`),
  CONSTRAINT `FK_ChemCalculations_Attempt` FOREIGN KEY (`AttemptId`) REFERENCES `chemistry_attempts`(`Id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `chemistry_graph_data` (
  `AttemptId` CHAR(36) NOT NULL PRIMARY KEY,
  `Title` VARCHAR(200) NOT NULL,
  `Data` JSON NOT NULL,
  `CreatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT `FK_ChemGraphData_Attempt` FOREIGN KEY (`AttemptId`) REFERENCES `chemistry_attempts`(`Id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `chemistry_student_answers` (
  `AttemptId` CHAR(36) NOT NULL,
  `QuestionNumber` INT NOT NULL,
  `SelectedOption` VARCHAR(500) NULL,
  `IsCorrect` TINYINT(1) NOT NULL,
  PRIMARY KEY (`AttemptId`, `QuestionNumber`),
  CONSTRAINT `FK_ChemStudentAnswers_Attempt` FOREIGN KEY (`AttemptId`) REFERENCES `chemistry_attempts`(`Id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `chemistry_reports` (
  `Id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `AttemptId` CHAR(36) NOT NULL,
  `TenantId` VARCHAR(64) NOT NULL,
  `UserId` BIGINT NOT NULL,
  `StudentName` VARCHAR(255) NULL,
  `StudentNumber` VARCHAR(100) NULL,
  `Conclusion` TEXT NULL,
  `Report` JSON NOT NULL,
  `CreatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY `UQ_ChemReports_Attempt` (`AttemptId`),
  INDEX `IDX_ChemReports_Student` (`UserId`, `CreatedAt`),
  CONSTRAINT `FK_ChemReports_Attempt` FOREIGN KEY (`AttemptId`) REFERENCES `chemistry_attempts`(`Id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `chemistry_saved_experiments` (
  `Id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `TenantId` VARCHAR(64) NOT NULL,
  `UserId` BIGINT NOT NULL,
  `ExperimentId` VARCHAR(60) NULL COMMENT 'NULL for the free workspace',
  `Name` VARCHAR(120) NOT NULL,
  `Actions` LONGTEXT NOT NULL,
  `CreatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `UpdatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY `UQ_ChemSaved_Name` (`UserId`, `Name`),
  INDEX `IDX_ChemSaved_Student` (`UserId`, `UpdatedAt`),
  CONSTRAINT `FK_ChemSaved_Experiment` FOREIGN KEY (`ExperimentId`) REFERENCES `chemistry_experiments`(`Id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
