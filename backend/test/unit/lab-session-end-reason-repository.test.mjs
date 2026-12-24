/**
 * LabSessionRepository.setEndReason / getEndReason against a fake database connection: the
 * reason is written only when none is stored yet (first writer wins), and a database without the
 * EndReason column never breaks a stop or a status read.
 * Run with: node --test --experimental-test-module-mocks
 */
import test, { mock } from "node:test";
import assert from "node:assert/strict";

// Never load the real pool (its start-up code alters tables).
mock.module("../../lib/mysql.js", { defaultExport: { query: async () => { throw new Error("use the injected db"); } } });
const { default: repo } = await import("../../repositories/LabSessionRepository.js");

/** A one-table fake that understands exactly the two statements under test. */
const fakeDb = ({ hasColumn = true } = {}) => {
  const rows = new Map([["s1", { EndReason: null }]]);
  return {
    rows,
    query: async (sql, params) => {
      if (!hasColumn && /EndReason/.test(sql)) throw new Error("Unknown column 'EndReason' in 'field list'");
      if (/^UPDATE lab_sessions SET EndReason = \? WHERE SessionId = \? AND \(EndReason IS NULL OR EndReason = ''\)$/.test(sql.trim())) {
        const [reason, id] = params;
        const row = rows.get(id);
        if (!row || row.EndReason) return [{ affectedRows: 0 }];
        row.EndReason = reason;
        return [{ affectedRows: 1 }];
      }
      if (/^SELECT EndReason FROM lab_sessions WHERE SessionId = \?$/.test(sql.trim())) {
        const row = rows.get(params[0]);
        return [row ? [{ EndReason: row.EndReason }] : []];
      }
      throw new Error(`unexpected SQL: ${sql}`);
    },
  };
};

test("first writer wins: a later, less specific stop never overwrites the reason", async () => {
  const db = fakeDb();
  assert.equal(await repo.setEndReason("s1", "TOKENS_EXHAUSTED", db), true);
  assert.equal(await repo.setEndReason("s1", "CONTAINER_STOPPED", db), false);
  assert.equal(await repo.getEndReason("s1", db), "TOKENS_EXHAUSTED");
});

test("no EndReason column yet: writes report false and reads null, nothing throws", async () => {
  const db = fakeDb({ hasColumn: false });
  assert.equal(await repo.setEndReason("s1", "USER_STOPPED", db), false);
  assert.equal(await repo.getEndReason("s1", db), null);
});

test("missing ids or reasons are ignored", async () => {
  const db = fakeDb();
  assert.equal(await repo.setEndReason("", "USER_STOPPED", db), false);
  assert.equal(await repo.setEndReason("s1", "", db), false);
  assert.equal(await repo.getEndReason("", db), null);
  assert.equal(await repo.getEndReason("nope", db), null);
});
