/**
 * /api/science/*: the 3D Science Lab (Chemistry + Physics browser simulations).
 * The simulations run entirely in the browser; the server only stores owner availability/description overrides.
 *   GET  /science/simulations                 signed-in users: overrides used by the student catalogue
 *   GET  /science/admin/simulations           owner (internal service token): catalogue joined with overrides
 *   PUT  /science/admin/simulations/:id       owner: { isActive?, description? }
 */
import crypto from "crypto";
import { ok } from "../lib/apigw.js";
import { forbidden, unauthorized } from "../lib/errors.js";
import { ENV } from "../config/env.js";
import * as repo from "../repositories/scienceRepository.js";

export function requireOwnerService(p) {
  if (process.env.NODE_ENV === "production" && !process.env.INTERNAL_SERVICE_TOKEN) {
    throw forbidden("Set INTERNAL_SERVICE_TOKEN to enable science lab administration.");
  }
  const given = Buffer.from(String(p.headers?.["x-internal-service-token"] || ""));
  const expected = Buffer.from(ENV.internalServiceToken);
  const owner = String(p.headers?.["x-owner-id"] || "").slice(0, 57);
  if (!owner || given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) {
    throw unauthorized("Owner access required");
  }
  return `owner:${owner}`;
}

const signedIn = async (p) => {
  const userId = Number(p.auth?.userId);
  if (!Number.isInteger(userId) || userId <= 0) throw unauthorized("Authenticated user required");
  const settings = await repo.listSettings();
  return ok({ settings: settings.map(({ simId, subject, isActive, description }) => ({ simId, subject, isActive, description })) });
};

export const SCIENCE_ROUTES = [
  { method: "GET", path: "/science/simulations", handler: signedIn, auth: true },
  { method: "GET", path: "/science/admin/simulations", auth: false, handler: async (p) => { requireOwnerService(p); return ok({ simulations: await repo.listSimulationsForOwner() }); } },
  { method: "PUT", path: "/science/admin/simulations/:id", auth: false, handler: async (p) => {
    const actor = requireOwnerService(p);
    return ok({ simulation: await repo.updateSetting(p.pathParameters?.id, p.body || {}, actor) });
  } },
];
