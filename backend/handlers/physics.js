/** /api/physics/* — REST handlers for the Advanced 3D Physics Virtual Laboratory (simulation-only). */
import crypto from "crypto";
import { ok } from "../lib/apigw.js";
import { badRequest, forbidden, notFound, unauthorized } from "../lib/errors.js";
import { ENV } from "../config/env.js";
import { resolveAuthTenantId } from "../lib/studentTenant.js";
import * as repo from "../repositories/physicsRepository.js";
import { runPhysicsSimulation, sampleSimulationSeries } from "../physics/engines/index.js";

const query = (p) => p.queryStringParameters || {};
const read = (fn) => async (p) => ok(await fn(query(p), p.pathParameters || {}, p.body || {}));

async function userContext(p) {
  const userId = Number(p.auth?.userId);
  if (!Number.isInteger(userId) || userId <= 0) throw unauthorized("Authenticated user required");
  const tenantId = await resolveAuthTenantId(p.auth, { fallback: "PLATFORM" });
  return { userId, tenantId };
}
const asUser = (fn) => async (p) => ok(await fn(await userContext(p), p.body || {}, p.pathParameters || {}, query(p)));

function requireOwnerService(p) {
  if (process.env.NODE_ENV === "production" && !process.env.INTERNAL_SERVICE_TOKEN) {
    throw forbidden("Set INTERNAL_SERVICE_TOKEN to enable physics laboratory administration.");
  }
  const given = Buffer.from(String(p.headers?.["x-internal-service-token"] || ""));
  const expected = Buffer.from(ENV.internalServiceToken);
  const owner = String(p.headers?.["x-owner-id"] || "").slice(0, 57);
  if (!owner || given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) {
    throw unauthorized("Owner access required");
  }
  return `owner:${owner}`;
}
const asOwner = (fn) => async (p) => ok(await fn(requireOwnerService(p), p.pathParameters || {}, p.body || {}, query(p)));

const SIGNED_IN = [
  ["GET", "/categories", read(async (q) => ({ categories: await repo.listCategories({ includeInactive: q.all === "1" }) }))],
  ["GET", "/categories/:id", read(async (_q, { id }) => {
    const category = await repo.getCategory(id);
    if (!category) throw notFound("Physics category not found");
    return { category };
  })],
  ["GET", "/experiments", read(async (q) => ({
    experiments: await repo.listExperiments({ categoryId: q.categoryId, q: q.q, difficulty: q.difficulty, featured: q.featured }),
  }))],
  ["GET", "/experiments/:id", read(async (_q, { id }) => {
    const experiment = await repo.getExperiment(id);
    if (!experiment) throw notFound("Physics experiment not found");
    return { experiment };
  })],
  ["GET", "/equipment", read(async (q) => ({ equipment: await repo.listEquipment({ categoryId: q.categoryId }) }))],
  ["GET", "/equipment/:id", read(async (_q, { id }) => {
    const item = await repo.getEquipment(id);
    if (!item) throw notFound("Equipment not found");
    return { equipment: item };
  })],
  ["GET", "/instruments", read(async () => ({ instruments: await repo.listInstruments() }))],
  ["GET", "/instruments/:id", read(async (_q, { id }) => {
    const instrument = await repo.getInstrument(id);
    if (!instrument) throw notFound("Instrument not found");
    return { instrument };
  })],
  ["GET", "/constants", read(async () => ({ constants: await repo.listConstants(), references: await repo.listReferences() }))],

  // Real-time simulation lifecycle & calculation API
  ["POST", "/simulation/start", asUser(async (ctx, body) => {
    const exp = await repo.getExperiment(body.experimentId);
    if (!exp) throw notFound("Physics experiment not found");
    const defaults = Object.fromEntries((exp.params || []).map((p) => [p.key, p.defaultValue]));
    const parameters = { ...defaults, ...(body.parameters || {}) };
    const id = `phys_${crypto.randomBytes(10).toString("hex")}`;
    const session = await repo.createSession({
      id, tenantId: ctx.tenantId, userId: ctx.userId, experimentId: exp.id,
      parameters, layout: body.layout || exp.equipment.map((e) => ({ id: e.id, position: e.defaultPosition, rotation: e.defaultRotation })),
      connections: body.connections || exp.connections,
    });
    const state = runPhysicsSimulation(exp.engineKey, exp.solverKey, parameters, 0);
    return { session, experiment: exp, state };
  })],
  ["POST", "/simulation/action", asUser(async (ctx, body) => {
    const { sessionId, status, parameters, layout, connections, simulationTime, speed } = body;
    if (!sessionId) throw badRequest("sessionId is required");
    const session = await repo.updateSession(sessionId, {
      tenantId: ctx.tenantId, userId: ctx.userId, status, parameters, layout, connections, simulationTime, speed,
    });
    if (!session) throw notFound("Simulation session not found");
    const exp = await repo.getExperiment(session.experimentId);
    const state = exp ? runPhysicsSimulation(exp.engineKey, exp.solverKey, session.parameters, session.simulationTime) : null;
    return { session, state };
  })],
  ["POST", "/simulation/validate", asUser(async (_ctx, body) => {
    const exp = await repo.getExperiment(body.experimentId);
    if (!exp) throw notFound("Physics experiment not found");
    const placedIds = new Set((body.layout || []).map((item) => item.equipmentId || item.id));
    const missing = exp.equipment.filter((eq) => eq.role === "PRIMARY" && !placedIds.has(eq.id)).map((eq) => eq.name);
    const state = runPhysicsSimulation(exp.engineKey, exp.solverKey, body.parameters || {}, Number(body.simulationTime || 0));
    const series = sampleSimulationSeries(exp.engineKey, exp.solverKey, body.parameters || {}, { duration: 5, steps: 25 });
    return { valid: missing.length === 0, missingEquipment: missing, state, series };
  })],
  ["POST", "/simulation/save", asUser(async (ctx, body) => {
    if (!body.experimentId) throw badRequest("experimentId is required");
    const saved = await repo.saveSimulation({
      tenantId: ctx.tenantId, userId: ctx.userId, experimentId: body.experimentId,
      name: String(body.name || "Saved Simulation").slice(0, 160),
      notes: String(body.notes || "").slice(0, 1000),
      parameters: body.parameters || {}, apparatusLayout: body.apparatusLayout || [],
      connections: body.connections || [], instruments: body.instruments || [], cameraState: body.cameraState || null,
    });
    if (body.sessionId) {
      await repo.addSnapshot({
        sessionId: body.sessionId, tenantId: ctx.tenantId, simulationTime: Number(body.simulationTime || 0),
        parameters: body.parameters || {}, stateSummary: body.stateSummary || {},
      }).catch(() => {});
    }
    return { saved };
  })],
  ["POST", "/simulation/reset", asUser(async (ctx, body) => {
    const session = body.sessionId ? await repo.getSession(body.sessionId, ctx) : null;
    const expId = session?.experimentId || body.experimentId;
    const exp = await repo.getExperiment(expId);
    if (!exp) throw notFound("Physics experiment not found");
    const defaults = Object.fromEntries((exp.params || []).map((p) => [p.key, p.defaultValue]));
    const updated = session
      ? await repo.updateSession(session.id, { tenantId: ctx.tenantId, userId: ctx.userId, status: "RESET", parameters: defaults, simulationTime: 0, speed: 1 })
      : null;
    const state = runPhysicsSimulation(exp.engineKey, exp.solverKey, defaults, 0);
    return { session: updated, parameters: defaults, state };
  })],

  // Measurements / observations
  ["POST", "/measurements", asUser(async (ctx, body) => {
    if (!body.sessionId || !body.experimentId) throw badRequest("sessionId and experimentId are required");
    const obs = await repo.addObservation({
      sessionId: body.sessionId, tenantId: ctx.tenantId, userId: ctx.userId, experimentId: body.experimentId,
      measurementKey: String(body.measurementKey || "reading").slice(0, 64),
      label: String(body.label || body.measurementKey || "Reading").slice(0, 120),
      numericValue: Number.isFinite(Number(body.numericValue)) ? Number(body.numericValue) : null,
      formattedValue: String(body.formattedValue ?? body.numericValue ?? ""),
      unit: String(body.unit || "").slice(0, 32),
      uncertainty: Number.isFinite(Number(body.uncertainty)) ? Number(body.uncertainty) : null,
      simulationTime: Number(body.simulationTime || 0),
      note: body.note ? String(body.note).slice(0, 1000) : null,
    });
    return { observation: obs };
  })],
  ["GET", "/measurements/:sessionId", asUser(async (ctx, _b, { sessionId }) => ({
    observations: await repo.listObservations(sessionId, ctx),
  }))],

  // Student saved & recent simulations
  ["GET", "/student/recent", asUser(async (ctx) => ({ sessions: await repo.listRecentSessions(ctx) }))],
  ["GET", "/student/saved", asUser(async (ctx) => ({ saved: await repo.listSavedSimulations(ctx) }))],
  ["POST", "/student/saved", asUser(async (ctx, body) => {
    if (!body.experimentId) throw badRequest("experimentId is required");
    const saved = await repo.saveSimulation({
      tenantId: ctx.tenantId, userId: ctx.userId, experimentId: body.experimentId,
      name: String(body.name || "Saved Simulation").slice(0, 160),
      notes: String(body.notes || "").slice(0, 1000),
      parameters: body.parameters || {}, apparatusLayout: body.apparatusLayout || [],
      connections: body.connections || [], instruments: body.instruments || [], cameraState: body.cameraState || null,
    });
    return { saved };
  })],
  ["DELETE", "/student/saved/:id", asUser(async (ctx, _b, { id }) => {
    const okDel = await repo.deleteSavedSimulation(Number(id), ctx);
    if (!okDel) throw notFound("Saved simulation not found");
    return { deleted: true };
  })],
];

const OWNER = [
  ["POST", "/experiments", asOwner(async (o, _x, b) => ({ experiment: await repo.upsertExperiment(null, b, o) }))],
  ["PUT", "/experiments/:id", asOwner(async (o, { id }, b) => ({ experiment: await repo.upsertExperiment(id, b, o) }))],
  ["GET", "/admin/overview", asOwner(async () => ({ overview: await repo.getAdminOverview() }))],
  ["GET", "/admin/categories", asOwner(async () => ({ categories: await repo.listCategories({ includeInactive: true }) }))],
  ["POST", "/admin/categories", asOwner(async (o, _x, b) => ({ category: await repo.upsertCategory(b, o) }))],
  ["PUT", "/admin/categories/:id", asOwner(async (o, { id }, b) => ({ category: await repo.upsertCategory({ ...b, id }, o) }))],
  ["GET", "/admin/experiments", asOwner(async (_o, _x, _b, q) => ({ experiments: await repo.listExperiments({ categoryId: q.categoryId, q: q.q, includeAll: true }) }))],
  ["GET", "/admin/experiments/:id", asOwner(async (_o, { id }) => ({ experiment: await repo.getExperiment(id, { includeUnpublished: true }) }))],
  ["POST", "/admin/experiments", asOwner(async (o, _x, b) => ({ experiment: await repo.upsertExperiment(null, b, o) }))],
  ["PUT", "/admin/experiments/:id", asOwner(async (o, { id }, b) => ({ experiment: await repo.upsertExperiment(id, b, o) }))],
  ["POST", "/admin/experiments/:id/publish", asOwner(async (o, { id }, b) => ({ experiment: await repo.setExperimentStatus(id, b.status || "PUBLISHED", o) }))],
  ["GET", "/admin/equipment", asOwner(async () => ({ equipment: await repo.listEquipment({ includeInactive: true }), instruments: await repo.listInstruments() }))],
  ["POST", "/admin/equipment", asOwner(async (o, _x, b) => ({ equipment: await repo.upsertEquipment(null, b, o) }))],
  ["PUT", "/admin/equipment/:id", asOwner(async (o, { id }, b) => ({ equipment: await repo.upsertEquipment(id, b, o) }))],
  ["GET", "/admin/constants", asOwner(async () => ({ constants: await repo.listConstants() }))],
  ["PUT", "/admin/constants/:symbol", asOwner(async (o, { symbol }, b) => ({ constant: await repo.updateConstant(symbol, b, o) }))],
];

const routes = (list, auth) => list.map(([method, path, handler]) => ({ method, path: `/physics${path}`, handler, auth }));
export const PHYSICS_ROUTES = [...routes(SIGNED_IN, true), ...routes(OWNER, false)];
