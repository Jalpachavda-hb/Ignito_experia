/**
 * Owner overrides for the 3D Science Lab simulations (science_simulation_settings).
 * The table is created additively on first use; it never touches other tables.
 */
import fs from "fs/promises";
import pool from "../lib/mysql.js";
import { SIMULATIONS, findSimulation, summarize } from "../science/catalog.js";
import { badRequest, notFound } from "../lib/errors.js";

const SCHEMA_FILE = new URL("../database/schema/009_science_simulations.sql", import.meta.url);
const MAX_DESCRIPTION = 2000;

let ready = null;
export const scienceReady = () => (ready ||= (async () => {
  const sql = await fs.readFile(SCHEMA_FILE, "utf8");
  await pool.query(sql);
})().catch((err) => { ready = null; throw err; }));

const rowToSetting = (r) => ({
  simId: r.SimId, subject: r.Subject, isActive: Boolean(r.IsActive), description: r.Description ?? null,
  updatedBy: r.UpdatedBy ?? null, updatedAt: r.UpdatedAt ?? null,
});

/** Validates an owner update; returns only the fields that were supplied. */
export function normalizeSettingInput(simId, body) {
  const sim = findSimulation(String(simId || ""));
  if (!sim) throw notFound("Simulation not found");
  const out = { simId: sim.id, subject: sim.subject };
  if (body?.isActive !== undefined) {
    if (typeof body.isActive !== "boolean") throw badRequest("isActive must be true or false");
    out.isActive = body.isActive;
  }
  if (body?.description !== undefined) {
    if (body.description !== null && typeof body.description !== "string") throw badRequest("description must be text or null");
    const d = body.description === null ? null : body.description.trim();
    if (d && d.length > MAX_DESCRIPTION) throw badRequest(`description must be at most ${MAX_DESCRIPTION} characters`);
    out.description = d || null; // empty text reverts to the catalogue summary
  }
  if (out.isActive === undefined && out.description === undefined) throw badRequest("Nothing to update: send isActive and/or description");
  return out;
}

/** Joins the catalogue with stored overrides; simulations without a row are active with the catalogue summary. */
export function mergeSettings(simulations, rows) {
  const byId = new Map(rows.map((r) => [r.simId, r]));
  return simulations.map((s) => {
    const o = byId.get(s.id);
    return { ...summarize(s), isActive: o ? o.isActive : true, description: o?.description ?? null, updatedBy: o?.updatedBy ?? null, updatedAt: o?.updatedAt ?? null };
  });
}

export async function listSettings() {
  await scienceReady();
  const [rows] = await pool.query("SELECT SimId, Subject, IsActive, Description, UpdatedBy, UpdatedAt FROM science_simulation_settings");
  return rows.map(rowToSetting);
}

export async function listSimulationsForOwner() {
  return mergeSettings(SIMULATIONS, await listSettings());
}

export async function updateSetting(simId, body, actor) {
  const input = normalizeSettingInput(simId, body);
  await scienceReady();
  const [[existing]] = await pool.query("SELECT IsActive, Description FROM science_simulation_settings WHERE SimId = ?", [input.simId]);
  const isActive = input.isActive ?? (existing ? Boolean(existing.IsActive) : true);
  const description = input.description !== undefined ? input.description : existing?.Description ?? null;
  await pool.query(
    `INSERT INTO science_simulation_settings (SimId, Subject, IsActive, Description, UpdatedBy) VALUES (?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE Subject = VALUES(Subject), IsActive = VALUES(IsActive), Description = VALUES(Description), UpdatedBy = VALUES(UpdatedBy)`,
    [input.simId, input.subject, isActive ? 1 : 0, description, String(actor).slice(0, 80)],
  );
  const [[row]] = await pool.query("SELECT SimId, Subject, IsActive, Description, UpdatedBy, UpdatedAt FROM science_simulation_settings WHERE SimId = ?", [input.simId]);
  return mergeSettings([findSimulation(input.simId)], [rowToSetting(row)])[0];
}
