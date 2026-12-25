/** Student attempts: action log, server replay, grading and reports. */
import crypto from "crypto";
import * as repo from "../../repositories/chemistryRepository.js";
import { science, experimentRecord } from "./scienceService.js";
import { drawUnknowns, replayRun, gradeRun, graphData, publicExperiment, expectedResults } from "../../chemistry/engine/ExperimentResultEngine.js";
import { LIMITS } from "../../chemistry/engine/SimulationEngine.js";
import { REFERENCES } from "../../chemistry/data/references.js";
import { badRequest, notFound, HttpError } from "../../lib/errors.js";

const MAX_ACTION_CHARS = 600;
const MAX_SAVED = 50;
const isObject = (v) => v && typeof v === "object" && !Array.isArray(v);

/** Accepts plain, small action objects only. */
export function cleanActions(actions) {
  if (!Array.isArray(actions) || actions.length > LIMITS.maxActions) throw badRequest(`Send a list of at most ${LIMITS.maxActions} actions.`);
  for (const a of actions) if (!isObject(a) || typeof a.type !== "string" || JSON.stringify(a).length > MAX_ACTION_CHARS) throw badRequest("Invalid action.");
  return actions;
}
export function cleanAnswers(answers) {
  if (answers == null) return null;
  if (!isObject(answers)) throw badRequest("Invalid answers.");
  const calculations = {}, quiz = {};
  for (const [k, v] of Object.entries(answers.calculations || {}).slice(0, 60)) if (v != null && String(v).length <= 60) calculations[k.slice(0, 40)] = typeof v === "number" ? v : String(v);
  for (const [k, v] of Object.entries(answers.quiz || {}).slice(0, 60)) if (Number.isInteger(v)) quiz[k.slice(0, 4)] = v;
  return { calculations, quiz, conclusion: String(answers.conclusion || "").slice(0, 4000) };
}

// Replays are CPU work on the API process: two at a time, each yielding between slices.
let active = 0;
const waiting = [];
async function limited(fn) {
  if (waiting.length > 100) throw new HttpError("The laboratory server is busy. Your work is saved; please try again in a minute.", 503, { retryable: true });
  // A finished replay hands its slot straight to the next one in the queue.
  if (active >= 2) await new Promise((r) => waiting.push(r)); else active++;
  try { return await fn(); } finally { if (waiting.length) waiting.shift()(); else active--; }
}
const pause = () => new Promise((r) => setImmediate(r));
async function replayAttempt(attempt) {
  const { ds } = await science();
  return limited(() => replayRun(attempt.definition, attempt.unknowns, attempt.actions, ds, { pause }));
}

const closed = () => new HttpError("This attempt has already been submitted.", 409, { code: "ATTEMPT_CLOSED" });
async function own(id, userId) {
  const a = await repo.getAttempt(String(id || ""), userId);
  if (!a) throw notFound("Attempt not found");
  return a;
}
const forStudent = async (a) => ({
  id: a.id, experiment: { ...publicExperiment(a.definition), version: a.version }, unknowns: a.unknowns, actions: a.actions, answers: a.answers, status: a.status, startedAt: a.startedAt, notes: await repo.notes(a.id),
});

/** Continues the student's open attempt, or starts one with freshly drawn unknown samples. */
export async function startAttempt({ userId, tenantId, experimentId }) {
  const open = await repo.openAttempt(userId, String(experimentId || ""));
  if (open) return { ...(await forStudent(open)), resumed: true };
  const { data, version } = await experimentRecord(experimentId);
  const id = crypto.randomUUID();
  await repo.createAttempt({ id, tenantId, userId, version, experimentId, definition: data, unknowns: drawUnknowns(data, () => crypto.randomInt(2 ** 32) / 2 ** 32) });
  return { ...(await forStudent(await own(id, userId))), resumed: false };
}
export const resumeAttempt = async (id, userId) => forStudent(await own(id, userId));

export async function saveActions({ userId, attemptId, from, actions, answers }) {
  if (!Number.isInteger(from) || from < 0) throw badRequest("from must be the index of the first action.");
  const r = await repo.writeActions({ id: String(attemptId || ""), userId, from, actions: cleanActions(actions || []), answers: cleanAnswers(answers), maxActions: LIMITS.maxActions });
  if (r.missing) throw notFound("Attempt not found");
  if (r.closed) throw closed();
  if (r.gap) throw new HttpError("Some earlier actions are missing.", 409, { code: "ACTION_GAP", count: r.count });
  if (r.full) throw badRequest(`An attempt can contain at most ${LIMITS.maxActions} actions. Submit or reset the experiment.`);
  return r.count;
}

/** The server's own view of an attempt: which steps and calculations its action log supports. */
export async function validateAttempt({ userId, attemptId }) {
  const attempt = await own(attemptId, userId);
  const { run, errors } = await replayAttempt(attempt);
  return { actionCount: attempt.actionCount, steps: run.done, simulatedSeconds: run.world.time, rejected: errors, calculationsReady: expectedResults(run).map((c) => ({ id: c.id, ready: c.expected != null })), readings: run.world.readings.length };
}

export async function addNote({ userId, attemptId, note, simulationTime }) {
  const text = String(note || "").trim();
  if (!text || text.length > 1000) throw badRequest("Write an observation of 1 to 1000 characters.");
  const a = await own(attemptId, userId);
  if (a.status !== "IN_PROGRESS") throw closed();
  if ((await repo.notes(a.id)).length >= 300) throw badRequest("The notebook is full.");
  await repo.addNote(a.id, a.tenantId, text, Math.min(LIMITS.maxSimSeconds, Math.max(0, Math.round(Number(simulationTime) || 0))));
  return repo.notes(a.id);
}

function buildReport(attempt, run, grade, errors, ds) {
  const e = attempt.definition;
  const chem = (id) => run.ds.chemicalById[id];
  return {
    experiment: {
      id: e.id, number: e.number, title: e.title, category: e.category, level: e.level, accuracy: e.accuracy, objective: e.objective, theory: e.theory, equations: e.equations, safety: e.safety,
      expected: e.expected, conclusion: e.conclusion, table: e.table, references: (e.refs || []).map((k) => REFERENCES[k]).filter(Boolean),
    },
    chemicals: e.chemicals.map((id) => ({ name: chem(id)?.name || id, formula: chem(id)?.formula || "" })),
    unknowns: (e.unknowns || []).map((u) => ({ name: u.name, identity: ds.chemicalById[attempt.unknowns[u.id]?.base]?.name || null, concentration: attempt.unknowns[u.id]?.conc ?? null })),
    equipmentIds: e.equipment, procedure: e.steps.map((s, i) => ({ text: s.text, done: run.done[i] })),
    readings: run.world.readings, reactions: run.world.reactions, calculations: grade.calculations, quiz: grade.quiz, parts: grade.parts, weights: grade.weights, simulatedSeconds: run.world.time, refusedActions: errors.length,
  };
}

/** Replays, grades and stores a submission. Safe to repeat: a submitted attempt returns its report. */
export async function submitAttempt({ userId, attemptId, from, actions, answers }) {
  let attempt = await own(attemptId, userId);
  if (attempt.status === "IN_PROGRESS") {
    const given = cleanAnswers(answers) || cleanAnswers(attempt.answers);
    if (!given.conclusion?.trim()) throw badRequest("Write a conclusion before submitting.");
    if (Array.isArray(actions)) { await saveActions({ userId, attemptId, from, actions, answers: given }); attempt = await own(attemptId, userId); }
    if (!attempt.actionCount) throw badRequest("Carry out the experiment before submitting it.");
    const { run, errors } = await replayAttempt(attempt);
    const grade = gradeRun(run, given);
    const graph = graphData(attempt.definition, run.world);
    const { ds } = await science();
    const stored = await repo.storeSubmission({
      attempt, grade, graph, readings: run.world.readings, answers: given, conclusion: given.conclusion.trim(), student: await repo.student(userId),
      report: { ...buildReport(attempt, run, grade, errors, ds), graph },
    });
    if (!stored && (await own(attemptId, userId)).status === "IN_PROGRESS") throw new HttpError("The attempt changed while it was being submitted. Please submit again.", 409, { retryable: true });
  }
  return getReport(attemptId, { userId });
}

export async function getReport(attemptId, scope) {
  const r = await repo.getReport(String(attemptId || ""), scope);
  if (!r) throw notFound("Report not found");
  const names = Object.fromEntries((await repo.equipment({ all: true })).map((x) => [x.id, x.name]));
  const { equipmentIds = [], ...rest } = r;
  return { ...rest, equipment: equipmentIds.map((id) => names[id] || id) };
}

export async function saveWorkspace({ userId, tenantId, name, actions }) {
  const n = String(name || "").trim();
  if (!n || n.length > 120) throw badRequest("Give the workspace a name of up to 120 characters.");
  const list = await repo.listSaved(userId);
  if (list.length >= MAX_SAVED && !list.some((s) => s.name.toLowerCase() === n.toLowerCase())) throw badRequest(`You can keep ${MAX_SAVED} saved workspaces. Delete one first.`);
  await repo.saveWorkspace({ userId, tenantId, name: n, actions: cleanActions(actions) });
  return repo.listSaved(userId);
}
