/**
 * Owner management of scientific records.
 *   draft -> validate -> approve -> publish
 * Students only ever see published records; editing a draft always sends it back to the start.
 */
import * as repo from "../../repositories/chemistryRepository.js";
import { science, invalidateScience } from "./scienceService.js";
import { createDataset } from "../../chemistry/engine/dataset.js";
import { validateChemical } from "../../chemistry/engine/ChemicalInventoryEngine.js";
import { validateReaction } from "../../chemistry/engine/StoichiometryEngine.js";
import { validateExperiment } from "../../chemistry/engine/ExperimentResultEngine.js";
import { REACTION_TYPES } from "../../chemistry/data/reactions.js";
import { REFERENCES } from "../../chemistry/data/references.js";
import { badRequest, notFound, HttpError } from "../../lib/errors.js";

const conflict = (m) => new HttpError(m, 409);
const ID = /^[a-z0-9][a-z0-9-]{1,39}$/;
function kindOf(kind) {
  if (!Object.hasOwn(repo.KINDS, kind)) throw notFound("Unknown record type");
  return kind;
}
export async function get(kind, id) {
  const r = await repo.adminGet(kindOf(kind), id);
  if (!r) throw notFound("Record not found");
  return r;
}
export const list = async (kind) => repo.adminList(kindOf(kind));

const TEXT = {
  chemicals: { name: 160, formula: 120, category: 40 },
  reactions: { name: 200, type: 40, equation: 500 },
  experiments: { title: 200, objective: 1000, category: 40 },
};
/** Enough structure to store a draft and fill its columns; the science is checked by validate. */
async function checkShape(kind, data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) throw badRequest("Send the record as an object.");
  if (!ID.test(data.id || "")) throw badRequest("Id must be 2–40 lowercase letters, digits or hyphens.");
  if (JSON.stringify(data).length > 300_000) throw badRequest("The record is too large.");
  for (const [k, max] of Object.entries(TEXT[kind])) if (typeof data[k] !== "string" || !data[k].trim() || data[k].length > max) throw badRequest(`${k} is required (up to ${max} characters).`);
  if (kind === "reactions" && !["calculated", "approximate", "qualitative"].includes(data.accuracy)) throw badRequest("Choose an accuracy level.");
  if (kind === "experiments") {
    if (!Number.isInteger(data.number)) throw badRequest("Experiment number is required.");
    if (!(await repo.categories({ all: true })).some((c) => c.id === data.category)) throw badRequest("Unknown experiment category.");
  }
}

export async function create(kind, data, actor) {
  await checkShape(kindOf(kind), data);
  try { await repo.createDraft(kind, data, actor); } catch (e) { if (e.code === "ER_DUP_ENTRY") throw conflict("A record with this id already exists."); throw e; }
  return get(kind, data.id);
}
export async function update(kind, id, body, actor) {
  await get(kind, id);
  const data = { ...body, id };
  await checkShape(kind, data);
  await repo.saveDraft(kind, id, data, actor);
  return get(kind, id);
}

/** Runs published experiments a change could affect against the changed data set. */
async function regression(ds, experiments, errors) {
  for (const { data } of experiments) {
    const r = await validateExperiment(data, ds);
    if (!r.ok) errors.push(`Published experiment "${data.title}" would stop working: ${r.errors[0]}`);
  }
}
async function checkScience(kind, data) {
  const { ds, experiments } = await science();
  const replace = (all) => [...all.filter((x) => x.id !== data.id), data];
  let report;
  try {
    if (kind === "experiments") {
      report = await validateExperiment(data, ds);
      const known = new Set((await repo.equipment()).map((x) => x.id));
      for (const id of data.equipment || []) if (!known.has(id)) report.errors.push(`Equipment "${id}" does not exist.`);
    } else if (kind === "chemicals") {
      report = validateChemical(data);
      const uses = (e) => e.data.chemicals.includes(data.id) || (e.data.unknowns || []).some((u) => [].concat(u.base).includes(data.id));
      if (report.ok) await regression(createDataset({ chemicals: replace(ds.chemicals), reactions: ds.reactions }), [...experiments.values()].filter(uses), report.errors);
    } else {
      report = validateReaction(data, { types: REACTION_TYPES, references: REFERENCES });
      if (report.ok) await regression(createDataset({ chemicals: ds.chemicals, reactions: replace(ds.reactions) }), [...experiments.values()], report.errors);
    }
  } catch (e) { report = { errors: [`The record could not be checked: ${e.message}`] }; }
  return { ok: !report.errors.length, errors: report.errors, warnings: report.warnings || [], checkedAt: new Date().toISOString() };
}

const ACTIONS = {
  async validate(kind, { id, draft }) {
    if (!draft) throw conflict("There is no draft to validate.");
    const hash = await repo.draftHash(kind, id);
    const report = await checkScience(kind, (await get(kind, id)).draft);
    if (!(await repo.setReview(kind, id, { from: ["DRAFT", "VALIDATED", "APPROVED"], to: report.ok ? "VALIDATED" : "DRAFT", draft: hash, report }))) throw conflict("The draft was edited while it was being checked. Validate it again.");
  },
  async approve(kind, { id }, actor) {
    if (!(await repo.setReview(kind, id, { from: ["VALIDATED"], to: "APPROVED", draft: await repo.draftHash(kind, id), actor }))) throw conflict("Only a validated draft can be approved.");
  },
  async publish(kind, { id, draft, data }, actor) {
    const done = draft || !data ? await repo.publish(kind, id, actor) : await repo.setStatus(kind, id, "PUBLISHED", actor);
    if (!done) throw conflict("Validate and approve the draft before publishing it.");
  },
  async unpublish(kind, { id, data }, actor) {
    if (!data) throw conflict("This record has not been published.");
    if (kind === "chemicals") {
      const used = await repo.experimentsUsing(id);
      if (used.length) throw conflict(`Used by published experiments: ${used.slice(0, 5).map((e) => e.title).join(", ")}.`);
    }
    if (kind === "reactions") {
      const { ds, experiments } = await science();
      const errors = [];
      await regression(createDataset({ chemicals: ds.chemicals, reactions: ds.reactions.filter((r) => r.id !== id) }), [...experiments.values()], errors);
      if (errors.length) throw conflict(errors[0]);
    }
    await repo.setStatus(kind, id, "RETIRED", actor);
  },
  async discard(kind, { id, data }) {
    if (!data) throw conflict("This record has never been published, so its draft is its only content.");
    await repo.discardDraft(kind, id);
  },
};
export async function act(kind, id, action, actor) {
  if (!Object.hasOwn(ACTIONS, action)) throw notFound("Unknown action");
  await ACTIONS[action](kind, await get(kind, id), actor);
  invalidateScience();
  return get(kind, id);
}

export async function saveCategory(body, actor) {
  const id = String(body?.id || "").trim(), name = String(body?.name || "").trim();
  if (!ID.test(id) || !name || name.length > 120) throw badRequest("A category needs an id and a name.");
  const isActive = body.isActive === false ? 0 : 1;
  if (!isActive && (await repo.publishedInCategory(id))) throw conflict("Unpublish or move the experiments of this category first.");
  await repo.saveCategory({ Id: id, Name: name, Description: String(body.description || "").slice(0, 500), DisplayOrder: Math.round(Number(body.displayOrder) || 0), IsActive: isActive }, actor);
  return repo.categories({ all: true });
}
/** Capacity and shape belong to the 3D model and the volume calculation, so only text and visibility are editable. */
export async function saveEquipment(id, body, actor) {
  const name = String(body?.name || "").trim();
  if (!name || name.length > 120) throw badRequest("Name is required.");
  await repo.updateEquipment(id, { Name: name, Description: String(body.description || "").slice(0, 500), IsActive: body.isActive === false ? 0 : 1 }, actor);
  return repo.equipment({ all: true });
}
export async function overview() {
  const [chemicals, reactions, experiments, categories, equipment, activity] = await Promise.all([
    list("chemicals"), list("reactions"), list("experiments"), repo.categories({ all: true }), repo.equipment({ all: true }), repo.summary(null)]);
  const count = (l) => ({ total: l.length, published: l.filter((x) => x.status === "PUBLISHED").length, pending: l.filter((x) => x.hasDraft).length });
  return { chemicals: count(chemicals), reactions: count(reactions), experiments: count(experiments), categories, equipment, activity };
}
