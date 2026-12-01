import pool from "../config/db.js";

class LabRepository {
  async getAllAdmin(status) {
    let sql = "SELECT * FROM labs WHERE COALESCE(IsDeleted, 0) = 0";
    const params = [];
    if (status) {
      sql += " AND Status = ?";
      params.push(status);
    }
    sql += " ORDER BY DisplayOrder ASC, LabId DESC";
    const [rows] = await pool.query(sql, params);
    return rows;
  }

  async getAllActive() {
    const [rows] = await pool.query(
      "SELECT * FROM labs WHERE Status = 'active' AND COALESCE(IsDeleted, 0) = 0 ORDER BY DisplayOrder ASC, LabId DESC"
    );
    return rows;
  }

  async getById(labId) {
    const isNum = !isNaN(Number(labId)) && Number.isInteger(Number(labId));
    const sql = isNum
      ? "SELECT * FROM labs WHERE (LabCode = ? OR LabId = ?) AND COALESCE(IsDeleted, 0) = 0"
      : "SELECT * FROM labs WHERE LabCode = ? AND COALESCE(IsDeleted, 0) = 0";
    const params = isNum ? [String(labId), Number(labId)] : [String(labId)];

    const [rows] = await pool.query(sql, params);
    return rows[0] || null;
  }

  async insert(labData) {
    const {
      LabCode, Title, Subtitle, Logo,
      BaseTokenPrice, Complexity, Category,
      Description, TaskDefinition, RuntimeType, RuntimePort,
      RuntimePath, ContainerApiEnabled, ContainerApiPort,
      DisplayOrder, CreatedBy,
    } = labData;

    const [res] = await pool.query(
      `INSERT INTO labs (
        LabCode, Title, Subtitle, Logo, BaseTokenPrice,
        Complexity, Category, Description, TaskDefinition, RuntimeType,
        RuntimePort, RuntimePath, ContainerApiEnabled, ContainerApiPort,
        DisplayOrder, Status, CreatedBy
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)`,
      [
        LabCode, Title, Subtitle || null, Logo || null,
        BaseTokenPrice != null ? Number(BaseTokenPrice) : 100.0,
        Complexity || null,
        Category || null, Description || null, TaskDefinition || null,
        RuntimeType || "ide", RuntimePort || null, RuntimePath || null,
        ContainerApiEnabled ? 1 : 0, ContainerApiPort || null,
        DisplayOrder || 0, CreatedBy || null
      ]
    );
    return { LabId: res.insertId, LabCode };
  }

  async update(labId, labData) {
    const {
      LabCode, Title, Subtitle, Logo,
      BaseTokenPrice, Complexity, Category,
      Description, TaskDefinition, RuntimeType, RuntimePort,
      RuntimePath, ContainerApiEnabled, ContainerApiPort,
      DisplayOrder, UpdatedBy,
    } = labData;

    const isNum = !isNaN(Number(labId)) && Number.isInteger(Number(labId));
    const whereClause = isNum
      ? "WHERE (LabCode = ? OR LabId = ?)"
      : "WHERE LabCode = ?";
    const whereParams = isNum ? [String(labId), Number(labId)] : [String(labId)];

    // Description is optional here: the Lab Details section saves it separately, and a lab
    // update without it must not wipe the short description.
    const descriptionSql = Description === undefined ? "" : "Description = ?, ";
    const descriptionParams = Description === undefined ? [] : [Description || null];
    await pool.query(
      `UPDATE labs SET
        LabCode = ?, Title = ?, Subtitle = ?, Logo = ?,
        BaseTokenPrice = ?, Complexity = ?, Category = ?,
        ${descriptionSql}TaskDefinition = ?, RuntimeType = ?,
        RuntimePort = ?, RuntimePath = ?, ContainerApiEnabled = ?,
        ContainerApiPort = ?, DisplayOrder = ?, UpdatedBy = ?, UpdatedDate = NOW()
       ${whereClause}`,
      [
        LabCode, Title, Subtitle || null, Logo || null,
        BaseTokenPrice != null ? Number(BaseTokenPrice) : 100.0,
        Complexity || null,
        Category || null, ...descriptionParams, TaskDefinition || null,
        RuntimeType || "ide", RuntimePort || null, RuntimePath || null,
        ContainerApiEnabled ? 1 : 0, ContainerApiPort || null,
        DisplayOrder || 0, UpdatedBy || null,
        ...whereParams
      ]
    );
    return { success: true, labId };
  }

  async softDelete(labId, updatedBy) {
    const isNum = !isNaN(Number(labId)) && Number.isInteger(Number(labId));
    const sql = isNum
      ? `DELETE FROM labs WHERE LabCode = ? OR LabId = ?`
      : `DELETE FROM labs WHERE LabCode = ?`;
    const params = isNum ? [String(labId), Number(labId)] : [String(labId)];
    await pool.query(sql, params);
    return { success: true, labId };
  }

  async updateStatus(labId, status, updatedBy) {
    const isNum = !isNaN(Number(labId)) && Number.isInteger(Number(labId));
    const sql = isNum
      ? `UPDATE labs SET Status = ?, UpdatedBy = ?, UpdatedDate = NOW() WHERE LabCode = ? OR LabId = ?`
      : `UPDATE labs SET Status = ?, UpdatedBy = ?, UpdatedDate = NOW() WHERE LabCode = ?`;
    const params = isNum ? [status, updatedBy || null, String(labId), Number(labId)] : [status, updatedBy || null, String(labId)];
    await pool.query(sql, params);
    return { success: true, labId, status };
  }
}

export const labRepository = new LabRepository();
