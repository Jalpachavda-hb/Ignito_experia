import jwt from "jsonwebtoken";
import { ENV } from "../config/env.js";
import { unauthorized } from "../lib/apigw.js";

/**
 * JWT verification middleware.
 * Attaches decoded payload to req.auth
 */
export function authMiddleware(req, res, next) {
  const authHeader = req.headers["authorization"];
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    const resp = unauthorized("Missing or invalid Authorization header");
    return res.status(resp.statusCode).json(resp.body);
  }

  const token = authHeader.slice(7);
  try {
    const decoded = jwt.verify(token, ENV.jwtSecret);
    req.auth = decoded;
    next();
  } catch (err) {
    const resp = unauthorized("Token is invalid or expired");
    return res.status(resp.statusCode).json(resp.body);
  }
}

/**
 * Owner-only routes (lab management). This backend also signs TENANT_ADMIN tokens (university
 * admins log in here), and authMiddleware only verifies the signature, so writes must check
 * that the caller is a platform owner: the signed ownerId claim, and not a tenant-admin role.
 * Use after authMiddleware.
 */
export function requireOwner(req, res, next) {
  const role = String(req.auth?.role || "").toUpperCase();
  if (!req.auth?.ownerId || role === "TENANT_ADMIN" || role === "STUDENT") {
    return res.status(403).json({ success: false, code: "OWNER_ONLY", message: "Only the platform owner can manage labs." });
  }
  next();
}

/**
 * Service-to-Service internal token authentication middleware.
 */
export function internalServiceAuthMiddleware(req, res, next) {
  const token = req.headers['x-internal-service-token'] || (req.headers['authorization']?.replace(/^Bearer\s+/i, ''));
  const expectedToken = process.env.INTERNAL_SERVICE_TOKEN || "ignito-internal-service-secret-token";
  if (!token || token !== expectedToken) {
    return res.status(401).json({ success: false, message: "Unauthorized internal service request" });
  }
  next();
}

