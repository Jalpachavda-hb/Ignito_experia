/** Chemistry Virtual Laboratory: the science engine, without a database. */
import test from "node:test";
import assert from "node:assert/strict";
import { ELEMENTS } from "../../chemistry/data/elements.js";
import { CHEMICALS } from "../../chemistry/data/chemicals.js";
import { REACTIONS, REACTION_TYPES } from "../../chemistry/data/reactions.js";
import { REFERENCES } from "../../chemistry/data/references.js";
import { EQUIPMENT, VESSELS, heightForVolume, volumeAtHeight } from "../../chemistry/data/equipment.js";
import { EXPERIMENTS } from "../../chemistry/data/experiments/index.js";
import { defaultDataset } from "../../chemistry/engine/dataset.js";
import { validateReaction } from "../../chemistry/engine/StoichiometryEngine.js";
import { validateChemical } from "../../chemistry/engine/ChemicalInventoryEngine.js";
import { applyAction, createWorld, LabError } from "../../chemistry/engine/SimulationEngine.js";
import { observe } from "../../chemistry/engine/ObservationEngine.js";
import { liquidView } from "../../chemistry/engine/LiquidVisualizationEngine.js";
import { drawUnknowns, replayRun, gradeRun, expectedResults, graphData, createRun, applyToRun, publicExperiment } from "../../chemistry/engine/ExperimentResultEngine.js";

const ds = defaultDataset();
/** Mixes additions in one beaker. */
function mix(additions, { vessel = "beaker100", seconds = 0, setup = [] } = {}) {
  let r = applyAction(createWorld(), { type: "addVessel", vesselType: vessel }, ds);
  const { vesselId } = r;
  for (const a of setup) r = applyAction(r.world, { ...a, vesselId }, ds);
  for (const [chemicalId, amount, unit, concentration] of additions) r = applyAction(r.world, { type: "addChemical", vesselId, chemicalId, amount, unit, concentration }, ds);
  if (seconds) r = applyAction(r.world, { type: "advance", seconds }, ds);
  return { world: r.world, vesselId, seen: observe(r.world, vesselId, ds) };
}
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a}, expected ${b} ± ${tol}`);

test("the periodic table has 118 distinct elements", () => {
  assert.equal(ELEMENTS.length, 118);
  assert.equal(new Set(ELEMENTS.map((e) => e.symbol)).size, 118);
  ELEMENTS.forEach((e, i) => assert.equal(e.atomicNumber, i + 1));
});

test("every built-in chemical and reaction passes the checks used for owner edits", () => {
  for (const c of CHEMICALS) assert.deepEqual(validateChemical(c).errors, [], c.id);
  for (const r of REACTIONS) assert.deepEqual(validateReaction(r, { types: REACTION_TYPES, references: REFERENCES }).errors, [], r.id);
});

test("an unbalanced or invented reaction is rejected", () => {
  const good = REACTIONS.find((r) => r.id === "zn-cu");
  assert.equal(validateReaction({ ...good, products: { Zn: 2, "s:Cu": 1 } }, { types: REACTION_TYPES, references: REFERENCES }).ok, false);
  assert.equal(validateReaction({ ...good, products: { "s:Gold": 1 } }, { types: REACTION_TYPES, references: REFERENCES }).ok, false);
});

test("liquid height follows the real volume of every container", () => {
  for (const [type, v] of Object.entries(VESSELS)) {
    let last = 0;
    for (const f of [0.1, 0.3, 0.6, 1]) {
      const h = heightForVolume(type, v.capacityMl * f);
      assert.ok(h > last, `${type} level rises with volume`);
      near(volumeAtHeight(type, h), v.capacityMl * f, v.capacityMl * 0.01, `${type} volume at its own height`);
      last = h;
    }
  }
  const heights = [5, 15, 40].map((ml) => { const { world, vesselId } = mix([["water", ml, "mL"]]); return liquidView(world.vessels[vesselId], ds).height; });
  assert.ok(heights[0] < heights[1] && heights[1] < heights[2]);
});

test("strong acid and base: pH, limiting reagent and heat", () => {
  near(mix([["hcl", 50, "mL", 0.1]]).seen.pH, 1.0, 0.02, "0.1 M HCl (pH = -log[H+])");
  const r = mix([["hcl", 25, "mL", 0.1], ["naoh", 20, "mL", 0.1]]);
  near(r.seen.volumeMl, 45, 0.1, "volumes add");
  near(r.seen.pH, -Math.log10(0.0005 / 0.045), 0.02, "excess acid pH");
  const w = r.world.lastReport.reactions[0];
  near(w.extentMol, 0.002, 1e-5, "moles neutralised");
  assert.ok(r.world.lastReport.deltaT > 0.4, "neutralisation warms the solution");
});

test("precipitation, no reaction, and combinations outside the model", () => {
  const agcl = mix([["agno3", 10, "mL", 0.1], ["nacl", 10, "mL", 0.1]]).seen;
  assert.ok(agcl.precipitate.some((p) => p.label.includes("AgCl")));
  const none = mix([["nacl", 10, "mL", 0.1], ["kno3", 10, "mL", 0.1]]);
  assert.equal(none.seen.precipitate.length, 0);
  assert.match(none.world.lastReport.message, /No observable reaction/);
  assert.throws(() => mix([["kmno4", 10, "mL", 0.02], ["ethanol", 5, "mL"]]), (e) => e instanceof LabError && e.level === "unsupported");
});

test("refused actions leave the bench unchanged", () => {
  const { world, vesselId } = mix([["water", 90, "mL"]]);
  const before = JSON.stringify(world);
  assert.throws(() => applyAction(world, { type: "addChemical", vesselId, chemicalId: "hcl", amount: 50, unit: "mL" }, ds), LabError);
  assert.equal(JSON.stringify(world), before);
});

test("experiment definitions only refer to things that exist, and students never receive the answers", () => {
  assert.equal(EXPERIMENTS.length, 39);
  const equipment = new Set(EQUIPMENT.map((q) => q.id));
  for (const e of EXPERIMENTS) {
    for (const id of e.equipment) assert.ok(equipment.has(id), `${e.id}: ${id}`);
    for (const id of e.chemicals) assert.ok(ds.chemicalById[id] || e.unknowns.some((u) => u.id === id), `${e.id}: ${id}`);
    const p = publicExperiment(e);
    assert.ok(p.calculations.every((c) => !("expected" in c)) && p.questions.every((q) => !("answer" in q) && !("why" in q)));
  }
});

for (const e of EXPERIMENTS) {
  test(`experiment ${e.number} "${e.title}" runs end to end and a correct submission scores 100`, async () => {
    // The Arrhenius run simulates long kinetics; one unknown draw is enough for it.
    for (const x of e.unknowns.length && e.id !== "arrhenius" ? [0, 0.5, 0.99] : [0.5]) {
      const { run, errors } = await replayRun(e, drawUnknowns(e, () => x), e.steps.flatMap((s) => s.do || []), ds);
      assert.deepEqual(errors, []);
      assert.ok(run.done.every(Boolean), `steps ${run.done}`);
      const calculations = Object.fromEntries(expectedResults(run).map((c) => [c.id, c.expected]));
      const grade = gradeRun(run, { calculations, quiz: Object.fromEntries(e.questions.map((q, i) => [i, q.answer])) });
      assert.equal(grade.score, 100);
      assert.equal(gradeRun(run, {}).parts.quiz, 0, "blank answers earn nothing");
      if (e.graph) assert.ok(graphData(e, run.world).points.length > 0, "graph has points");
    }
  });
}

test("the result does not depend on how waiting time is batched", () => {
  const e = EXPERIMENTS.find((x) => x.steps.some((s) => (s.do || []).some((a) => a.type === "advance" && a.seconds > 20)));
  const actions = e.steps.flatMap((s) => s.do || []);
  const play = (list) => { let run = createRun(e, drawUnknowns(e, () => 0.5), ds); for (const a of list) run = applyToRun(run, a).run; return run; };
  const split = actions.flatMap((a) => (a.type === "advance" ? Array.from({ length: a.seconds }, () => ({ type: "advance", seconds: 1 })) : [a]));
  const [a, b] = [play(actions), play(split)];
  assert.deepEqual(a.done, b.done);
  assert.deepEqual(a.world.readings, b.world.readings);
});
