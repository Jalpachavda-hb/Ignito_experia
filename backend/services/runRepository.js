import crypto from "crypto";
import { ENV, useDynamoDb } from "../config/env.js";
import { ddbGet, ddbPut, ddbUpdate } from "../lib/dynamodb.js";

const memoryRuns = new Map();

export const createRunId = () => `run_${crypto.randomBytes(6).toString("hex")}`;

export const createRun = async ({ sessionId, labType, userId = null }) => {
  const runId = createRunId();
  const record = {
    runId,
    sessionId,
    labType,
    // Owner kept on the run: the session record is deleted when the lab stops.
    ...(userId !== null && userId !== undefined ? { userId: String(userId) } : {}),
    status: "RUNNING",
    createdAt: Math.floor(Date.now() / 1000),
    expiryTime: Math.floor(Date.now() / 1000) + 2 * 3600,
  };

  if (useDynamoDb() && ENV.runsTable) {
    await ddbPut(ENV.runsTable, record);
  } else {
    memoryRuns.set(runId, record);
  }
  return record;
};

export const getRun = async (runId) => {
  if (useDynamoDb() && ENV.runsTable) {
    return ddbGet(ENV.runsTable, { runId });
  }
  return memoryRuns.get(runId) || null;
};

export const completeRun = async (runId, result) => {
  const timedOut = Boolean(result.timedOut || result.status === "TIMEOUT");
  const updates = {
    status: timedOut ? "TIMEOUT" : result.success ? "COMPLETED" : "FAILED",
    success: Boolean(result.success),
    exitCode: Number.isInteger(result.exitCode) ? result.exitCode : null,
    timedOut,
    ...(typeof result.stderr === "string" ? { stderr: result.stderr } : {}),
    output: result.output || "",
    plotHtml: result.plotHtml || null,
    error: result.error || result.runtimeError || "",
    syntaxError: result.syntaxError || "",
    runtimeError: result.runtimeError || "",
    ...(result.phase ? { phase: result.phase } : {}),
    ...(typeof result.buildFailed === "boolean" ? { buildFailed: result.buildFailed } : {}),
    // Compiler diagnostics (.NET Console), capped so a huge error list cannot bloat the record.
    ...(Array.isArray(result.diagnostics) ? { diagnostics: result.diagnostics.slice(0, 100) } : {}),
    completedAt: Math.floor(Date.now() / 1000),
  };

  if (useDynamoDb() && ENV.runsTable) {
    return ddbUpdate(ENV.runsTable, { runId }, updates);
  }
  const existing = memoryRuns.get(runId);
  if (!existing) return null;
  const merged = { ...existing, ...updates };
  memoryRuns.set(runId, merged);
  return merged;
};
