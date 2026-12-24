/** Ksp, molar solubility and the common-ion effect. */
import { lnKspAt, saturation } from "./EquilibriumEngine.js";
import { PKW } from "./PHCalculationEngine.js";

/** Solubility product in textbook form (hydroxides written with [OH-]). */
export function ksp(phaseId, ds, tempC = 25) {
  const p = ds.PHASES[phaseId];
  return Math.exp(lnKspAt(p, tempC)) * 10 ** (PKW * Math.min(0, p.nu.H || 0));
}
/** Molar solubility of a phase in a solution with `background` component totals (mol/L). */
export function molarSolubility(phaseId, ds, background = {}, tempC = 25) {
  const p = ds.PHASES[phaseId];
  const totals = { ...background };
  for (const k in p.nu) totals[k] = (totals[k] || 0) + p.nu[k];
  return 1 - (ds.solve(totals, tempC).phases[phaseId] || 0);
}
export const saturationIndices = (free, ds, tempC = 25) => saturation(free, tempC, ds.PHASES);
