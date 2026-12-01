// Run: npm test   (node --test --experimental-test-module-mocks)
// The repository (MySQL) is replaced by an in-memory fake and storage by a Map, so nothing
// touches a database, S3 or the disk.
import test, { mock } from "node:test";
import assert from "node:assert/strict";

// ── In-memory fakes ──────────────────────────────────────────────────────────
const db = { labs: new Map(), details: new Map(), files: new Map() };
const resetDb = () => {
  db.labs.clear(); db.details.clear(); db.files.clear();
  db.labs.set(1, { LabId: 1, LabCode: "python-lab", Title: "Python", Subtitle: "", Description: "old", Status: "active", IsDeleted: 0, BaseTokenPrice: 120 });
  db.labs.set(2, { LabId: 2, LabCode: "java-lab", Title: "Java", Subtitle: "", Description: "", Status: "inactive", IsDeleted: 0, BaseTokenPrice: 90 });
};

const fakeRepo = {
  async findLab(id) {
    for (const lab of db.labs.values()) if (lab.LabCode === String(id) || String(lab.LabId) === String(id)) return lab;
    return null;
  },
  async getDetails(labId) { return db.details.get(labId) || null; },
  async saveDetails(labId, { shortDescription, detailsContent, updatedBy }) {
    db.labs.get(labId).Description = shortDescription;
    db.details.set(labId, { LabId: labId, DetailsContent: detailsContent, ContentFormat: "markdown", UpdatedBy: updatedBy, UpdatedDate: new Date() });
  },
  async listFiles(labId) { return [...db.files.values()].filter((f) => f.LabId === labId); },
  async countFiles(labId) { return (await this.listFiles(labId)).length; },
  async getFile(labId, fileId) { const f = db.files.get(fileId); return f && f.LabId === labId ? f : null; },
  async insertFile(row) {
    db.files.set(row.fileId, { FileId: row.fileId, LabId: row.labDbId, OriginalName: row.name, MimeType: row.mimeType, SizeBytes: row.size, StorageDriver: row.driver, StorageKey: row.storageKey, UploadedBy: row.uploadedBy, CreatedDate: new Date() });
  },
  async replaceFile(labId, fileId, row) {
    const f = db.files.get(fileId);
    if (!f || f.LabId !== labId) return false;
    Object.assign(f, { OriginalName: row.name, MimeType: row.mimeType, SizeBytes: row.size, StorageDriver: row.driver, StorageKey: row.storageKey, UpdatedDate: new Date() });
    return true;
  },
  async deleteFile(labId, fileId) { return db.files.delete(fileId); },
  async deleteAllForLab(labId) { for (const [k, f] of db.files) if (f.LabId === labId) db.files.delete(k); db.details.delete(labId); },
};

mock.module("../repositories/labDetailsRepository.js", { namedExports: { labDetailsRepository: fakeRepo } });

const objects = new Map();
const memStorage = {
  driver: "local",
  async put(key, buf) { objects.set(key, Buffer.from(buf)); },
  async get(key) { return objects.get(key) || null; },
  async remove(key) { objects.delete(key); },
};

const { setLabDocsStorageForTests, storageKeyFor, createLocalStorage } = await import("../services/labDocsStorage.js");
setLabDocsStorageForTests({ local: memStorage });
const { labDetailsService } = await import("../services/LabDetailsService.js");
const rules = await import("../lib/labDetailsRules.js");
const { requireOwner } = await import("../middleware/auth.js");

const pdf = (name = "guide.pdf", extra = "") => ({ originalname: name, buffer: Buffer.from(`%PDF-1.7\n${extra}`) });

// ── Rules ────────────────────────────────────────────────────────────────────
test("details content keeps Markdown and code generics, strips HTML elements and script bodies", () => {
  const out = rules.sanitizeDetailsContent("# Intro\n\n- **bold** item\n\n`List<int>` ok\n<script>alert(1)</script><b onclick=x>hi</b><img src=x onerror=y>");
  assert.match(out, /^# Intro/);
  assert.match(out, /List<int>/);
  assert.doesNotMatch(out, /script|alert|onclick|<img|<b/);
  assert.match(out, /hi/);
});

test("links with unsafe schemes keep only their text", () => {
  const out = rules.sanitizeDetailsContent("[ok](https://example.com) [bad](javascript:alert(1)) [mail](mailto:a@b.c) [data](data:text/html,x)");
  assert.match(out, /\[ok\]\(https:\/\/example\.com\)/);
  assert.match(out, /\[mail\]\(mailto:a@b\.c\)/);
  assert.doesNotMatch(out, /javascript:|data:/);
});

test("short description is plain text and length-limited", () => {
  assert.equal(rules.sanitizeShortDescription("  <b>Learn</b> Python  "), "Learn Python");
  assert.throws(() => rules.sanitizeShortDescription("x".repeat(rules.SHORT_DESCRIPTION_MAX + 1)), /at most/);
  assert.throws(() => rules.sanitizeShortDescription(42), /must be text/);
});

test("file validation checks extension and magic bytes, not the browser MIME type", () => {
  assert.equal(rules.validateLabDocument(pdf()).mimeType, "application/pdf");
  assert.throws(() => rules.validateLabDocument({ originalname: "fake.pdf", buffer: Buffer.from("<html>") }), /valid \.pdf/);
  assert.throws(() => rules.validateLabDocument({ originalname: "run.exe", buffer: Buffer.from("MZ") }), /not allowed/);
  assert.throws(() => rules.validateLabDocument({ originalname: "a.txt", buffer: Buffer.from([0x61, 0x00]) }), /valid \.txt/);
  assert.throws(() => rules.validateLabDocument({ originalname: "e.pdf", buffer: Buffer.alloc(0) }), /empty/);
  assert.equal(rules.validateLabDocument({ originalname: "../../etc/notes.md", buffer: Buffer.from("# hi") }).name, "notes.md");
});

test("storage keys are server-generated and cannot escape the storage root", () => {
  assert.equal(storageKeyFor(7, "abc-123", ".PDF"), "lab-7/abc-123.pdf");
  assert.equal(storageKeyFor("7/../../x", "../id", ".pdf"), "lab-7/id.pdf");
  const local = createLocalStorage("C:/tmp/vlab-lab-docs-test-root");
  return assert.rejects(local.get("../../outside.txt"), /escapes/);
});

// ── Service ──────────────────────────────────────────────────────────────────
test("owner saves short description and details against the right lab; price untouched", async () => {
  resetDb();
  const details = await labDetailsService.saveDetails("python-lab", { shortDescription: "Learn Python", detailsContent: "## Objectives\n- loops" }, 99);
  assert.equal(details.labId, "python-lab");
  assert.equal(details.shortDescription, "Learn Python");
  assert.equal(details.detailsContent, "## Objectives\n- loops");
  assert.equal(details.updatedBy, 99);
  assert.equal(db.labs.get(1).BaseTokenPrice, 120);
  assert.equal(db.labs.get(2).Description, "", "other lab not changed");
  // edit
  const edited = await labDetailsService.saveDetails("1", { shortDescription: "Python basics", detailsContent: "new" }, 99);
  assert.equal(edited.shortDescription, "Python basics");
  assert.equal(edited.detailsContent, "new");
});

test("unknown lab is a 404, not an empty result", async () => {
  resetDb();
  await assert.rejects(labDetailsService.saveDetails("nope", {}, 1), (e) => e.statusCode === 404);
  await assert.rejects(labDetailsService.getDetails("nope"), (e) => e.statusCode === 404);
});

test("upload, replace and remove supporting files", async () => {
  resetDb(); objects.clear();
  const added = await labDetailsService.addFiles("python-lab", [pdf("guide.pdf"), { originalname: "notes.md", buffer: Buffer.from("# n") }], 5);
  assert.equal(added.files.length, 2);
  assert.equal(objects.size, 2);
  const fileId = added.files.find((f) => f.name === "guide.pdf").id;
  const oldKey = db.files.get(fileId).StorageKey;

  const replaced = await labDetailsService.replaceFile("python-lab", fileId, pdf("guide-v2.pdf", "v2"), 5);
  assert.equal(replaced.files.find((f) => f.id === fileId).name, "guide-v2.pdf");
  assert.equal(objects.has(oldKey), false, "old object removed after replace");
  const read = await labDetailsService.readFile("python-lab", fileId);
  assert.match(read.body.toString(), /v2/);

  const removed = await labDetailsService.removeFile("python-lab", fileId);
  assert.equal(removed.files.length, 1);
  assert.equal(objects.size, 1);
  await assert.rejects(labDetailsService.removeFile("python-lab", fileId), (e) => e.statusCode === 404);
});

test("an invalid file in a batch stores nothing", async () => {
  resetDb(); objects.clear();
  await assert.rejects(labDetailsService.addFiles("python-lab", [pdf(), { originalname: "x.exe", buffer: Buffer.from("MZ") }], 1), /not allowed/);
  assert.equal(objects.size, 0);
  assert.equal(db.files.size, 0);
});

test("a file of another lab cannot be read or removed through this lab", async () => {
  resetDb(); objects.clear();
  const { files } = await labDetailsService.addFiles("python-lab", [pdf()], 1);
  await assert.rejects(labDetailsService.readFile("java-lab", files[0].id, { audience: "owner" }), (e) => e.statusCode === 404);
  await assert.rejects(labDetailsService.removeFile("java-lab", files[0].id), (e) => e.statusCode === 404);
});

test("public details hide inactive labs and never include storage keys or owner ids", async () => {
  resetDb(); objects.clear();
  await labDetailsService.addFiles("python-lab", [pdf()], 1);
  const pub = await labDetailsService.getDetails("python-lab", { audience: "public" });
  const json = JSON.stringify(pub);
  assert.doesNotMatch(json, /StorageKey|storageKey|lab-1\/|updatedBy|TaskDefinition|BaseTokenPrice/);
  await assert.rejects(labDetailsService.getDetails("java-lab", { audience: "public" }), (e) => e.statusCode === 404);
  assert.ok(await labDetailsService.getDetails("java-lab", { audience: "owner" }));
});

test("per-lab file limit is enforced", async () => {
  resetDb(); objects.clear();
  const many = Array.from({ length: rules.LAB_DOC_MAX_FILES_PER_LAB }, (_, i) => pdf(`f${i}.pdf`));
  for (let i = 0; i < many.length; i += 5) await labDetailsService.addFiles("python-lab", many.slice(i, i + 5), 1);
  await assert.rejects(labDetailsService.addFiles("python-lab", [pdf("one-more.pdf")], 1), /at most/);
});

// ── Authorization ────────────────────────────────────────────────────────────
const runGuard = (auth) => {
  let status = 200; let nextCalled = false;
  const res = { status(c) { status = c; return this; }, json() { return this; } };
  requireOwner({ auth }, res, () => { nextCalled = true; });
  return { status, nextCalled };
};

test("only platform owners pass requireOwner (tenant admins and students are refused)", () => {
  assert.deepEqual(runGuard({ ownerId: 1, role: "owner" }), { status: 200, nextCalled: true });
  assert.deepEqual(runGuard({ userId: 5, role: "TENANT_ADMIN", tenantId: "t1" }), { status: 403, nextCalled: false });
  assert.deepEqual(runGuard({ ownerId: 1, role: "TENANT_ADMIN" }), { status: 403, nextCalled: false });
  assert.deepEqual(runGuard({ userId: 9, role: "student" }), { status: 403, nextCalled: false });
  assert.deepEqual(runGuard(undefined), { status: 403, nextCalled: false });
});

test("router puts requireOwner on every lab write and lab-details route", async () => {
  const fs = await import("node:fs");
  const src = fs.readFileSync(new URL("../router.js", import.meta.url), "utf8");
  const writes = src.split("\n").filter((l) => /router\.(post|put|patch|delete)\("\/admin\/labs/.test(l) || /"\/admin\/labs\/:labId\/details/.test(l));
  assert.ok(writes.length >= 10);
  for (const line of writes) assert.match(line, /authMiddleware, requireOwner/, line);
  for (const line of src.split("\n").filter((l) => /"\/internal\/labs/.test(l))) assert.match(line, /internalServiceAuthMiddleware/);
});
