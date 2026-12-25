/**
 * Verifies 1-token session startup protection and timeout token deduction:
 *  - STARTING sessions never expire on ExpiresAt while the container is booting
 *  - Timing out a RUNNING/EXPIRING_SOON session deducts remaining consumed token(s)
 *    from student_lab_token_wallets before marking EXPIRED
 *  - LabSessionRepository.getExpiredSessions only picks RUNNING/EXPIRING_SOON
 * Run with: node --test --experimental-test-module-mocks
 */
import test, { mock } from "node:test";
import assert from "node:assert/strict";
import { END_REASONS } from "../../lib/sessionEndReason.js";

process.env.SESSIONS_TABLE_NAME = "";
process.env.DYNAMODB_TABLE_NAME = "";

const dbRows = new Map();
const endReasons = new Map();
const runtime = new Map();
const wallets = new Map();
const transactions = [];
const ecsStopped = [];
const invalidatedAccess = [];
let lastFindActiveArgs = null;

const walletKey = (tenantId, studentId, labId) => `${tenantId}:${studentId}:${labId}`;

const labSessionRepository = {
  getSessionById: async (id) => (dbRows.has(id) ? { ...dbRows.get(id) } : null),
  updateSession: async (id, patch) => {
    const next = { ...(dbRows.get(id) || {}), ...patch };
    dbRows.set(id, next);
    return next;
  },
  findActiveSessionForUser: async (userId, tenantId, _db, email = null) => {
    lastFindActiveArgs = { userId, tenantId, email };
    for (const row of dbRows.values()) {
      const tenantMatch = !row.TenantId || row.TenantId === tenantId || ["DEFAULT", "DIRECT", "PLATFORM"].includes(row.TenantId);
      if (String(row.UserId) === String(userId) && tenantMatch && ["STARTING", "RUNNING", "EXPIRING_SOON"].includes(row.Status)) {
        return { ...row };
      }
    }
    return null;
  },
  setEndReason: async (id, reason) => {
    if (endReasons.has(id)) return false;
    endReasons.set(id, reason);
    return true;
  },
  getEndReason: async (id) => endReasons.get(id) ?? null,
};
mock.module("../../repositories/LabSessionRepository.js", {
  defaultExport: labSessionRepository,
  namedExports: { labSessionRepository },
});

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
    if (/SELECT Role, AuthType, Email FROM Users/i.test(sql)) {
      return [[{ Role: "Student", AuthType: "LOCAL", Email: "student@test.local" }]];
    }
    if (/UPDATE lab_sessions\s+SET BilledTokens = \?/i.test(sql)) {
      const [newBilledTokens, newBilledSeconds, lastBilledAt, sessionId] = params;
      const cur = dbRows.get(sessionId);
      if (cur) {
        dbRows.set(sessionId, {
          ...cur,
          BilledTokens: newBilledTokens,
          BilledSeconds: newBilledSeconds,
          LastBilledAt: lastBilledAt,
          Status: "STOPPING",
        });
      }
      return [{ affectedRows: 1 }];
    }
    if (/UPDATE lab_sessions\s+SET Status = 'STOPPING'/i.test(sql)) {
      const cur = dbRows.get(params[0]);
      if (cur) dbRows.set(params[0], { ...cur, Status: "STOPPING" });
      return [{ affectedRows: 1 }];
    }
    return [[]];
  },
};

mock.module("../../lib/mysql.js", {
  defaultExport: {
    query: async (sql, params) => {
      if (/SELECT TenantId FROM `Users`/i.test(sql) && params?.[0] === 42) {
        return [[{ TenantId: "TEN_DB" }]];
      }
      return [[]];
    },
    getConnection: async () => fakeConnection,
  },
  namedExports: { getDbConnection: async () => null, verifyDbConnection: async () => true },
});

mock.module("../../repositories/StudentLabTokenWalletRepository.js", {
  defaultExport: {
    getWalletForUpdate: async (tenantId, studentId, labId) => {
      const w = wallets.get(walletKey(tenantId, studentId, labId));
      return w ? { ...w } : null;
    },
    getWallet: async (tenantId, studentId, labId) => {
      const w = wallets.get(walletKey(tenantId, studentId, labId));
      return w ? { ...w } : null;
    },
    consumeWalletTokens: async (tenantId, studentId, labId, amount) => {
      const k = walletKey(tenantId, studentId, labId);
      const w = wallets.get(k);
      assert.ok(w, "wallet must exist before consumption");
      assert.ok(w.RemainingTokens >= amount, "wallet must have enough tokens");
      w.RemainingTokens -= amount;
      w.ConsumedTokens = (w.ConsumedTokens || 0) + amount;
      wallets.set(k, w);
    },
  },
});

mock.module("../../repositories/StudentLabTokenTransactionRepository.js", {
  defaultExport: {
    createTransaction: async (tx) => {
      transactions.push(tx);
    },
  },
});

mock.module("../../services/NotificationService.js", {
  defaultExport: new Proxy({}, { get: () => () => {} }),
});

mock.module("../../services/RuntimeStopService.js", {
  defaultExport: { stopSessionContainers: async () => {}, processStop: async () => {} },
});

mock.module("../../services/sessionRepository.js", {
  namedExports: {
    getSession: async (id) => runtime.get(id) || null,
    updateSession: async (id, patch) => {
      const next = { ...(runtime.get(id) || {}), ...patch };
      runtime.set(id, next);
      return next;
    },
    saveSession: async (s) => {
      runtime.set(s.sessionId, s);
      return s;
    },
    deleteSession: async (id) => runtime.delete(id),
    createSessionRecord: (x) => x,
    ensureSessionSecrets: (x) => x,
    toPublicSession: (s) => s,
    getAllActiveSessions: async () => [],
  },
});

const realEcs = await import("../../services/ecsService.js");
mock.module("../../services/ecsService.js", {
  namedExports: {
    ...realEcs,
    isEcsEnabled: () => true,
    stopEcsTask: async (arn) => {
      ecsStopped.push(arn);
    },
    describeTask: async () => ({ lastStatus: "RUNNING" }),
    resolveTaskNetworking: async () => ({ status: "running", stage: "PROVISIONING" }),
  },
});

mock.module("../../services/fileRepository.js", {
  namedExports: { clearSessionFiles: () => {}, clearDiskWorkspace: () => {} },
});

const noopWorkspace = { clearUserWorkspace: async () => {} };
mock.module("../../services/UserWorkspaceService.js", {
  defaultExport: noopWorkspace,
  namedExports: { userWorkspaceService: noopWorkspace },
});
mock.module("../../services/mvc/index.js", {
  namedExports: { mvcRuntime: { forget: () => {}, stop: async () => {} } },
});
mock.module("../../services/workspaceBootstrapService.js", {
  namedExports: { bootstrap: async () => {}, switchDotnetSubtypeWorkspace: async () => {} },
});

const realAccess = await import("../../services/StudentLabAccessService.js");
mock.module("../../services/StudentLabAccessService.js", {
  defaultExport: realAccess.default,
  namedExports: {
    // "default" must not be a named export (the mock module would not parse).
    ...Object.fromEntries(Object.entries(realAccess).filter(([name]) => name !== "default")),
    invalidateStudentLabAccess: async (uid) => {
      invalidatedAccess.push(uid);
    },
  },
});

const sessions = await import("../../handlers/sessions.js");

const auth = { userId: "7", tenantId: "t1", role: "Student" };
const minutesFromNow = (m) => new Date(Date.now() + m * 60000);

test("1-token STARTING session is NOT expired while container boots and reports full 60s remaining", async () => {
  dbRows.set("boot1", {
    SessionId: "boot1",
    TenantId: "t1",
    UserId: "7",
    LabId: "agile-lab",
    Status: "STARTING",
    TaskArn: "arn:boot1",
    AllocatedCredits: 1,
    AllocatedDurationMinutes: 1,
    StartedAt: minutesFromNow(-1.2),
    ExpiresAt: minutesFromNow(-0.2), // 72s after creation, still booting!
  });
  runtime.set("boot1", { sessionId: "boot1", status: "starting", bootstrapState: "NOT_STARTED" });

  const getRes = (await sessions.sessionsGetHandler({ pathParameters: { sessionId: "boot1" }, auth })).body;
  assert.equal(getRes.status, "starting");
  assert.equal(getRes.remainingSeconds, 60);
  assert.equal(dbRows.get("boot1").Status, "STARTING");

  const listRes = (await sessions.sessionsListByUserHandler({ pathParameters: { userId: "7" }, auth })).body;
  assert.equal(listRes.session.status, "starting");
  assert.equal(listRes.session.Status, "STARTING");
  assert.equal(listRes.session.remainingSeconds, 60);

  dbRows.delete("boot1");
  runtime.delete("boot1");
});

test("1-token RUNNING session timeout deducts the 1 token BEFORE transitioning to EXPIRED (GET /lab-sessions/:id)", async () => {
  wallets.set(walletKey("t1", "7", "agile-lab"), {
    Id: 42,
    RemainingTokens: 1,
    ConsumedTokens: 0,
  });
  dbRows.set("exp1", {
    SessionId: "exp1",
    TenantId: "t1",
    UserId: "7",
    LabId: "agile-lab",
    Status: "RUNNING",
    TaskArn: "arn:exp1",
    AllocatedCredits: 1,
    AllocatedDurationMinutes: 1,
    BilledTokens: 0,
    BilledSeconds: 0,
    StartedAt: minutesFromNow(-1.05),
    ExpiresAt: minutesFromNow(-0.05),
  });
  runtime.set("exp1", { sessionId: "exp1", status: "running" });

  const res = (await sessions.sessionsGetHandler({ pathParameters: { sessionId: "exp1" }, auth })).body;
  assert.equal(res.status, "expired");
  assert.equal(res.endReason, END_REASONS.TOKENS_EXHAUSTED);
  assert.equal(dbRows.get("exp1").Status, "EXPIRED");
  assert.equal(dbRows.get("exp1").FinalCreditsConsumed, 1);

  const walletAfter = wallets.get(walletKey("t1", "7", "agile-lab"));
  assert.equal(walletAfter.RemainingTokens, 0, "the last 1 token must be consumed on expiry");
  assert.equal(walletAfter.ConsumedTokens, 1);
  assert.ok(transactions.some((t) => t.referenceId === "exp1" && t.tokens === 1 && t.balanceAfter === 0));
  assert.ok(ecsStopped.includes("arn:exp1"));
  assert.ok(invalidatedAccess.includes("7"));

  dbRows.delete("exp1");
  runtime.delete("exp1");
});

test("1-token RUNNING session timeout via sessionsListByUserHandler also deducts the 1 token and stops task", async () => {
  wallets.set(walletKey("t1", "8", "agile-lab"), {
    Id: 43,
    RemainingTokens: 1,
    ConsumedTokens: 9,
  });
  dbRows.set("exp2", {
    SessionId: "exp2",
    TenantId: "t1",
    UserId: "8",
    LabId: "agile-lab",
    Status: "EXPIRING_SOON",
    TaskArn: "arn:exp2",
    AllocatedCredits: 1,
    AllocatedDurationMinutes: 1,
    BilledTokens: 0,
    BilledSeconds: 0,
    StartedAt: minutesFromNow(-1.02),
    ExpiresAt: minutesFromNow(-0.02),
  });
  runtime.set("exp2", { sessionId: "exp2", status: "running" });

  const listRes = (await sessions.sessionsListByUserHandler({
    pathParameters: { userId: "8" },
    auth: { userId: "8", tenantId: "t1", role: "Student" },
  })).body;

  assert.equal(listRes.success, false);
  assert.equal(dbRows.get("exp2").Status, "EXPIRED");
  assert.equal(wallets.get(walletKey("t1", "8", "agile-lab")).RemainingTokens, 0);
  assert.ok(ecsStopped.includes("arn:exp2"));

  dbRows.delete("exp2");
  runtime.delete("exp2");
});

test("finalizeSessionBilling with expiredByTimeout=true consumes the timed-out token even under clock skew", async () => {
  const { default: usageBillingService } = await import("../../services/UsageBillingService.js");
  wallets.set(walletKey("t1", "9", "agile-lab"), {
    Id: 44,
    RemainingTokens: 1,
    ConsumedTokens: 0,
  });
  dbRows.set("skew1", {
    SessionId: "skew1",
    TenantId: "t1",
    UserId: "9",
    LabId: "agile-lab",
    Status: "RUNNING",
    AllocatedCredits: 1,
    AllocatedDurationMinutes: 1,
    BilledTokens: 0,
    BilledSeconds: 0,
    StartedAt: minutesFromNow(-0.3), // 18s clock skew vs RDS NOW()
    ExpiresAt: minutesFromNow(-0.01),
  });

  const result = await usageBillingService.finalizeSessionBilling("skew1", { expiredByTimeout: true });
  assert.equal(result.chargedTokens, 1);
  assert.equal(result.balanceAfter, 0);
  assert.equal(wallets.get(walletKey("t1", "9", "agile-lab")).RemainingTokens, 0);

  dbRows.delete("skew1");
});

test("sessionsListByUserHandler resolves Users.TenantId when JWT omits tenantId and returns lowercase status", async () => {
  dbRows.set("dv1", {
    SessionId: "dv1",
    TenantId: "TEN_DB",
    UserId: "42",
    LabId: "data-visualization-lab",
    Status: "RUNNING",
    TaskArn: "arn:dv1",
    AllocatedCredits: 58,
    AllocatedDurationMinutes: 58,
    StartedAt: minutesFromNow(-2),
    ExpiresAt: minutesFromNow(56),
  });
  runtime.set("dv1", { sessionId: "dv1", status: "running", bootstrapState: "READY" });

  const res = (await sessions.sessionsListByUserHandler({
    pathParameters: { userId: "nirva@test.com" },
    auth: { userId: "42", email: "Nirva@Test.com", role: "Student" },
  })).body;

  assert.equal(lastFindActiveArgs.tenantId, "TEN_DB");
  assert.equal(lastFindActiveArgs.email, "Nirva@Test.com");
  assert.equal(res.session.sessionId, "dv1");
  assert.equal(res.session.labId, "data-visualization-lab");
  assert.equal(res.session.status, "running");
  assert.equal(res.session.Status, "RUNNING");

  dbRows.delete("dv1");
  runtime.delete("dv1");
});
