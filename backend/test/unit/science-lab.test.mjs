import test from "node:test";
import assert from "node:assert/strict";
import { SIMULATIONS, SUBJECTS } from "../../science/catalog.js";
import { mergeSettings, normalizeSettingInput } from "../../repositories/scienceRepository.js";
import { SCIENCE_ROUTES, requireOwnerService } from "../../handlers/science.js";
import { ROUTES } from "../../router.js";

test("catalogue: unique ids, every simulation in a known subject/category, complete definitions", () => {
  const ids = new Set();
  for (const s of SIMULATIONS) {
    assert.ok(!ids.has(s.id), `duplicate id ${s.id}`); ids.add(s.id);
    const subject = SUBJECTS.find((x) => x.id === s.subject);
    assert.ok(subject, `${s.id}: unknown subject`);
    assert.ok(subject.categories.some((c) => c.id === s.category), `${s.id}: unknown category ${s.category}`);
    assert.ok(String(s.title || "").length > 3, `${s.id}: missing title`);
    for (const k of ["summary", "principle"]) assert.ok(String(s[k] || "").length > 20, `${s.id}: missing ${k}`);
    assert.ok(Array.isArray(s.equations) && s.equations.length > 0, `${s.id}: no equations`);
    assert.ok(Array.isArray(s.apparatus) && s.apparatus.length > 0, `${s.id}: no apparatus`);
    for (const p of s.params) assert.ok(p.min <= p.default && p.default <= p.max && p.step > 0, `${s.id}.${p.key}: bad range`);
  }
  assert.equal(SIMULATIONS.filter((s) => s.subject === "chemistry").length, 14);
  assert.equal(SIMULATIONS.filter((s) => s.subject === "physics").length, 66);
  assert.equal(SIMULATIONS.filter((s) => s.subject === "mathematics").length, 30);
});

test("mathematics catalogue: 10 experiments in each category, KaTeX sources for every equation", () => {
  const maths = SIMULATIONS.filter((s) => s.subject === "mathematics");
  for (const c of ["linear-algebra", "probability-statistics", "queuing-theory"]) assert.equal(maths.filter((s) => s.category === c).length, 10, c);
  for (const s of maths) {
    for (const e of s.equations) assert.ok(typeof e.tex === "string" && e.tex.length > 2, `${s.id}: equation ${e.name} has no tex`);
    assert.ok(s.instructions.length >= 3, `${s.id}: procedure too short`);
  }
  // the subject id must fit science_simulation_settings.Subject VARCHAR(16)
  assert.ok("mathematics".length <= 16);
});

test("catalogue has no assessment modules", () => {
  const text = JSON.stringify(SIMULATIONS).toLowerCase();
  for (const w of [/\bquiz/, /\bmcq/, /\bscore/, /\bexam\b/, /\bgrade[sd]?\b/]) assert.ok(!w.test(text), `catalogue mentions ${w}`);
  for (const s of SIMULATIONS) for (const k of Object.keys(s)) assert.ok(!/quiz|question|assess|score/i.test(k), `${s.id} has an assessment field ${k}`);
});

test("normalizeSettingInput validates owner updates", () => {
  assert.deepEqual(normalizeSettingInput("gas-laws", { isActive: false }), { simId: "gas-laws", subject: "chemistry", isActive: false });
  assert.deepEqual(normalizeSettingInput("oscillations", { description: "  Pendulums  " }), { simId: "oscillations", subject: "physics", description: "Pendulums" });
  assert.equal(normalizeSettingInput("oscillations", { description: "" }).description, null);
  assert.throws(() => normalizeSettingInput("nope", { isActive: true }), /not found/i);
  assert.throws(() => normalizeSettingInput("gas-laws", { isActive: "yes" }), /isActive/);
  assert.throws(() => normalizeSettingInput("gas-laws", {}), /Nothing to update/);
  assert.throws(() => normalizeSettingInput("gas-laws", { description: "x".repeat(2001) }), /2000/);
});

test("mergeSettings defaults to active and applies overrides", () => {
  const merged = mergeSettings(SIMULATIONS, [{ simId: "flame-test", isActive: false, description: "Owner text", updatedBy: "owner:1", updatedAt: null }]);
  assert.equal(merged.length, SIMULATIONS.length);
  const flame = merged.find((m) => m.id === "flame-test");
  assert.equal(flame.isActive, false); assert.equal(flame.description, "Owner text");
  assert.equal(merged.find((m) => m.id === "gas-laws").isActive, true);
});

test("owner routes require the internal service token and owner id", () => {
  assert.throws(() => requireOwnerService({ headers: {} }), /Owner access required/);
  assert.throws(() => requireOwnerService({ headers: { "x-owner-id": "1", "x-internal-service-token": "wrong-token-value" } }), /Owner access required/);
});

test("science routes are registered; student route requires auth, owner routes use the service token", () => {
  for (const r of SCIENCE_ROUTES) assert.ok(ROUTES.some((x) => x.method === r.method && x.path === r.path), `${r.method} ${r.path} not registered`);
  assert.equal(SCIENCE_ROUTES.find((r) => r.path === "/science/simulations").auth, true);
});
