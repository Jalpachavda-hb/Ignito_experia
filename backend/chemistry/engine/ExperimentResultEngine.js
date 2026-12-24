/**
 * Runs an experiment definition on top of the simulation: setup, step progress, expected results and
 * grading. The browser and the server use the same functions; the server's replay is the record.
 *
 * Definitions are plain JSON. Values and checks are small expressions: ["div", ["mol","hcl"], 2].
 */
import { createWorld, applyAction, LabError, LIMITS } from "./SimulationEngine.js";
import { volumes, contentsMass } from "./ChemicalMixingEngine.js";
import { arrheniusK } from "./KineticsEngine.js";
import { ksp, molarSolubility } from "./SolubilityEngine.js";
import { halfCellPotential } from "./ElectrochemistryEngine.js";
import { equivalencePoint } from "./AcidBaseEngine.js";
import { ELEMENT_BY_SYMBOL } from "../data/elements.js";

// ------------------------------------------------------------------ unknown samples

/** Draws the unknown samples of an attempt. random: () => [0, 1) */
export function drawUnknowns(experiment, random) {
  const out = {};
  for (const u of experiment.unknowns || []) {
    const steps = u.min != null ? Math.round((u.max - u.min) / u.step) : 0;
    out[u.id] = { base: Array.isArray(u.base) ? u.base[Math.floor(random() * u.base.length)] : u.base, conc: u.min != null ? Number((u.min + Math.round(random() * steps) * u.step).toFixed(6)) : u.conc };
  }
  return out;
}

/** The data set of one attempt: the inventory plus this attempt's unknown samples. */
export function experimentDataset(ds, experiment, unknowns = {}) {
  if (!experiment.unknowns?.length) return ds;
  const extra = experiment.unknowns.map((u) => {
    const { base, conc } = unknowns[u.id];
    const chem = ds.chemicalById[base];
    const form = conc != null && chem.forms.solution ? { solution: { ...chem.forms.solution, c: conc, min: conc, max: conc } } : chem.forms;
    return { ...chem, id: u.id, name: u.name, formula: Array.isArray(u.base) ? "unknown" : chem.formula, cas: null, appearance: "Unknown sample", forms: form, unknown: true, unknownIdentity: Array.isArray(u.base) };
  });
  return { ...ds, chemicals: [...extra, ...ds.chemicals], chemicalById: { ...ds.chemicalById, ...Object.fromEntries(extra.map((c) => [c.id, c])) } };
}

// ------------------------------------------------------------------ expressions

const vesselByLabel = (w, label) => w.order.map((id) => w.vessels[id]).find((v) => v.label === label) || null;
const readings = (w, instrument, label) => w.readings.filter((r) => r.instrument === instrument && (!label || r.label === label || r.chemicalId === label));
const addedTo = (w, chem, label) => w.order.map((id) => w.vessels[id]).filter((v) => !label || v.label === label).flatMap((v) => v.added).filter((x) => x.chemicalId === chem && !x.fromId);

const MATH = {
  add: (...a) => a.reduce((s, x) => s + x, 0), sub: (a, b) => a - b, mul: (...a) => a.reduce((s, x) => s * x, 1), div: (a, b) => a / b, pow: (a, b) => a ** b,
  ln: Math.log, log10: Math.log10, exp10: (a) => 10 ** a, neg: (a) => -a, abs: Math.abs, sqrt: Math.sqrt, min: Math.min, max: Math.max,
};
const DATA = {
  /** Concentration of an unknown sample. */
  unk: ({ unknowns }, id) => unknowns[id]?.conc,
  mol: ({ world }, chem, label) => addedTo(world, chem, label).reduce((s, x) => s + x.mol, 0),
  ml: ({ world }, chem, label) => addedTo(world, chem, label).reduce((s, x) => s + x.ml, 0),
  gram: ({ world, ds }, chem, label) => addedTo(world, chem, label).reduce((s, x) => s + x.mol * ds.chemicalById[chem].M, 0),
  /** Total concentration of a component in a container, mol/L. */
  conc: ({ world }, comp, label) => { const v = vesselByLabel(world, label); return v && (v.totals[comp] || 0) / (volumes(v).aqMl / 1000); },
  vol: ({ world }, label) => { const v = vesselByLabel(world, label); return v && volumes(v).totalMl; },
  mass: ({ world, ds }, label) => { const v = vesselByLabel(world, label); return v && contentsMass(v, ds); },
  /** Value of the nth reading (negative counts from the end). */
  read: ({ world }, instrument, label, n = -1) => { const r = readings(world, instrument, label); return r[n < 0 ? r.length + n : n]?.value; },
  readMax: ({ world }, instrument, label) => { const r = readings(world, instrument, label); return r.length ? Math.max(...r.map((x) => x.value)) : undefined; },
  readMin: ({ world }, instrument, label) => { const r = readings(world, instrument, label); return r.length ? Math.min(...r.map((x) => x.value)) : undefined; },
  /** Net amount (mol) of a molecule in a container. */
  molecule: ({ world }, id, label) => vesselByLabel(world, label)?.mol[id] || 0,
  k: ({ ds }, id, tempC = 25) => { const r = ds.reactionById[id]?.rate; return r && arrheniusK(r.k, r.Ea || 0, tempC, r.Tref); },
  Ea: ({ ds }, id) => ds.reactionById[id]?.rate.Ea,
  ksp: ({ ds }, phase, tempC = 25) => ksp(phase, ds, tempC),
  solubility: ({ ds }, phase, background = {}, tempC = 25) => molarSolubility(phase, ds, background, tempC),
  stability: ({ ds }, id) => 10 ** ds.SPECIES[id].logK,
  E: (_, electrode, conc = 1, tempC = 25) => halfCellPotential(electrode, conc, tempC),
  chem: ({ ds }, id, prop) => ds.chemicalById[id]?.[prop],
  el: (_, symbol, prop) => ELEMENT_BY_SYMBOL[symbol]?.[prop],
  event: ({ world }, key) => world.events[key] || 0,
};

/** Evaluates a value expression; null when the data it needs has not been collected. */
export function evaluate(node, ctx) {
  if (typeof node === "number") return node;
  if (!Array.isArray(node)) return null;
  const [op, ...args] = node;
  let r;
  if (Object.hasOwn(MATH, op)) {
    const values = args.map((a) => evaluate(a, ctx));
    if (values.some((x) => x == null)) return null;
    r = MATH[op](...values);
  } else if (Object.hasOwn(DATA, op)) r = DATA[op](ctx, ...args);
  return Number.isFinite(r) ? r : null;
}

/** Evaluates a progress condition. */
export function checkCondition(cond, ctx) {
  const [op, ...args] = cond;
  const { world } = ctx;
  if (op === "all") return args.every((c) => checkCondition(c, ctx));
  if (op === "any") return args.some((c) => checkCondition(c, ctx));
  if (op === "ev") return (world.events[args[0]] || 0) >= (args[1] ?? 1);
  if (op === "reads") return readings(world, args[0], args[2]).length >= (args[1] ?? 1);
  if (op === "gt") { const [a, b] = args.map((x) => evaluate(x, ctx)); return a != null && b != null && a >= b; }
  const v = vesselByLabel(world, args[0]);
  if (!v) return false;
  if (op === "pH") return v.eq.pH != null && v.eq.pH >= args[1] && v.eq.pH <= args[2];
  if (op === "T") return v.tempC >= args[1] && v.tempC <= args[2];
  if (op === "ppt") return (v.eq.phases[args[1]] || 0) + (v.rs[args[1]] || 0) > 1e-8;
  if (op === "clear") return !Object.keys(v.und).length && volumes(v).totalMl > 0;
  return false;
}

/** Events an action is expected to raise, used to derive a step's check from its demonstration. */
function eventsOf(a) {
  switch (a.type) {
    case "putOnSafety": return ["safety"];
    case "addChemical": return [`add:${a.chemicalId}`];
    case "transfer": return [a.filtered ? "filter" : "transfer"];
    case "measure": return [`measure:${a.instrument}`];
    case "moveVessel": return a.station && a.station !== "bench" ? [`station:${a.station}`] : [];
    case "setStation": return [...(a.on ? [`heat:${a.station}`] : []), ...(a.rpm > 0 ? ["stirrer"] : [])];
    case "handStir": return ["handStir"];
    case "fitCondenser": return ["reflux"];
    case "scan": return ["scan"];
    case "inspect": return [`${a.kind}:${a.id}`];
    case "flameTest": return [`flame:${a.chemicalId}`];
    case "meltingPoint": return [`mp:${a.chemicalId}:${a.impurity > 0 ? "impure" : "pure"}`];
    case "calibratePh": return ["calibrate"];
    case "setCell": return a.wired || a.left?.conc != null || a.right?.conc != null || a.tempC != null ? ["cellReady"] : [];
    case "ignite": return ["ignite"];
    default: return [];
  }
}
/** Conditions of every step. A step without its own check needs the operations it demonstrates. */
export function stepChecks(experiment) {
  const seen = {};
  for (const a of experiment.setup || []) for (const e of eventsOf(a)) seen[e] = (seen[e] || 0) + 1;
  return experiment.steps.map((s) => {
    const own = {};
    for (const a of s.do || []) for (const e of eventsOf(a)) { seen[e] = (seen[e] || 0) + 1; own[e] = seen[e]; }
    return s.check || ["all", ...Object.entries(own).map(([e, n]) => ["ev", e, n])];
  });
}

// ------------------------------------------------------------------ running

const REFS = ["vesselId", "fromId", "toId"];
/** Replaces "@Label" container references with ids. */
export function resolveAction(world, action) {
  const out = { ...action };
  for (const k of REFS) if (typeof out[k] === "string" && out[k][0] === "@") {
    const v = vesselByLabel(world, out[k].slice(1));
    if (!v) throw new LabError(`"${out[k].slice(1)}" is no longer on the bench. Restart the experiment to use the guided steps.`);
    out[k] = v.id;
  }
  return out;
}

export function createRun(experiment, unknowns, baseDs) {
  const ds = experimentDataset(baseDs, experiment, unknowns);
  let world = createWorld(experiment.world);
  for (const a of experiment.setup || []) world = applyAction(world, resolveAction(world, a), ds).world;
  const run = { experiment, unknowns, ds, world, checks: stepChecks(experiment), done: experiment.steps.map(() => false), actions: 0 };
  return updateProgress(run);
}

function updateProgress(run) {
  const ctx = { world: run.world, ds: run.ds, unknowns: run.unknowns };
  run.done = run.done.map((d, i) => d || checkCondition(run.checks[i], ctx));
  return run;
}

/** Applies one student action to a run. Throws LabError and leaves the run unchanged when refused. */
export function applyToRun(run, action) {
  // Progress is checked every simulated second, so it never depends on how waiting time was batched.
  if (action?.type === "advance" && action.seconds > 1) {
    const s = Math.round(action.seconds);
    if (!(s <= LIMITS.maxAdvance)) throw new LabError(`Advance 1–${LIMITS.maxAdvance} s at a time.`);
    let r = null;
    for (let i = 0; i < s; i++) r = applyToRun(i ? r.run : run, { type: "advance", seconds: 1, assisted: i === 0 && action.assisted });
    r.run.actions = run.actions + 1;
    return r;
  }
  const r = applyAction(run.world, resolveAction(run.world, action), run.ds);
  const world = r.world;
  // Calibration graphs need the known concentration of a standard at the time of reading.
  const comp = run.experiment.graph?.component;
  if (r.reading && comp && r.reading.vesselId) {
    const v = world.vessels[r.reading.vesselId];
    if (!containsUnknown(v, run.ds)) world.readings[world.readings.length - 1].x = Number(((v.totals[comp] || 0) / (volumes(v).aqMl / 1000)).toPrecision(5));
  }
  if (action.assisted) world.events.assisted = (world.events.assisted || 0) + 1;
  return { run: updateProgress({ ...run, world, actions: run.actions + 1 }), result: r };
}
export const containsUnknown = (v, ds) => v.added.some((x) => ds.chemicalById[x.chemicalId]?.unknown);

/** Replays an action log. `pause` lets a server yield between slices of work. */
export async function replayRun(experiment, unknowns, actions, baseDs, { pause } = {}) {
  if (!Array.isArray(actions) || actions.length > LIMITS.maxActions) throw new LabError(`An attempt can contain at most ${LIMITS.maxActions} actions.`);
  let run = createRun(experiment, unknowns, baseDs);
  const errors = [];
  let last = Date.now();
  for (let i = 0; i < actions.length; i++) {
    const a = actions[i];
    try {
      // Long waits are split so one request never blocks others for more than a moment.
      if (a?.type === "advance" && a.seconds > 30) {
        if (!(a.seconds <= LIMITS.maxAdvance)) throw new LabError("Time step too long.");
        for (let left = Math.round(a.seconds); left > 0; left -= 30) { run = applyToRun(run, { type: "advance", seconds: Math.min(30, left) }).run; if (pause && Date.now() - last > 25) { await pause(); last = Date.now(); } }
        if (a.assisted) run.world.events.assisted = (run.world.events.assisted || 0) + 1;
      } else run = applyToRun(run, a).run;
    } catch (e) { if (!(e instanceof LabError)) throw e; errors.push({ index: i, type: String(a?.type).slice(0, 30), message: e.message }); }
    if (pause && Date.now() - last > 25) { await pause(); last = Date.now(); }
  }
  return { run, errors };
}

// ------------------------------------------------------------------ results

const WEIGHTS = { calculations: 50, quiz: 30, steps: 20 };
const context = (run) => ({ world: run.world, ds: run.ds, unknowns: run.unknowns });

/** Expected value of each calculation from this run's own data. */
export const expectedResults = (run) => run.experiment.calculations.map((c) => (c.choices ? { id: c.id, expected: run.unknowns[c.identityOf]?.base ?? null } : { id: c.id, expected: evaluate(c.expected, context(run)) }));

/** Marks answers. answers: { calculations: { id: value }, quiz: { index: option } } */
export function gradeRun(run, answers = {}) {
  const expected = Object.fromEntries(expectedResults(run).map((e) => [e.id, e.expected]));
  const calculations = run.experiment.calculations.map((c) => {
    const given = answers.calculations?.[c.id];
    const exp = expected[c.id];
    const blank = given === undefined || given === null || given === "";
    if (c.choices) return { id: c.id, prompt: c.prompt, unit: "", given: blank ? null : String(given), expected: exp, correct: !blank && exp != null && String(given) === exp, evaluated: exp != null };
    const value = blank ? NaN : Number(given);
    const tol = c.tolerancePct ?? 3;
    const correct = exp != null && Number.isFinite(value) && Math.abs(value - exp) <= Math.max(Math.abs(exp) * tol / 100, c.tolerance || 0);
    return { id: c.id, prompt: c.prompt, unit: c.unit || "", given: Number.isFinite(value) ? value : null, expected: exp, errorPct: exp && Number.isFinite(value) ? ((value - exp) / Math.abs(exp)) * 100 : null, tolerancePct: tol, correct, evaluated: exp != null };
  });
  const quiz = run.experiment.questions.map((q, i) => { const g = answers.quiz?.[i]; return { index: i, question: q.q, given: Number.isInteger(g) ? q.options[g] ?? null : null, correctAnswer: q.options[q.answer], correct: g === q.answer, why: q.why }; });
  const share = (list, f) => (list.length ? list.filter(f).length / list.length : 1);
  const parts = { calculations: share(calculations, (c) => c.correct), quiz: share(quiz, (q) => q.correct), steps: share(run.done, Boolean) };
  const score = Math.round((parts.calculations * WEIGHTS.calculations + parts.quiz * WEIGHTS.quiz + parts.steps * WEIGHTS.steps) * 10) / 10;
  return { score, weights: WEIGHTS, parts, calculations, quiz, stepsDone: run.done.filter(Boolean).length, stepsTotal: run.done.length, assistedActions: run.world.events.assisted || 0 };
}

/** Points of an experiment's graph from recorded readings. */
export function graphData(experiment, world) {
  const g = experiment.graph;
  if (!g) return null;
  const rows = world.readings.filter((r) => r.instrument === g.instrument && r.value != null && (g.wavelength == null || r.meta?.wavelength === g.wavelength) && (!g.vessel || r.label === g.vessel));
  const xOf = (r, i) => (g.x === "titrantMl" ? r.meta?.titrantMl : g.x === "time" ? r.t : g.x === "component" ? r.x : g.x === "wavelength" ? r.meta?.wavelength : g.x === "logQ" ? (r.meta?.Q ? Math.log10(r.meta.Q) : null) : i + 1);
  const yOf = (r) => (g.y === "ln" ? (r.value > 0 ? Math.log(r.value) : null) : g.y === "invOH" ? 10 ** (13.997 - r.value) : r.value);
  const points = rows.map((r, i) => ({ x: xOf(r, i), y: yOf(r), label: r.label })).filter((p) => p.x != null && p.y != null);
  const equivalence = g.x === "titrantMl" && g.instrument === "ph" ? equivalencePoint(points.map((p) => ({ ml: p.x, pH: p.y }))) : null;
  return { ...g, points, equivalence };
}

/** The definition sent to students: answers and expected-value formulas removed. */
export function publicExperiment(e) {
  return { ...e, calculations: e.calculations.map(({ expected, ...c }) => c), questions: e.questions.map(({ answer, why, ...q }) => q) };
}

/** Structural check of a definition before it can be published. Runs the demonstration end to end. */
export async function validateExperiment(e, baseDs) {
  const errors = [];
  const need = (ok, m) => { if (!ok) errors.push(m); };
  const text = (v, n) => typeof v === "string" && v.trim().length >= n;
  need(/^[a-z0-9-]{3,60}$/.test(e?.id || ""), "Id must be 3–60 lowercase letters, digits or hyphens.");
  need(text(e.title, 3), "Title is required.");
  need(text(e.objective, 10), "Objective is required.");
  need(Array.isArray(e.theory) && e.theory.length, "Theory is required.");
  need(Array.isArray(e.steps) && e.steps.length >= 2, "At least two procedure steps are required.");
  need(Array.isArray(e.calculations), "Calculations must be a list.");
  need(Array.isArray(e.questions) && e.questions.length, "At least one assessment question is required.");
  need(Array.isArray(e.safety) && e.safety.length, "Safety information is required.");
  for (const [i, q] of (e.questions || []).entries()) need(Array.isArray(q.options) && q.options.length >= 2 && Number.isInteger(q.answer) && q.answer >= 0 && q.answer < q.options.length, `Question ${i + 1} needs options and a valid answer.`);
  for (const id of e.chemicals || []) need(baseDs.chemicalById[id] || (e.unknowns || []).some((u) => u.id === id), `Chemical "${id}" is not in the inventory.`);
  for (const u of e.unknowns || []) for (const b of [].concat(u.base)) need(baseDs.chemicalById[b], `Unknown sample base "${b}" is not in the inventory.`);
  if (errors.length) return { ok: false, errors };
  try {
    const { run, errors: failed } = await replayRun(e, drawUnknowns(e, () => 0.4), e.steps.flatMap((s) => s.do || []), baseDs, { pause: () => new Promise((r) => setImmediate(r)) });
    for (const f of failed) errors.push(`Demonstration action ${f.index + 1} (${f.type}) fails: ${f.message}`);
    run.done.forEach((d, i) => { if (!d) errors.push(`Step ${i + 1} is not completed by its own demonstration.`); });
    for (const r of expectedResults(run)) if (r.expected == null) errors.push(`Calculation "${r.id}" has no result after the demonstration.`);
  } catch (err) { errors.push(`The experiment cannot be run: ${err.message}`); }
  return { ok: !errors.length, errors };
}
