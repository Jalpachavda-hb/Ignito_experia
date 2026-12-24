/** Property card of a chemical at stated conditions. */
import { solubilityAt } from "./dataset.js";
import { physicalState } from "./PhaseTransitionEngine.js";
import { solutionPh } from "./PHCalculationEngine.js";

export function propertyCard(chemical, ds, tempC = 25) {
  const phase = ds.PHASES[ds.solidPhaseOf(chemical)];
  const { solution, solid, liquid, gas } = chemical.forms;
  const reagentOnly = Object.keys(chemical.mol || {}).some((k) => k === "CuCit" || k === "AgTol");
  return {
    id: chemical.id, name: chemical.name, formula: chemical.formula, cas: chemical.cas, category: chemical.category, molarMass: chemical.M,
    state: gas ? "gas" : solution && !solid && !liquid ? "aqueous solution" : physicalState(chemical, tempC),
    appearance: chemical.appearance, density: chemical.density ?? null, meltingPointC: chemical.mp ?? null, boilingPointC: chemical.bp ?? null, decomposes: chemical.decomposes || null,
    solubility: solubilityAt(chemical, tempC), sparinglySoluble: phase && !phase.soluble ? phase.label : null,
    phOfDefaultSolution: solution && !reagentOnly && Object.keys(chemical.comp || {}).length ? solutionPh({ [chemical.id]: solution.c }, ds, tempC) : null,
    ph: chemical.ph || null, ghs: chemical.ghs || [], hazard: chemical.hazard, storage: chemical.storage, note: chemical.note || null,
  };
}
