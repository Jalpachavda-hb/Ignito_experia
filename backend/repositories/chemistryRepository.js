/** All SQL of the Chemistry Virtual Laboratory. */
import pool from "../lib/mysql.js";
import { chemistryReady, upsert, chemicalColumns, reactionColumns, experimentColumns, projectExperiments, projectReactions } from "../lib/chemistrySchema.js";

// MariaDB returns JSON columns as text, MySQL 8 as objects.
export const parseJson = (v) => (typeof v === "string" ? JSON.parse(v) : v ?? null);
const q = async (sql, params = []) => { await chemistryReady(); return (await pool.query(sql, params))[0]; };

export async function inTransaction(fn) {
  await chemistryReady();
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const r = await fn(conn);
    await conn.commit();
    return r;
  } catch (e) { await conn.rollback(); throw e; } finally { conn.release(); }
}

// ------------------------------------------------------------------ scientific records

export const KINDS = {
  chemicals: { table: "chemistry_chemicals", columns: chemicalColumns, order: "Name" },
  reactions: { table: "chemistry_reactions", columns: reactionColumns, order: "Name", project: projectReactions },
  experiments: { table: "chemistry_experiments", columns: experimentColumns, order: "Number", project: projectExperiments },
};

/** Changes whenever a published record changes, in any API process. */
export async function datasetVersion() {
  const [r] = await q(`SELECT ${Object.values(KINDS).map((k, i) => `(SELECT CONCAT(COUNT(*), ':', COALESCE(SUM(Version), 0), ':', COALESCE(SUM(Status = 'PUBLISHED'), 0), ':', COALESCE(MAX(SeedHash), '')) FROM \`${k.table}\`) AS v${i}`).join(", ")}`);
  return Object.values(r).join("|");
}
export const publishedRecords = async (kind) => (await q(`SELECT Data, Version FROM \`${KINDS[kind].table}\` WHERE Status = 'PUBLISHED' AND Data IS NOT NULL ORDER BY ${KINDS[kind].order}`)).map((r) => ({ data: parseJson(r.Data), version: r.Version }));
export const elementRecords = async () => (await q("SELECT Data FROM `chemistry_elements` ORDER BY Id")).map((r) => parseJson(r.Data));
export const compoundRecords = async () => (await q("SELECT Data FROM `chemistry_compounds` ORDER BY Name")).map((r) => parseJson(r.Data));
export const categories = ({ all = false } = {}) => q(`SELECT Id AS id, Name AS name, Description AS description, DisplayOrder AS displayOrder, IsActive AS isActive FROM \`chemistry_categories\` ${all ? "" : "WHERE IsActive = 1"} ORDER BY DisplayOrder, Name`);
export const equipment = ({ all = false } = {}) => q(`SELECT Id AS id, Name AS name, GroupName AS \`group\`, CapacityMl AS capacityMl, Description AS description, UseType AS \`use\`, IsActive AS isActive FROM \`chemistry_equipment\` ${all ? "" : "WHERE IsActive = 1"} ORDER BY GroupName, Name`);

const adminRow = (r) => ({
  id: r.Id, name: r.Name || r.Title, status: r.Status, reviewState: r.ReviewState, version: r.Version, builtIn: Boolean(r.SeedHash), hasDraft: Boolean(r.HasDraft ?? r.DraftData),
  updatedBy: r.UpdatedBy, approvedBy: r.ApprovedBy, approvedAt: r.ApprovedAt, updatedAt: r.UpdatedAt,
});
export const adminList = async (kind) => {
  const k = KINDS[kind];
  const extra = { chemicals: "Formula AS info, Category AS category", reactions: "Equation AS info, Type AS category", experiments: "Number AS info, CategoryId AS category" }[kind];
  const rows = await q(`SELECT Id, ${kind === "experiments" ? "Title" : "Name"}, Status, ReviewState, Version, SeedHash, DraftData IS NOT NULL AS HasDraft, UpdatedBy, ApprovedBy, ApprovedAt, UpdatedAt, ${extra} FROM \`${k.table}\` ORDER BY ${k.order}`);
  return rows.map((r) => ({ ...adminRow(r), info: String(r.info), category: r.category }));
};
export const adminGet = async (kind, id) => {
  const [r] = await q(`SELECT * FROM \`${KINDS[kind].table}\` WHERE Id = ?`, [id]);
  return r ? { ...adminRow(r), data: parseJson(r.Data), draft: parseJson(r.DraftData), validation: parseJson(r.ValidationReport) } : null;
};
export async function createDraft(kind, data, actor) {
  await chemistryReady();
  const row = { Id: data.id, ...KINDS[kind].columns(data), Status: "DRAFT", DraftData: JSON.stringify(data), ReviewState: "DRAFT", UpdatedBy: actor };
  await pool.query(`INSERT INTO \`${KINDS[kind].table}\` SET ?`, [row]);
}
export const saveDraft = (kind, id, data, actor) => q(`UPDATE \`${KINDS[kind].table}\` SET DraftData = ?, ReviewState = 'DRAFT', ValidationReport = NULL, ApprovedBy = NULL, ApprovedAt = NULL, UpdatedBy = ? WHERE Id = ?`, [JSON.stringify(data), actor, id]);
export const discardDraft = (kind, id) => q(`UPDATE \`${KINDS[kind].table}\` SET DraftData = NULL, ReviewState = 'NONE', ValidationReport = NULL, UpdatedBy = IF(Version = 1 AND SeedHash IS NOT NULL, NULL, UpdatedBy) WHERE Id = ? AND Data IS NOT NULL`, [id]);
/** The state changes only if the draft is still the one that was checked. */
export const setReview = async (kind, id, { from, to, draft, report = null, actor = null }) => {
  const r = await q(`UPDATE \`${KINDS[kind].table}\` SET ReviewState = ?, ${report ? "ValidationReport = ?, " : ""}ApprovedBy = ?, ApprovedAt = ${actor ? "NOW()" : "NULL"} WHERE Id = ? AND ReviewState IN (?) AND SHA1(CAST(DraftData AS CHAR)) = ?`,
    [to, ...(report ? [JSON.stringify(report)] : []), actor, id, from, draft]);
  return r.affectedRows === 1;
};
export const draftHash = async (kind, id) => (await q(`SELECT SHA1(CAST(DraftData AS CHAR)) AS h FROM \`${KINDS[kind].table}\` WHERE Id = ?`, [id]))[0]?.h || null;
/** Publishes the approved draft and rebuilds the relational tables in one transaction. */
export const publish = (kind, id, actor) => inTransaction(async (conn) => {
  const k = KINDS[kind];
  const [[r]] = await conn.query(`SELECT DraftData, ReviewState FROM \`${k.table}\` WHERE Id = ? FOR UPDATE`, [id]);
  if (!r || r.ReviewState !== "APPROVED" || !r.DraftData) return false;
  const data = parseJson(r.DraftData);
  await conn.query(`UPDATE \`${k.table}\` SET ?, Version = Version + 1 WHERE Id = ?`, [{ ...k.columns(data), Data: JSON.stringify(data), DraftData: null, ReviewState: "NONE", Status: "PUBLISHED", UpdatedBy: actor }, id]);
  if (k.project) await k.project(conn, [data]);
  return true;
});
export const setStatus = async (kind, id, status, actor) => (await q(`UPDATE \`${KINDS[kind].table}\` SET Status = ?, Version = Version + 1, UpdatedBy = ? WHERE Id = ? AND Data IS NOT NULL`, [status, actor, id])).affectedRows === 1;
export const experimentsUsing = (chemicalId) => q("SELECT e.Id AS id, e.Title AS title FROM `chemistry_experiment_chemicals` c JOIN `chemistry_experiments` e ON e.Id = c.ExperimentId WHERE c.ChemicalId = ? AND e.Status = 'PUBLISHED'", [chemicalId]);

export const saveCategory = async (row, actor) => { await chemistryReady(); return upsert(pool, "chemistry_categories", [{ ...row, UpdatedBy: actor }]); };
export const updateEquipment = (id, row, actor) => q("UPDATE `chemistry_equipment` SET ? WHERE Id = ?", [{ ...row, UpdatedBy: actor }, id]);
export const publishedInCategory = async (id) => (await q("SELECT COUNT(*) AS n FROM `chemistry_experiments` WHERE CategoryId = ? AND Status = 'PUBLISHED'", [id]))[0].n;

// ------------------------------------------------------------------ attempts

const parseLog = (text) => (text ? text.split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);
export const toLog = (actions) => actions.map((a) => `${JSON.stringify(a)}\n`).join("");
const attemptRow = (r) => r && ({
  id: r.Id, tenantId: r.TenantId, userId: r.UserId, experimentId: r.ExperimentId, version: r.ExperimentVersion, definition: parseJson(r.Definition), unknowns: parseJson(r.Unknowns),
  actions: parseLog(r.Actions), actionCount: r.ActionCount, answers: parseJson(r.Answers) || {}, status: r.Status, score: r.Score == null ? null : Number(r.Score), startedAt: r.StartedAt, submittedAt: r.SubmittedAt, durationSeconds: r.DurationSeconds,
});

export const openAttempt = async (userId, experimentId) => attemptRow((await q("SELECT * FROM `chemistry_attempts` WHERE UserId = ? AND ExperimentId = ? AND Status = 'IN_PROGRESS' ORDER BY StartedAt DESC LIMIT 1", [userId, experimentId]))[0]);
export const createAttempt = (a) => q("INSERT INTO `chemistry_attempts` SET ?", [{ Id: a.id, TenantId: a.tenantId, UserId: a.userId, ExperimentId: a.experimentId, ExperimentVersion: a.version, Definition: JSON.stringify(a.definition), Unknowns: JSON.stringify(a.unknowns), Actions: "" }]);
export const getAttempt = async (id, userId) => attemptRow((await q("SELECT * FROM `chemistry_attempts` WHERE Id = ? AND UserId = ?", [id, userId]))[0]);

/** Makes the stored log equal to its first `from` entries plus `actions`. Repeating a call has no further effect. */
export const writeActions = ({ id, userId, from, actions, answers, maxActions }) => inTransaction(async (conn) => {
  const [[r]] = await conn.query("SELECT Status, ActionCount, IF(ActionCount = ?, NULL, Actions) AS Actions FROM `chemistry_attempts` WHERE Id = ? AND UserId = ? FOR UPDATE", [from, id, userId]);
  if (!r) return { missing: true };
  if (r.Status !== "IN_PROGRESS") return { closed: true, count: r.ActionCount };
  if (from > r.ActionCount) return { gap: true, count: r.ActionCount };
  const count = from + actions.length;
  if (count > maxActions) return { full: true, count: r.ActionCount };
  const set = answers ? ", Answers = ?" : "";
  const extra = answers ? [JSON.stringify(answers)] : [];
  if (from === r.ActionCount) await conn.query(`UPDATE \`chemistry_attempts\` SET Actions = CONCAT(Actions, ?), ActionCount = ?${set} WHERE Id = ?`, [toLog(actions), count, ...extra, id]);
  else await conn.query(`UPDATE \`chemistry_attempts\` SET Actions = ?, ActionCount = ?${set} WHERE Id = ?`, [toLog([...parseLog(r.Actions).slice(0, from), ...actions]), count, ...extra, id]);
  return { count };
});

export const listAttempts = (userId) => q(`SELECT a.Id AS id, a.ExperimentId AS experimentId, e.Title AS title, e.Number AS number, a.Status AS status, a.ActionCount AS actionCount, a.Score AS score, a.StartedAt AS startedAt, a.SubmittedAt AS submittedAt, a.UpdatedAt AS updatedAt, a.DurationSeconds AS durationSeconds, r.FacultyScore AS facultyScore
  FROM \`chemistry_attempts\` a JOIN \`chemistry_experiments\` e ON e.Id = a.ExperimentId LEFT JOIN \`chemistry_results\` r ON r.AttemptId = a.Id WHERE a.UserId = ? ORDER BY a.UpdatedAt DESC LIMIT 200`, [userId]);

export const addNote = (attemptId, tenantId, note, time) => q("INSERT INTO `chemistry_observations` (AttemptId, TenantId, Source, SimulationTime, Note) VALUES (?, ?, 'STUDENT', ?, ?)", [attemptId, tenantId, time, note]);
export const notes = (attemptId) => q("SELECT Id AS id, SimulationTime AS t, Note AS note, CreatedAt AS createdAt FROM `chemistry_observations` WHERE AttemptId = ? AND Source = 'STUDENT' ORDER BY Id LIMIT 300", [attemptId]);

/** Stores a graded submission. Returns false when the attempt changed or was submitted meanwhile. */
export const storeSubmission = ({ attempt, grade, readings, graph, answers, report, conclusion, student }) => inTransaction(async (conn) => {
  const { id, tenantId, userId } = attempt;
  const [[r]] = await conn.query("SELECT Status, ActionCount FROM `chemistry_attempts` WHERE Id = ? AND UserId = ? FOR UPDATE", [id, userId]);
  if (r?.Status !== "IN_PROGRESS" || r.ActionCount !== attempt.actionCount) return false;
  await conn.query("UPDATE `chemistry_attempts` SET Status = 'SUBMITTED', Score = ?, Answers = ?, SubmittedAt = NOW(), DurationSeconds = TIMESTAMPDIFF(SECOND, StartedAt, NOW()) WHERE Id = ?", [grade.score, JSON.stringify(answers), id]);
  const { calculations, quiz, ...summary } = grade;
  await conn.query("INSERT INTO `chemistry_results` SET ?", [{ AttemptId: id, TenantId: tenantId, AutoScore: grade.score, StepsDone: grade.stepsDone, StepsTotal: grade.stepsTotal, AssistedActions: grade.assistedActions, Summary: JSON.stringify(summary) }]);
  const text = (v) => (v == null ? null : String(v).slice(0, 60));
  await insertRows(conn, "chemistry_calculations", ["AttemptId", "CalculationKey", "Prompt", "Unit", "StudentValue", "ExpectedValue", "ErrorPercent", "IsCorrect"], calculations.map((c) => [id, c.id, c.prompt.slice(0, 500), c.unit || null, text(c.given), text(c.expected), Number.isFinite(c.errorPct) ? c.errorPct : null, c.correct ? 1 : 0]));
  await insertRows(conn, "chemistry_student_answers", ["AttemptId", "QuestionNumber", "SelectedOption", "IsCorrect"], quiz.map((a) => [id, a.index + 1, a.given?.slice(0, 500) ?? null, a.correct ? 1 : 0]));
  await insertRows(conn, "chemistry_observations", ["AttemptId", "TenantId", "Source", "SimulationTime", "Instrument", "Label", "Value", "Unit", "Note"], readings.map((x) => [id, tenantId, "INSTRUMENT", Math.round(x.t), x.instrument, x.label?.slice(0, 200) ?? null, Number.isFinite(x.value) ? x.value : null, x.unit || null, x.text?.slice(0, 1000) ?? null]));
  if (graph) await conn.query("INSERT INTO `chemistry_graph_data` SET ?", [{ AttemptId: id, Title: graph.title, Data: JSON.stringify(graph) }]);
  await conn.query("INSERT INTO `chemistry_reports` SET ?", [{ AttemptId: id, TenantId: tenantId, UserId: userId, StudentName: student.name, StudentNumber: student.number, Conclusion: conclusion, Report: JSON.stringify(report) }]);
  return true;
});
const insertRows = (conn, table, cols, rows) => (rows.length ? conn.query(`INSERT INTO \`${table}\` (${cols.join(", ")}) VALUES ?`, [rows]) : null);

export const student = async (userId) => {
  const [u] = await q("SELECT FullName, ExternalStudentId FROM `Users` WHERE UserId = ? LIMIT 1", [userId]);
  return { name: u?.FullName || null, number: u?.ExternalStudentId ? String(u.ExternalStudentId) : null };
};

/** Full report. `scope` limits it to one student or one tenant. */
export async function getReport(attemptId, scope) {
  const [where, value] = scope.userId ? ["a.UserId = ?", scope.userId] : ["a.TenantId = ?", scope.tenantId];
  const [r] = await q(`SELECT a.Id, a.ExperimentId, a.Status, a.StartedAt, a.SubmittedAt, a.DurationSeconds, p.StudentName, p.StudentNumber, p.Conclusion, p.Report, r.AutoScore, r.FacultyScore, r.FacultyFeedback, r.ReviewedAt, r.StepsDone, r.StepsTotal, r.AssistedActions, r.Summary
    FROM \`chemistry_attempts\` a JOIN \`chemistry_reports\` p ON p.AttemptId = a.Id JOIN \`chemistry_results\` r ON r.AttemptId = a.Id WHERE a.Id = ? AND ${where}`, [attemptId, value]);
  if (!r) return null;
  return {
    id: r.Id, experimentId: r.ExperimentId, status: r.Status, startedAt: r.StartedAt, submittedAt: r.SubmittedAt, durationSeconds: r.DurationSeconds, student: { name: r.StudentName, number: r.StudentNumber }, conclusion: r.Conclusion, ...parseJson(r.Report),
    score: Number(r.AutoScore), facultyScore: r.FacultyScore == null ? null : Number(r.FacultyScore), feedback: r.FacultyFeedback, reviewedAt: r.ReviewedAt, stepsDone: r.StepsDone, stepsTotal: r.StepsTotal, assistedActions: r.AssistedActions, summary: parseJson(r.Summary), notes: await notes(attemptId),
  };
}

// ------------------------------------------------------------------ saved workspaces

export const listSaved = (userId) => q("SELECT Id AS id, Name AS name, CreatedAt AS createdAt, UpdatedAt AS updatedAt, LENGTH(Actions) - LENGTH(REPLACE(Actions, '\\n', '')) AS actionCount FROM `chemistry_saved_experiments` WHERE UserId = ? ORDER BY UpdatedAt DESC", [userId]);
export const getSaved = async (userId, id) => { const [r] = await q("SELECT Id, Name, Actions FROM `chemistry_saved_experiments` WHERE UserId = ? AND Id = ?", [userId, id]); return r ? { id: r.Id, name: r.Name, actions: parseLog(r.Actions) } : null; };
export const saveWorkspace = ({ userId, tenantId, name, actions }) => q("INSERT INTO `chemistry_saved_experiments` (TenantId, UserId, Name, Actions) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE Actions = VALUES(Actions)", [tenantId, userId, name, toLog(actions)]);
export const deleteSaved = async (userId, id) => (await q("DELETE FROM `chemistry_saved_experiments` WHERE UserId = ? AND Id = ?", [userId, id])).affectedRows === 1;

// ------------------------------------------------------------------ faculty and owner views (tenantId null = all tenants, owner only)

const byTenant = (tenantId) => (tenantId ? ["AND a.TenantId = ?", [tenantId]] : ["", []]);
export function results(tenantId, { status = "", experimentId = "", userId = "", limit = 200 } = {}) {
  const [t, p] = byTenant(tenantId);
  const cond = [], params = [...p];
  if (["SUBMITTED", "REVIEWED"].includes(status)) { cond.push("AND a.Status = ?"); params.push(status); }
  if (experimentId) { cond.push("AND a.ExperimentId = ?"); params.push(experimentId); }
  if (userId) { cond.push("AND a.UserId = ?"); params.push(userId); }
  return q(`SELECT a.Id AS id, a.TenantId AS tenantId, a.UserId AS userId, p.StudentName AS studentName, p.StudentNumber AS studentNumber, a.ExperimentId AS experimentId, e.Title AS title, a.Status AS status, r.AutoScore AS score, r.FacultyScore AS facultyScore, r.StepsDone AS stepsDone, r.StepsTotal AS stepsTotal, r.AssistedActions AS assistedActions, a.SubmittedAt AS submittedAt, a.DurationSeconds AS durationSeconds
    FROM \`chemistry_attempts\` a JOIN \`chemistry_results\` r ON r.AttemptId = a.Id JOIN \`chemistry_reports\` p ON p.AttemptId = a.Id JOIN \`chemistry_experiments\` e ON e.Id = a.ExperimentId
    WHERE a.Status <> 'IN_PROGRESS' ${t} ${cond.join(" ")} ORDER BY a.SubmittedAt DESC LIMIT ?`, [...params, limit]);
}
/** Every student of a tenant with their chemistry progress. */
export const tenantStudents = (tenantId) => q(`SELECT u.UserId AS userId, u.FullName AS name, u.ExternalStudentId AS studentNumber, COUNT(DISTINCT a.Id) AS attempts, COUNT(DISTINCT IF(a.Status <> 'IN_PROGRESS', a.ExperimentId, NULL)) AS completed, AVG(a.Score) AS averageScore, MAX(a.UpdatedAt) AS lastActivity
  FROM \`Users\` u LEFT JOIN \`chemistry_attempts\` a ON a.UserId = u.UserId AND a.TenantId = ?
  WHERE u.Role = 'STUDENT' AND (u.TenantId = ? OR EXISTS (SELECT 1 FROM user_tenant_mapping m WHERE m.UserId = u.UserId AND m.TenantId = ? AND m.Status = 'ACTIVE'))
  GROUP BY u.UserId, u.FullName, u.ExternalStudentId ORDER BY u.FullName LIMIT 1000`, [tenantId, tenantId, tenantId]);
export async function summary(tenantId) {
  const [t, p] = byTenant(tenantId);
  const [[totals], byExperiment] = await Promise.all([
    q(`SELECT COUNT(*) AS attempts, COALESCE(SUM(a.Status <> 'IN_PROGRESS'), 0) AS submitted, COALESCE(SUM(a.Status = 'SUBMITTED'), 0) AS awaitingReview, COUNT(DISTINCT a.UserId) AS students, AVG(a.Score) AS averageScore FROM \`chemistry_attempts\` a WHERE 1 = 1 ${t}`, p),
    q(`SELECT a.ExperimentId AS experimentId, e.Title AS title, COUNT(*) AS attempts, COALESCE(SUM(a.Status <> 'IN_PROGRESS'), 0) AS submitted, AVG(a.Score) AS averageScore FROM \`chemistry_attempts\` a JOIN \`chemistry_experiments\` e ON e.Id = a.ExperimentId WHERE 1 = 1 ${t} GROUP BY a.ExperimentId, e.Title ORDER BY attempts DESC`, p),
  ]);
  const n = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v == null || ["experimentId", "title"].includes(k) ? v : Number(v)]));
  return { ...n(totals), byExperiment: byExperiment.map(n) };
}
export const review = (tenantId, attemptId, { score, feedback, reviewer }) => inTransaction(async (conn) => {
  const [r] = await conn.query("UPDATE `chemistry_attempts` SET Status = 'REVIEWED' WHERE Id = ? AND TenantId = ? AND Status IN ('SUBMITTED', 'REVIEWED')", [attemptId, tenantId]);
  if (!r.affectedRows) return false;
  await conn.query("UPDATE `chemistry_results` SET FacultyScore = ?, FacultyFeedback = ?, ReviewedBy = ?, ReviewedAt = NOW() WHERE AttemptId = ?", [score, feedback, reviewer, attemptId]);
  return true;
});
