/** /api/chemistry/* — thin handlers; logic lives in services/chemistry and chemistry/engine. */
import crypto from "crypto";
import { ok } from "../lib/apigw.js";
import { badRequest, forbidden, notFound, unauthorized } from "../lib/errors.js";
import { ENV } from "../config/env.js";
import { ROLES } from "../constants/roles.js";
import { requireRoles } from "../middleware/PermissionMiddleware.js";
import { resolveAuthTenantId } from "../lib/studentTenant.js";
import * as repo from "../repositories/chemistryRepository.js";
import * as science from "../services/chemistry/scienceService.js";
import * as attempts from "../services/chemistry/attemptService.js";
import * as admin from "../services/chemistry/adminService.js";

const query = (p) => p.queryStringParameters || {};
const read = (fn) => async (p) => ok(await fn(query(p), p.pathParameters || {}, p.body || {}));

// ---- students ----
async function studentContext(p) {
  requireRoles(ROLES.STUDENT)(p);
  const userId = Number(p.auth.userId);
  if (!Number.isInteger(userId) || userId <= 0) throw unauthorized("Student account required");
  return { userId, tenantId: await resolveAuthTenantId(p.auth, { fallback: "PLATFORM" }) };
}
const asStudent = (fn) => async (p) => ok(await fn(await studentContext(p), p.body || {}, p.pathParameters || {}));

const submit = asStudent(async ({ userId }, { attemptId, from, actions, answers }) => ({ report: await attempts.submitAttempt({ userId, attemptId, from, actions, answers }) }));
const savedWorkspace = async ({ userId }, _b, { id }) => {
  const workspace = await repo.getSaved(userId, Number(id));
  if (!workspace) throw notFound("Saved workspace not found");
  return { workspace };
};
const deleteSaved = async ({ userId }, _b, { id }) => {
  if (!(await repo.deleteSaved(userId, Number(id)))) throw notFound("Saved workspace not found");
  return {};
};

// ---- faculty: the university's administrators and instructors, always limited to their own tenant ----
const asFaculty = (fn) => async (p) => {
  requireRoles(ROLES.TENANT_ADMIN, "FACULTY", "INSTRUCTOR")(p);
  const tenantId = await resolveAuthTenantId(p.auth);
  if (!tenantId) throw forbidden("Your account is not linked to a university.");
  return ok(await fn(tenantId, p));
};
async function review(tenantId, p) {
  const { score, feedback } = p.body || {};
  const value = score === null || score === undefined || score === "" ? null : Number(score);
  if (value !== null && !(value >= 0 && value <= 100)) throw badRequest("The score must be between 0 and 100.");
  const text = String(feedback || "").trim();
  if (text.length > 2000) throw badRequest("Feedback is limited to 2000 characters.");
  if (value === null && !text) throw badRequest("Give a score or feedback.");
  const { id } = p.pathParameters;
  if (!(await repo.review(tenantId, id, { score: value, feedback: text || null, reviewer: String(p.auth.userId || "").slice(0, 64) }))) throw notFound("Submission not found");
  return { report: await attempts.getReport(id, { tenantId }) };
}

// ---- platform owner: called by the owner backend after it has checked the owner's session ----
function requireOwnerService(p) {
  // The development default is public in the repository, so production must set its own secret.
  if (process.env.NODE_ENV === "production" && !process.env.INTERNAL_SERVICE_TOKEN) throw forbidden("Set INTERNAL_SERVICE_TOKEN to enable chemistry administration.");
  const given = Buffer.from(String(p.headers["x-internal-service-token"] || ""));
  const expected = Buffer.from(ENV.internalServiceToken);
  const owner = String(p.headers["x-owner-id"] || "").slice(0, 57);
  if (!owner || given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) throw unauthorized("Owner access required");
  return `owner:${owner}`;
}
const asOwner = (fn) => async (p) => ok(await fn(requireOwnerService(p), p.pathParameters || {}, p.body || {}, query(p)));
const create = (kind) => asOwner(async (o, x, b) => ({ record: await admin.create(kind || x.kind, b, o) }));
const update = (kind) => asOwner(async (o, x, b) => ({ record: await admin.update(kind || x.kind, x.id, b, o) }));

const SIGNED_IN = [
  // Science, for any signed-in user
  ["GET", "/elements", read(async (q) => ({ elements: await science.listElements(q) }))],
  ["GET", "/elements/:id", read(async (_q, { id }) => ({ element: await science.getElement(id) }))],
  ["GET", "/chemicals", read(async (q) => ({ chemicals: await science.listChemicals(q) }))],
  ["GET", "/chemicals/:id", read((_q, { id }) => science.getChemical(id))],
  ["GET", "/equipment", read(async () => ({ equipment: await repo.equipment() }))],
  ["GET", "/compounds", read(async () => ({ compounds: await repo.compoundRecords() }))],
  ["GET", "/categories", read(async () => ({ categories: await repo.categories() }))],
  ["GET", "/experiments", read(async (q) => ({ experiments: await science.listExperiments(q) }))],
  ["GET", "/experiments/:id", read(async (_q, { id }) => ({ experiment: await science.getExperiment(id) }))],
  ["GET", "/reactions", read(async (q) => ({ reactions: await science.listReactions(q) }))],
  ["POST", "/reactions/simulate", read(async (_q, _x, b) => ({ result: await science.simulateReaction(b) }))],
  // Students
  ["POST", "/simulation/start", asStudent(async (s, b) => ({ attempt: await attempts.startAttempt({ ...s, experimentId: b.experimentId }) }))],
  ["POST", "/simulation/action", asStudent(async ({ userId }, { attemptId, from, actions, answers }) => ({ actionCount: await attempts.saveActions({ userId, attemptId, from, actions, answers }) }))],
  ["POST", "/simulation/validate", asStudent(async ({ userId }, { attemptId }) => ({ validation: await attempts.validateAttempt({ userId, attemptId }) }))],
  ["POST", "/simulation/complete", submit],
  ["POST", "/student/submit", submit],
  ["GET", "/student/attempts", asStudent(async ({ userId }) => ({ attempts: await repo.listAttempts(userId) }))],
  ["GET", "/student/attempts/:id", asStudent(async ({ userId }, _b, { id }) => ({ attempt: await attempts.resumeAttempt(id, userId) }))],
  ["GET", "/student/results", asStudent(async ({ userId }) => ({ results: (await repo.listAttempts(userId)).filter((a) => a.status !== "IN_PROGRESS") }))],
  ["GET", "/student/results/:id", asStudent(async ({ userId }, _b, { id }) => ({ report: await attempts.getReport(id, { userId }) }))],
  ["POST", "/student/observations", asStudent(async ({ userId }, { attemptId, note, simulationTime }) => ({ notes: await attempts.addNote({ userId, attemptId, note, simulationTime }) }))],
  ["GET", "/student/saved", asStudent(async ({ userId }) => ({ saved: await repo.listSaved(userId) }))],
  ["POST", "/student/saved", asStudent(async (s, { name, actions }) => ({ saved: await attempts.saveWorkspace({ ...s, name, actions }) }))],
  ["GET", "/student/saved/:id", asStudent(savedWorkspace)],
  ["DELETE", "/student/saved/:id", asStudent(deleteSaved)],
  // Faculty
  ["GET", "/faculty/results", asFaculty(async (t, p) => { const { status, experimentId, userId } = query(p); return { results: await repo.results(t, { status, experimentId, userId }) }; })],
  ["GET", "/faculty/results/:id", asFaculty(async (t, p) => ({ report: await attempts.getReport(p.pathParameters.id, { tenantId: t }) }))],
  ["PUT", "/faculty/results/:id/review", asFaculty(review)],
  ["GET", "/faculty/students", asFaculty(async (t) => ({ students: await repo.tenantStudents(t) }))],
  ["GET", "/faculty/summary", asFaculty(async (t) => ({ summary: await repo.summary(t) }))],
];
/** Service to service: no student token; asOwner checks every call. Fixed paths come before /admin/:kind. */
const OWNER = [
  ["POST", "/experiments", create("experiments")],
  ["PUT", "/experiments/:id", update("experiments")],
  ["GET", "/admin/overview", asOwner(async () => ({ overview: await admin.overview() }))],
  ["GET", "/admin/results", asOwner(async (_o, _x, _b, { tenantId, status, experimentId }) => ({ results: await repo.results(tenantId || null, { status, experimentId }) }))],
  ["POST", "/admin/categories", asOwner(async (o, _x, b) => ({ categories: await admin.saveCategory(b, o) }))],
  ["PUT", "/admin/equipment/:id", asOwner(async (o, { id }, b) => ({ equipment: await admin.saveEquipment(id, b, o) }))],
  ["GET", "/admin/:kind", asOwner(async (_o, { kind }) => ({ records: await admin.list(kind) }))],
  ["GET", "/admin/:kind/:id", asOwner(async (_o, { kind, id }) => ({ record: await admin.get(kind, id) }))],
  ["POST", "/admin/:kind", create()],
  ["PUT", "/admin/:kind/:id", update()],
  ["POST", "/admin/:kind/:id/:action", asOwner(async (o, { kind, id, action }) => ({ record: await admin.act(kind, id, action, o) }))],
];
const routes = (list, auth) => list.map(([method, path, handler]) => ({ method, path: `/chemistry${path}`, handler, auth }));
export const CHEMISTRY_ROUTES = [...routes(SIGNED_IN, true), ...routes(OWNER, false)];
