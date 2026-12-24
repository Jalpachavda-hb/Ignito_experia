/**
 * Creates the chemistry_* tables and keeps the built-in scientific records current.
 * Additive only: it never touches another table, and it never overwrites a record an
 * administrator has edited (UpdatedBy is set).
 */
import crypto from "crypto";
import fs from "fs/promises";
import pool from "./mysql.js";
import { ELEMENTS } from "../chemistry/data/elements.js";
import { CHEMICALS } from "../chemistry/data/chemicals.js";
import { REACTIONS } from "../chemistry/data/reactions.js";
import { EQUIPMENT } from "../chemistry/data/equipment.js";
import { MOLECULE_MODELS } from "../chemistry/data/molecules.js";
import { EXPERIMENTS, EXPERIMENT_CATEGORIES } from "../chemistry/data/experiments/index.js";

const SCHEMA_FILE = new URL("../database/schema/007_chemistry_lab.sql", import.meta.url);
const sha1 = (value) => crypto.createHash("sha1").update(JSON.stringify(value)).digest("hex");
const published = { Status: "PUBLISHED", ReviewState: "NONE" };

export const chemicalColumns = (c) => ({ Name: c.name, Formula: c.formula, CasNumber: c.cas || null, Category: c.category, MolarMass: c.M ?? null });
export const reactionColumns = (r) => ({ Name: r.name, Type: r.type, Equation: r.equation, NetEquation: r.net || null, Accuracy: r.accuracy });
export const experimentColumns = (e) => ({ Number: e.number, CategoryId: e.category, Title: e.title, Objective: e.objective, Level: e.level || "Undergraduate", DurationMinutes: e.minutes || 30 });

/** Bulk insert; `columns` come from the first row, and existing keys are updated. */
export async function upsert(conn, table, rows) {
  if (!rows.length) return;
  const cols = Object.keys(rows[0]);
  const set = cols.map((c) => `\`${c}\` = VALUES(\`${c}\`)`).join(", ");
  await conn.query(`INSERT INTO \`${table}\` (${cols.map((c) => `\`${c}\``).join(", ")}) VALUES ? ON DUPLICATE KEY UPDATE ${set}`, [rows.map((r) => cols.map((c) => r[c]))]);
}
const insert = (conn, table, cols, rows) => (rows.length ? conn.query(`INSERT INTO \`${table}\` (${cols.map((c) => `\`${c}\``).join(", ")}) VALUES ?`, [rows]) : null);

/** Rebuilds the relational projection of published reactions. */
export async function projectReactions(conn, reactions) {
  if (!reactions.length) return;
  const ids = reactions.map((r) => r.id);
  await conn.query("DELETE FROM `chemistry_reaction_conditions` WHERE ReactionId IN (?)", [ids]);
  await conn.query("DELETE FROM `chemistry_reaction_products` WHERE ReactionId IN (?)", [ids]);
  await insert(conn, "chemistry_reaction_conditions", ["ReactionId", "Name", "Value"], reactions.flatMap((r) => Object.entries(r.conditions || {}).map(([k, v]) => [r.id, k, String(v).slice(0, 200)])));
  await insert(conn, "chemistry_reaction_products", ["ReactionId", "Role", "Species", "Coefficient"], reactions.flatMap((r) => [
    ...Object.entries(r.reactants).map(([k, n]) => [r.id, "REACTANT", k, n]), ...Object.entries(r.products).map(([k, n]) => [r.id, "PRODUCT", k, n])]));
}

/** Rebuilds the relational projection of published experiments. */
export async function projectExperiments(conn, experiments) {
  if (!experiments.length) return;
  const ids = experiments.map((e) => e.id);
  for (const t of ["experiment_chemicals", "experiment_equipment", "experiment_steps", "experiment_rules", "simulation_configs", "assessments"]) await conn.query(`DELETE FROM \`chemistry_${t}\` WHERE ExperimentId IN (?)`, [ids]);
  const unknownIds = (e) => new Set((e.unknowns || []).map((u) => u.id));
  const J = JSON.stringify;
  await insert(conn, "chemistry_experiment_chemicals", ["ExperimentId", "ChemicalId"], experiments.flatMap((e) => [...new Set(e.chemicals)].filter((c) => !unknownIds(e).has(c)).map((c) => [e.id, c])));
  await insert(conn, "chemistry_experiment_equipment", ["ExperimentId", "EquipmentId"], experiments.flatMap((e) => [...new Set(e.equipment)].map((q) => [e.id, q])));
  await insert(conn, "chemistry_experiment_steps", ["ExperimentId", "StepNumber", "Instruction"], experiments.flatMap((e) => e.steps.map((s, i) => [e.id, i + 1, s.text])));
  await insert(conn, "chemistry_experiment_rules", ["ExperimentId", "RuleKey", "Rule"], experiments.flatMap((e) => [
    ...e.steps.map((s, i) => [e.id, `step:${i + 1}`, J({ do: s.do || [], check: s.check || null })]), ...e.calculations.map((c) => [e.id, `calculation:${c.id}`, J(c)])]));
  await insert(conn, "chemistry_simulation_configs", ["ExperimentId", "Setup", "InitialConditions", "UnknownSamples"], experiments.map((e) => [e.id, J(e.setup || []), J(e.world || {}), J(e.unknowns || [])]));
  await insert(conn, "chemistry_assessments", ["ExperimentId", "QuestionNumber", "Question", "Options", "AnswerIndex", "Explanation"], experiments.flatMap((e) => e.questions.map((q, i) => [e.id, i + 1, q.q, J(q.options), q.answer, q.why || null])));
}

/** Writes only the records that are new or whose built-in version changed. Returns the changed items. */
async function seedTable(conn, table, items, toRow) {
  const [rows] = await conn.query(`SELECT Id, SeedHash, UpdatedBy FROM \`${table}\``);
  const have = new Map(rows.map((r) => [String(r.Id), r]));
  const stale = items.map((x) => ({ x, row: toRow(x) })).map((s) => ({ ...s, hash: sha1(s.row) })).filter(({ row, hash }) => {
    const old = have.get(String(row.Id));
    return !old || (!old.UpdatedBy && old.SeedHash !== hash);
  });
  await upsert(conn, table, stale.map(({ row, hash }) => ({ ...row, SeedHash: hash })));
  return stale.map((s) => s.x);
}

async function seed(conn) {
  const J = JSON.stringify;
  await conn.beginTransaction();
  try {
    await seedTable(conn, "chemistry_categories", Object.entries(EXPERIMENT_CATEGORIES), ([id, c]) => ({ Id: id, Name: c.name, Description: c.description, DisplayOrder: Object.keys(EXPERIMENT_CATEGORIES).indexOf(id) + 1 }));
    await seedTable(conn, "chemistry_elements", ELEMENTS, (e) => ({ Id: e.atomicNumber, Symbol: e.symbol, Name: e.name, Category: e.category, GroupNumber: e.group ?? null, Period: e.period, AtomicMass: e.atomicMass, Data: J(e) }));
    await seedTable(conn, "chemistry_compounds", Object.values(MOLECULE_MODELS), (m) => ({ Id: m.id, Name: m.name, Formula: m.formula, Geometry: m.geometry, Data: J(m) }));
    await seedTable(conn, "chemistry_equipment", EQUIPMENT, (q) => ({ Id: q.id, Name: q.name, GroupName: q.group, CapacityMl: q.capacityMl ?? null, Description: q.description || null, UseType: q.use }));
    await seedTable(conn, "chemistry_chemicals", CHEMICALS, (c) => ({ Id: c.id, ...chemicalColumns(c), ...published, Data: J(c) }));
    await projectReactions(conn, await seedTable(conn, "chemistry_reactions", REACTIONS, (r) => ({ Id: r.id, ...reactionColumns(r), ...published, Data: J(r) })));
    await projectExperiments(conn, await seedTable(conn, "chemistry_experiments", EXPERIMENTS, (e) => ({ Id: e.id, ...experimentColumns(e), ...published, Data: J(e) })));
    await conn.commit();
  } catch (e) { await conn.rollback(); throw e; }
}

async function prepare() {
  const sql = await fs.readFile(SCHEMA_FILE, "utf8");
  const conn = await pool.getConnection();
  try {
    // One API process prepares the tables at a time.
    const [[lock]] = await conn.query("SELECT GET_LOCK('chemistry_schema', 60) AS ok");
    if (!lock.ok) throw new Error("Timed out waiting for the chemistry schema lock");
    try {
      await conn.query(sql);
      await seed(conn);
    } finally { await conn.query("SELECT RELEASE_LOCK('chemistry_schema')"); }
  } finally { conn.release(); }
}

let ready = null;
/** Resolves when the tables exist and are seeded. A failure is retried by the next caller. */
export const chemistryReady = () => (ready ||= prepare().catch((e) => { ready = null; throw e; }));
