/**
 * Ensures all 20 physics_* MySQL tables exist and seeds built-in scientific data.
 * Strictly additive: never modifies unrelated tables and never overwrites admin-edited rows (UpdatedBy IS NOT NULL).
 */
import crypto from "crypto";
import fs from "fs/promises";
import pool from "./mysql.js";
import { PHYSICAL_CONSTANTS } from "../physics/data/constants.js";
import { PHYSICS_CATEGORIES } from "../physics/data/categories.js";
import { PHYSICS_EQUIPMENT } from "../physics/data/equipment.js";
import { PHYSICS_INSTRUMENTS } from "../physics/data/instruments.js";
import { SCIENTIFIC_REFERENCES } from "../physics/data/references.js";
import { PHYSICS_EXPERIMENTS } from "../physics/data/experiments.js";
import { PHYSICS_LAB_EXPERIMENTS, PHYSICS_LAB_EXTRA_CATEGORIES } from "../physics/data/labExperiments.js";

const SCHEMA_FILE = new URL("../database/schema/008_physics_lab.sql", import.meta.url);
const sha1 = (v) => crypto.createHash("sha1").update(JSON.stringify(v)).digest("hex");
const J = (v) => JSON.stringify(v ?? null);

async function upsert(conn, table, rows) {
  if (!rows.length) return;
  const cols = Object.keys(rows[0]);
  const updates = cols.map((c) => `\`${c}\` = VALUES(\`${c}\`)`).join(", ");
  const chunkSize = 100;
  for (let i = 0; i < rows.length; i += chunkSize) {
    const chunk = rows.slice(i, i + chunkSize);
    await conn.query(
      `INSERT INTO \`${table}\` (${cols.map((c) => `\`${c}\``).join(", ")}) VALUES ? ON DUPLICATE KEY UPDATE ${updates}`,
      [chunk.map((r) => cols.map((c) => r[c]))],
    );
  }
}

async function seedByKey(conn, table, keyCol, items, toRow) {
  const [rows] = await conn.query(`SELECT \`${keyCol}\` AS k, SeedHash, UpdatedBy FROM \`${table}\``);
  const existing = new Map(rows.map((r) => [String(r.k), r]));
  const stale = [];
  for (const item of items) {
    const row = toRow(item);
    const hash = sha1(row);
    const old = existing.get(String(row[keyCol]));
    if (!old || (!old.UpdatedBy && old.SeedHash !== hash)) {
      stale.push({ item, row: { ...row, SeedHash: hash } });
    }
  }
  if (stale.length) await upsert(conn, table, stale.map((s) => s.row));
  return stale.map((s) => s.item);
}

async function projectEquipmentModels(conn, eqItems) {
  if (!eqItems.length) return;
  const rows = eqItems.map((q) => ({
    Id: `model-${q.id}`,
    EquipmentId: q.id,
    ModelKey: q.modelKey,
    ProceduralSpecJson: J({ modelKey: q.modelKey, group: q.group, categoryId: q.categoryId }),
    BoundingBoxJson: J(q.boundingBox || [0.4, 0.4, 0.4]),
    MaterialPreset: q.materialPreset || "standard-lab",
    SnapPointsJson: J(q.snapPoints || [[0, 0, 0]]),
  }));
  await upsert(conn, "physics_equipment_models", rows);
}

async function projectExperiments(conn, exps) {
  if (!exps.length) return;
  const ids = exps.map((e) => e.id);
  for (const t of [
    "physics_experiment_equipment",
    "physics_experiment_steps",
    "physics_experiment_theory",
    "physics_simulation_configs",
    "physics_simulation_parameters",
    "physics_equations",
    "physics_graph_configs",
    "physics_equipment_connections",
  ]) {
    await conn.query(`DELETE FROM \`${t}\` WHERE ExperimentId IN (?)`, [ids]);
  }

  const eeRows = [];
  const stepRows = [];
  const theoryRows = [];
  const cfgRows = [];
  const paramRows = [];
  const eqRows = [];
  const graphRows = [];
  const connRows = [];

  for (const e of exps) {
    [...new Set(e.equipment || [])].forEach((eqId, idx) => {
      eeRows.push([e.id, eqId, idx === 0 ? "PRIMARY" : "REQUIRED", 1, J([idx * 0.6 - 0.9, 0, 0]), J([0, 0, 0]), 1]);
    });
    (e.steps || []).forEach((s, i) => {
      stepRows.push([e.id, i + 1, s.title || `Step ${i + 1}`, s.instruction, s.hint || null]);
    });
    theoryRows.push([
      e.id,
      e.theory?.introduction || e.summary || "",
      e.theory?.objective || "",
      e.theory?.theoryText || e.summary || "",
      J(e.theory?.physicalLaws || []),
      e.theory?.setupDescription || "",
      e.theory?.measurementInstructions || "",
      e.theory?.modelCaveats || "",
    ]);
    const defaults = Object.fromEntries((e.params || []).map((p) => [p.key, p.defaultValue]));
    cfgRows.push([e.id, 1 / 60, 60, 1, J(defaults), J({}), J({ showVectors: true, showGrid: true }), J(e.instruments || [])]);
    (e.params || []).forEach((p, idx) => {
      paramRows.push([e.id, p.key, p.label, p.unit || "", p.inputType || "slider", Number(p.defaultValue ?? 0), p.minValue ?? null, p.maxValue ?? null, p.stepValue ?? null, J(p.options || null), p.description || null, idx + 1]);
    });
    (e.equations || []).forEach(([label, formula, desc], idx) => {
      eqRows.push([e.id, label, formula, desc || null, idx + 1]);
    });
    (e.graphs || []).forEach((gr, idx) => {
      graphRows.push([e.id, gr.key, gr.title, gr.xKey, gr.xLabel, gr.xUnit || "", gr.yKey, gr.yLabel, gr.yUnit || "", gr.color || "#0B63CE", gr.type || "line", idx + 1]);
    });
    if ((e.equipment || []).length >= 2) {
      const cType = e.categoryId === "electricity" || e.categoryId === "electronics" ? "SERIES"
        : e.categoryId === "optics" ? "OPTICAL_AXIS"
        : e.categoryId === "thermodynamics" ? "THERMAL"
        : e.categoryId === "magnetism" ? "MAGNETIC_COUPLE"
        : "MECHANICAL_MOUNT";
      connRows.push([e.id, e.equipment[0], "out", e.equipment[1], "in", cType, 1, `${e.equipment[0]} → ${e.equipment[1]}`]);
    }
  }

  const bulkInsert = async (table, cols, rows) => {
    for (let i = 0; i < rows.length; i += 200) {
      const chunk = rows.slice(i, i + 200);
      await conn.query(`INSERT INTO \`${table}\` (${cols.map((c) => `\`${c}\``).join(", ")}) VALUES ?`, [chunk]);
    }
  };
  await bulkInsert("physics_experiment_equipment", ["ExperimentId", "EquipmentId", "Role", "Quantity", "DefaultPositionJson", "DefaultRotationJson", "IsSnappable"], eeRows);
  await bulkInsert("physics_experiment_steps", ["ExperimentId", "StepNumber", "Title", "Instruction", "MeasurementHint"], stepRows);
  await bulkInsert("physics_experiment_theory", ["ExperimentId", "Introduction", "Objective", "TheoryText", "PhysicalLawsJson", "SetupDescription", "MeasurementInstructions", "ModelCaveats"], theoryRows);
  await bulkInsert("physics_simulation_configs", ["ExperimentId", "TimeStepSeconds", "MaxDurationSeconds", "DefaultSpeed", "InitialConditionsJson", "BoundaryConditionsJson", "VisualizationFlagsJson", "InstrumentsJson"], cfgRows);
  await bulkInsert("physics_simulation_parameters", ["ExperimentId", "ParamKey", "Label", "Unit", "InputType", "DefaultValue", "MinValue", "MaxValue", "StepValue", "OptionsJson", "Description", "DisplayOrder"], paramRows);
  await bulkInsert("physics_equations", ["ExperimentId", "Label", "Formula", "Description", "DisplayOrder"], eqRows);
  await bulkInsert("physics_graph_configs", ["ExperimentId", "GraphKey", "Title", "XKey", "XLabel", "XUnit", "YKey", "YLabel", "YUnit", "SeriesColor", "GraphType", "DisplayOrder"], graphRows);
  await bulkInsert("physics_equipment_connections", ["ExperimentId", "FromEquipmentId", "FromPort", "ToEquipmentId", "ToPort", "ConnectionType", "IsRequired", "Label"], connRows);
}

const MEASUREMENT_TYPES = [
  ["length", "Length", "L", "m", "mechanics", 3, "Linear distance or displacement"],
  ["time", "Time", "t", "s", "mechanics", 2, "Elapsed interval or period"],
  ["mass", "Mass", "m", "kg", "mechanics", 3, "Inertial mass"],
  ["velocity", "Velocity", "v", "m/s", "mechanics", 2, "Rate of change of position"],
  ["acceleration", "Acceleration", "a", "m/s²", "mechanics", 2, "Rate of change of velocity"],
  ["force", "Force", "F", "N", "mechanics", 2, "Mechanical interaction"],
  ["energy", "Energy", "E", "J", "mechanics", 2, "Kinetic, potential, or thermal energy"],
  ["voltage", "Electric Potential", "V", "V", "electricity", 2, "Potential difference"],
  ["current", "Electric Current", "I", "A", "electricity", 3, "Charge flow rate"],
  ["resistance", "Resistance", "R", "Ω", "electricity", 2, "Opposition to current flow"],
  ["magnetic_field", "Magnetic Flux Density", "B", "mT", "magnetism", 2, "Magnetic field strength"],
  ["wavelength", "Wavelength", "λ", "nm", "optics", 1, "Spatial period of wave"],
  ["frequency", "Frequency", "f", "Hz", "waves", 2, "Temporal wave frequency"],
  ["sound_level", "Sound Pressure Level", "β", "dB", "waves", 1, "Logarithmic acoustic intensity"],
  ["temperature", "Temperature", "T", "K", "thermodynamics", 1, "Thermodynamic temperature"],
  ["pressure", "Pressure", "P", "kPa", "thermodynamics", 2, "Force per unit area"],
  ["count_rate", "Radioactive Activity", "A", "Bq", "modern", 1, "Decays per second"],
];

async function seed(conn) {
  await conn.beginTransaction();
  try {
    await seedByKey(conn, "physics_categories", "Id", [...PHYSICS_CATEGORIES, ...PHYSICS_LAB_EXTRA_CATEGORIES], (c) => ({
      Id: c.id, Name: c.name, Slug: c.slug, Description: c.description, IconKey: c.iconKey, AccentColor: c.accentColor, WorkstationKey: c.workstationKey, DisplayOrder: c.displayOrder, IsActive: 1,
    }));
    await seedByKey(conn, "physics_physical_constants", "Symbol", PHYSICAL_CONSTANTS, (c) => ({
      Symbol: c.symbol, Name: c.name, Value: c.value, Unit: c.unit, Uncertainty: c.uncertainty, Source: c.source, Category: c.category,
    }));
    const changedEq = await seedByKey(conn, "physics_equipment", "Id", PHYSICS_EQUIPMENT, (q) => ({
      Id: q.id, CategoryId: q.categoryId, Name: q.name, EquipmentGroup: q.group, Description: q.description,
      PhysicalPropertiesJson: J(q.physicalProperties), SupportedInteractionsJson: J(q.supportedInteractions),
      SupportedExperimentTypesJson: J(q.supportedExperimentTypes), DefaultParamsJson: J(q.defaultParams),
      ConnectionPortsJson: J(q.connectionPorts), MeasurementCapabilityJson: J(q.measurementCapability),
      IsReusable: 1, IsActive: 1,
    }));
    await projectEquipmentModels(conn, changedEq);

    await seedByKey(conn, "physics_instruments", "Id", PHYSICS_INSTRUMENTS, (inst) => ({
      Id: inst.id, Name: inst.name, InstrumentType: inst.instrumentType, Description: inst.description,
      Unit: inst.unit, SecondaryUnitsJson: J(inst.secondaryUnits), MinRange: inst.minRange, MaxRange: inst.maxRange,
      Resolution: inst.resolution, Uncertainty: inst.uncertainty, PrecisionDigits: inst.precisionDigits,
      CalibrationOffset: 0, SupportedCategoriesJson: J(inst.supportedCategories), ModelKey: inst.modelKey, IsActive: 1,
    }));

    await upsert(conn, "physics_measurement_types", MEASUREMENT_TYPES.map(([Id, Name, Symbol, Unit, CategoryId, PrecisionDigits, Description]) => ({
      Id, Name, Symbol, Unit, CategoryId, PrecisionDigits, Description,
    })));

    const changedExp = await seedByKey(conn, "physics_experiments", "Id", [...PHYSICS_EXPERIMENTS, ...PHYSICS_LAB_EXPERIMENTS], (e) => ({
      Id: e.id, CategoryId: e.categoryId, Number: e.number, Slug: e.slug, Title: e.title, Summary: e.summary,
      Difficulty: e.difficulty, EngineKey: e.engineKey, SolverKey: e.solverKey, SceneKey: e.sceneKey,
      ModelType: e.modelType, DurationMinutes: e.durationMinutes, Status: e.status, Version: 1,
      IsFeatured: e.isFeatured ? 1 : 0,
      // Lab experiments also name the browser simulation that runs them (unchanged JSON for the 209 catalogue entries).
      MetadataJson: J(e.simId ? { instruments: e.instruments, simId: e.simId, simMode: e.simMode } : { instruments: e.instruments }),
    }));
    await projectExperiments(conn, changedExp);

    const [[refCnt]] = await conn.query("SELECT COUNT(*) AS cnt FROM `physics_scientific_references`");
    if (!refCnt.cnt) {
      await conn.query(
        "INSERT INTO `physics_scientific_references` (ExperimentId, CategoryId, Title, Authors, Publication, Year, Url, SeedHash) VALUES ?",
        [SCIENTIFIC_REFERENCES.map((r) => [null, r.categoryId, r.title, r.authors, r.publication, r.year, r.url || null, sha1(r)])],
      );
    }
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  }
}

// Tables created before ParamKey became utf8mb4_bin treat `t` and `T` as the same key
// (lab-hall-effect has both), so the seed fails with ER_DUP_ENTRY. Convert once.
async function ensureCaseSensitiveParamKey(conn) {
  const [[col]] = await conn.query(
    "SELECT COLLATION_NAME AS c FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'physics_simulation_parameters' AND COLUMN_NAME = 'ParamKey'",
  );
  if (col && col.c !== "utf8mb4_bin") {
    await conn.query("ALTER TABLE `physics_simulation_parameters` MODIFY `ParamKey` VARCHAR(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL");
  }
}

async function prepare() {
  const sql = await fs.readFile(SCHEMA_FILE, "utf8");
  const conn = await pool.getConnection();
  try {
    const [[lock]] = await conn.query("SELECT GET_LOCK('physics_schema', 60) AS ok");
    if (!lock?.ok) throw new Error("Timed out waiting for physics schema lock");
    try {
      await conn.query(sql);
      await ensureCaseSensitiveParamKey(conn);
      await seed(conn);
    } finally {
      await conn.query("SELECT RELEASE_LOCK('physics_schema')");
    }
  } finally {
    conn.release();
  }
}

let ready = null;
export const physicsReady = () => (ready ||= prepare().catch((err) => { ready = null; throw err; }));
