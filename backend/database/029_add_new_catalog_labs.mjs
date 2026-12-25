// Sync container labs from backend/catalog/labs.json into ignito_experia_owner.labs.
//
// Inserts any container lab present in catalog/labs.json that does not yet exist in
// ignito_experia_owner.labs (including android-emulator-lab, redhat-lab, kali-lab, and all
// 28 newly added container labs), and updates missing infra fields without overwriting
// owner-configured pricing, logos, display order, or active/inactive status.
//
// Idempotent; supports --dry-run.
// Usage: node database/029_add_new_catalog_labs.mjs [--dry-run]

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import mysql from "mysql2/promise";
import dotenv from "dotenv";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, "..", ".env") });

const DRY_RUN = process.argv.includes("--dry-run");
const TABLE = "`ignito_experia_owner`.`labs`";
const RUNTIME_TYPES_TABLE = "`ignito_experia_owner`.`runtime_types`";
const CATALOG_PATH = path.join(__dirname, "..", "catalog", "labs.json");

const LEVEL_TO_COMPLEXITY = {
  foundation: "Beginner",
  intermediate: "Intermediate",
  advanced: "Advanced",
};

async function run() {
  const catalog = JSON.parse(fs.readFileSync(CATALOG_PATH, "utf8"));
  const containerLabs = (catalog.labs || []).filter((l) => l.kind === "container");

  const conn = await mysql.createConnection({
    host: process.env.DB_HOST || "localhost",
    port: parseInt(process.env.DB_PORT || "3306", 10),
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD || "",
    database: process.env.DB_NAME || "ignito_experia",
  });

  try {
    const [colRows] = await conn.query(`SHOW COLUMNS FROM ${TABLE}`);
    const columns = new Set(colRows.map((c) => c.Field));
    const pick = (obj) => Object.fromEntries(Object.entries(obj).filter(([k]) => columns.has(k)));

    const [[maxRow]] = await conn.query(`SELECT COALESCE(MAX(DisplayOrder), 0) AS maxOrder FROM ${TABLE}`);
    let nextOrder = Number(maxRow?.maxOrder || 0) + 1;

    console.log(`Target: ${process.env.DB_HOST || "localhost"} ${TABLE}${DRY_RUN ? "  (DRY RUN)" : ""}`);
    await conn.beginTransaction();

    // Ensure 'web' runtime type exists for Owner Admin UI dropdown
    try {
      await conn.query(
        `INSERT IGNORE INTO ${RUNTIME_TYPES_TABLE} (Value, Label) VALUES ('web', 'Web / IDE')`
      );
    } catch {
      // runtime_types table may not exist in older environments
    }

    let inserted = 0;
    let updated = 0;

    for (const entry of containerLabs) {
      const uiType = entry.ui?.type || "ide";
      const uiPort = entry.ui?.port || 8080;
      const uiPath = entry.ui?.path || "/";
      const complexity = LEVEL_TO_COMPLEXITY[entry.level] || "Intermediate";
      const taskDef = entry.infra?.taskDefinitionFamily || null;

      const [[existing]] = await conn.query(
        `SELECT LabId, TaskDefinition, RuntimeType, RuntimePort, RuntimePath, DurationMinutes FROM ${TABLE} WHERE LabCode = ? LIMIT 1`,
        [entry.id],
      );

      if (existing) {
        const patch = {};
        if (!existing.TaskDefinition && taskDef) patch.TaskDefinition = taskDef;
        if (!existing.RuntimeType && uiType) patch.RuntimeType = uiType;
        if (!existing.RuntimePort && uiPort) patch.RuntimePort = uiPort;
        if (!existing.RuntimePath && uiPath) patch.RuntimePath = uiPath;
        if (!existing.DurationMinutes && entry.durationMinutes) patch.DurationMinutes = entry.durationMinutes;

        const filteredPatch = pick(patch);
        if (Object.keys(filteredPatch).length > 0) {
          if (columns.has("UpdatedDate")) filteredPatch.UpdatedDate = new Date();
          await conn.query(`UPDATE ${TABLE} SET ? WHERE LabId = ?`, [filteredPatch, existing.LabId]);
          updated += 1;
          console.log(`Updated missing fields for ${entry.id} (LabId ${existing.LabId})`);
        }
      } else {
        const row = pick({
          LabCode: entry.id,
          Title: entry.title,
          Subtitle: entry.category || "Virtual Lab",
          Complexity: complexity,
          Category: entry.category || "Development",
          Description: entry.levelNote || entry.title,
          TaskDefinition: taskDef,
          RuntimeType: uiType,
          RuntimePort: uiPort,
          RuntimePath: uiPath,
          ContainerApiEnabled: uiType === "jupyter" ? 0 : 1,
          ContainerApiPort: uiType === "jupyter" ? uiPort : 8080,
          DurationMinutes: entry.durationMinutes || 90,
          Credits: 40,
          BaseTokenPrice: 40,
          DisplayOrder: nextOrder,
          Status: "active",
          IsDeleted: 0,
        });
        const [res] = await conn.query(`INSERT INTO ${TABLE} SET ?`, [row]);
        inserted += 1;
        nextOrder += 1;
        console.log(`Inserted ${entry.id} (LabId ${res.insertId})`);
      }
    }

    if (DRY_RUN) {
      await conn.rollback();
      console.log(`Dry run complete (would insert ${inserted}, update ${updated}). Rolled back.`);
    } else {
      await conn.commit();
      console.log(`Committed (inserted ${inserted}, updated ${updated}).`);
    }
  } catch (err) {
    await conn.rollback().catch(() => {});
    throw err;
  } finally {
    await conn.end();
  }
}

run().catch((err) => {
  console.error("Migration failed:", err);
  process.exit(1);
});
