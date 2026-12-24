// Free / Paid lab access type in the Owner lab API (labs.AccessType, database/008).
// Runs the real handlers -> LabService -> labRepository against an in-memory `labs` table, so the
// SQL column/parameter order is checked too.
import test, { mock } from "node:test";
import assert from "node:assert/strict";

const labs = new Map(); // LabCode -> row
let nextId = 1;

const splitTop = (s) => {
  const out = [];
  let depth = 0;
  let cur = "";
  for (const ch of s) {
    if (ch === "(") depth += 1;
    if (ch === ")") depth -= 1;
    if (ch === "," && depth === 0) { out.push(cur.trim()); cur = ""; } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
};

const pool = {
  async query(sql, params = []) {
    const q = sql.replace(/\s+/g, " ").trim();
    let i = 0;
    const next = () => params[i++];
    if (/^INSERT INTO labs \(/i.test(q)) {
      const [, cols, vals] = q.match(/^INSERT INTO labs \((.*?)\) VALUES \((.*)\)$/i);
      const row = { LabId: nextId++, IsDeleted: 0, AccessType: "PAID" };
      const names = splitTop(cols);
      splitTop(vals).forEach((tok, k) => { row[names[k]] = tok === "?" ? next() : tok.replace(/'/g, ""); });
      labs.set(row.LabCode, row);
      return [{ insertId: row.LabId }];
    }
    if (/^UPDATE labs SET /i.test(q)) {
      const [, sets] = q.match(/^UPDATE labs SET (.*?) WHERE /i);
      const patch = {};
      for (const assignment of splitTop(sets)) {
        const [col, rhs] = assignment.split("=").map((x) => x.trim());
        patch[col] = rhs === "?" ? next() : rhs;
      }
      const code = next();
      const row = labs.get(code);
      if (row) Object.assign(row, patch);
      return [{ affectedRows: row ? 1 : 0 }];
    }
    if (/FROM labs l LEFT JOIN lab_categories/i.test(q)) {
      const code = params[0];
      return [[...labs.values()].filter((r) => r.LabCode === code)];
    }
    return [[]];
  },
};
mock.module("../config/db.js", { defaultExport: pool, namedExports: { verifyDbConnection: async () => true } });

const { createLabHandler, updateLabHandler, labsGetHandler, parseLabAccessType } = await import("../handlers/labs.js");

const call = async (handler, req) => {
  const res = { code: 0, body: null, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
  await handler({ auth: { ownerId: 1 }, params: {}, query: {}, ...req }, res);
  return res;
};
const base = { title: "Chemistry Lab", runtimeType: "browser", baseTokenPrice: 150 };
const getLab = async (code) => (await call(labsGetHandler, { params: { labId: code } })).body.lab;

test("parseLabAccessType: PAID / FREE (any case), undefined when absent, null when invalid", () => {
  assert.equal(parseLabAccessType({ accessType: "free" }), "FREE");
  assert.equal(parseLabAccessType({ accessType: "PAID" }), "PAID");
  assert.equal(parseLabAccessType({}), undefined);
  assert.equal(parseLabAccessType({ accessType: "" }), undefined);
  assert.equal(parseLabAccessType({ accessType: "trial" }), null);
});

test("create FREE lab and create PAID lab (default PAID)", async () => {
  const free = await call(createLabHandler, { body: { ...base, labCode: "chem-free", accessType: "FREE" } });
  assert.equal(free.code, 201);
  const paid = await call(createLabHandler, { body: { ...base, labCode: "java-paid" } });
  assert.equal(paid.code, 201);
  const freeLab = await getLab("chem-free");
  assert.equal(freeLab.accessType, "FREE");
  assert.equal(freeLab.isFree, true);
  assert.equal(freeLab.baseTokenPrice, 150, "price is kept even for a free lab");
  assert.equal((await getLab("java-paid")).accessType, "PAID");
});

test("invalid access type is rejected with 400", async () => {
  const res = await call(createLabHandler, { body: { ...base, labCode: "bad", accessType: "trial" } });
  assert.equal(res.code, 400);
  assert.equal(labs.has("bad"), false);
});

test("edit PAID -> FREE -> PAID keeps price, runtime and task definition", async () => {
  await call(createLabHandler, { body: { ...base, labCode: "py", taskDefinition: "td-python:3", runtimeType: "ide" } });
  const body = { ...base, labCode: "py", taskDefinition: "td-python:3", runtimeType: "ide" };
  assert.equal((await call(updateLabHandler, { params: { labId: "py" }, body: { ...body, accessType: "FREE" } })).code, 200);
  let lab = await getLab("py");
  assert.equal(lab.accessType, "FREE");
  assert.equal(lab.baseTokenPrice, 150);
  assert.equal(lab.taskDefinition, "td-python:3");
  assert.equal(lab.runtimeType, "ide");
  await call(updateLabHandler, { params: { labId: "py" }, body: { ...body, accessType: "PAID" } });
  lab = await getLab("py");
  assert.equal(lab.accessType, "PAID");
  assert.equal(lab.baseTokenPrice, 150);
});

test("an update without accessType keeps the stored value", async () => {
  await call(createLabHandler, { body: { ...base, labCode: "keep", accessType: "FREE" } });
  await call(updateLabHandler, { params: { labId: "keep" }, body: { ...base, labCode: "keep", title: "Renamed" } });
  const lab = await getLab("keep");
  assert.equal(lab.title, "Renamed");
  assert.equal(lab.accessType, "FREE");
});
