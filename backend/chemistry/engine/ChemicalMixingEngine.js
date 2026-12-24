/**
 * Vessel state and the operations that change its contents. A vessel stores component totals
 * (moles), non-ionic molecules, undissolved solids, reaction solids and a heat-content baseline;
 * `eq` is the latest equilibrium solution. Everything displayed or measured derives from this.
 */
import { MOLECULES, REACTION_SOLIDS, COMPONENTS } from "../data/species.js";
import { WATER_MOL_PER_L, enthalpyOf, solubilityAt } from "./dataset.js";
import { VESSELS } from "../data/equipment.js";

const EMPTY_EQ = { free: {}, species: {}, phases: {}, pH: null };
const add = (o, k, v) => { o[k] = (o[k] || 0) + v; if (Math.abs(o[k]) < 1e-15) delete o[k]; };

export function createVessel(id, type, extra = {}) {
  const spec = VESSELS[type];
  if (!spec) throw new Error(`Unknown container "${type}".`);
  return {
    id, type, label: extra.label || spec.name, capacityMl: spec.capacityMl, station: "bench", x: 0, z: 0,
    solMl: 0, waterMol: 0, totals: {}, mol: {}, und: {}, rs: {}, ind: {}, tempC: 25, E: 0, eqTemp: 25, eq: EMPTY_EQ,
    gasPending: {}, gasEvolved: {}, gasRate: {}, suspended: {}, crystals: 0, added: [], extents: {}, ignited: false, boiling: false, boilingPoint: null,
    stirBar: false, handStir: 0, stir: 0, mixed: 1, peakC: 25, minC: 25, ...extra,
  };
}

/** Water-insoluble organics above their solubility form a separate layer (moles by molecule). */
export function organicLayer(v) {
  const layer = {};
  if (v.waterMol * 18 < 0.5 * v.solMl || v.waterMol <= 0) return layer;
  for (const id in v.mol) {
    const m = MOLECULES[id];
    if (m.solubility == null || !m.density) continue;
    const dissolved = (m.solubility * v.waterMol * 0.18015) / m.M;
    if (v.mol[id] > dissolved * 1.0001) layer[id] = v.mol[id] - dissolved;
  }
  return layer;
}

export function volumes(v) {
  const layer = organicLayer(v);
  let layerMl = 0, dissolvedMl = 0;
  for (const id in v.mol) {
    const m = MOLECULES[id];
    if (m.solubility == null || !m.density) continue;
    layerMl += ((layer[id] || 0) * m.M) / m.density;
    dissolvedMl += ((v.mol[id] - (layer[id] || 0)) * m.M) / m.density;
  }
  // Dense organics sink below water.
  let layerMass = 0;
  for (const id in layer) layerMass += layer[id] * MOLECULES[id].M;
  return { aqMl: v.solMl + dissolvedMl, layerMl, totalMl: v.solMl + dissolvedMl + layerMl, layerDensity: layerMl ? layerMass / layerMl : 0 };
}

export const isAqueous = (v) => v.solMl > 0.05 && v.waterMol * 18.015 >= 0.5 * v.solMl;
export const isDry = (v) => volumes(v).totalMl < 0.05;

export function heatCapacity(v, ds) {
  let c = v.waterMol * 75.3;
  for (const id in v.mol) if (MOLECULES[id].density) c += v.mol[id] * MOLECULES[id].M * 2.1;
  for (const id in v.und) c += v.und[id] * (ds.chemicalById[id]?.M || 100) * 0.85;
  for (const id in v.rs) c += v.rs[id] * REACTION_SOLIDS[id].M * 0.5;
  if (!isAqueous(v)) c += (v.totals.Ac || 0) * 124;
  return Math.max(c, 4);
}

/** Moles of a component held in precipitated phases. */
export function precipitated(v, component, ds) {
  let n = 0;
  for (const id in v.eq.phases) n += (ds.PHASES[id].nu[component] || 0) * v.eq.phases[id];
  return n;
}

/** Concentration view (mol/L) of the solution, used for colour, conductivity and rate laws. */
export function solutionState(v) {
  const L = Math.max(volumes(v).aqMl, 0.05) / 1000;
  const mol = {}, ind = {};
  const layer = organicLayer(v);
  for (const id in v.mol) mol[id] = (v.mol[id] - (layer[id] || 0)) / L;
  for (const id in v.ind) ind[id] = v.ind[id] / L;
  return { free: v.eq.free, species: v.eq.species, mol, ind, pH: v.eq.pH, L };
}

/**
 * Re-solves the aqueous equilibrium and converts the change in chemical enthalpy to heat.
 * `heat: false` re-baselines without heat (used after kinetic steps that carry their own dH).
 */
export function equilibrate(v, ds, { heat = true } = {}) {
  if (!isAqueous(v)) {
    const L = Math.max(v.solMl, 0.05) / 1000;
    const free = {};
    for (const k in v.totals) if (k !== "H" && v.totals[k] > 0) free[k] = v.totals[k] / L;
    v.eq = { free, species: {}, phases: v.solMl > 0.05 ? {} : v.eq.phases, pH: null };
    v.eqTemp = v.tempC;
    return;
  }
  const solve = () => {
    const L = Math.max(volumes(v).aqMl, 0.2) / 1000;
    const conc = {};
    for (const k in v.totals) conc[k] = v.totals[k] / L;
    const eq = ds.solve(conc, Math.min(100, Math.max(0, v.tempC)));
    const phases = {};
    for (const id in eq.phases) phases[id] = eq.phases[id] * L;
    return { eq: { free: eq.free, species: eq.species, phases, pH: eq.pH }, L };
  };
  const energy = ({ eq, L }) => { let h = enthalpyOf({ species: eq.species, phases: {} }, L, ds.PHASES); for (const id in eq.phases) h += eq.phases[id] * (ds.PHASES[id].dH || 0); return h; };
  let r = solve();
  if (heat) {
    // The heat shifts temperature, which shifts the constants; two passes settle it.
    const start = v.tempC, Cp = heatCapacity(v, ds);
    for (let i = 0; i < 2; i++) {
      v.tempC = start + ((v.E - energy(r)) * 1000) / Cp;
      if (Math.abs(v.tempC - start) < 0.3) break;
      r = solve();
    }
  }
  v.E = energy(r);
  const co2 = r.eq.phases.CO2g || 0;
  if (co2 > 0) {
    // CO2 beyond saturation leaves; it is released as bubbles over the next seconds.
    v.totals.CO3 -= co2; v.totals.H = (v.totals.H || 0) - 2 * co2;
    v.E -= co2 * ds.PHASES.CO2g.dH;
    if (v.totals.CO3 < 1e-15) delete v.totals.CO3;
    add(v.gasPending, "CO2", co2);
    delete r.eq.phases.CO2g;
  }
  // Newly formed solid starts suspended.
  for (const id in r.eq.phases) {
    const before = v.eq.phases[id] || 0, now = r.eq.phases[id];
    if (now > before) v.suspended[id] = Math.min(1, ((v.suspended[id] || 0) * before + (now - before)) / now);
  }
  for (const id in v.suspended) if (!(id in r.eq.phases) && !(id in v.rs)) delete v.suspended[id];
  v.eq = r.eq;
  v.eqTemp = v.tempC;
}

/** Contents of one dispensed portion, in the same shape as a vessel's contents. */
export function makePortion(chemical, ds, { form, ml = 0, mol = 0, concentration, drops = 0 }, ambientC = 25) {
  const p = { solMl: 0, waterMol: 0, totals: {}, mol: {}, und: {}, ind: {}, E: 0, tempC: ambientC, heat: 0, moles: mol };
  if (form === "solution") {
    const n = (concentration * ml) / 1000;
    p.moles = n;
    p.solMl = ml;
    const rho = 1 + Math.max(0, (chemical.density || 1) - 1) * Math.min(1, concentration / (chemical.forms.solution.max || 1)) * (chemical.forms.solution.max >= 10 ? 1 : 0.05);
    p.waterMol = Math.max(0, chemical.forms.solution.max >= 10 && chemical.M ? (rho * ml - n * chemical.M) / 18.015 : (ml / 1000) * WATER_MOL_PER_L);
    for (const k in chemical.comp) p.totals[k] = chemical.comp[k] * n;
    for (const k in chemical.mol || {}) p.mol[k] = chemical.mol[k] * n;
    for (const [k, c] of Object.entries(chemical.forms.solution.extra || {})) p.totals[k] = (p.totals[k] || 0) + (c * ml) / 1000;
    p.E = n * ds.stockEnthalpy(chemical, concentration);
    if (chemical.dHdilution) p.heat = -chemical.dHdilution * n * (concentration / 18) ** 2;
  } else if (form === "liquid") {
    if (chemical.id === "water") { p.solMl = ml; p.waterMol = (ml / 1000) * WATER_MOL_PER_L; p.moles = p.waterMol; }
    else {
      const n = (ml * chemical.density) / chemical.M;
      p.moles = n;
      for (const k in chemical.comp) p.totals[k] = chemical.comp[k] * n;
      for (const k in chemical.mol || {}) p.mol[k] = chemical.mol[k] * n;
      const limited = Object.keys(chemical.mol || {}).some((k) => MOLECULES[k].solubility != null);
      if (!limited) p.solMl = ml;
      p.E = Object.keys(chemical.comp).length ? n * ds.stockEnthalpy(chemical, 1) : 0;
    }
  } else if (form === "solid") {
    if (chemical.forms.solid.solid) p.rs = { [chemical.forms.solid.solid]: mol };
    else p.und[chemical.id] = mol;
  } else if (form === "gas") {
    const n = ml / 24465;
    p.moles = n;
    for (const k in chemical.comp) p.totals[k] = chemical.comp[k] * n;
    p.E = n * (ds.PHASES.CO2g.dH || 0);
  } else if (form === "drops") {
    p.solMl = drops * chemical.forms.drops.dropMl;
    p.waterMol = (p.solMl / 1000) * WATER_MOL_PER_L;
    for (const k in chemical.indicator) p.ind[k] = chemical.indicator[k] * drops;
  }
  return p;
}

/** Pours a portion into a vessel: moles add, temperatures mix by heat capacity. */
export function pourIn(v, p, ds) {
  const Cv = volumes(v).totalMl > 0 || Object.keys(v.und).length ? heatCapacity(v, ds) : 0;
  const tmp = { ...p, rs: p.rs || {}, totals: p.totals };
  const Cp = heatCapacity(tmp, ds);
  const hadLiquid = volumes(v).totalMl > 0.5;
  v.tempC = Cv ? (v.tempC * Cv + p.tempC * Cp) / (Cv + Cp) : p.tempC;
  v.solMl += p.solMl;
  v.waterMol += p.waterMol;
  for (const f of ["totals", "mol", "und", "ind", "rs"]) for (const k in p[f] || {}) add(v[f], k, p[f][k]);
  for (const k in p.rs || {}) if (!(k in v.suspended)) v.suspended[k] = 0;
  v.E += p.E;
  if (p.heat) v.tempC += (p.heat * 1000) / heatCapacity(v, ds);
  if (hadLiquid && p.solMl > 0) v.mixed = Math.min(v.mixed, 0.35);
}

/**
 * Takes a volume out of a vessel. Dissolved matter leaves in proportion; suspended solid follows
 * the liquid, settled solid stays unless `withSolids`. `from: "bottom"` drains the denser layer first.
 */
export function drawPortion(v, ml, ds, { withSolids = false, filtered = false, from = "mixed" } = {}) {
  const vol = volumes(v);
  const take = Math.min(ml, vol.totalMl);
  const p = { solMl: 0, waterMol: 0, totals: {}, mol: {}, und: {}, ind: {}, rs: {}, E: 0, tempC: v.tempC, takenMl: take, solids: {} };
  if (take <= 0) return p;
  const layer = organicLayer(v);
  let aq = take * (vol.aqMl / vol.totalMl), org = take - aq;
  if (from === "bottom" && vol.layerMl > 0) {
    const aqFirst = vol.layerDensity < 1;
    if (aqFirst) { aq = Math.min(take, vol.aqMl); org = take - aq; } else { org = Math.min(take, vol.layerMl); aq = take - org; }
  }
  const fa = vol.aqMl > 0 ? aq / vol.aqMl : 0;
  const fo = vol.layerMl > 0 ? org / vol.layerMl : 0;
  const solidFraction = (id) => (filtered ? 0 : withSolids ? fa : fa * Math.max(0, v.suspended[id] ?? 0));

  for (const k in v.totals) {
    let solid = 0, solidMoved = 0;
    for (const id in v.eq.phases) {
      const nu = ds.PHASES[id].nu[k];
      if (!nu) continue;
      solid += nu * v.eq.phases[id];
      solidMoved += nu * v.eq.phases[id] * solidFraction(id);
    }
    const n = (v.totals[k] - solid) * fa + solidMoved;
    p.totals[k] = n;
    v.totals[k] -= n;
    if (k !== "H" && v.totals[k] < 1e-14) delete v.totals[k];
  }
  const eMoved = { solution: 0, solid: 0 };
  let solidE = 0;
  for (const id in v.eq.phases) {
    const f = solidFraction(id), dH = ds.PHASES[id].dH || 0;
    solidE += v.eq.phases[id] * dH;
    eMoved.solid += v.eq.phases[id] * f * dH;
    p.solids[id] = v.eq.phases[id] * f;
  }
  eMoved.solution = (v.E - solidE) * fa;
  p.E = eMoved.solution + eMoved.solid;
  v.E -= p.E;
  for (const k in v.mol) {
    const inLayer = layer[k] || 0;
    const n = (v.mol[k] - inLayer) * fa + inLayer * fo;
    if (n > 0) { p.mol[k] = n; v.mol[k] -= n; if (v.mol[k] < 1e-14) delete v.mol[k]; }
  }
  for (const k in v.ind) { p.ind[k] = v.ind[k] * fa; v.ind[k] -= p.ind[k]; if (v.ind[k] < 1e-16) delete v.ind[k]; }
  for (const k in v.rs) {
    const f = REACTION_SOLIDS[k].metal && !withSolids ? 0 : solidFraction(k);
    if (f > 0) { p.rs[k] = v.rs[k] * f; v.rs[k] -= p.rs[k]; if (v.rs[k] < 1e-14) delete v.rs[k]; }
  }
  if (withSolids) for (const k in v.und) { p.und[k] = v.und[k] * fa; v.und[k] -= p.und[k]; if (v.und[k] < 1e-14) delete v.und[k]; }
  p.solMl = v.solMl * fa;
  p.waterMol = v.waterMol * fa;
  v.solMl -= p.solMl;
  v.waterMol -= p.waterMol;
  if (v.solMl < 0.02) { v.solMl = 0; v.waterMol = 0; if (!withSolids) keepResidue(v, ds); else v.totals = {}; }
  p.suspended = Object.fromEntries(Object.keys({ ...p.solids, ...p.rs }).map((id) => [id, 1]));
  return p;
}

/** When the liquid is gone, phases become dry solids with their original identity. */
export function keepResidue(v, ds) {
  const phases = {};
  for (const id in v.eq.phases) if (v.eq.phases[id] > 1e-9) phases[id] = v.eq.phases[id];
  const totals = {};
  for (const id in phases) for (const [k, nu] of Object.entries(ds.PHASES[id].nu)) add(totals, k, nu * phases[id]);
  v.totals = totals;
  v.eq = { free: {}, species: {}, phases, pH: null };
  v.E = Object.keys(phases).reduce((s, id) => s + phases[id] * (ds.PHASES[id].dH || 0), 0);
}

/** Releases undissolved solids into solution. Returns true when the solution changed. */
export function dissolve(v, ds, dt) {
  if (!isAqueous(v)) return false;
  let changed = false;
  for (const id in v.und) {
    const c = ds.chemicalById[id];
    const phase = ds.solidPhaseOf(c);
    const n = v.und[id];
    // At saturation the solid just sits there.
    if (phase && v.eq.phases[phase] > 1e-9) continue;
    if (!phase) {
      const limit = (solubilityAt(c, v.tempC) / c.M) * v.waterMol * 0.18015;
      const key = Object.keys(c.mol)[0];
      if ((v.mol[key] || 0) >= limit) continue;
    }
    const k = 0.03 * (1 + 5 * v.stir) * Math.max(0.3, 1 + (v.tempC - 25) / 40);
    const d = n < 2e-6 ? n : Math.min(n, n * (1 - Math.exp(-k * dt)) + 1e-6 * dt);
    for (const q in c.comp) add(v.totals, q, c.comp[q] * d);
    for (const q in c.mol || {}) add(v.mol, q, c.mol[q] * d);
    v.E += d * ds.solidEnthalpy(c);
    if (!phase && c.dHsoln) v.tempC -= (d * c.dHsoln * 1000) / heatCapacity(v, ds);
    v.und[id] -= d;
    if (v.und[id] < 1e-12) delete v.und[id];
    changed = true;
  }
  return changed;
}

/** Below about 30 umol per litre a precipitate is not visible; hydrolysis traces fall here. */
export const VISIBLE_MOL_PER_L = 3e-5;

/** Smallest amount (mol) of a phase that would be noticed. Hydroxide from trace hydrolysis of a metal salt stays in solution as polynuclear ions in practice, so under 0.5% of the metal is ignored. */
export function visibleLimit(phase, totals, L) {
  const metal = phase.nu.H < 0 ? Object.keys(phase.nu).find((k) => k !== "H") : null;
  return Math.max(1e-8, L * VISIBLE_MOL_PER_L, metal ? 0.005 * (totals[metal] || 0) : 0);
}

/** All solids in a vessel as [{ id, label, name, color, mol, grams, suspended, kind }]. */
export function solids(v, ds) {
  const out = [];
  const L = volumes(v).aqMl / 1000;
  for (const id in v.eq.phases) {
    const p = ds.PHASES[id], mol = v.eq.phases[id];
    if (mol < visibleLimit(p, v.totals, L)) continue;
    const M = Object.entries(p.nu).reduce((s, [k, nu]) => s + (k === "H" && nu < 0 ? -nu * 17.007 : nu * COMPONENTS[k].M), 0);
    out.push({ id, label: p.label, name: p.name, color: p.color, mol, grams: mol * M, rho: p.rho, suspended: v.suspended[id] || 0, texture: p.texture || "powder", kind: p.soluble ? "crystals" : "precipitate" });
  }
  for (const id in v.rs) {
    const r = REACTION_SOLIDS[id];
    if (v.rs[id] < 1e-8) continue;
    out.push({ id, label: r.label, name: r.name, color: r.color, mol: v.rs[id], grams: v.rs[id] * r.M, rho: r.rho, suspended: v.suspended[id] || 0, texture: r.metal ? "metal" : "powder", mirror: r.mirror, scatter: r.scatter, kind: r.metal ? "metal" : "solid" });
  }
  for (const id in v.und) {
    const c = ds.chemicalById[id];
    if (v.und[id] < 1e-8) continue;
    const phaseId = ds.solidPhaseOf(c), phase = ds.PHASES[phaseId];
    // Crystals of the same substance that came out of solution are one solid to the eye.
    const same = out.find((s) => s.id === phaseId);
    if (same) { same.mol += v.und[id]; same.grams += v.und[id] * c.M; same.suspended *= 0.5; continue; }
    out.push({ id: `und:${id}`, label: c.formula, name: `${c.name.toLowerCase()} (undissolved)`, color: c.forms.solid.color || phase?.color || "#f5f5f5", mol: v.und[id], grams: v.und[id] * c.M, rho: c.density || 2, suspended: 0, texture: "crystalline", kind: "undissolved" });
  }
  return out;
}

export const contentsMass = (v, ds) => {
  let m = v.waterMol * 18.015 + solids(v, ds).filter((s) => s.kind !== "precipitate" && s.kind !== "crystals").reduce((s, x) => s + x.grams, 0);
  for (const k in v.totals) m += v.totals[k] * COMPONENTS[k].M;
  for (const k in v.mol) m += v.mol[k] * MOLECULES[k].M;
  return m;
};
