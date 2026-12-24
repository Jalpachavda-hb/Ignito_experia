import mysql from "mysql2/promise";
import { ENV } from "./env.js";

const pool = mysql.createPool({
  host: ENV.db.host,
  port: ENV.db.port,
  user: ENV.db.user,
  password: ENV.db.password,
  database: ENV.db.name,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
});

import fs from "fs";
import path from "path";
import bcrypt from "bcryptjs";

export async function verifyDbConnection() {
  let conn;
  try {
    // 1. First, connect to MySQL without specifying a database to ensure the database exists
    const tempPool = mysql.createPool({
      host: ENV.db.host,
      port: ENV.db.port,
      user: ENV.db.user,
      password: ENV.db.password,
    });
    const tempConn = await tempPool.getConnection();
    await tempConn.query(`CREATE DATABASE IF NOT EXISTS \`${ENV.db.name}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;`);
    tempConn.release();
    await tempPool.end();

    // 2. Connect to the designated database
    conn = await pool.getConnection();
    console.log(`[DB] Connected to MySQL database: ${ENV.db.name}`);

    // Automatically copy required code components and assets from vlab_admin to ignito_experia_admin on startup
    try {
      const copyRecursiveSync = (src, dest) => {
        const exists = fs.existsSync(src);
        const stats = exists && fs.statSync(src);
        const isDirectory = exists && stats.isDirectory();
        if (isDirectory) {
          if (!fs.existsSync(dest)) {
            fs.mkdirSync(dest, { recursive: true });
          }
          fs.readdirSync(src).forEach((childItemName) => {
            copyRecursiveSync(path.join(src, childItemName), path.join(dest, childItemName));
          });
        } else if (exists) {
          const destParent = path.dirname(dest);
          if (!fs.existsSync(destParent)) {
            fs.mkdirSync(destParent, { recursive: true });
          }
          fs.copyFileSync(src, dest);
        }
      };

      const syncItems = [
        {
          src: path.join(process.cwd(), "..", "..", "vlab_admin", "public", "images"),
          dest: path.join(process.cwd(), "..", "ignito_experia_admin", "public", "images")
        },
        {
          src: path.join(process.cwd(), "..", "..", "vlab_admin", "src", "components", "ui"),
          dest: path.join(process.cwd(), "..", "ignito_experia_admin", "src", "components", "ui")
        },
        {
          src: path.join(process.cwd(), "..", "..", "vlab_admin", "src", "context", "layout-provider.tsx"),
          dest: path.join(process.cwd(), "..", "ignito_experia_admin", "src", "context", "layout-provider.tsx")
        },
        {
          src: path.join(process.cwd(), "..", "..", "vlab_admin", "src", "lib", "cookies.ts"),
          dest: path.join(process.cwd(), "..", "ignito_experia_admin", "src", "lib", "cookies.ts")
        },
        {
          src: path.join(process.cwd(), "..", "..", "vlab_admin", "src", "components", "layout", "header.tsx"),
          dest: path.join(process.cwd(), "..", "ignito_experia_admin", "src", "components", "layout", "header.tsx")
        },
        {
          src: path.join(process.cwd(), "..", "..", "vlab_admin", "src", "components", "layout", "main.tsx"),
          dest: path.join(process.cwd(), "..", "ignito_experia_admin", "src", "components", "layout", "main.tsx")
        },
        {
          src: path.join(process.cwd(), "..", "..", "vlab_admin", "src", "hooks"),
          dest: path.join(process.cwd(), "..", "ignito_experia_admin", "src", "hooks")
        }
      ];

      for (const item of syncItems) {
        if (fs.existsSync(item.src)) {
          copyRecursiveSync(item.src, item.dest);
          console.log(`[DB/Assets] Synced programmatically: ${path.basename(item.src)}`);
        }
      }
    } catch (assetErr) {
      console.error("[DB/Assets] Failed to sync layout assets:", assetErr.message);
    }

    // Drop login stored procedure if it exists
    await conn.query("DROP PROCEDURE IF EXISTS `sp_Owner_Auth_Login`;");

    // 3. Check if schema needs to be run (e.g. if labs table doesn't exist)
    const [tables] = await conn.query(`SHOW TABLES LIKE 'labs';`);
    if (tables.length === 0) {
      console.log("[DB] 'labs' table not found. Initializing database schema...");
      
      // Read schema file
      const schemaPath = path.join(process.cwd(), "database", "schema.sql");
      const schemaSql = fs.readFileSync(schemaPath, "utf8");
      
      // Execute schema statements by stripping comment lines first
      const cleanSql = schemaSql
        .split("\n")
        .map(line => {
          const trimmed = line.trim();
          if (trimmed.startsWith("--") || trimmed.startsWith("#") || trimmed.startsWith("/*")) {
            return "";
          }
          return line;
        })
        .join("\n");

      const statements = cleanSql
        .split(";")
        .map(s => s.trim())
        .filter(s => s.length > 0);
      
      for (const sql of statements) {
        if (sql.includes("CREATE DATABASE") || sql.includes("USE ")) continue;
        await conn.query(sql);
      }
      console.log("[DB] Schema tables created.");

      // Seed default owner user with hashed password (Jalpa@123) and default phone number
      const hash = await bcrypt.hash("Jalpa@123", 10);
      await conn.query(
        `INSERT INTO owner_users (Email, PhoneNumber, PasswordHash, Role, Status)
         VALUES (?, ?, ?, 'owner', 'active')
         ON DUPLICATE KEY UPDATE PasswordHash = VALUES(PasswordHash)`,
        ["owner@ignito.com", "1234567890", hash]
      );
      console.log("[DB] Default owner user seeded: owner@ignito.com (password: Jalpa@123, phone: 1234567890)");

      // Install procedures
      const labsProceduresDir = path.join(process.cwd(), "database", "procedures", "labs");
      if (fs.existsSync(labsProceduresDir)) {
        const procFiles = fs.readdirSync(labsProceduresDir).filter(f => f.endsWith(".sql"));
        for (const file of procFiles) {
          await runSqlProcedure(conn, path.join(labsProceduresDir, file));
        }
      }
      console.log("[DB] Stored procedures initialized successfully.");
    }

    // Ensure runtime_types table exists (outside setup block for robustness)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`runtime_types\` (
          \`Id\`    BIGINT AUTO_INCREMENT PRIMARY KEY,
          \`Value\` VARCHAR(50) NOT NULL UNIQUE,
          \`Label\` VARCHAR(100) NOT NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // Ensure it is seeded
    await conn.query(`
      INSERT IGNORE INTO \`runtime_types\` (\`Value\`, \`Label\`) VALUES
          ('ide',        'IDE'),
          ('web',        'Web / IDE'),
          ('terminal',   'Terminal'),
          ('jupyter',    'Jupyter Notebook');
    `);
    await conn.query("DELETE FROM `runtime_types` WHERE `Value` = 'codeserver';");
    await conn.query("UPDATE `labs` SET `RuntimeType` = 'ide' WHERE `RuntimeType` = 'codeserver';");

    // Ensure BaseTokenPrice column exists on labs table
    try {
      await conn.query("ALTER TABLE `labs` ADD COLUMN `BaseTokenPrice` DECIMAL(10,2) NOT NULL DEFAULT 100.00 AFTER `Credits`;");
    } catch (err) {
      if (err.code !== "ER_DUP_FIELDNAME") {
        console.warn(`[DB] labs BaseTokenPrice column migration skipped: ${err.message}`);
      }
    }

    // Ensure owner_users table exists and is migrated to the new schema (has PhoneNumber column)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`owner_users\` (
          \`OwnerId\`      BIGINT AUTO_INCREMENT PRIMARY KEY,
          \`FullName\`     VARCHAR(255) NOT NULL DEFAULT 'Platform Owner',
          \`Email\`        VARCHAR(255) NOT NULL UNIQUE,
          \`PhoneNumber\`  VARCHAR(50)  NOT NULL DEFAULT '1234567890',
          \`Designation\`  VARCHAR(255) NULL DEFAULT 'Platform Owner',
          \`Organization\` VARCHAR(255) NULL DEFAULT 'Ignito Experia Owner',
          \`AvatarUrl\`    VARCHAR(500) NULL,
          \`PasswordHash\` VARCHAR(255) NOT NULL,
          \`Role\`         VARCHAR(50)  NOT NULL DEFAULT 'owner',
          \`Status\`       VARCHAR(20)  NOT NULL DEFAULT 'active',
          \`CreatedDate\`  DATETIME DEFAULT CURRENT_TIMESTAMP,
          \`UpdatedDate\`  DATETIME NULL,
          INDEX \`IDX_owner_users_Email\` (\`Email\`),
          INDEX \`IDX_owner_users_Status\` (\`Status\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    const ownerUserMigrations = [
      "ALTER TABLE `owner_users` ADD COLUMN `FullName` VARCHAR(255) NOT NULL DEFAULT 'Platform Owner'",
      "ALTER TABLE `owner_users` ADD COLUMN `Designation` VARCHAR(255) NULL DEFAULT 'Platform Owner'",
      "ALTER TABLE `owner_users` ADD COLUMN `Organization` VARCHAR(255) NULL DEFAULT 'Ignito Experia Owner'",
      "ALTER TABLE `owner_users` ADD COLUMN `AvatarUrl` VARCHAR(500) NULL",
    ];
    for (const sql of ownerUserMigrations) {
      try {
        await conn.query(sql);
      } catch (err) {
        if (err.code !== "ER_DUP_FIELDNAME") {
          console.warn(`[DB] owner_users column migration skipped: ${err.message}`);
        }
      }
    }

    // Seed default owner user if table is empty
    const [ownerRows] = await conn.query("SELECT COUNT(*) as count FROM `owner_users`;");
    if (ownerRows[0].count === 0) {
      const hash = await bcrypt.hash("Jalpa@123", 10);
      await conn.query(
        `INSERT INTO owner_users (FullName, Email, PhoneNumber, Designation, Organization, PasswordHash, Role, Status)
         VALUES ('Platform Owner', 'owner@ignito.com', '1234567890', 'Platform Owner', 'Ignito Experia Owner', ?, 'owner', 'active')`,
        [hash]
      );
      console.log("[DB] Seeded default owner user: owner@ignito.com (password: Jalpa@123, phone: 1234567890)");
    }

    // Ensure Phase 1 Tenant Provisioning tables exist
    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`tenants\` (
          \`DbId\`              BIGINT AUTO_INCREMENT PRIMARY KEY,
          \`TenantId\`          VARCHAR(50)  NOT NULL UNIQUE,
          \`Name\`              VARCHAR(300) NOT NULL UNIQUE,
          \`Slug\`              VARCHAR(100) NOT NULL UNIQUE,
          \`OfficialDomain\`    VARCHAR(255) NULL,
          \`LogoUrl\`           VARCHAR(500) NULL,
          \`IntegrationMode\`   VARCHAR(50)  NOT NULL DEFAULT 'LMS',
          \`AdminFullName\`     VARCHAR(200) NULL,
          \`AdminEmail\`        VARCHAR(255) NULL,
          \`AdminPasswordHash\` VARCHAR(255) NULL,
          \`AdminPhone\`       VARCHAR(50)  NULL,
          \`Status\`            VARCHAR(20)  NOT NULL DEFAULT 'ACTIVE',
          \`SettingsJson\`      JSON         NULL,
          \`CreatedBy\`         BIGINT NULL,
          \`CreatedDate\`       DATETIME     DEFAULT CURRENT_TIMESTAMP,
          \`UpdatedDate\`       DATETIME NULL,
          INDEX \`IDX_tenants_TenantId\` (\`TenantId\`),
          INDEX \`IDX_tenants_Slug\`     (\`Slug\`),
          INDEX \`IDX_tenants_Status\`   (\`Status\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    try { await conn.query("ALTER TABLE `tenants` ADD COLUMN `AdminFullName` VARCHAR(200) NULL;"); } catch (e) {}
    try { await conn.query("ALTER TABLE `tenants` ADD COLUMN `AdminEmail` VARCHAR(255) NULL;"); } catch (e) {}
    try { await conn.query("ALTER TABLE `tenants` ADD COLUMN `AdminPasswordHash` VARCHAR(255) NULL;"); } catch (e) {}
    try { await conn.query("ALTER TABLE `tenants` ADD COLUMN `AdminPhone` VARCHAR(50) NULL;"); } catch (e) {}

    console.log("[DB] Tenant tables verified/created successfully.");

    await ensureLabDetailsTables(conn);
    await ensureLabCategoriesTables(conn);
    await ensureLabAccessTypeColumn(conn);
  } catch (err) {
    console.error("[DB] Failed to initialize database:", err.message);
    try {
      fs.writeFileSync(path.join(process.cwd(), "db_error.txt"), `Error: ${err.message}\nStack: ${err.stack}\n`);
    } catch (fsErr) {
      // ignore
    }
  } finally {
    if (conn) conn.release();
  }
}

/**
 * Owner-managed lab details (database/006_lab_details.sql). Additive only: CREATE TABLE IF NOT
 * EXISTS, nothing is altered or dropped. If the foreign key cannot be created (e.g. a labs table
 * with a different engine), the table is created without it; the delete handler cleans up anyway.
 */
export async function ensureLabDetailsTables(conn) {
  try {
    const sql = fs.readFileSync(new URL("../database/006_lab_details.sql", import.meta.url), "utf8");
    const statements = sql
      .split("\n")
      .filter((line) => !line.trim().startsWith("--"))
      .join("\n")
      .split(";")
      .map((s) => s.trim())
      .filter(Boolean);
    for (const statement of statements) {
      try {
        await conn.query(statement);
      } catch (err) {
        if (!/FOREIGN KEY/i.test(statement)) throw err;
        console.warn(`[DB] lab details table created without foreign key: ${err.message}`);
        await conn.query(statement.replace(/,\s*CONSTRAINT `FK_[^`]+` FOREIGN KEY[^\n]*\n?/i, "\n"));
      }
    }
    console.log("[DB] Lab details tables verified/created successfully.");
  } catch (err) {
    console.error("[DB] Could not create lab details tables:", err.message);
  }
}

/**
 * Lab categories (database/007_lab_categories.sql) + CategoryId column on labs.
 * Idempotent and additive only: existing lab rows remain untouched with CategoryId = NULL.
 */
export async function ensureLabCategoriesTables(conn) {
  try {
    const sql = fs.readFileSync(new URL("../database/007_lab_categories.sql", import.meta.url), "utf8");
    const statements = sql
      .split("\n")
      .filter((line) => !line.trim().startsWith("--"))
      .join("\n")
      .split(";")
      .map((s) => s.trim())
      .filter(Boolean);
    for (const statement of statements) {
      await conn.query(statement);
    }

    // Add CategoryId column to labs if missing
    try {
      await conn.query("ALTER TABLE `labs` ADD COLUMN `CategoryId` BIGINT NULL AFTER `Category`;");
    } catch (err) {
      if (err.code !== "ER_DUP_FIELDNAME") {
        console.warn(`[DB] labs.CategoryId column migration note: ${err.message}`);
      }
    }

    // Add index on labs.CategoryId if missing
    try {
      await conn.query("ALTER TABLE `labs` ADD INDEX `IDX_labs_CategoryId` (`CategoryId`);");
    } catch (err) {
      if (err.code !== "ER_DUP_KEYNAME") {
        console.warn(`[DB] labs IDX_labs_CategoryId index note: ${err.message}`);
      }
    }

    // Add foreign key constraint if missing (ON DELETE SET NULL keeps labs safe as Uncategorized)
    try {
      const [fks] = await conn.query(
        `SELECT CONSTRAINT_NAME FROM information_schema.KEY_COLUMN_USAGE
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'labs' AND COLUMN_NAME = 'CategoryId' AND REFERENCED_TABLE_NAME = 'lab_categories'`
      );
      if (!fks || fks.length === 0) {
        await conn.query(
          "ALTER TABLE `labs` ADD CONSTRAINT `FK_labs_CategoryId` FOREIGN KEY (`CategoryId`) REFERENCES `lab_categories` (`CategoryId`) ON DELETE SET NULL ON UPDATE CASCADE;"
        );
      }
    } catch (err) {
      console.warn(`[DB] labs FK_labs_CategoryId foreign key note: ${err.message}`);
    }

    console.log("[DB] Lab categories tables verified/created successfully.");
  } catch (err) {
    console.error("[DB] Could not create lab categories tables:", err.message);
  }
}

/**
 * Free / Paid lab access (database/008_lab_access_type.sql). Additive only: existing labs get
 * the default 'PAID', which is their current token-based behaviour. Nothing is dropped.
 */
export async function ensureLabAccessTypeColumn(conn) {
  try {
    await conn.query(
      "ALTER TABLE `labs` ADD COLUMN `AccessType` ENUM('PAID', 'FREE') NOT NULL DEFAULT 'PAID' AFTER `BaseTokenPrice`;"
    );
    console.log("[DB] Added labs.AccessType (existing labs: PAID).");
  } catch (err) {
    if (err.code !== "ER_DUP_FIELDNAME") {
      console.warn(`[DB] labs.AccessType column migration note: ${err.message}`);
    }
  }
}

// Naive stored procedure parser to support DELIMITER and custom statements
async function runSqlProcedure(conn, filePath) {
  try {
    const rawSql = fs.readFileSync(filePath, "utf8");
    const lines = rawSql.split("\n");
    let currentDelimiter = ";";
    let queryBuffer = "";
    
    for (let line of lines) {
      const trimmed = line.trim();
      if (trimmed.startsWith("DELIMITER")) {
        currentDelimiter = trimmed.split(/\s+/)[1] || ";";
        continue;
      }
      
      if (currentDelimiter !== ";") {
        queryBuffer += line + "\n";
        if (trimmed.endsWith(currentDelimiter)) {
          let query = queryBuffer.trim();
          query = query.slice(0, -currentDelimiter.length).trim();
          if (query) {
            await conn.query(query);
          }
          queryBuffer = "";
        }
      } else {
        if (trimmed.startsWith("--") || trimmed.startsWith("/*") || trimmed === "") {
          continue;
        }
        queryBuffer += line + "\n";
        if (trimmed.endsWith(";")) {
          if (queryBuffer.trim()) {
            await conn.query(queryBuffer.trim());
          }
          queryBuffer = "";
        }
      }
    }
    if (queryBuffer.trim()) {
      await conn.query(queryBuffer.trim());
    }
  } catch (err) {
    console.error(`[DB] Error loading procedure ${path.basename(filePath)}:`, err.message);
  }
}

export function getDbPool() {
  return pool;
}

export { pool };
export default pool;
