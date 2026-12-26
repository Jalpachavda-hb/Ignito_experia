/** Rules for drag and drop and for the equivalent menu actions. */
import { STATIONS } from "../data/equipment.js";
import { volumes } from "./ChemicalMixingEngine.js";
import { applyAction, LabError } from "./SimulationEngine.js";
import { dispensingOptions } from "./ChemicalInventoryEngine.js";

const free = (world, id, vesselId) => !world.stations[id].vesselId || world.stations[id].vesselId === vesselId;
/** Stations that can take a vessel right now. */
export const stationsFor = (world, vesselId) =>
  Object.entries(STATIONS).filter(([id, s]) => s.accepts.includes(world.vessels[vesselId].type) && free(world, id, vesselId)).map(([id, s]) => ({ id, name: s.name }));

/** Quick test used to highlight targets during a drag. item: { kind: "chemical"|"vessel", ... }, target: { vesselId } | { station } | { bench } */
export function canDrop(world, item, target, ds) {
  const to = target.vesselId ? world.vessels[target.vesselId] : null;
  if (item.kind === "chemical") {
    if (!to) return { ok: false, reason: "Drop chemicals into a container." };
    const c = ds.chemicalById[item.chemicalId];
    if (!c) return { ok: false, reason: "That chemical is not in the inventory." };
    if (dispensingOptions(c)[0].form !== "solid" && to.capacityMl - volumes(to).totalMl < 0.05) return { ok: false, reason: "This container is full." };
    if (to.type === "burette" && !c.forms.solution && c.id !== "water") return { ok: false, reason: "Only solutions go in a burette." };
    return { ok: true };
  }
  const from = world.vessels[item.vesselId];
  if (!from) return { ok: false };
  if (to) {
    if (to === from) return { ok: false };
    if (volumes(from).totalMl < 0.005) return { ok: false, reason: "There is nothing to pour." };
    return volumes(to).totalMl < to.capacityMl - 0.05 ? { ok: true } : { ok: false, reason: "This container is full." };
  }
  if (target.station) return stationsFor(world, item.vesselId).some((s) => s.id === target.station) ? { ok: true } : { ok: false, reason: `It does not fit on the ${STATIONS[target.station].name.toLowerCase()}, or the station is in use.` };
  return { ok: Boolean(target.bench) };
}

/** Full dry run of an action; the world is left unchanged. */
export function validateAction(world, action, ds) {
  try { applyAction(structuredClone(world), action, ds); return { ok: true }; }
  catch (e) { if (!(e instanceof LabError)) throw e; return { ok: false, level: e.level, message: e.message }; }
}
