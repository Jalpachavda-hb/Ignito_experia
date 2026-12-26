/** MySQL repository for the 20 physics_* tables. Tenant-isolated; simulation-only (no quiz/scoring). */
import pool from "../lib/mysql.js";
import { physicsReady } from "../lib/physicsSchema.js";

const parseJson = (v, fallback = null) => {
  if (v == null) return fallback;
  if (typeof v !== "string") return v;
  try { return JSON.parse(v); } catch { return fallback; }
};

async function ready() {
  await physicsReady();
  return pool;
}

export async function listCategories({ includeInactive = false } = {}) {
  const db = await ready();
  const where = includeInactive ? "" : "WHERE c.IsActive = 1";
  const [rows] = await db.query(`
    SELECT c.Id, c.Name, c.Slug, c.Description, c.IconKey, c.AccentColor, c.WorkstationKey,
           c.DisplayOrder, c.IsActive, c.UpdatedAt,
           COUNT(e.Id) AS ExperimentCount
    FROM physics_categories c
    LEFT JOIN physics_experiments e ON e.CategoryId = c.Id AND e.Status = 'PUBLISHED'
    ${where}
    GROUP BY c.Id
    ORDER BY c.DisplayOrder ASC, c.Name ASC
  `);
  return rows.map((r) => ({
    id: r.Id, name: r.Name, slug: r.Slug, description: r.Description || "",
    iconKey: r.IconKey || "atom", accentColor: r.AccentColor || "#0B63CE",
    workstationKey: r.WorkstationKey, displayOrder: r.DisplayOrder,
    isActive: Boolean(r.IsActive), experimentCount: Number(r.ExperimentCount || 0),
    updatedAt: r.UpdatedAt,
  }));
}

export async function getCategory(id) {
  const db = await ready();
  const [[r]] = await db.query("SELECT * FROM physics_categories WHERE Id = ? OR Slug = ? LIMIT 1", [id, id]);
  if (!r) return null;
  const experiments = await listExperiments({ categoryId: r.Id });
  return {
    id: r.Id, name: r.Name, slug: r.Slug, description: r.Description || "",
    iconKey: r.IconKey || "atom", accentColor: r.AccentColor || "#0B63CE",
    workstationKey: r.WorkstationKey, displayOrder: r.DisplayOrder,
    isActive: Boolean(r.IsActive), experiments,
  };
}

export async function listExperiments({ categoryId, q, difficulty, featured, includeAll = false } = {}) {
  const db = await ready();
  const conds = [];
  const args = [];
  if (!includeAll) conds.push("e.Status = 'PUBLISHED'");
  if (categoryId && categoryId !== "all") { conds.push("e.CategoryId = ?"); args.push(categoryId); }
  if (difficulty && difficulty !== "all") { conds.push("e.Difficulty = ?"); args.push(difficulty); }
  if (featured === "1" || featured === true) conds.push("e.IsFeatured = 1");
  if (q && String(q).trim()) {
    conds.push("(e.Title LIKE ? OR e.Summary LIKE ? OR e.CategoryId LIKE ?)");
    const like = `%${String(q).trim()}%`;
    args.push(like, like, like);
  }
  const where = conds.length ? `WHERE ${conds.join(" AND ")}` : "";
  const [rows] = await db.query(`
    SELECT e.*, c.Name AS CategoryName, c.AccentColor
    FROM physics_experiments e
    JOIN physics_categories c ON c.Id = e.CategoryId
    ${where}
    ORDER BY c.DisplayOrder ASC, e.Number ASC
  `, args);
  return rows.map((r) => ({
    id: r.Id, categoryId: r.CategoryId, categoryName: r.CategoryName, accentColor: r.AccentColor,
    number: r.Number, slug: r.Slug, title: r.Title, summary: r.Summary || "",
    difficulty: r.Difficulty, engineKey: r.EngineKey, solverKey: r.SolverKey, sceneKey: r.SceneKey,
    modelType: r.ModelType, durationMinutes: r.DurationMinutes, status: r.Status,
    version: r.Version, isFeatured: Boolean(r.IsFeatured), metadata: parseJson(r.MetadataJson, {}),
    updatedAt: r.UpdatedAt,
  }));
}

export async function getExperiment(id, { includeUnpublished = false } = {}) {
  const db = await ready();
  const statusClause = includeUnpublished ? "" : "AND e.Status = 'PUBLISHED'";
  const [[r]] = await db.query(`
    SELECT e.*, c.Name AS CategoryName, c.AccentColor
    FROM physics_experiments e
    JOIN physics_categories c ON c.Id = e.CategoryId
    WHERE (e.Id = ? OR e.Slug = ?) ${statusClause}
    LIMIT 1
  `, [id, id]);
  if (!r) return null;

  const [
    [[theory]],
    [steps],
    [params],
    [equations],
    [graphs],
    [equipmentRows],
    [[simCfg]],
    [connections],
    [refs],
  ] = await Promise.all([
    db.query("SELECT * FROM physics_experiment_theory WHERE ExperimentId = ?", [r.Id]),
    db.query("SELECT StepNumber, Title, Instruction, MeasurementHint FROM physics_experiment_steps WHERE ExperimentId = ? ORDER BY StepNumber ASC", [r.Id]),
    db.query("SELECT `ParamKey`, `Label`, `Unit`, `InputType`, `DefaultValue`, `MinValue`, `MaxValue`, `StepValue`, `OptionsJson`, `Description` FROM `physics_simulation_parameters` WHERE `ExperimentId` = ? ORDER BY `DisplayOrder` ASC", [r.Id]),
    db.query("SELECT Label, Formula, Description FROM physics_equations WHERE ExperimentId = ? ORDER BY DisplayOrder ASC", [r.Id]),
    db.query("SELECT GraphKey, Title, XKey, XLabel, XUnit, YKey, YLabel, YUnit, SeriesColor, GraphType FROM physics_graph_configs WHERE ExperimentId = ? ORDER BY DisplayOrder ASC", [r.Id]),
    db.query(`
      SELECT ee.EquipmentId, ee.Role, ee.Quantity, ee.DefaultPositionJson, ee.DefaultRotationJson, ee.IsSnappable,
             q.Name, q.EquipmentGroup, q.Description, q.ConnectionPortsJson, q.MeasurementCapabilityJson,
             m.ModelKey, m.MaterialPreset, m.BoundingBoxJson
      FROM physics_experiment_equipment ee
      JOIN physics_equipment q ON q.Id = ee.EquipmentId
      LEFT JOIN physics_equipment_models m ON m.EquipmentId = q.Id
      WHERE ee.ExperimentId = ?
    `, [r.Id]),
    db.query("SELECT * FROM physics_simulation_configs WHERE ExperimentId = ?", [r.Id]),
    db.query("SELECT FromEquipmentId, FromPort, ToEquipmentId, ToPort, ConnectionType, IsRequired, Label FROM physics_equipment_connections WHERE ExperimentId = ?", [r.Id]),
    db.query("SELECT Title, Authors, Publication, Year, Url FROM physics_scientific_references WHERE ExperimentId = ? OR CategoryId = ? OR CategoryId IS NULL ORDER BY Year DESC LIMIT 10", [r.Id, r.CategoryId]),
  ]);

  return {
    id: r.Id, categoryId: r.CategoryId, categoryName: r.CategoryName, accentColor: r.AccentColor,
    number: r.Number, slug: r.Slug, title: r.Title, summary: r.Summary || "",
    difficulty: r.Difficulty, engineKey: r.EngineKey, solverKey: r.SolverKey, sceneKey: r.SceneKey,
    modelType: r.ModelType, durationMinutes: r.DurationMinutes, status: r.Status,
    version: r.Version, isFeatured: Boolean(r.IsFeatured), updatedAt: r.UpdatedAt,
    theory: theory ? {
      introduction: theory.Introduction, objective: theory.Objective, theoryText: theory.TheoryText,
      physicalLaws: parseJson(theory.PhysicalLawsJson, []), setupDescription: theory.SetupDescription,
      measurementInstructions: theory.MeasurementInstructions, modelCaveats: theory.ModelCaveats,
    } : null,
    steps: steps.map((s) => ({ stepNumber: s.StepNumber, title: s.Title, instruction: s.Instruction, measurementHint: s.MeasurementHint })),
    params: params.map((p) => ({
      key: p.ParamKey, label: p.Label, unit: p.Unit || "", inputType: p.InputType,
      defaultValue: Number(p.DefaultValue), minValue: p.MinValue == null ? null : Number(p.MinValue),
      maxValue: p.MaxValue == null ? null : Number(p.MaxValue), stepValue: p.StepValue == null ? null : Number(p.StepValue),
      options: parseJson(p.OptionsJson, null), description: p.Description || "",
    })),
    equations: equations.map((e) => ({ label: e.Label, formula: e.Formula, description: e.Description || "" })),
    graphs: graphs.map((g) => ({
      key: g.GraphKey, title: g.Title, xKey: g.XKey, xLabel: g.XLabel, xUnit: g.XUnit || "",
      yKey: g.YKey, yLabel: g.YLabel, yUnit: g.YUnit || "", color: g.SeriesColor, type: g.GraphType,
    })),
    equipment: equipmentRows.map((eq) => ({
      id: eq.EquipmentId, name: eq.Name, group: eq.EquipmentGroup, description: eq.Description || "",
      role: eq.Role, quantity: eq.Quantity, modelKey: eq.ModelKey || eq.EquipmentId.replace(/-/g, "_"),
      materialPreset: eq.MaterialPreset || "standard-lab", defaultPosition: parseJson(eq.DefaultPositionJson, [0, 0, 0]),
      defaultRotation: parseJson(eq.DefaultRotationJson, [0, 0, 0]), isSnappable: Boolean(eq.IsSnappable),
      connectionPorts: parseJson(eq.ConnectionPortsJson, []), measurementCapability: parseJson(eq.MeasurementCapabilityJson, null),
    })),
    config: simCfg ? {
      timeStep: Number(simCfg.TimeStepSeconds), maxDuration: Number(simCfg.MaxDurationSeconds),
      defaultSpeed: Number(simCfg.DefaultSpeed), initialConditions: parseJson(simCfg.InitialConditionsJson, {}),
      boundaryConditions: parseJson(simCfg.BoundaryConditionsJson, {}), visualizationFlags: parseJson(simCfg.VisualizationFlagsJson, {}),
      instruments: parseJson(simCfg.InstrumentsJson, []),
    } : null,
    connections: connections.map((c) => ({
      fromEquipmentId: c.FromEquipmentId, fromPort: c.FromPort, toEquipmentId: c.ToEquipmentId, toPort: c.ToPort,
      connectionType: c.ConnectionType, isRequired: Boolean(c.IsRequired), label: c.Label || "",
    })),
    references: refs.map((rf) => ({ title: rf.Title, authors: rf.Authors, publication: rf.Publication, year: rf.Year, url: rf.Url })),
  };
}

export async function listEquipment({ categoryId, includeInactive = false } = {}) {
  const db = await ready();
  const conds = [];
  const args = [];
  if (!includeInactive) conds.push("q.IsActive = 1");
  if (categoryId && categoryId !== "all") { conds.push("q.CategoryId = ?"); args.push(categoryId); }
  const where = conds.length ? `WHERE ${conds.join(" AND ")}` : "";
  const [rows] = await db.query(`
    SELECT q.*, m.ModelKey, m.MaterialPreset, m.BoundingBoxJson, m.SnapPointsJson
    FROM physics_equipment q
    LEFT JOIN physics_equipment_models m ON m.EquipmentId = q.Id
    ${where}
    ORDER BY q.CategoryId ASC, q.Name ASC
  `, args);
  return rows.map((r) => ({
    id: r.Id, categoryId: r.CategoryId, name: r.Name, group: r.EquipmentGroup, description: r.Description || "",
    physicalProperties: parseJson(r.PhysicalPropertiesJson, {}), supportedInteractions: parseJson(r.SupportedInteractionsJson, []),
    supportedExperimentTypes: parseJson(r.SupportedExperimentTypesJson, []), defaultParams: parseJson(r.DefaultParamsJson, {}),
    connectionPorts: parseJson(r.ConnectionPortsJson, []), measurementCapability: parseJson(r.MeasurementCapabilityJson, null),
    isReusable: Boolean(r.IsReusable), isActive: Boolean(r.IsActive),
    modelKey: r.ModelKey || r.Id.replace(/-/g, "_"), materialPreset: r.MaterialPreset || "standard-lab",
    boundingBox: parseJson(r.BoundingBoxJson, [0.4, 0.4, 0.4]), snapPoints: parseJson(r.SnapPointsJson, []),
  }));
}

export async function getEquipment(id) {
  const db = await ready();
  const [[r]] = await db.query(`
    SELECT q.*, m.ModelKey, m.MaterialPreset, m.BoundingBoxJson, m.SnapPointsJson
    FROM physics_equipment q
    LEFT JOIN physics_equipment_models m ON m.EquipmentId = q.Id
    WHERE q.Id = ? LIMIT 1
  `, [id]);
  if (!r) return null;
  return {
    id: r.Id, categoryId: r.CategoryId, name: r.Name, group: r.EquipmentGroup, description: r.Description || "",
    modelKey: r.ModelKey, materialPreset: r.MaterialPreset, connectionPorts: parseJson(r.ConnectionPortsJson, []),
    measurementCapability: parseJson(r.MeasurementCapabilityJson, null), isActive: Boolean(r.IsActive),
  };
}

export async function listInstruments() {
  const db = await ready();
  const [rows] = await db.query("SELECT * FROM physics_instruments WHERE IsActive = 1 ORDER BY Name ASC");
  return rows.map((r) => ({
    id: r.Id, name: r.Name, instrumentType: r.InstrumentType, description: r.Description || "",
    unit: r.Unit, secondaryUnits: parseJson(r.SecondaryUnitsJson, []), minRange: Number(r.MinRange),
    maxRange: Number(r.MaxRange), resolution: Number(r.Resolution), uncertainty: Number(r.Uncertainty),
    precisionDigits: r.PrecisionDigits, calibrationOffset: Number(r.CalibrationOffset),
    supportedCategories: parseJson(r.SupportedCategoriesJson, []), modelKey: r.ModelKey,
  }));
}

export async function getInstrument(id) {
  const db = await ready();
  const [[r]] = await db.query("SELECT * FROM physics_instruments WHERE Id = ? LIMIT 1", [id]);
  if (!r) return null;
  return {
    id: r.Id, name: r.Name, instrumentType: r.InstrumentType, description: r.Description || "",
    unit: r.Unit, secondaryUnits: parseJson(r.SecondaryUnitsJson, []), minRange: Number(r.MinRange),
    maxRange: Number(r.MaxRange), resolution: Number(r.Resolution), uncertainty: Number(r.Uncertainty),
    precisionDigits: r.PrecisionDigits, calibrationOffset: Number(r.CalibrationOffset),
    supportedCategories: parseJson(r.SupportedCategoriesJson, []), modelKey: r.ModelKey,
  };
}

export async function listConstants() {
  const db = await ready();
  const [rows] = await db.query("SELECT * FROM physics_physical_constants ORDER BY Category ASC, Symbol ASC");
  return rows.map((r) => ({
    symbol: r.Symbol, name: r.Name, value: Number(r.Value), unit: r.Unit,
    uncertainty: Number(r.Uncertainty), source: r.Source, category: r.Category, updatedAt: r.UpdatedAt,
  }));
}

export async function listReferences() {
  const db = await ready();
  const [rows] = await db.query("SELECT * FROM physics_scientific_references ORDER BY Year DESC, Title ASC");
  return rows.map((r) => ({ id: r.Id, experimentId: r.ExperimentId, categoryId: r.CategoryId, title: r.Title, authors: r.Authors, publication: r.Publication, year: r.Year, url: r.Url }));
}

// ---- Sessions / Snapshots / Observations / Saved ----
export async function createSession({ id, tenantId, userId, experimentId, parameters, layout, connections }) {
  const db = await ready();
  await db.query(
    `INSERT INTO physics_simulation_sessions (Id, TenantId, UserId, ExperimentId, Status, ParametersJson, ApparatusLayoutJson, ConnectionsJson)
     VALUES (?, ?, ?, ?, 'ACTIVE', ?, ?, ?)`,
    [id, tenantId, userId, experimentId, JSON.stringify(parameters || {}), JSON.stringify(layout || []), JSON.stringify(connections || [])],
  );
  return getSession(id, { tenantId, userId });
}

export async function getSession(id, { tenantId, userId }) {
  const db = await ready();
  const [[r]] = await db.query("SELECT * FROM physics_simulation_sessions WHERE Id = ? AND TenantId = ? AND UserId = ? LIMIT 1", [id, tenantId, userId]);
  if (!r) return null;
  return {
    id: r.Id, tenantId: r.TenantId, userId: r.UserId, experimentId: r.ExperimentId, status: r.Status,
    parameters: parseJson(r.ParametersJson, {}), apparatusLayout: parseJson(r.ApparatusLayoutJson, []),
    connections: parseJson(r.ConnectionsJson, []), simulationTime: Number(r.SimulationTime),
    speed: Number(r.Speed), lastActionAt: r.LastActionAt, updatedAt: r.UpdatedAt,
  };
}

export async function updateSession(id, { tenantId, userId, status, parameters, layout, connections, simulationTime, speed }) {
  const db = await ready();
  await db.query(
    `UPDATE physics_simulation_sessions
     SET Status = COALESCE(?, Status),
         ParametersJson = COALESCE(?, ParametersJson),
         ApparatusLayoutJson = COALESCE(?, ApparatusLayoutJson),
         ConnectionsJson = COALESCE(?, ConnectionsJson),
         SimulationTime = COALESCE(?, SimulationTime),
         Speed = COALESCE(?, Speed),
         LastActionAt = NOW()
     WHERE Id = ? AND TenantId = ? AND UserId = ?`,
    [
      status ?? null,
      parameters ? JSON.stringify(parameters) : null,
      layout ? JSON.stringify(layout) : null,
      connections ? JSON.stringify(connections) : null,
      simulationTime ?? null,
      speed ?? null,
      id, tenantId, userId,
    ],
  );
  return getSession(id, { tenantId, userId });
}

export async function addSnapshot({ sessionId, tenantId, simulationTime, parameters, stateSummary }) {
  const db = await ready();
  await db.query(
    `INSERT INTO physics_simulation_snapshots (SessionId, TenantId, SimulationTime, ParametersJson, StateSummaryJson)
     VALUES (?, ?, ?, ?, ?)`,
    [sessionId, tenantId, simulationTime || 0, JSON.stringify(parameters || {}), JSON.stringify(stateSummary || {})],
  );
}

export async function addObservation({ sessionId, tenantId, userId, experimentId, measurementKey, label, numericValue, formattedValue, unit, uncertainty, simulationTime, note }) {
  const db = await ready();
  const [res] = await db.query(
    `INSERT INTO physics_simulation_observations (SessionId, TenantId, UserId, ExperimentId, MeasurementKey, Label, NumericValue, FormattedValue, Unit, Uncertainty, SimulationTime, Note)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [sessionId, tenantId, userId, experimentId, measurementKey, label || measurementKey, numericValue ?? null, String(formattedValue ?? ""), unit || "", uncertainty ?? null, simulationTime || 0, note || null],
  );
  return { id: res.insertId, sessionId, measurementKey, label, numericValue, formattedValue, unit, simulationTime, note };
}

export async function listObservations(sessionId, { tenantId, userId }) {
  const db = await ready();
  const [rows] = await db.query(
    "SELECT * FROM physics_simulation_observations WHERE SessionId = ? AND TenantId = ? AND UserId = ? ORDER BY CreatedAt ASC",
    [sessionId, tenantId, userId],
  );
  return rows.map((r) => ({
    id: r.Id, sessionId: r.SessionId, experimentId: r.ExperimentId, measurementKey: r.MeasurementKey,
    label: r.Label, numericValue: r.NumericValue == null ? null : Number(r.NumericValue),
    formattedValue: r.FormattedValue, unit: r.Unit, uncertainty: r.Uncertainty == null ? null : Number(r.Uncertainty),
    simulationTime: Number(r.SimulationTime), note: r.Note, createdAt: r.CreatedAt,
  }));
}

export async function listRecentSessions({ tenantId, userId, limit = 20 }) {
  const db = await ready();
  const [rows] = await db.query(`
    SELECT s.*, e.Title, e.CategoryId, e.Difficulty
    FROM physics_simulation_sessions s
    JOIN physics_experiments e ON e.Id = s.ExperimentId
    WHERE s.TenantId = ? AND s.UserId = ?
    ORDER BY s.UpdatedAt DESC LIMIT ?
  `, [tenantId, userId, Number(limit)]);
  return rows.map((r) => ({
    id: r.Id, experimentId: r.ExperimentId, title: r.Title, categoryId: r.CategoryId, difficulty: r.Difficulty,
    status: r.Status, parameters: parseJson(r.ParametersJson, {}), simulationTime: Number(r.SimulationTime),
    speed: Number(r.Speed), updatedAt: r.UpdatedAt,
  }));
}

export async function listSavedSimulations({ tenantId, userId }) {
  const db = await ready();
  const [rows] = await db.query(`
    SELECT sv.*, e.Title, e.CategoryId, e.Difficulty
    FROM physics_saved_simulations sv
    JOIN physics_experiments e ON e.Id = sv.ExperimentId
    WHERE sv.TenantId = ? AND sv.UserId = ?
    ORDER BY sv.UpdatedAt DESC
  `, [tenantId, userId]);
  return rows.map((r) => ({
    id: r.Id, experimentId: r.ExperimentId, title: r.Title, categoryId: r.CategoryId, difficulty: r.Difficulty,
    name: r.Name, notes: r.Notes || "", parameters: parseJson(r.ParametersJson, {}),
    apparatusLayout: parseJson(r.ApparatusLayoutJson, []), connections: parseJson(r.ConnectionsJson, []),
    instruments: parseJson(r.InstrumentsJson, []), cameraState: parseJson(r.CameraStateJson, null),
    createdAt: r.CreatedAt, updatedAt: r.UpdatedAt,
  }));
}

export async function saveSimulation({ tenantId, userId, experimentId, name, notes, parameters, apparatusLayout, connections, instruments, cameraState }) {
  const db = await ready();
  const [res] = await db.query(
    `INSERT INTO physics_saved_simulations (TenantId, UserId, ExperimentId, Name, Notes, ParametersJson, ApparatusLayoutJson, ConnectionsJson, InstrumentsJson, CameraStateJson)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [tenantId, userId, experimentId, name, notes || null, JSON.stringify(parameters || {}), JSON.stringify(apparatusLayout || []), JSON.stringify(connections || []), JSON.stringify(instruments || []), JSON.stringify(cameraState || null)],
  );
  return { id: res.insertId, experimentId, name, notes: notes || "", parameters };
}

export async function deleteSavedSimulation(id, { tenantId, userId }) {
  const db = await ready();
  const [res] = await db.query("DELETE FROM physics_saved_simulations WHERE Id = ? AND TenantId = ? AND UserId = ?", [id, tenantId, userId]);
  return res.affectedRows > 0;
}

// ---- Owner Administration ----
export async function getAdminOverview() {
  const db = await ready();
  const [[cats]] = await db.query("SELECT COUNT(*) total, SUM(IsActive = 1) active FROM physics_categories");
  const [[exps]] = await db.query("SELECT COUNT(*) total, SUM(Status = 'PUBLISHED') published, SUM(Status != 'PUBLISHED') unpublished FROM physics_experiments");
  const [[eqs]] = await db.query("SELECT COUNT(*) total, SUM(IsActive = 1) active FROM physics_equipment");
  const [[inst]] = await db.query("SELECT COUNT(*) total FROM physics_instruments WHERE IsActive = 1");
  const [[consts]] = await db.query("SELECT COUNT(*) total FROM physics_physical_constants");
  const [[sess]] = await db.query("SELECT COUNT(*) total, COUNT(DISTINCT UserId) students FROM physics_simulation_sessions");
  const [[saved]] = await db.query("SELECT COUNT(*) total FROM physics_saved_simulations");
  return {
    categories: { total: Number(cats.total), active: Number(cats.active || 0) },
    experiments: { total: Number(exps.total), published: Number(exps.published || 0), unpublished: Number(exps.unpublished || 0) },
    equipment: { total: Number(eqs.total), active: Number(eqs.active || 0) },
    instruments: Number(inst.total),
    constants: Number(consts.total),
    usage: { sessions: Number(sess.total), uniqueUsers: Number(sess.students || 0), savedConfigurations: Number(saved.total) },
  };
}

export async function upsertCategory(body, owner) {
  const db = await ready();
  const id = String(body.id || body.slug || "").trim().toLowerCase().replace(/[^a-z0-9-]+/g, "-");
  if (!id || !body.name) throw new Error("Category id and name are required");
  const slug = String(body.slug || id).toLowerCase();
  await db.query(
    `INSERT INTO physics_categories (Id, Name, Slug, Description, IconKey, AccentColor, WorkstationKey, DisplayOrder, IsActive, UpdatedBy)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE Name = VALUES(Name), Description = VALUES(Description), IconKey = VALUES(IconKey),
       AccentColor = VALUES(AccentColor), DisplayOrder = VALUES(DisplayOrder), IsActive = VALUES(IsActive), UpdatedBy = VALUES(UpdatedBy)`,
    [id, String(body.name).slice(0, 120), slug, body.description || "", body.iconKey || "atom", body.accentColor || "#0B63CE", body.workstationKey || `${id}-station`, Number(body.displayOrder || 10), body.isActive === false || body.isActive === 0 ? 0 : 1, owner],
  );
  return getCategory(id);
}

export async function upsertExperiment(idParam, body, owner) {
  const db = await ready();
  const id = String(idParam || body.id || "").trim().toLowerCase().replace(/[^a-z0-9-]+/g, "-");
  if (!id || !body.title || !body.categoryId) throw new Error("Experiment id, title, and categoryId are required");
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query(
      `INSERT INTO \`physics_experiments\` (\`Id\`, \`CategoryId\`, \`Number\`, \`Slug\`, \`Title\`, \`Summary\`, \`Difficulty\`, \`EngineKey\`, \`SolverKey\`, \`SceneKey\`, \`ModelType\`, \`DurationMinutes\`, \`Status\`, \`Version\`, \`IsFeatured\`, \`UpdatedBy\`)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
       ON DUPLICATE KEY UPDATE \`CategoryId\` = VALUES(\`CategoryId\`), \`Title\` = VALUES(\`Title\`), \`Summary\` = VALUES(\`Summary\`),
         \`Difficulty\` = VALUES(\`Difficulty\`), \`EngineKey\` = VALUES(\`EngineKey\`), \`SolverKey\` = VALUES(\`SolverKey\`),
         \`SceneKey\` = VALUES(\`SceneKey\`), \`ModelType\` = VALUES(\`ModelType\`), \`DurationMinutes\` = VALUES(\`DurationMinutes\`),
         \`Status\` = VALUES(\`Status\`), \`Version\` = \`Version\` + 1, \`IsFeatured\` = VALUES(\`IsFeatured\`), \`UpdatedBy\` = VALUES(\`UpdatedBy\`)`,
      [
        id, body.categoryId, Number(body.number || 99), String(body.slug || id), String(body.title).slice(0, 200),
        String(body.summary || "").slice(0, 500), body.difficulty || "Intermediate",
        body.engineKey || body.categoryId, body.solverKey || "accelerated", body.sceneKey || body.solverKey || "accelerated",
        body.modelType || "EXACT_ANALYTICAL", Number(body.durationMinutes || 30), body.status || "PUBLISHED",
        body.isFeatured ? 1 : 0, owner,
      ],
    );
    if (body.theory) {
      await conn.query(
        `INSERT INTO physics_experiment_theory (ExperimentId, Introduction, Objective, TheoryText, PhysicalLawsJson, SetupDescription, MeasurementInstructions, ModelCaveats)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE Introduction = VALUES(Introduction), Objective = VALUES(Objective), TheoryText = VALUES(TheoryText),
           PhysicalLawsJson = VALUES(PhysicalLawsJson), SetupDescription = VALUES(SetupDescription),
           MeasurementInstructions = VALUES(MeasurementInstructions), ModelCaveats = VALUES(ModelCaveats)`,
        [id, body.theory.introduction || "", body.theory.objective || "", body.theory.theoryText || "", JSON.stringify(body.theory.physicalLaws || []), body.theory.setupDescription || "", body.theory.measurementInstructions || "", body.theory.modelCaveats || ""],
      );
    }
    if (Array.isArray(body.params)) {
      await conn.query("DELETE FROM physics_simulation_parameters WHERE ExperimentId = ?", [id]);
      if (body.params.length) {
        await conn.query(
          "INSERT INTO `physics_simulation_parameters` (`ExperimentId`, `ParamKey`, `Label`, `Unit`, `InputType`, `DefaultValue`, `MinValue`, `MaxValue`, `StepValue`, `DisplayOrder`) VALUES ?",
          [body.params.map((p, i) => [id, p.key, p.label, p.unit || "", p.inputType || "slider", Number(p.defaultValue || 0), p.minValue ?? null, p.maxValue ?? null, p.stepValue ?? null, i + 1])],
        );
      }
    }
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
  return getExperiment(id, { includeUnpublished: true });
}

export async function setExperimentStatus(id, status, owner) {
  const db = await ready();
  const allowed = ["DRAFT", "PUBLISHED", "UNPUBLISHED", "ARCHIVED"];
  if (!allowed.includes(status)) throw new Error("Invalid experiment status");
  await db.query("UPDATE physics_experiments SET Status = ?, UpdatedBy = ? WHERE Id = ?", [status, owner, id]);
  return getExperiment(id, { includeUnpublished: true });
}

export async function upsertEquipment(idParam, body, owner) {
  const db = await ready();
  const id = String(idParam || body.id || "").trim().toLowerCase().replace(/[^a-z0-9-]+/g, "-");
  if (!id || !body.name || !body.categoryId) throw new Error("Equipment id, name, and categoryId are required");
  await db.query(
    `INSERT INTO physics_equipment (Id, CategoryId, Name, EquipmentGroup, Description, IsReusable, IsActive, UpdatedBy)
     VALUES (?, ?, ?, ?, ?, 1, ?, ?)
     ON DUPLICATE KEY UPDATE Name = VALUES(Name), EquipmentGroup = VALUES(EquipmentGroup), Description = VALUES(Description),
       CategoryId = VALUES(CategoryId), IsActive = VALUES(IsActive), UpdatedBy = VALUES(UpdatedBy)`,
    [id, body.categoryId, String(body.name).slice(0, 160), body.group || "Apparatus", body.description || "", body.isActive === false || body.isActive === 0 ? 0 : 1, owner],
  );
  return getEquipment(id);
}

export async function updateConstant(symbol, body, owner) {
  const db = await ready();
  const value = Number(body.value);
  if (!Number.isFinite(value)) throw new Error("Constant value must be a finite number");
  await db.query(
    "UPDATE `physics_physical_constants` SET `Value` = ?, `Uncertainty` = COALESCE(?, `Uncertainty`), `Source` = COALESCE(?, `Source`), `UpdatedBy` = ? WHERE `Symbol` = ?",
    [value, body.uncertainty ?? null, body.source ?? null, owner, symbol],
  );
  const [[r]] = await db.query("SELECT * FROM physics_physical_constants WHERE Symbol = ?", [symbol]);
  return r ? { symbol: r.Symbol, name: r.Name, value: Number(r.Value), unit: r.Unit, uncertainty: Number(r.Uncertainty), source: r.Source, category: r.Category } : null;
}
