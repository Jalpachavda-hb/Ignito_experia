import test from "node:test";
import assert from "node:assert/strict";
import { PHYSICS_LAB_EXPERIMENTS, PHYSICS_LAB_EXTRA_CATEGORIES } from "../../physics/data/labExperiments.js";
import { PHYSICS_EXPERIMENTS } from "../../physics/data/experiments.js";
import { PHYSICS_CATEGORIES } from "../../physics/data/categories.js";
import { SIMULATIONS } from "../../science/catalog.js";

const MODES = {
  "heat-transfer": ["conduction", "radiation", "convection", "equilibrium"],
  "coil-magnetometer": ["tangent", "axis"],
  "magnetic-hysteresis": ["loop", "barkhausen"],
  "interference-doppler": ["ripple", "doppler"],
  "lc-oscillators": ["colpitts", "hartley"],
  "michelson-interferometer": ["wavelength", "plate"],
  "newtons-rings": ["wavelength", "liquid"],
  flywheel: ["inertia", "torque"],
  "zener-diode": ["characteristics", "regulator"],
};

test("university lab experiments: unique ids, valid branches, backed by a simulation", () => {
  assert.equal(PHYSICS_LAB_EXPERIMENTS.length, 56);
  const catIds = new Set([...PHYSICS_CATEGORIES, ...PHYSICS_LAB_EXTRA_CATEGORIES].map((c) => c.id));
  const existing = new Set(PHYSICS_EXPERIMENTS.map((e) => e.id));
  const ids = new Set();
  const slots = new Set();
  for (const e of PHYSICS_LAB_EXPERIMENTS) {
    assert.ok(!ids.has(e.id) && !existing.has(e.id), `duplicate id ${e.id}`);
    ids.add(e.id);
    assert.ok(catIds.has(e.categoryId), `unknown branch ${e.categoryId} in ${e.id}`);
    assert.ok(!slots.has(`${e.categoryId}#${e.number}`), `number clash in ${e.id}`);
    slots.add(`${e.categoryId}#${e.number}`);
    assert.ok(SIMULATIONS.some((s) => s.id === e.simId), `${e.id}: missing simulation ${e.simId}`);
    if (e.simMode) assert.ok(MODES[e.simId]?.includes(e.simMode), `${e.id}: ${e.simId} has no mode ${e.simMode}`);
    assert.ok(e.params.length >= 1 && e.equations.length >= 1 && e.steps.length >= 1, `${e.id} lacks params/equations/steps`);
    assert.ok(e.title.length <= 200 && e.summary.length <= 500, `${e.id} exceeds column sizes`);
    assert.deepEqual(e.equipment, [], "lab experiments carry no catalogue equipment rows");
  }
  // Catalogue experiments keep their numbering; lab experiments continue after them.
  for (const e of PHYSICS_LAB_EXPERIMENTS) {
    const max = Math.max(0, ...PHYSICS_EXPERIMENTS.filter((x) => x.categoryId === e.categoryId).map((x) => x.number));
    assert.ok(e.number > max, `${e.id} number ${e.number} overlaps the catalogue`);
  }
});
