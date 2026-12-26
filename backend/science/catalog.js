/** Science-lab simulation catalogue (chemistry, physics, mathematics) shared by the student UI, the student API and the owner dashboard. */
import { CHEMISTRY_CATEGORIES, CHEMISTRY_SIMULATIONS } from "./chemistry.js";
import { PHYSICS_CATEGORIES, PHYSICS_SIMULATIONS } from "./physics.js";
import { PHYSICS_LAB_CATEGORIES, PHYSICS_LAB_SIMULATIONS } from "./physicsLab.js";
import { MATHEMATICS_CATEGORIES, MATHEMATICS_SIMULATIONS } from "./mathematics.js";

export const SUBJECTS = [
  { id: "chemistry", name: "Chemistry", categories: CHEMISTRY_CATEGORIES },
  { id: "physics", name: "Physics", categories: [...PHYSICS_CATEGORIES, ...PHYSICS_LAB_CATEGORIES] },
  { id: "mathematics", name: "Mathematics", categories: MATHEMATICS_CATEGORIES },
];

export const SIMULATIONS = [...CHEMISTRY_SIMULATIONS, ...PHYSICS_SIMULATIONS, ...PHYSICS_LAB_SIMULATIONS, ...MATHEMATICS_SIMULATIONS];

export const findSimulation = (id) => SIMULATIONS.find((s) => s.id === id) || null;

/** Summary row used by list endpoints (the full definition is served by the frontend bundle). */
export const summarize = (s) => ({
  id: s.id, subject: s.subject, category: s.category, title: s.title, summary: s.summary, modelType: s.modelType, covers: s.covers,
});
