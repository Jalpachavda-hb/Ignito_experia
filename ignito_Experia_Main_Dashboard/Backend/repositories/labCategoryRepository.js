import pool from "../config/db.js";

const parseLabRefs = (labIds = []) => {
  const numIds = [];
  const codes = [];
  for (const raw of labIds) {
    if (raw === null || raw === undefined || raw === "") continue;
    const str = String(raw).trim();
    if (/^\d+$/.test(str)) {
      numIds.push(Number(str));
    } else {
      codes.push(str);
    }
  }
  return { numIds, codes };
};

class LabCategoryRepository {
  async resolveLabsByRefs(conn, labIds = []) {
    if (!Array.isArray(labIds) || labIds.length === 0) return [];
    const { numIds, codes } = parseLabRefs(labIds);
    const clauses = [];
    const params = [];
    if (numIds.length > 0) {
      clauses.push(`LabId IN (${numIds.map(() => "?").join(",")})`);
      params.push(...numIds);
    }
    if (codes.length > 0) {
      clauses.push(`LabCode IN (${codes.map(() => "?").join(",")})`);
      params.push(...codes);
    }
    if (clauses.length === 0) return [];
    const [rows] = await conn.query(
      `SELECT LabId, LabCode, Title, Status, CategoryId
       FROM labs
       WHERE COALESCE(IsDeleted, 0) = 0 AND (${clauses.join(" OR ")})`,
      params
    );
    return rows;
  }

  async getAll({ status, search } = {}) {
    let sql = `
      SELECT c.*,
             COUNT(CASE WHEN COALESCE(l.IsDeleted, 0) = 0 THEN 1 END) AS LabCount,
             COUNT(CASE WHEN COALESCE(l.IsDeleted, 0) = 0 AND l.Status = 'active' THEN 1 END) AS ActiveLabCount
      FROM lab_categories c
      LEFT JOIN labs l ON l.CategoryId = c.CategoryId
      WHERE 1=1
    `;
    const params = [];
    if (status === "active") {
      sql += " AND c.IsActive = 1";
    } else if (status === "inactive") {
      sql += " AND c.IsActive = 0";
    }
    if (search && String(search).trim()) {
      const like = `%${String(search).trim()}%`;
      sql += " AND (c.CategoryName LIKE ? OR COALESCE(c.Description, '') LIKE ?)";
      params.push(like, like);
    }
    sql += " GROUP BY c.CategoryId ORDER BY c.DisplayOrder ASC, c.CategoryName ASC, c.CategoryId ASC";
    const [rows] = await pool.query(sql, params);
    return rows;
  }

  async getActivePublic() {
    const [rows] = await pool.query(
      `SELECT c.*,
              COUNT(CASE WHEN COALESCE(l.IsDeleted, 0) = 0 AND l.Status = 'active' THEN 1 END) AS LabCount
       FROM lab_categories c
       LEFT JOIN labs l ON l.CategoryId = c.CategoryId
       WHERE c.IsActive = 1
       GROUP BY c.CategoryId
       ORDER BY c.DisplayOrder ASC, c.CategoryName ASC, c.CategoryId ASC`
    );
    return rows;
  }

  async getUncategorizedCounts() {
    const [rows] = await pool.query(
      `SELECT
         COUNT(CASE WHEN COALESCE(l.IsDeleted, 0) = 0 AND (l.CategoryId IS NULL OR c.CategoryId IS NULL) THEN 1 END) AS AllUncategorizedCount,
         COUNT(CASE WHEN COALESCE(l.IsDeleted, 0) = 0 AND l.Status = 'active' AND (l.CategoryId IS NULL OR c.CategoryId IS NULL OR c.IsActive = 0) THEN 1 END) AS ActiveUncategorizedCount
       FROM labs l
       LEFT JOIN lab_categories c ON l.CategoryId = c.CategoryId`
    );
    return {
      allUncategorizedCount: Number(rows[0]?.AllUncategorizedCount || 0),
      activeUncategorizedCount: Number(rows[0]?.ActiveUncategorizedCount || 0),
    };
  }

  async getById(categoryId) {
    const [rows] = await pool.query(
      `SELECT c.*,
              COUNT(CASE WHEN COALESCE(l.IsDeleted, 0) = 0 THEN 1 END) AS LabCount,
              COUNT(CASE WHEN COALESCE(l.IsDeleted, 0) = 0 AND l.Status = 'active' THEN 1 END) AS ActiveLabCount
       FROM lab_categories c
       LEFT JOIN labs l ON l.CategoryId = c.CategoryId
       WHERE c.CategoryId = ?
       GROUP BY c.CategoryId
       LIMIT 1`,
      [Number(categoryId)]
    );
    if (!rows[0]) return null;

    const [labs] = await pool.query(
      `SELECT LabId, LabCode, Title, Subtitle, Logo, RuntimeType, BaseTokenPrice, Status, DisplayOrder, CategoryId
       FROM labs
       WHERE CategoryId = ? AND COALESCE(IsDeleted, 0) = 0
       ORDER BY DisplayOrder ASC, Title ASC`,
      [Number(categoryId)]
    );
    return { ...rows[0], assignedLabs: labs };
  }

  async findByName(categoryName, excludeCategoryId = null) {
    let sql = "SELECT CategoryId, CategoryName FROM lab_categories WHERE LOWER(TRIM(CategoryName)) = LOWER(TRIM(?))";
    const params = [categoryName];
    if (excludeCategoryId != null) {
      sql += " AND CategoryId != ?";
      params.push(Number(excludeCategoryId));
    }
    sql += " LIMIT 1";
    const [rows] = await pool.query(sql, params);
    return rows[0] || null;
  }

  async getAvailableLabs() {
    const [rows] = await pool.query(
      `SELECT l.LabId, l.LabCode, l.Title, l.Subtitle, l.Logo, l.RuntimeType, l.BaseTokenPrice,
              l.Status, l.DisplayOrder, l.CategoryId, l.Category AS LegacyCategory,
              c.CategoryName, c.IsActive AS CategoryIsActive
       FROM labs l
       LEFT JOIN lab_categories c ON l.CategoryId = c.CategoryId
       WHERE COALESCE(l.IsDeleted, 0) = 0
       ORDER BY l.DisplayOrder ASC, l.Title ASC`
    );
    return rows;
  }

  async insert({ categoryName, description, image, displayOrder, isActive, labIds, createdBy }) {
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();

      const [res] = await conn.query(
        `INSERT INTO lab_categories (CategoryName, Description, Image, DisplayOrder, IsActive, CreatedBy, UpdatedBy)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          categoryName,
          description ?? null,
          image ?? null,
          Number(displayOrder) || 0,
          isActive ? 1 : 0,
          createdBy ?? null,
          createdBy ?? null,
        ]
      );
      const newCategoryId = res.insertId;

      if (Array.isArray(labIds) && labIds.length > 0) {
        const resolved = await this.resolveLabsByRefs(conn, labIds);
        const targetIds = resolved.map((r) => r.LabId);
        if (targetIds.length > 0) {
          await conn.query(
            `UPDATE labs
             SET CategoryId = ?, Category = ?, UpdatedBy = ?, UpdatedDate = NOW()
             WHERE LabId IN (${targetIds.map(() => "?").join(",")})`,
            [newCategoryId, categoryName, createdBy ?? null, ...targetIds]
          );
        }
      }

      await conn.commit();
      return await this.getById(newCategoryId);
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  }

  async update(categoryId, { categoryName, description, image, displayOrder, isActive, labIds, updatedBy }) {
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();

      const idNum = Number(categoryId);
      await conn.query(
        `UPDATE lab_categories
         SET CategoryName = ?, Description = ?, Image = ?, DisplayOrder = ?, IsActive = ?, UpdatedBy = ?, UpdatedAt = NOW()
         WHERE CategoryId = ?`,
        [
          categoryName,
          description ?? null,
          image ?? null,
          Number(displayOrder) || 0,
          isActive ? 1 : 0,
          updatedBy ?? null,
          idNum,
        ]
      );

      // Keep legacy Category text aligned for labs already in this category
      await conn.query(
        "UPDATE labs SET Category = ?, UpdatedBy = ?, UpdatedDate = NOW() WHERE CategoryId = ? AND COALESCE(IsDeleted, 0) = 0",
        [categoryName, updatedBy ?? null, idNum]
      );

      if (Array.isArray(labIds)) {
        const resolved = await this.resolveLabsByRefs(conn, labIds);
        const targetIds = resolved.map((r) => r.LabId);

        if (targetIds.length > 0) {
          // Unassign labs that were previously in this category but are no longer selected
          await conn.query(
            `UPDATE labs
             SET CategoryId = NULL, Category = NULL, UpdatedBy = ?, UpdatedDate = NOW()
             WHERE CategoryId = ? AND LabId NOT IN (${targetIds.map(() => "?").join(",")})`,
            [updatedBy ?? null, idNum, ...targetIds]
          );
          // Assign selected labs to this category (enforces one category per lab)
          await conn.query(
            `UPDATE labs
             SET CategoryId = ?, Category = ?, UpdatedBy = ?, UpdatedDate = NOW()
             WHERE LabId IN (${targetIds.map(() => "?").join(",")})`,
            [idNum, categoryName, updatedBy ?? null, ...targetIds]
          );
        } else {
          await conn.query(
            `UPDATE labs
             SET CategoryId = NULL, Category = NULL, UpdatedBy = ?, UpdatedDate = NOW()
             WHERE CategoryId = ?`,
            [updatedBy ?? null, idNum]
          );
        }
      }

      await conn.commit();
      return await this.getById(idNum);
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  }

  async updateStatus(categoryId, isActive, updatedBy) {
    const idNum = Number(categoryId);
    await pool.query(
      "UPDATE lab_categories SET IsActive = ?, UpdatedBy = ?, UpdatedAt = NOW() WHERE CategoryId = ?",
      [isActive ? 1 : 0, updatedBy ?? null, idNum]
    );
    return await this.getById(idNum);
  }

  async deleteById(categoryId) {
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const idNum = Number(categoryId);
      // Unassign labs safely before removing category so no lab data is deleted
      await conn.query(
        "UPDATE labs SET CategoryId = NULL, Category = NULL, UpdatedDate = NOW() WHERE CategoryId = ?",
        [idNum]
      );
      const [res] = await conn.query("DELETE FROM lab_categories WHERE CategoryId = ?", [idNum]);
      await conn.commit();
      return res.affectedRows > 0;
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  }

  async syncCategoryLabs(categoryId, categoryName, labIds, updatedBy, mode = "replace") {
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const idNum = Number(categoryId);
      const resolved = await this.resolveLabsByRefs(conn, labIds);
      const targetIds = resolved.map((r) => r.LabId);

      if (mode === "replace") {
        if (targetIds.length > 0) {
          await conn.query(
            `UPDATE labs
             SET CategoryId = NULL, Category = NULL, UpdatedBy = ?, UpdatedDate = NOW()
             WHERE CategoryId = ? AND LabId NOT IN (${targetIds.map(() => "?").join(",")})`,
            [updatedBy ?? null, idNum, ...targetIds]
          );
        } else {
          await conn.query(
            "UPDATE labs SET CategoryId = NULL, Category = NULL, UpdatedBy = ?, UpdatedDate = NOW() WHERE CategoryId = ?",
            [updatedBy ?? null, idNum]
          );
        }
      }

      if (targetIds.length > 0) {
        await conn.query(
          `UPDATE labs
           SET CategoryId = ?, Category = ?, UpdatedBy = ?, UpdatedDate = NOW()
           WHERE LabId IN (${targetIds.map(() => "?").join(",")})`,
          [idNum, categoryName, updatedBy ?? null, ...targetIds]
        );
      }

      await conn.commit();
      return await this.getById(idNum);
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  }

  async removeLabFromCategory(categoryId, labIdOrCode, updatedBy) {
    const idNum = Number(categoryId);
    const isNum = /^\d+$/.test(String(labIdOrCode));
    const sql = isNum
      ? "UPDATE labs SET CategoryId = NULL, Category = NULL, UpdatedBy = ?, UpdatedDate = NOW() WHERE CategoryId = ? AND (LabId = ? OR LabCode = ?)"
      : "UPDATE labs SET CategoryId = NULL, Category = NULL, UpdatedBy = ?, UpdatedDate = NOW() WHERE CategoryId = ? AND LabCode = ?";
    const params = isNum
      ? [updatedBy ?? null, idNum, Number(labIdOrCode), String(labIdOrCode)]
      : [updatedBy ?? null, idNum, String(labIdOrCode)];
    const [res] = await pool.query(sql, params);
    return res.affectedRows > 0;
  }
}

export const labCategoryRepository = new LabCategoryRepository();
