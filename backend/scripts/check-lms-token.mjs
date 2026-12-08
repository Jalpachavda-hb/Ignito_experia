/**
 * Checks a real LMS SSO token against backend/.env, without touching the database.
 *
 *   npm run sso:check -- <token>
 *
 * Prints the header, whether the signature/issuer/audience/expiry pass, and the student
 * values Experia will read from the token. It never prints LMS_JWT_SECRET.
 */
import jwt from "jsonwebtoken";
import "../config/env.js";
import { verifyLmsSsoToken } from "../lib/lmsSsoVerifier.js";
import { readLmsClaims } from "../lib/lmsClaims.js";

const token = String(process.argv[2] || "").replace(/^Bearer\s+/i, "").trim();
if (!token) {
  console.error("Usage: npm run sso:check -- <token>");
  process.exit(2);
}

const decoded = jwt.decode(token, { complete: true });
if (!decoded) {
  console.error("Not a JWT (expected three base64url parts separated by dots).");
  process.exit(1);
}

console.log("Header:", decoded.header);
console.log("Claim names in token:", Object.keys(decoded.payload || {}));
const p = decoded.payload || {};
for (const k of ["iss", "aud", "iat", "nbf", "exp"]) {
  if (p[k] == null) continue;
  const when = ["iat", "nbf", "exp"].includes(k) ? ` (${new Date(p[k] * 1000).toISOString()})` : "";
  console.log(`  ${k}: ${JSON.stringify(p[k])}${when}`);
}
console.log("Configured: LMS_JWT_SECRET", process.env.LMS_JWT_SECRET ? "set" : "MISSING",
  "| encoding", process.env.LMS_JWT_SECRET_ENCODING || "utf8",
  "| issuer", process.env.LMS_JWT_ISSUER || "(not checked)",
  "| audience", process.env.LMS_JWT_AUDIENCE || process.env.LMS_SSO_AUDIENCE || "(not checked)");

try {
  const payload = await verifyLmsSsoToken(token);
  console.log("\nVERIFIED: signature, issuer, audience and expiry are OK.");
  const claims = readLmsClaims(payload);
  console.log("\nStudent values Experia reads from this token:");
  for (const [field, value] of Object.entries(claims)) {
    console.log(`  ${field.padEnd(17)} ${value ?? "-"}`);
  }
  const missing = ["subject", "email", "name", "studentId"].filter((f) => !claims[f]);
  if (missing.length) {
    console.log(`\nNot found in token: ${missing.join(", ")}. If the LMS uses other claim names, map them with LMS_JWT_CLAIM_MAP.`);
  }
  if (!claims.tenantSlug && !claims.tenantId) {
    console.log("No university claim (tenantSlug/tenantId): the university comes from the ?slug= in the launch URL or the portal host.");
  }
} catch (err) {
  console.error(`\nREJECTED (${err.statusCode || "error"}): ${err.message}`);
  process.exit(1);
}
