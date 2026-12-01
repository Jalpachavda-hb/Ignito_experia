// HTTP-level test of the lab-details routes: real express router, auth middleware, requireOwner,
// multer and handlers on an ephemeral port. Repository (MySQL) and storage are in-memory fakes.
import test, { mock, after } from "node:test";
import assert from "node:assert/strict";

process.env.INTERNAL_SERVICE_TOKEN = "test-internal-token";

const labs = new Map([[1, { LabId: 1, LabCode: "python-lab", Title: "Python", Subtitle: "", Description: "", Status: "active", IsDeleted: 0, BaseTokenPrice: 120 }]]);
const details = new Map();
const files = new Map();
mock.module("../repositories/labDetailsRepository.js", {
  namedExports: {
    labDetailsRepository: {
      async findLab(id) { for (const l of labs.values()) if (l.LabCode === String(id) || String(l.LabId) === String(id)) return { ...l }; return null; },
      async getDetails(id) { return details.get(id) || null; },
      async saveDetails(id, d) { labs.get(id).Description = d.shortDescription; details.set(id, { DetailsContent: d.detailsContent, ContentFormat: "markdown", UpdatedBy: d.updatedBy, UpdatedDate: new Date() }); },
      async listFiles(id) { return [...files.values()].filter((f) => f.LabId === id).map((f) => ({ ...f })); },
      async countFiles(id) { return [...files.values()].filter((f) => f.LabId === id).length; },
      async getFile(id, fid) { const f = files.get(fid); return f && f.LabId === id ? { ...f } : null; },
      async insertFile(r) { files.set(r.fileId, { FileId: r.fileId, LabId: r.labDbId, OriginalName: r.name, MimeType: r.mimeType, SizeBytes: r.size, StorageDriver: r.driver, StorageKey: r.storageKey, CreatedDate: new Date() }); },
      async replaceFile() { return false; },
      async deleteFile(id, fid) { return files.delete(fid); },
      async deleteAllForLab() {},
    },
  },
});

const objects = new Map();
const { setLabDocsStorageForTests } = await import("../services/labDocsStorage.js");
setLabDocsStorageForTests({ local: { driver: "local", put: async (k, b) => objects.set(k, b), get: async (k) => objects.get(k) || null, remove: async (k) => objects.delete(k) } });

const express = (await import("express")).default;
const jwt = (await import("jsonwebtoken")).default;
const { ENV } = await import("../config/env.js");
const { setupRoutes } = await import("../router.js");

const app = express();
app.use(express.json());
setupRoutes(app, "/api");
const server = app.listen(0);
after(() => server.close());
const base = `http://127.0.0.1:${server.address().port}/api`;

const ownerToken = jwt.sign({ ownerId: 1, role: "owner" }, ENV.jwtSecret);
const tenantToken = jwt.sign({ userId: 5, role: "TENANT_ADMIN", tenantId: "uni-1" }, ENV.jwtSecret);
const auth = (t) => ({ Authorization: `Bearer ${t}` });

test("tenant admin cannot modify lab details or lab configuration", async () => {
  const put = await fetch(`${base}/admin/labs/python-lab/details`, {
    method: "PUT", headers: { ...auth(tenantToken), "Content-Type": "application/json" },
    body: JSON.stringify({ shortDescription: "hacked", detailsContent: "x" }),
  });
  assert.equal(put.status, 403);
  const priceChange = await fetch(`${base}/admin/labs/python-lab`, {
    method: "PUT", headers: { ...auth(tenantToken), "Content-Type": "application/json" },
    body: JSON.stringify({ labCode: "python-lab", title: "Python", runtimeType: "ide", baseTokenPrice: 1 }),
  });
  assert.equal(priceChange.status, 403);
  const noToken = await fetch(`${base}/admin/labs/python-lab/details`);
  assert.equal(noToken.status, 401);
  assert.equal(labs.get(1).Description, "");
});

test("owner saves details, uploads a PDF, and the student backend reads them over the internal API", async () => {
  const put = await fetch(`${base}/admin/labs/python-lab/details`, {
    method: "PUT", headers: { ...auth(ownerToken), "Content-Type": "application/json" },
    body: JSON.stringify({ shortDescription: "Learn Python", detailsContent: "## Goals\n- loops <script>x</script>" }),
  });
  assert.equal(put.status, 200);
  const saved = (await put.json()).details;
  assert.equal(saved.shortDescription, "Learn Python");
  assert.doesNotMatch(saved.detailsContent, /script/);
  assert.equal(labs.get(1).BaseTokenPrice, 120, "price untouched");

  const form = new FormData();
  form.append("files", new Blob([Buffer.from("%PDF-1.7 guide")], { type: "application/pdf" }), "guide.pdf");
  const up = await fetch(`${base}/admin/labs/python-lab/details/files`, { method: "POST", headers: auth(ownerToken), body: form });
  assert.equal(up.status, 201);
  const fileId = (await up.json()).details.files[0].id;

  const bad = new FormData();
  bad.append("files", new Blob([Buffer.from("MZ")]), "tool.exe");
  const rejected = await fetch(`${base}/admin/labs/python-lab/details/files`, { method: "POST", headers: auth(ownerToken), body: bad });
  assert.equal(rejected.status, 400);

  const noInternalToken = await fetch(`${base}/internal/labs/python-lab/details`);
  assert.equal(noInternalToken.status, 401);

  const internal = await fetch(`${base}/internal/labs/python-lab/details`, { headers: { "X-Internal-Service-Token": "test-internal-token" } });
  assert.equal(internal.status, 200);
  const pub = (await internal.json()).details;
  assert.equal(pub.files[0].name, "guide.pdf");
  assert.doesNotMatch(JSON.stringify(pub), /storageKey|StorageKey|updatedBy|lab-1\//);

  const dl = await fetch(`${base}/internal/labs/python-lab/details/files/${fileId}?inline=1`, { headers: { "X-Internal-Service-Token": "test-internal-token" } });
  assert.equal(dl.status, 200);
  assert.equal(dl.headers.get("content-type"), "application/pdf");
  assert.match(dl.headers.get("content-disposition"), /^inline; filename="guide.pdf"/);
  assert.equal(dl.headers.get("x-content-type-options"), "nosniff");
  assert.equal(Buffer.from(await dl.arrayBuffer()).toString(), "%PDF-1.7 guide");

  const del = await fetch(`${base}/admin/labs/python-lab/details/files/${fileId}`, { method: "DELETE", headers: auth(ownerToken) });
  assert.equal(del.status, 200);
  assert.equal(objects.size, 0);
});

test("unknown lab: 404 with a message, not an empty success", async () => {
  const res = await fetch(`${base}/admin/labs/nope/details`, { headers: auth(ownerToken) });
  assert.equal(res.status, 404);
  assert.equal((await res.json()).success, false);
});
