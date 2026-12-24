import pool from "../config/db.js";

const LAB_WITH_CATEGORY_SELECT = `
  SELECT l.*,
         c.CategoryName AS JoinedCategoryName,
         c.Image AS CategoryImage,
         c.DisplayOrder AS CategoryDisplayOrder,
         c.IsActive AS CategoryIsActive
  FROM labs l
  LEFT JOIN lab_categories c ON l.CategoryId = c.CategoryId
`;

class LabRepository {
  async getAllAdmin(status) {
    let sql = `${LAB_WITH_CATEGORY_SELECT} WHERE COALESCE(l.IsDeleted, 0) = 0`;
    const params = [];
    if (status) {
      sql += " AND l.Status = ?";
      params.push(status);
    }
    sql += " ORDER BY l.DisplayOrder ASC, l.LabId DESC";
    const [rows] = await pool.query(sql, params);
    return rows;
  }

  async getAllActive() {
    const [rows] = await pool.query(
      `${LAB_WITH_CATEGORY_SELECT} WHERE l.Status = 'active' AND COALESCE(l.IsDeleted, 0) = 0 ORDER BY l.DisplayOrder ASC, l.LabId DESC`
    );
    return rows;
  }

  async getById(labId) {
    const isNum = !isNaN(Number(labId)) && Number.isInteger(Number(labId));
    const sql = isNum
      ? `${LAB_WITH_CATEGORY_SELECT} WHERE (l.LabCode = ? OR l.LabId = ?) AND COALESCE(l.IsDeleted, 0) = 0`
      : `${LAB_WITH_CATEGORY_SELECT} WHERE l.LabCode = ? AND COALESCE(l.IsDeleted, 0) = 0`;
    const params = isNum ? [String(labId), Number(labId)] : [String(labId)];

    const [rows] = await pool.query(sql, params);
    return rows[0] || null;
  }

  async findCategoryById(categoryId) {
    const [rows] = await pool.query(
      "SELECT CategoryId, CategoryName, IsActive FROM lab_categories WHERE CategoryId = ? LIMIT 1",
      [Number(categoryId)]
    );
    return rows[0] || null;
  }

  async insert(labData) {
    const {
      LabCode, Title, Subtitle, Logo,
      BaseTokenPrice, Complexity, Category, CategoryId,
      Description, TaskDefinition, RuntimeType, RuntimePort,
      RuntimePath, ContainerApiEnabled, ContainerApiPort,
      DisplayOrder, CreatedBy, AccessType,
    } = labData;

    const [res] = await pool.query(
      `INSERT INTO labs (
        LabCode, Title, Subtitle, Logo, BaseTokenPrice,
        Complexity, Category, CategoryId, Description, TaskDefinition, RuntimeType,
        RuntimePort, RuntimePath, ContainerApiEnabled, ContainerApiPort,
        DisplayOrder, Status, CreatedBy, AccessType
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)`,
      [
        LabCode, Title, Subtitle || null, Logo || null,
        BaseTokenPrice != null ? Number(BaseTokenPrice) : 100.0,
        Complexity || null,
        Category || null, CategoryId ?? null, Description || null, TaskDefinition || null,
        RuntimeType || "ide", RuntimePort || null, RuntimePath || null,
        ContainerApiEnabled ? 1 : 0, ContainerApiPort || null,
        DisplayOrder || 0, CreatedBy || null,
        AccessType === "FREE" ? "FREE" : "PAID",
      ]
    );
    return { LabId: res.insertId, LabCode };
  }

  async update(labId, labData) {
    const {
      LabCode, Title, Subtitle, Logo,
      BaseTokenPrice, Complexity, Category, CategoryId,
      Description, TaskDefinition, RuntimeType, RuntimePort,
      RuntimePath, ContainerApiEnabled, ContainerApiPort,
      DisplayOrder, UpdatedBy, AccessType,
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
    const categoryIdSql = CategoryId === undefined ? "" : "CategoryId = ?, ";
    const categoryIdParams = CategoryId === undefined ? [] : [CategoryId];
    // undefined = keep the stored access type: a client that does not send it must not turn a
    // FREE lab back into PAID (or the other way round).
    const accessTypeSql = AccessType === undefined ? "" : "AccessType = ?, ";
    const accessTypeParams = AccessType === undefined ? [] : [AccessType === "FREE" ? "FREE" : "PAID"];
    await pool.query(
      `UPDATE labs SET
        LabCode = ?, Title = ?, Subtitle = ?, Logo = ?,
        BaseTokenPrice = ?, ${accessTypeSql}Complexity = ?, Category = ?, ${categoryIdSql}
        ${descriptionSql}TaskDefinition = ?, RuntimeType = ?,
        RuntimePort = ?, RuntimePath = ?, ContainerApiEnabled = ?,
        ContainerApiPort = ?, DisplayOrder = ?, UpdatedBy = ?, UpdatedDate = NOW()
       ${whereClause}`,
      [
        LabCode, Title, Subtitle || null, Logo || null,
        BaseTokenPrice != null ? Number(BaseTokenPrice) : 100.0,
        ...accessTypeParams,
        Complexity || null,
        Category || null, ...categoryIdParams, ...descriptionParams, TaskDefinition || null,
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
