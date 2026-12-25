/** Published scientific data, cached per process and refreshed when any published record changes. */
import * as repo from "../../repositories/chemistryRepository.js";
import { createDataset } from "../../chemistry/engine/dataset.js";
import { publicExperiment } from "../../chemistry/engine/ExperimentResultEngine.js";
import { createWorld, applyAction, LabError, LIMITS } from "../../chemistry/engine/SimulationEngine.js";
import { observe } from "../../chemistry/engine/ObservationEngine.js";
import { propertyCard } from "../../chemistry/engine/ChemicalPropertiesEngine.js";
import { searchChemicals } from "../../chemistry/engine/ChemicalInventoryEngine.js";
import { filterElements } from "../../chemistry/engine/PeriodicTableEngine.js";
import { VESSELS } from "../../chemistry/data/equipment.js";
import { badRequest, notFound } from "../../lib/errors.js";

const CHECK_MS = 30_000;
let cache = null; // { version, checkedAt, ds, experiments }
let loading = null;

async function load() {
  const version = await repo.datasetVersion();
  if (cache?.version === version) { cache.checkedAt = Date.now(); return cache; }
  const [chemicals, reactions, experiments] = await Promise.all(["chemicals", "reactions", "experiments"].map(repo.publishedRecords));
  cache = {
    version, checkedAt: Date.now(),
    ds: createDataset({ chemicals: chemicals.map((r) => r.data), reactions: reactions.map((r) => r.data) }),
    experiments: new Map(experiments.map((r) => [r.data.id, r])),
  };
  return cache;
}
export async function science() {
  if (cache && Date.now() - cache.checkedAt < CHECK_MS) return cache;
  return (loading ||= load().finally(() => { loading = null; }));
}
export const invalidateScience = () => { cache = null; };

export async function listElements(query = {}) {
  const all = await repo.elementRecords();
  if (!Object.values(query).some(Boolean)) return all;
  const keep = new Set(filterElements({ query: query.search, category: query.category, group: query.group, period: query.period, minZ: query.minZ, maxZ: query.maxZ }).map((e) => e.atomicNumber));
  return all.filter((e) => keep.has(e.atomicNumber));
}
export async function getElement(id) {
  const key = String(id).toLowerCase();
  const e = (await repo.elementRecords()).find((x) => String(x.atomicNumber) === key || x.symbol.toLowerCase() === key || x.name.toLowerCase() === key);
  if (!e) throw notFound("Element not found");
  return e;
}
export const listChemicals = async (query = {}) => searchChemicals((await science()).ds.chemicals, { query: query.search, category: query.category, form: query.form, hazard: query.hazard });
export async function getChemical(id) {
  const { ds } = await science();
  const chemical = Object.hasOwn(ds.chemicalById, id) ? ds.chemicalById[id] : null;
  if (!chemical) throw notFound("Chemical not found");
  return { chemical, properties: propertyCard(chemical, ds) };
}
const lower = (s) => String(s || "").toLowerCase();
export const listReactions = async ({ type, search } = {}) =>
  (await science()).ds.reactions.filter((r) => (!type || r.type === type) && lower(`${r.name} ${r.equation}`).includes(lower(search)));
export const listExperiments = async ({ category, search } = {}) =>
  [...(await science()).experiments.values()].map((r) => r.data).filter((e) => (!category || e.category === category) && lower(`${e.title} ${e.objective}`).includes(lower(search)))
    .map(({ id, number, category: c, title, level, minutes, workspace, accuracy, objective, chemicals, equipment, unknowns }) => ({ id, number, category: c, title, level, minutes, workspace, accuracy, objective, chemicals, equipment, unknownSamples: (unknowns || []).length }));
export async function experimentRecord(id) {
  const r = (await science()).experiments.get(id);
  if (!r) throw notFound("Experiment not found");
  return r;
}
export const getExperiment = async (id) => { const r = await experimentRecord(id); return { ...publicExperiment(r.data), version: r.version }; };

/** One-off mixture calculation: additions into one container, then optional waiting time. */
export async function simulateReaction({ vesselType = "beaker100", additions, seconds = 0, pressureKPa } = {}) {
  const { ds } = await science();
  if (!Object.hasOwn(VESSELS, vesselType)) throw badRequest("Unknown container.");
  if (!Array.isArray(additions) || !additions.length || additions.length > 12) throw badRequest("Give 1 to 12 additions.");
  const wait = Math.round(Number(seconds) || 0);
  if (wait < 0 || wait > LIMITS.maxAdvance) throw badRequest(`seconds must be 0–${LIMITS.maxAdvance}.`);
  try {
    let world = createWorld();
    if (pressureKPa != null) world = applyAction(world, { type: "setPressure", kPa: pressureKPa }, ds).world;
    const added = applyAction(world, { type: "addVessel", vesselType }, ds);
    world = added.world;
    const steps = [];
    for (const a of additions) {
      world = applyAction(world, { type: "addChemical", vesselId: added.vesselId, chemicalId: a?.chemicalId, form: a?.form, amount: a?.amount, unit: a?.unit, concentration: a?.concentration }, ds).world;
      steps.push(world.lastReport);
    }
    if (wait) world = applyAction(world, { type: "advance", seconds: wait }, ds).world;
    return { supported: true, steps, observation: observe(world, added.vesselId, ds) };
  } catch (e) {
    if (e instanceof LabError) return { supported: false, level: e.level, message: e.message };
    if (/^(Enter an amount|Unknown unit|This substance)/.test(e.message)) throw badRequest(e.message);
    throw e;
  }
}
