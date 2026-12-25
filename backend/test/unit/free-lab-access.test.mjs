/**
 * Free / Paid lab access (owner labs.AccessType):
 *  - a FREE lab starts with zero tokens, the wallet is never read, locked or charged
 *  - FREE/PAID comes from the database only: a request body claiming FREE changes nothing
 *  - billing and finalization never charge a FREE session, PAID billing is unchanged
 *  - a FREE session cannot be extended with paid credits
 *  - the access list shows FREE labs without a purchase, once per lab, never as "purchased"
 * Run with: node --test --experimental-test-module-mocks
 */
import test, { mock } from "node:test";
import assert from "node:assert/strict";

process.env.SESSIONS_TABLE_NAME = "";
process.env.DYNAMODB_TABLE_NAME = "";
delete process.env.FREE_LAB_SESSION_MINUTES;

// ---------- owner catalog (ignito_experia_owner.labs) ----------
const catalog = [
  { LabId: 1, LabCode: "chemistry-lab", Title: "Chemistry Lab", Status: "active", IsDeleted: 0, AccessType: "FREE", RuntimeType: "browser", DisplayOrder: 1 },
  { LabId: 2, LabCode: "java-lab", Title: "Java Lab", Status: "active", IsDeleted: 0, AccessType: "PAID", RuntimeType: "browser", DisplayOrder: 2 },
  { LabId: 3, LabCode: "old-free-lab", Title: "Old Free Lab", Status: "inactive", IsDeleted: 0, AccessType: "FREE", RuntimeType: "browser", DisplayOrder: 3 },
  { LabId: 4, LabCode: "python-lab", Title: "Python Lab", Status: "active", IsDeleted: 0, AccessType: null, RuntimeType: "browser", DisplayOrder: 4 },
];

// ---------- state ----------
const dbRows = new Map();
const accessTypes = new Map();
const wallets = new Map();
const transactions = [];
const calls = { walletLock: 0, walletRead: 0, consume: 0 };
const walletKey = (tenantId, studentId, labId) => `${tenantId}:${studentId}:${labId}`;

const labSessionRepository = {
  getSessionById: async (id) => (dbRows.has(id) ? { ...dbRows.get(id) } : null),
  updateSession: async (id, patch) => {
    const next = { ...(dbRows.get(id) || {}), ...patch };
    dbRows.set(id, next);
    return next;
  },
  findActiveSessionForUser: async () => null,
  createSession: async (s) => {
    const row = {
      SessionId: s.sessionId, TenantId: s.tenantId, UserId: s.userId, LabId: s.labId,
      AllocatedCredits: s.allocatedCredits, AllocatedDurationMinutes: s.allocatedDurationMinutes,
      StartedAt: s.startedAt, ExpiresAt: s.expiresAt, Status: s.status,
    };
    dbRows.set(s.sessionId, row);
    return { ...row };
  },
  setAccessType: async (id, type) => { accessTypes.set(id, type); return true; },
  getAccessType: async (id) => accessTypes.get(id) ?? null,
  setEndReason: async () => true,
  getEndReason: async () => null,
};
mock.module("../../repositories/LabSessionRepository.js", { defaultExport: labSessionRepository, namedExports: { labSessionRepository } });

const isCatalogQuery = (sql) => /ignito_experia_owner`\.`labs`/i.test(sql);
const fakeConnection = {
  beginTransaction: async () => {},
  commit: async () => {},
  rollback: async () => {},
  release: () => {},
  query: async (sql, params) => {
    if (/FROM lab_sessions\s+WHERE SessionId = \? FOR UPDATE/i.test(sql)) {
      const row = dbRows.get(params[0]);
      return [[row ? { ...row } : null]];
    }
    if (/SELECT Role, AuthType, Email FROM Users/i.test(sql)) return [[{ Role: "Student", AuthType: "DIRECT", Email: "s@test.local" }]];
    if (/SELECT UserId, TenantId, Email FROM Users/i.test(sql)) return [[{ UserId: 7, TenantId: "t1", Email: "s@test.local" }]];
    if (/UPDATE lab_sessions\s+SET BilledTokens = \?/i.test(sql)) {
      const [billedTokens, billedSeconds, , status, , sessionId] = params;
      const cur = dbRows.get(sessionId);
      if (cur) dbRows.set(sessionId, { ...cur, BilledTokens: billedTokens, BilledSeconds: billedSeconds, Status: status });
      return [{ affectedRows: 1 }];
    }
    if (/UPDATE lab_sessions\s+SET Status = 'STOPPING'/i.test(sql)) {
      const cur = dbRows.get(params[0]);
      if (cur) dbRows.set(params[0], { ...cur, Status: "STOPPING" });
      return [{ affectedRows: 1 }];
    }
    if (/INSERT INTO student_lab_token_wallets/i.test(sql)) throw new Error("a FREE start must never create a wallet");
    return [[]];
  },
};
mock.module("../../lib/mysql.js", {
  defaultExport: {
    query: async (sql) => (isCatalogQuery(sql) ? [catalog.map((r) => ({ ...r }))] : [[]]),
    getConnection: async () => fakeConnection,
  },
  namedExports: { getDbConnection: async () => null, verifyDbConnection: async () => true },
});

mock.module("../../repositories/StudentLabTokenWalletRepository.js", {
  defaultExport: {
    getWalletForUpdate: async (tenantId, studentId, labId) => {
      calls.walletLock += 1;
      const w = wallets.get(walletKey(tenantId, studentId, labId));
      return w ? { ...w } : null;
    },
    getWallet: async (tenantId, studentId, labId) => {
      calls.walletRead += 1;
      const w = wallets.get(walletKey(tenantId, studentId, labId));
      return w ? { ...w } : null;
    },
    consumeWalletTokens: async (tenantId, studentId, labId, amount) => {
      calls.consume += 1;
      const w = wallets.get(walletKey(tenantId, studentId, labId));
      w.RemainingTokens -= amount;
    },
  },
});
mock.module("../../repositories/StudentLabTokenTransactionRepository.js", {
  defaultExport: { createTransaction: async (tx) => { transactions.push(tx); } },
});
mock.module("../../services/NotificationService.js", { defaultExport: new Proxy({}, { get: () => () => {} }) });
mock.module("../../services/RuntimeStopService.js", { defaultExport: { stopSessionContainers: async () => {}, processStop: async () => {} } });

const runtime = new Map();
mock.module("../../services/sessionRepository.js", {
  namedExports: {
    getSession: async (id) => runtime.get(id) || null,
    updateSession: async (id, patch) => { const n = { ...(runtime.get(id) || {}), ...patch }; runtime.set(id, n); return n; },
    saveSession: async (s) => { runtime.set(s.sessionId, s); return s; },
    deleteSession: async (id) => runtime.delete(id),
    createSessionRecord: (x) => ({ ...x, sessionId: `sess-${x.labId}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}` }),
    ensureSessionSecrets: (x) => x,
    toPublicSession: (s) => s,
    getAllActiveSessions: async () => [],
  },
});
const realEcs = await import("../../services/ecsService.js");
mock.module("../../services/ecsService.js", { namedExports: { ...realEcs, isEcsEnabled: () => false } });
mock.module("../../services/fileRepository.js", { namedExports: { clearSessionFiles: () => {}, clearDiskWorkspace: () => {} } });
const noopWorkspace = { clearUserWorkspace: async () => {} };
mock.module("../../services/UserWorkspaceService.js", { defaultExport: noopWorkspace, namedExports: { userWorkspaceService: noopWorkspace } });
mock.module("../../services/mvc/index.js", { namedExports: { mvcRuntime: { forget: () => {}, stop: async () => {} } } });
mock.module("../../services/workspaceBootstrapService.js", { namedExports: { bootstrap: async () => {}, switchDotnetSubtypeWorkspace: async () => {} } });

// The lab record the start handler loads (title/runtime); FREE/PAID is NOT taken from here.
mock.module("../../config/labs.js", {
  namedExports: {
    LAB_PORTS: { JUPYTER: 8888, WEB_LAB: 8080 },
    resolveLabAlias: (id) => id,
    getLabById: async (id) => {
      const row = catalog.find((r) => r.LabCode === id);
      return row ? { id: row.LabCode, labCode: row.LabCode, title: row.Title, runtimeType: "browser", runtime: { type: "browser" }, durationMinutes: 45 } : null;
    },
  },
});

// No LMS in unit tests: a PAID lab without tokens has no university access.
const realAccess = await import("../../services/StudentLabAccessService.js");
const accessStub = { getLabAccess: async () => null, getAccess: async () => ({ labs: [] }) };
mock.module("../../services/StudentLabAccessService.js", {
  defaultExport: accessStub,
  namedExports: {
    ...Object.fromEntries(Object.entries(realAccess).filter(([name]) => name !== "default")),
    studentLabAccessService: accessStub,
    invalidateStudentLabAccess: async () => {},
  },
});

const sessions = await import("../../handlers/sessions.js");
const { default: usageBillingService } = await import("../../services/UsageBillingService.js");
const { mergeLabAccess, resetLabCatalogCache } = realAccess;
const { normalizeLabAccessType, isFreeAccessType, freeLabSessionMinutes } = await import("../../lib/labAccessType.js");

const auth = { userId: "7", tenantId: "t1", role: "Student", email: "s@test.local" };
const reset = () => {
  dbRows.clear(); accessTypes.clear(); wallets.clear(); runtime.clear(); transactions.length = 0;
  calls.walletLock = 0; calls.walletRead = 0; calls.consume = 0;
  resetLabCatalogCache();
};

// ---------- pure helpers ----------
test("access type: only an exact FREE is free; anything else is PAID", () => {
  assert.equal(normalizeLabAccessType("FREE"), "FREE");
  assert.equal(normalizeLabAccessType(" free "), "FREE");
  for (const v of ["PAID", null, undefined, "", "freebie", 1, true]) assert.equal(normalizeLabAccessType(v), "PAID");
  assert.equal(isFreeAccessType(null), false);
  assert.equal(freeLabSessionMinutes({ durationMinutes: 45 }), 45);
  assert.equal(freeLabSessionMinutes({}), 60);
});

// ---------- start ----------
test("FREE lab starts with zero tokens: no wallet read/lock, no wallet row, no transaction", async () => {
  reset();
  const res = await sessions.sessionsStartHandler({ body: { labId: "chemistry-lab" }, auth });
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.status, "RUNNING");
  assert.equal(res.body.allocatedCredits, 45, "free session length comes from the lab, not from tokens");
  assert.equal(calls.walletLock, 0);
  assert.equal(calls.walletRead, 0);
  assert.equal(transactions.length, 0);
  assert.equal(accessTypes.get(res.body.sessionId), "FREE");
});

test("PAID lab without tokens is refused even when the request body claims FREE", async () => {
  reset();
  await assert.rejects(
    sessions.sessionsStartHandler({ body: { labId: "java-lab", accessType: "FREE", labAccessType: "FREE", isFree: true }, auth }),
    (err) => err.statusCode === 403 && /tokens/i.test(err.message)
  );
  assert.equal(calls.walletLock, 1, "PAID start still locks the wallet");
  assert.equal(dbRows.size, 0, "no session row");
});

test("a lab with no AccessType value behaves as PAID", async () => {
  reset();
  await assert.rejects(sessions.sessionsStartHandler({ body: { labId: "python-lab" }, auth }), (err) => err.statusCode === 403);
});

test("PAID lab with tokens starts as before and is recorded PAID", async () => {
  reset();
  // Wallets are stored and locked under the lab family key (lib/labIdentity.js).
  wallets.set(walletKey("t1", "7", "java"), { Id: 9, RemainingTokens: 30 });
  const res = await sessions.sessionsStartHandler({ body: { labId: "java-lab" }, auth });
  assert.equal(res.body.allocatedCredits, 30);
  assert.equal(accessTypes.get(res.body.sessionId), "PAID");
});

test("inactive FREE lab cannot be started", async () => {
  reset();
  await assert.rejects(sessions.sessionsStartHandler({ body: { labId: "old-free-lab" }, auth }), (err) => err.statusCode === 403);
});

// ---------- billing ----------
const runningSession = (id, labId, minutesAgo, allocated = 60) => ({
  SessionId: id, TenantId: "t1", UserId: "7", LabId: labId, Status: "RUNNING",
  StartedAt: new Date(Date.now() - minutesAgo * 60000), ExpiresAt: new Date(Date.now() + (allocated - minutesAgo) * 60000),
  BilledSeconds: 0, BilledTokens: 0, AllocatedCredits: allocated,
});

test("FREE session is never billed, even when the student holds a wallet for the lab", async () => {
  reset();
  wallets.set(walletKey("t1", "7", "chemistry-lab"), { Id: 5, RemainingTokens: 50 });
  dbRows.set("f1", runningSession("f1", "chemistry-lab", 10));
  accessTypes.set("f1", "FREE");
  const billed = await usageBillingService.billSession("f1");
  assert.equal(billed.chargedTokens, 0);
  const finalized = await usageBillingService.finalizeSessionBilling("f1", { expiredByTimeout: true });
  assert.equal(finalized.chargedTokens, 0);
  assert.equal(wallets.get(walletKey("t1", "7", "chemistry-lab")).RemainingTokens, 50, "wallet unchanged");
  assert.equal(calls.consume, 0);
  assert.equal(transactions.length, 0);
});

test("FREE snapshot wins over a later switch to PAID", async () => {
  reset();
  wallets.set(walletKey("t1", "7", "java-lab"), { Id: 6, RemainingTokens: 50 });
  dbRows.set("f2", runningSession("f2", "java-lab", 10)); // java-lab is PAID now
  accessTypes.set("f2", "FREE"); // ...but the session started while it was FREE
  const billed = await usageBillingService.billSession("f2");
  assert.equal(billed.chargedTokens, 0);
  assert.equal(calls.consume, 0);
});

test("PAID session billing is unchanged (tokens are deducted)", async () => {
  reset();
  wallets.set(walletKey("t1", "7", "java-lab"), { Id: 7, RemainingTokens: 50 });
  dbRows.set("p1", runningSession("p1", "java-lab", 10));
  accessTypes.set("p1", "PAID");
  const billed = await usageBillingService.billSession("p1");
  assert.equal(billed.chargedTokens, 10);
  assert.equal(wallets.get(walletKey("t1", "7", "java-lab")).RemainingTokens, 40);
  assert.equal(transactions.length, 1);
  assert.equal(transactions[0].transactionType, "USAGE");
});

test("session without a stored access type follows the lab's current setting", async () => {
  reset();
  wallets.set(walletKey("t1", "7", "chemistry-lab"), { Id: 8, RemainingTokens: 50 });
  dbRows.set("legacy", runningSession("legacy", "chemistry-lab", 10));
  const billed = await usageBillingService.billSession("legacy");
  assert.equal(billed.chargedTokens, 0);
});

test("FREE session cannot be extended with paid credits", async () => {
  reset();
  dbRows.set("f3", runningSession("f3", "chemistry-lab", 5));
  accessTypes.set("f3", "FREE");
  await assert.rejects(
    sessions.sessionsExtendHandler({ pathParameters: { sessionId: "f3" }, body: {}, auth }),
    (err) => err.statusCode === 400 && /free lab/i.test(err.message)
  );
});

// ---------- access list ----------
test("access list: FREE labs without purchase, once per lab, not counted as purchased", () => {
  const labs = mergeLabAccess({
    catalog,
    purchases: [{ LabId: "chemistry-lab" }],
    wallets: [{ LabId: "chemistry-lab", TotalPurchasedTokens: 60, ConsumedTokens: 0, RemainingTokens: 60 }],
  });
  const codes = labs.map((l) => l.labCode);
  assert.deepEqual(codes, ["chemistry-lab"], "inactive FREE and unpurchased PAID labs are not listed");
  const chem = labs[0];
  assert.equal(chem.isFree, true);
  assert.equal(chem.labAccessType, "FREE");
  assert.equal(chem.access.canLaunch, true);
  assert.equal(chem.access.needsTokens, false);
  assert.equal(chem.access.accessSource, "purchased", "a real purchase is still reported as such");

  const none = mergeLabAccess({ catalog });
  assert.equal(none.length, 1);
  assert.equal(none[0].access.accessSource, "free");
  assert.equal(none[0].access.viaPurchase, false);
  assert.equal(none[0].access.hasTokens, false);
  assert.equal(none[0].access.canLaunch, true);
});

test("access list: PAID lab behaviour is unchanged", () => {
  const labs = mergeLabAccess({ catalog, wallets: [{ LabId: "java-lab", TotalPurchasedTokens: 60, ConsumedTokens: 60, RemainingTokens: 0 }] });
  const java = labs.find((l) => l.labCode === "java-lab");
  assert.equal(java.isFree, false);
  assert.equal(java.access.accessSource, "granted");
  assert.equal(java.access.canLaunch, false);
  assert.equal(java.access.needsTokens, true);
});
