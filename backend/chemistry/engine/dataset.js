/**
 * Builds the read-only scientific data set the engines run on. The chemical and reaction records
 * can come from the built-in data or from the owner-managed database; the thermodynamic
 * database (species, Ksp values, spectra) is code.
 */
import * as sp from "../data/species.js";
import { CHEMICALS } from "../data/chemicals.js";
import { REACTIONS, INCOMPATIBILITIES } from "../data/reactions.js";
import { solveEquilibrium } from "./EquilibriumEngine.js";

const NO_PHASES = {};
export const WATER_MOL_PER_L = 55.34;

/** Enthalpy (kJ) of an equilibrated solution relative to the components. n = moles per conc unit. */
export function enthalpyOf(eq, factor, phasesDb, species = sp.SPECIES) {
  let h = 0;
  for (const id in eq.species) h += eq.species[id] * factor * (species[id].dH || 0);
  for (const id in eq.phases) h += eq.phases[id] * factor * (phasesDb[id]?.dH || 0);
  return h;
}

const interpolate = (table, t) => {
  if (t <= table[0][0]) return table[0][1];
  for (let i = 1; i < table.length; i++) {
    const [x1, y1] = table[i], [x0, y0] = table[i - 1];
    if (t <= x1) return y0 + ((y1 - y0) * (t - x0)) / (x1 - x0);
  }
  return table[table.length - 1][1];
};
/** Solubility in g per 100 g water at a temperature, or null. */
export const solubilityAt = (chemical, tempC) => {
  const t = chemical?.forms?.solid?.solubility;
  return t ? interpolate(t, tempC) : null;
};

export function createDataset({ chemicals = CHEMICALS, reactions = REACTIONS, incompatibilities = INCOMPATIBILITIES } = {}) {
  const chemicalById = Object.fromEntries(chemicals.map((c) => [c.id, c]));
  const phases = { ...sp.PHASES };
  const stockCache = new Map();

  /** Enthalpy per mole of a dissolved chemical at concentration c (mol/L). */
  const stockEnthalpy = (chemical, c) => {
    const comp = chemical.comp || {};
    if (!Object.keys(comp).length) return 0;
    const conc = Math.max(c, 1e-6);
    const key = `${JSON.stringify(comp)}|${conc}`;
    if (!stockCache.has(key)) {
      const totals = Object.fromEntries(Object.entries(comp).map(([k, v]) => [k, v * conc]));
      stockCache.set(key, enthalpyOf(solveEquilibrium(totals, 25, { species: sp.SPECIES, phases: NO_PHASES }), 1 / conc, {}));
    }
    return stockCache.get(key);
  };

  /**
   * Soluble salts become phases too: their saturation product is the component product of a
   * solution holding exactly the tabulated solubility, so saturation and crystallisation on
   * cooling follow from the same equilibrium solver as sparingly soluble precipitates.
   */
  for (const c of chemicals) {
    const s = c.forms?.solid;
    if (!s?.solubility || !Object.keys(c.comp || {}).length) continue;
    const id = `sol:${c.id}`;
    const nodes = new Map();
    const at = (t) => {
      if (!nodes.has(t)) {
        const conc = (interpolate(s.solubility, t) / c.M) * 10;
        const totals = Object.fromEntries(Object.entries(c.comp).map(([k, v]) => [k, v * conc]));
        const eq = solveEquilibrium(totals, t, { species: sp.SPECIES, phases: NO_PHASES });
        nodes.set(t, Object.entries(c.comp).reduce((sum, [k, v]) => sum + v * Math.log(eq.free[k]), 0));
      }
      return nodes.get(t);
    };
    phases[id] = {
      nu: c.comp, label: c.formula, name: c.name.toLowerCase(), color: s.color || "#fbfbfb", rho: c.density || 2,
      texture: "crystalline", settle: 0.05, soluble: true, chemicalId: c.id,
      // Nodes every 5 deg C: smooth enough, and each needs only one solve.
      lnKspAt: (t) => { const x = Math.min(100, Math.max(0, t)); const a = Math.floor(x / 5) * 5; const b = Math.min(100, a + 5); return a === b ? at(a) : at(a) + ((at(b) - at(a)) * (x - a)) / (b - a); },
      get dH() { return stockEnthalpy(c, 0.5) - (c.dHsoln || 0); },
    };
  }

  /** The solid phase a solid chemical belongs to, or null (metals, molecular solids). */
  const solidPhaseOf = (c) => c.forms?.solid?.phase || (phases[`sol:${c.id}`] ? `sol:${c.id}` : null);
  const solidEnthalpy = (c) => { const p = solidPhaseOf(c); return p ? phases[p].dH || 0 : 0; };

  return {
    ...sp, SPECIES: sp.SPECIES, PHASES: phases, chemicals, chemicalById, reactions,
    reactionById: Object.fromEntries(reactions.map((r) => [r.id, r])), incompatibilities,
    stockEnthalpy, solidPhaseOf, solidEnthalpy,
    solve: (totals, tempC) => solveEquilibrium(totals, tempC, { species: sp.SPECIES, phases }),
    speciate: (totals, tempC = 25) => solveEquilibrium(totals, tempC, { species: sp.SPECIES, phases: NO_PHASES }),
  };
}

let builtIn = null;
export const defaultDataset = () => (builtIn ||= createDataset());
