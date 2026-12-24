/** Heat transfer between stations, vessels and the room, plus evaporation and distillation. */
import { STATIONS } from "../data/equipment.js";
import { heatCapacity, volumes, organicLayer, isAqueous, keepResidue } from "./ChemicalMixingEngine.js";
import { vaporise, vapourVolumeMl } from "./PhaseTransitionEngine.js";

const LOSS_UA = 0.12; // W/K, open glass vessel to room air

/** Ramps a heater towards its set point. */
export function stepStation(station, id, dt, ambientC) {
  const spec = STATIONS[id];
  if (spec.fixed != null) { station.tempC = spec.fixed; return; }
  if (!spec.max) return;
  const target = station.on ? Math.min(spec.max, Math.max(spec.min, station.setC)) : ambientC;
  const rate = (target > station.tempC ? spec.ramp : spec.cool) * dt;
  station.tempC = Math.abs(target - station.tempC) <= rate ? target : station.tempC + Math.sign(target - station.tempC) * rate;
}

/** Liquid description for the vapour-liquid calculations. */
export function liquidOf(v) {
  let solute = 0;
  if (isAqueous(v)) {
    const L = volumes(v).aqMl / 1000;
    for (const k in v.eq.free) if (k !== "NH3" && k !== "I2") solute += v.eq.free[k] * L;
    for (const k in v.eq.species) solute += v.eq.species[k] * L;
  }
  const acetic = isAqueous(v) ? 0 : Math.min(v.totals.Ac || 0, Math.max(0, v.totals.H || 0));
  return { waterMol: v.waterMol, mol: v.mol, soluteMol: solute, aceticMol: acetic, layer: organicLayer(v) };
}

/** Heating power (W) currently delivered; 0 when the vessel is not on an active station. */
export const heatFlux = (v, stations) => { const s = STATIONS[v.station]; return s?.ua ? s.ua * (stations[v.station].tempC - v.tempC) : 0; };

/**
 * Advances a vessel's temperature by dt using the exact exponential solution (stable for small,
 * dry vessels), then removes vapour. Returns the vapour for a condenser to collect.
 */
export function stepTemperature(v, world, ds, dt) {
  const spec = STATIONS[v.station];
  const Cp = heatCapacity(v, ds);
  const uaS = spec?.ua ? spec.ua : 0;
  const Ts = uaS ? world.stations[v.station].tempC : world.ambientC;
  const ua = uaS + LOSS_UA;
  const Teq = (uaS * Ts + LOSS_UA * world.ambientC) / ua;
  if (!v.ignited || v.solMl <= 0) v.tempC = Teq + (v.tempC - Teq) * Math.exp((-ua * dt) / Cp);
  v.boiling = false;
  let vapour = {};
  v.peakC = Math.max(v.peakC, v.tempC);
  if (volumes(v).totalMl > 0.01) {
    const r = vaporise(liquidOf(v), v.tempC, Cp, dt, world.pressureKPa);
    v.tempC = r.tempC;
    v.peakC = Math.max(v.peakC, v.tempC);
    v.minC = Math.min(v.minC, v.tempC);
    v.boiling = r.boiling;
    if (r.bubblePoint != null) v.boilingPoint = r.bubblePoint;
    vapour = r.vapour;
    if (v.reflux && v.station !== "distillation") return {}; // the condenser returns the vapour
    for (const id in vapour) {
      const n = vapour[id];
      if (!(n > 0)) continue;
      if (id === "H2O") { v.waterMol = Math.max(0, v.waterMol - n); v.solMl = Math.max(0, v.solMl - vapourVolumeMl(id, n)); }
      else if (id === "HAc") { v.totals.Ac -= n; v.totals.H -= n; v.solMl = Math.max(0, v.solMl - vapourVolumeMl(id, n)); }
      else { v.mol[id] = Math.max(0, (v.mol[id] || 0) - n); if (v.mol[id] < 1e-12) delete v.mol[id]; if (ds.MOLECULES[id].solubility == null) v.solMl = Math.max(0, v.solMl - vapourVolumeMl(id, n)); }
      v.dirty = true;
    }
    if (v.solMl < 0.1 && v.solMl > 0 && Object.values(vapour).some((n) => n > 0)) { v.solMl = 0; v.waterMol = 0; keepResidue(v, ds); }
  }
  return vapour;
}
