/**
 * /api/chemistry against the isolated schema vlab_chemistry_test: schema creation, seeding, every
 * endpoint, roles, tenant isolation and the owner's draft -> validate -> approve -> publish flow.
 */
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { prepareTestSchema, makePoolStrict, testConnection } from "../helpers/testDb.mjs";

const SCHEMA = "vlab_chemistry_test";
await prepareTestSchema(SCHEMA);
process.env.REDIS_URL = "redis://127.0.0.1:1";
process.env.REDIS_RETRY_AFTER_MS = "600000";

const { default: pool } = await import("../../lib/mysql.js");
makePoolStrict(pool);
const { chemistryReady } = await import("../../lib/chemistrySchema.js");
const { CHEMISTRY_ROUTES } = await import("../../handlers/chemistry.js");
const { expressRoute } = await import("../../lib/apigw.js");
const { signAccessToken } = await import("../../lib/jwt.js");
const { ENV } = await import("../../config/env.js");
const { EXPERIMENTS } = await import("../../chemistry/data/experiments/index.js");
const { defaultDataset } = await import("../../chemistry/engine/dataset.js");
const { replayRun, expectedResults } = await import("../../chemistry/engine/ExperimentResultEngine.js");

let db, server, base;
const users = {};
const OWNER = { "x-internal-service-token": ENV.internalServiceToken, "x-owner-id": "7" };

async function call(method, path, { as, body, headers = {} } = {}) {
  const res = await fetch(`${base}/api/chemistry${path}`, {
    method, headers: { "Content-Type": "application/json", ...(as ? { Authorization: `Bearer ${users[as]}` } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: await res.json() };
}
async function good(...args) {
  const r = await call(...args);
  assert.equal(r.status, 200, `${args[0]} ${args[1]}: ${JSON.stringify(r.body).slice(0, 300)}`);
  return r.body;
}

before(async () => {
  db = await testConnection(SCHEMA);
  const people = [["asha", "STUDENT", "uni-a"], ["ben", "STUDENT", "uni-a"], ["chen", "STUDENT", "uni-b"], ["direct", "STUDENT", null], ["admin-a", "TENANT_ADMIN", "uni-a"], ["admin-b", "TENANT_ADMIN", "uni-b"]];
  for (const [name, role, tenantId] of people) {
    const [r] = await db.query("INSERT INTO `Users` SET ?", [{ FullName: name, Email: `${name}@example.test`, Role: role, TenantId: tenantId }]);
    users[name] = signAccessToken({ userId: r.insertId, role, tenantId, name });
    users[`${name}Id`] = r.insertId;
  }
  const app = express();
  app.use(express.json({ limit: "5mb" }));
  for (const r of CHEMISTRY_ROUTES) expressRoute(app, r, "/api");
  await new Promise((r) => { server = app.listen(0, "127.0.0.1", r); });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => { server?.close(); await db?.end(); await pool.end(); });

test("tables are created and seeded, and a second start changes nothing", async () => {
  await chemistryReady();
  const count = async (t) => (await db.query(`SELECT COUNT(*) AS n FROM \`chemistry_${t}\``))[0][0].n;
  assert.equal(await count("elements"), 118);
  assert.equal(await count("experiments"), 39);
  assert.ok((await count("chemicals")) >= 80);
  assert.equal(await count("experiment_steps"), EXPERIMENTS.reduce((n, e) => n + e.steps.length, 0));
  assert.ok((await count("reaction_products")) > 100);
  const [tables] = await db.query("SHOW TABLES LIKE 'chemistry\\_%'");
  assert.equal(tables.length, 23);

  // A record edited by an administrator survives; an untouched stale one is refreshed.
  await db.query("UPDATE chemistry_chemicals SET Name = 'Edited water', UpdatedBy = 'owner:1' WHERE Id = 'water'");
  await db.query("UPDATE chemistry_chemicals SET Name = 'Stale', SeedHash = 'old' WHERE Id = 'nacl'");
  const again = await import("../../lib/chemistrySchema.js?second");
  await again.chemistryReady();
  const [[water]] = await db.query("SELECT Name FROM chemistry_chemicals WHERE Id = 'water'");
  const [[nacl]] = await db.query("SELECT Name FROM chemistry_chemicals WHERE Id = 'nacl'");
  assert.equal(water.Name, "Edited water");
  assert.equal(nacl.Name, "Sodium chloride");
  await db.query("UPDATE chemistry_chemicals SET Name = 'Distilled water', UpdatedBy = NULL WHERE Id = 'water'");
});

test("science endpoints need a signed-in user and return the published data", async () => {
  assert.equal((await call("GET", "/elements")).status, 401);
  assert.equal((await good("GET", "/elements", { as: "asha" })).elements.length, 118);
  assert.deepEqual((await good("GET", "/elements?category=noble-gas&period=2", { as: "asha" })).elements.map((e) => e.symbol), ["Ne"]);
  assert.equal((await good("GET", "/elements/Fe", { as: "asha" })).element.atomicNumber, 26);
  assert.equal((await good("GET", "/elements/26", { as: "asha" })).element.symbol, "Fe");
  assert.equal((await call("GET", "/elements/Xx", { as: "asha" })).status, 404);
  assert.ok((await good("GET", "/chemicals?search=chloride", { as: "asha" })).chemicals.length > 2);
  assert.equal((await good("GET", "/chemicals/nacl", { as: "asha" })).chemical.formula, "NaCl");
  assert.equal((await call("GET", "/chemicals/constructor", { as: "asha" })).status, 404);
  assert.equal((await good("GET", "/equipment", { as: "asha" })).equipment.length, 42);
  assert.equal((await good("GET", "/compounds", { as: "asha" })).compounds.length, 11);
  assert.equal((await good("GET", "/categories", { as: "asha" })).categories.length, 6);
  assert.equal((await good("GET", "/experiments", { as: "asha" })).experiments.length, 39);
  assert.equal((await good("GET", "/reactions?type=displacement", { as: "asha" })).reactions.every((r) => r.type === "displacement"), true);
  const text = JSON.stringify(await good("GET", `/experiments/${EXPERIMENTS[5].id}`, { as: "asha" }));
  assert.ok(!text.includes('"answer"') && !text.includes('"expected":['), "answers are not sent");
});

test("reactions/simulate calculates supported mixtures and refuses the rest", async () => {
  const agcl = await good("POST", "/reactions/simulate", { as: "asha", body: { additions: [{ chemicalId: "agno3", amount: 10, unit: "mL", concentration: 0.1 }, { chemicalId: "nacl", amount: 10, unit: "mL", concentration: 0.1 }] } });
  assert.equal(agcl.result.supported, true);
  assert.ok(agcl.result.observation.precipitate.length);
  const refused = await good("POST", "/reactions/simulate", { as: "asha", body: { additions: [{ chemicalId: "kmno4", amount: 10, unit: "mL", concentration: 0.02 }, { chemicalId: "ethanol", amount: 5, unit: "mL" }] } });
  assert.equal(refused.result.supported, false);
  assert.equal((await call("POST", "/reactions/simulate", { as: "asha", body: { additions: [] } })).status, 400);
  assert.equal((await call("POST", "/reactions/simulate", { as: "asha", body: { additions: [{ chemicalId: "nacl", amount: -1, unit: "mL" }] } })).status, 400);
});

const experiment = EXPERIMENTS.find((e) => e.unknowns.length && e.graph);
const demo = experiment.steps.flatMap((s) => s.do || []);
let attempt, reportId;

test("a student carries out, saves, resumes and submits an experiment", async () => {
  attempt = (await good("POST", "/simulation/start", { as: "asha", body: { experimentId: experiment.id } })).attempt;
  assert.equal(attempt.resumed, false);
  assert.ok(!JSON.stringify(attempt.experiment.questions).includes('"answer"'));
  const id = attempt.id;
  const save = (from, actions, extra) => call("POST", "/simulation/action", { as: "asha", body: { attemptId: id, from, actions, ...extra } });
  assert.equal((await save(0, demo.slice(0, 3))).body.actionCount, 3);
  assert.equal((await save(0, demo.slice(0, 3))).body.actionCount, 3, "repeating a call changes nothing");
  assert.equal((await save(9, demo.slice(0, 1))).body.code, "ACTION_GAP");
  assert.equal((await save(2, demo.slice(2, 4), { answers: { calculations: { a: 1 }, quiz: { 0: 1 }, conclusion: "draft" } })).body.actionCount, 4, "undo rewrites the tail");
  assert.equal((await save(4, ["bad"])).status, 400);
  const resumed = (await good("POST", "/simulation/start", { as: "asha", body: { experimentId: experiment.id } })).attempt;
  assert.equal(resumed.id, id);
  assert.deepEqual(resumed.actions, demo.slice(0, 4));
  assert.deepEqual(resumed.unknowns, attempt.unknowns);
  assert.equal(resumed.answers.conclusion, "draft");
  await save(4, demo.slice(4));
  assert.ok((await good("POST", "/simulation/validate", { as: "asha", body: { attemptId: id } })).validation.steps.every(Boolean));
  assert.equal((await good("POST", "/student/observations", { as: "asha", body: { attemptId: id, note: "Colour changed", simulationTime: 12 } })).notes.length, 1);

  const { run } = await replayRun(experiment, attempt.unknowns, demo, defaultDataset());
  const answers = { calculations: Object.fromEntries(expectedResults(run).map((c) => [c.id, c.expected])), quiz: Object.fromEntries(experiment.questions.map((q, i) => [i, q.answer])), conclusion: "The unknown was determined." };
  assert.equal((await call("POST", "/student/submit", { as: "asha", body: { attemptId: id, answers: { ...answers, conclusion: "" } } })).status, 400);
  const [first, second] = await Promise.all([1, 2].map(() => call("POST", "/student/submit", { as: "asha", body: { attemptId: id, answers } })));
  assert.equal(first.status, 200, JSON.stringify(first.body).slice(0, 200));
  assert.equal(second.status, 200, "a double click returns the same report");
  assert.equal(first.body.report.score, 100);
  assert.equal(first.body.report.student.name, "asha");
  assert.equal(first.body.report.notes.length, 1);
  reportId = id;
  assert.equal((await save(0, demo)).body.code, "ATTEMPT_CLOSED");
  const [[rows]] = await db.query("SELECT (SELECT COUNT(*) FROM chemistry_results WHERE AttemptId = ?) AS results, (SELECT COUNT(*) FROM chemistry_calculations WHERE AttemptId = ?) AS calcs, (SELECT COUNT(*) FROM chemistry_student_answers WHERE AttemptId = ?) AS answers, (SELECT COUNT(*) FROM chemistry_graph_data WHERE AttemptId = ?) AS graphs, (SELECT COUNT(*) FROM chemistry_observations WHERE AttemptId = ? AND Source = 'INSTRUMENT') AS readings", [id, id, id, id, id]);
  assert.equal(rows.results, 1);
  assert.equal(rows.calcs, experiment.calculations.length);
  assert.equal(rows.answers, experiment.questions.length);
  assert.equal(rows.graphs, 1);
  assert.ok(rows.readings > 0);
  assert.equal((await good("GET", "/student/results", { as: "asha" })).results.length, 1);
  assert.equal((await good("GET", "/student/attempts", { as: "asha" })).attempts.length, 1);
});

test("the score comes from the server's replay, not from what the client claims", async () => {
  const a = (await good("POST", "/simulation/start", { as: "ben", body: { experimentId: experiment.id } })).attempt;
  const r = await good("POST", "/simulation/complete", { as: "ben", body: { attemptId: a.id, from: 0, actions: [{ type: "putOnSafety" }], answers: { calculations: { x: 1 }, quiz: {}, conclusion: "done", score: 100 }, score: 100 } });
  assert.ok(r.report.score < 20, `score ${r.report.score}`);
});

test("students see only their own work", async () => {
  for (const other of ["ben", "chen", "direct"]) {
    assert.equal((await call("GET", `/student/results/${reportId}`, { as: other })).status, 404);
    assert.equal((await call("GET", `/student/attempts/${reportId}`, { as: other })).status, 404);
    assert.equal((await call("POST", "/simulation/action", { as: other, body: { attemptId: reportId, from: 0, actions: [] } })).status, 404);
    assert.equal((await call("POST", "/student/observations", { as: other, body: { attemptId: reportId, note: "x" } })).status, 404);
  }
  for (const path of ["/faculty/results", "/faculty/students", "/faculty/summary", `/faculty/results/${reportId}`]) assert.equal((await call("GET", path, { as: "asha" })).status, 403, path);
  assert.equal((await call("PUT", `/faculty/results/${reportId}/review`, { as: "asha", body: { score: 100 } })).status, 403);
});

test("faculty review their own university only", async () => {
  assert.equal((await good("GET", "/faculty/results", { as: "admin-a" })).results.length, 2);
  assert.equal((await good("GET", "/faculty/results", { as: "admin-b" })).results.length, 0);
  assert.equal((await call("GET", `/faculty/results/${reportId}`, { as: "admin-b" })).status, 404);
  assert.equal((await call("PUT", `/faculty/results/${reportId}/review`, { as: "admin-b", body: { score: 1 } })).status, 404);
  assert.deepEqual((await good("GET", "/faculty/students", { as: "admin-a" })).students.map((s) => s.name), ["asha", "ben"]);
  assert.deepEqual((await good("GET", "/faculty/students", { as: "admin-b" })).students.map((s) => s.name), ["chen"]);
  assert.equal((await good("GET", "/faculty/summary", { as: "admin-a" })).summary.submitted, 2);
  assert.equal((await good("GET", "/faculty/summary", { as: "admin-b" })).summary.attempts, 0);
  assert.equal((await call("PUT", `/faculty/results/${reportId}/review`, { as: "admin-a", body: { score: 200 } })).status, 400);
  const r = await good("PUT", `/faculty/results/${reportId}/review`, { as: "admin-a", body: { score: 88, feedback: "Careful work." } });
  assert.equal(r.report.facultyScore, 88);
  assert.equal((await good("GET", `/student/results/${reportId}`, { as: "asha" })).report.feedback, "Careful work.");
  assert.equal((await call("POST", "/simulation/start", { as: "admin-a", body: { experimentId: experiment.id } })).status, 403);
});

test("saved workspaces belong to one student", async () => {
  const actions = [{ type: "addVessel", vesselType: "beaker100" }];
  const { saved } = await good("POST", "/student/saved", { as: "direct", body: { name: "My bench", actions } });
  assert.equal(saved[0].actionCount, 1);
  assert.equal((await good("POST", "/student/saved", { as: "direct", body: { name: "My bench", actions: [...actions, ...actions] } })).saved.length, 1);
  assert.equal((await good("GET", `/student/saved/${saved[0].id}`, { as: "direct" })).workspace.actions.length, 2);
  assert.equal((await call("GET", `/student/saved/${saved[0].id}`, { as: "asha" })).status, 404);
  assert.equal((await call("DELETE", `/student/saved/${saved[0].id}`, { as: "asha" })).status, 404);
  await good("DELETE", `/student/saved/${saved[0].id}`, { as: "direct" });
  assert.equal((await good("GET", "/student/saved", { as: "direct" })).saved.length, 0);
});

test("administration needs the owner service, whatever token a user holds", async () => {
  for (const [m, p] of [["GET", "/admin/overview"], ["GET", "/admin/chemicals"], ["POST", "/admin/chemicals"], ["PUT", "/admin/chemicals/water"], ["POST", "/admin/chemicals/water/publish"], ["POST", "/experiments"], ["PUT", `/experiments/${experiment.id}`], ["POST", "/admin/experiments"], ["PUT", `/admin/experiments/${experiment.id}`]]) {
    for (const as of [undefined, "asha", "admin-a"]) assert.equal((await call(m, p, { as, body: m === "GET" ? undefined : { id: "x" } })).status, 401, `${m} ${p}`);
  }
  assert.equal((await call("GET", "/admin/overview", { headers: { ...OWNER, "x-internal-service-token": "wrong" } })).status, 401);
  const env = [process.env.NODE_ENV, process.env.INTERNAL_SERVICE_TOKEN];
  process.env.NODE_ENV = "production"; delete process.env.INTERNAL_SERVICE_TOKEN;
  assert.equal((await call("GET", "/admin/overview", { headers: OWNER })).status, 403, "the public default token is refused in production");
  [process.env.NODE_ENV, process.env.INTERNAL_SERVICE_TOKEN] = env;
  if (env[0] === undefined) delete process.env.NODE_ENV;
  if (env[1] === undefined) delete process.env.INTERNAL_SERVICE_TOKEN;
});

test("an owner's chemical reaches students only after validation, approval and publishing", async () => {
  const owner = (m, p, body) => call(m, p, { headers: OWNER, body });
  const { chemical } = await good("GET", "/chemicals/nacl", { as: "asha" });
  const draft = { ...chemical, id: "nacl-test", name: "Test salt", M: 99 };
  assert.equal((await owner("POST", "/admin/chemicals", draft)).body.record.reviewState, "DRAFT");
  assert.equal((await owner("POST", "/admin/chemicals", draft)).status, 409);
  assert.equal((await call("GET", "/chemicals/nacl-test", { as: "asha" })).status, 404);
  const act = (action, kind = "chemicals", id = "nacl-test") => owner("POST", `/admin/${kind}/${id}/${action}`);
  assert.equal((await act("publish")).status, 409);
  assert.equal((await act("approve")).status, 409);
  const bad = (await act("validate")).body.record;
  assert.equal(bad.validation.ok, false);
  assert.match(bad.validation.errors.join(), /Molar mass/);
  await owner("PUT", "/admin/chemicals/nacl-test", { ...draft, M: chemical.M });
  assert.equal((await act("validate")).body.record.reviewState, "VALIDATED");
  assert.equal((await act("approve")).body.record.reviewState, "APPROVED");
  await owner("PUT", "/admin/chemicals/nacl-test", { ...draft, M: chemical.M, hazard: "None known." });
  assert.equal((await act("publish")).status, 409, "editing withdraws the approval");
  await act("validate"); await act("approve");
  assert.equal((await act("publish")).body.record.status, "PUBLISHED");
  assert.equal((await good("GET", "/chemicals/nacl-test", { as: "asha" })).chemical.name, "Test salt");
  await act("unpublish");
  assert.equal((await call("GET", "/chemicals/nacl-test", { as: "asha" })).status, 404);
  assert.equal((await act("unpublish", "chemicals", "hcl")).status, 409, "a chemical in use cannot be withdrawn");

  // A reaction edit that breaks conservation of mass is refused.
  const { data } = (await owner("GET", "/admin/reactions/zn-cu")).body.record;
  await owner("PUT", "/admin/reactions/zn-cu", { ...data, products: { Zn: 2, "s:Cu": 1 } });
  assert.match((await act("validate", "reactions", "zn-cu")).body.record.validation.errors.join(), /not balanced/);
  assert.equal((await act("discard", "reactions", "zn-cu")).body.record.hasDraft, false);
});

test("an owner edits and republishes an experiment without touching attempts in progress", async () => {
  const owner = (m, p, body) => call(m, p, { headers: OWNER, body });
  const open = (await good("POST", "/simulation/start", { as: "chen", body: { experimentId: experiment.id } })).attempt;
  const { data } = (await owner("GET", `/admin/experiments/${experiment.id}`)).body.record;
  assert.equal((await owner("PUT", `/experiments/${experiment.id}`, { ...data, title: "Renamed" })).body.record.hasDraft, true);
  for (const a of ["validate", "approve", "publish"]) assert.equal((await owner("POST", `/admin/experiments/${experiment.id}/${a}`)).status, 200, a);
  assert.equal((await good("GET", `/experiments/${experiment.id}`, { as: "chen" })).experiment.title, "Renamed");
  assert.equal((await good("GET", `/student/attempts/${open.id}`, { as: "chen" })).attempt.experiment.title, experiment.title);
  assert.equal((await owner("POST", `/admin/experiments/${experiment.id}/unpublish`)).body.record.status, "RETIRED");
  assert.equal((await good("GET", "/experiments", { as: "chen" })).experiments.length, 38);
  assert.equal((await owner("GET", "/admin/overview")).body.overview.experiments.published, 38);
  assert.equal((await owner("GET", "/admin/results")).body.results.length, 2);
  assert.equal((await owner("GET", "/admin/nonsense")).status, 404);
  const cats = (await owner("POST", "/admin/categories", { id: "green", name: "Green Chemistry", displayOrder: 9 })).body.categories;
  assert.ok(cats.some((c) => c.id === "green"));
  assert.equal((await owner("POST", "/admin/categories", { id: "analytical", name: "Analytical", isActive: false })).status, 409);
  assert.equal((await owner("PUT", "/admin/equipment/testTube", { name: "Glass tube" })).body.equipment.find((x) => x.id === "testTube").name, "Glass tube");
});
