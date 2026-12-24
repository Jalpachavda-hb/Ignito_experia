import test from "node:test";
import assert from "node:assert/strict";
import { runPhysicsSimulation, sampleSimulationSeries, formatInstrumentReading } from "../../physics/engines/index.js";
import { PHYSICS_EXPERIMENTS } from "../../physics/data/experiments.js";
import { PHYSICS_EQUIPMENT } from "../../physics/data/equipment.js";
import { PHYSICS_CATEGORIES } from "../../physics/data/categories.js";
import { PHYSICAL_CONSTANTS } from "../../physics/data/constants.js";
import { PHYSICS_INSTRUMENTS } from "../../physics/data/instruments.js";

test("physics catalogue has all 8 branches, 209 implemented experiments, valid equipment refs, and no quizzes", () => {
  assert.equal(PHYSICS_CATEGORIES.length, 8);
  assert.equal(PHYSICS_EXPERIMENTS.length, 209);
  assert.ok(PHYSICS_EQUIPMENT.length >= 90);
  assert.ok(PHYSICS_INSTRUMENTS.length >= 16);
  assert.ok(PHYSICAL_CONSTANTS.length >= 20);

  const eqIds = new Set(PHYSICS_EQUIPMENT.map((e) => e.id));
  const ids = new Set();
  for (const exp of PHYSICS_EXPERIMENTS) {
    assert.ok(!ids.has(exp.id), `duplicate experiment id: ${exp.id}`);
    ids.add(exp.id);
    assert.ok(!("questions" in exp) && !("answers" in exp) && !("quiz" in exp), `no assessment fields allowed in ${exp.id}`);
    for (const eqId of exp.equipment) assert.ok(eqIds.has(eqId), `missing equipment ${eqId} in ${exp.id}`);
    assert.ok(exp.params.length >= 1, `missing params in ${exp.id}`);
    assert.ok(exp.equations.length >= 1, `missing equations in ${exp.id}`);
    assert.ok(exp.graphs.length >= 1, `missing graphs in ${exp.id}`);
  }
});

test("every single experiment runs cleanly through its real physics engine solver", () => {
  for (const exp of PHYSICS_EXPERIMENTS) {
    const defaults = Object.fromEntries(exp.params.map((p) => [p.key, p.defaultValue]));
    const s0 = runPhysicsSimulation(exp.engineKey, exp.solverKey, defaults, 0);
    const s1 = runPhysicsSimulation(exp.engineKey, exp.solverKey, defaults, 1.5);
    assert.ok(s0.readings && typeof s0.readings === "object", `${exp.id} missing readings`);
    assert.ok(s1.visual && typeof s1.visual === "object", `${exp.id} missing visual`);
    for (const [k, v] of Object.entries(s1.readings)) {
      if (typeof v === "number") assert.ok(Number.isFinite(v), `${exp.id}.${k} returned non-finite value`);
    }
  }
});

test("mechanics: projectile motion exact analytical range, height, and flight time", () => {
  const res = runPhysicsSimulation("mechanics", "projectile", { velocity: 20, angleDeg: 45, height: 0, gravity: 9.80665 }, 0);
  const expectedRange = (20 * 20) / 9.80665;
  const expectedHeight = (20 * Math.SQRT1_2) ** 2 / (2 * 9.80665);
  assert.ok(Math.abs(res.readings.range - expectedRange) < 1e-4);
  assert.ok(Math.abs(res.readings.maxHeight - expectedHeight) < 1e-4);
  assert.ok(Math.abs(res.readings.flightTime - (2 * 20 * Math.SQRT1_2) / 9.80665) < 1e-4);
});

test("mechanics: simple pendulum small-angle period and energy conservation (undamped)", () => {
  const params = { length: 1.0, mass: 1.5, angleDeg: 10, gravity: 9.80665, damping: 0 };
  const s0 = runPhysicsSimulation("mechanics", "pendulum", params, 0);
  const s1 = runPhysicsSimulation("mechanics", "pendulum", params, 1.25);
  const expectedT = 2 * Math.PI * Math.sqrt(1 / 9.80665);
  assert.ok(Math.abs(s0.readings.period - expectedT) < 0.01);
  assert.ok(Math.abs(s0.readings.totalEnergy - s1.readings.totalEnergy) < 1e-3);
});

test("mechanics: elastic collision conserves momentum and kinetic energy", () => {
  const p = { mass1: 2, mass2: 3, u1: 4, u2: -1, restitution: 1 };
  const pre = runPhysicsSimulation("mechanics", "collision_elastic", p, 0.1);
  const post = runPhysicsSimulation("mechanics", "collision_elastic", p, 3.0);
  assert.ok(Math.abs(pre.readings.momentum - post.readings.momentum) < 1e-6);
  assert.ok(Math.abs(pre.readings.ke - post.readings.ke) < 1e-6);
});

test("electricity: Ohm's law, series/parallel, RC charging curve, Wheatstone balance", () => {
  const ohm = runPhysicsSimulation("electricity", "ohms", { voltage: 12, r1: 100 }, 2);
  assert.ok(Math.abs(ohm.readings.current - 0.12) < 1e-6);
  assert.ok(Math.abs(ohm.readings.power - 1.44) < 1e-6);

  const balanced = runPhysicsSimulation("electricity", "wheatstone", { voltage: 6, r1: 100, r2: 200, r3: 150, r4: 300 }, 0);
  assert.equal(balanced.readings.isBalanced, 1);
  assert.ok(Math.abs(balanced.readings.vBridge) < 1e-6);

  const rc = runPhysicsSimulation("electricity", "cap_charge", { voltage: 10, resistance: 1000, capacitanceUf: 1000 }, 1.0);
  assert.ok(Math.abs(rc.readings.vCapacitor - 10 * (1 - Math.exp(-1))) < 1e-4);
});

test("magnetism, optics, waves, thermodynamics, modern physics, and electronics spot checks", () => {
  const sol = runPhysicsSimulation("magnetism", "solenoid", { current: 2, turns: 500, length: 0.5, muRelative: 1 }, 0);
  assert.ok(Math.abs(sol.readings.bFieldMt - 1.25663706127e-6 * 1000 * 2 * 1000) < 0.01);

  const lens = runPhysicsSimulation("optics", "convex_lens", { focalLength: 0.2, objectDistance: 0.4, objectHeight: 0.1 }, 0);
  assert.ok(Math.abs(lens.readings.imageDistanceCm - 40) < 0.01);
  assert.ok(Math.abs(lens.readings.magnification + 1) < 0.01);

  const malus = runPhysicsSimulation("optics", "malus", { intensity: 100, analyzerDeg: 60 }, 0);
  assert.ok(Math.abs(malus.readings.intensityOut - 25) < 0.01);

  const beat = runPhysicsSimulation("waves", "beats", { frequency: 256, frequency2: 262 }, 0);
  assert.equal(beat.readings.beatFreqHz, 6);

  const carnot = runPhysicsSimulation("thermodynamics", "carnot", { hotTempK: 600, coldTempK: 300 }, 0);
  assert.ok(Math.abs(carnot.readings.efficiencyPct - 50) < 1e-6);

  const photo = runPhysicsSimulation("modern", "photoelectric", { wavelengthNm: 400, workFunctionEv: 2.0 }, 0);
  assert.ok(photo.readings.stoppingPotentialV > 1.0 && photo.readings.stoppingPotentialV < 1.2);

  const xor = runPhysicsSimulation("electronics", "xor_gate", { inputA: 1, inputB: 1 }, 0);
  assert.equal(xor.readings.outputY, 0);

  const inv = runPhysicsSimulation("electronics", "inverting_amp", { vIn: 0.5, rIn: 1000, rFeedback: 10000 }, 0);
  assert.equal(inv.readings.vOut, -5);
});

test("series sampler and instrument precision formatter", () => {
  const series = sampleSimulationSeries("mechanics", "pendulum", { length: 1.0, angleDeg: 20 }, { duration: 4, steps: 20 });
  assert.equal(series.length, 20);
  const read = formatInstrumentReading(12.3456, { unit: "V", minRange: 0, maxRange: 50, resolution: 0.01, precisionDigits: 2, uncertainty: 0.02 });
  assert.equal(read.formatted, "12.35");
  assert.equal(read.inRange, true);
});
