// The chemistry administration proxy: owner only, forwards the service token and the acting owner.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import jwt from "jsonwebtoken";

process.env.INTERNAL_SERVICE_TOKEN = "test-internal-token";
const seen = [];
const upstreamApp = express();
upstreamApp.use(express.json());
upstreamApp.use((req, res) => {
  seen.push({ method: req.method, url: req.url, token: req.headers["x-internal-service-token"], owner: req.headers["x-owner-id"], auth: req.headers.authorization, body: req.body });
  if (req.url.includes("refused")) return res.status(401).json({ success: false });
  return res.status(req.url.includes("conflict") ? 409 : 200).json({ success: true, message: "m" });
});
const upstream = upstreamApp.listen(0);
process.env.STUDENT_API_URL = `http://127.0.0.1:${upstream.address().port}/api/`;

const { ENV } = await import("../config/env.js");
const { setupRoutes } = await import("../router.js");
const app = express();
app.use(express.json());
setupRoutes(app, "/api");
const server = app.listen(0);
after(() => { server.close(); upstream.close(); });

const owner = jwt.sign({ ownerId: 3, role: "owner" }, ENV.jwtSecret);
const tenant = jwt.sign({ userId: 5, role: "TENANT_ADMIN", tenantId: "uni-1" }, ENV.jwtSecret);
const call = (method, path, token, body) => fetch(`http://127.0.0.1:${server.address().port}/api/admin/chemistry/${path}`, {
  method, headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body && JSON.stringify(body),
});

test("only the platform owner reaches the chemistry service", async () => {
  assert.equal((await call("GET", "overview")).status, 401);
  assert.equal((await call("GET", "overview", tenant)).status, 403);
  assert.equal((await call("PUT", "chemicals/water", tenant, { id: "water" })).status, 403);
  assert.equal(seen.length, 0);
});

test("owner requests are forwarded with the service identity", async () => {
  assert.equal((await call("PUT", "chemicals/water", owner, { id: "water" })).status, 200);
  assert.deepEqual(seen.pop(), { method: "PUT", url: "/api/chemistry/admin/chemicals/water", token: "test-internal-token", owner: "3", auth: undefined, body: { id: "water" } });
  await call("GET", "results?status=REVIEWED", owner);
  assert.equal(seen.pop().url, "/api/chemistry/admin/results?status=REVIEWED");
  assert.equal((await call("POST", "chemicals/conflict/publish", owner, {})).status, 409);
  assert.equal((await call("GET", "chemicals/refused", owner)).status, 502, "a wrong service token does not sign the owner out");
});

test("paths cannot leave the chemistry administration API", async () => {
  const before = seen.length;
  for (const p of ["..%2f..%2fauth", "chemicals%3fx=1", "a/b/c/d"]) assert.equal((await call("GET", p, owner)).status, 404, p);
  assert.equal(seen.length, before);
});
