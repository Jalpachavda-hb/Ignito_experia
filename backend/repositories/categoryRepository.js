import pool from "../lib/mysql.js";

class CategoryRepository {
  async getActiveCategories() {
    try {
      const [rows] = await pool.query(
        `SELECT CategoryId, CategoryName, Description, Image, DisplayOrder, IsActive, CreatedAt, UpdatedAt
         FROM \`ignito_experia_owner\`.\`lab_categories\`
         WHERE IsActive = 1
         ORDER BY DisplayOrder ASC, CategoryName ASC, CategoryId ASC`
      );
      return rows || [];
    } catch (err) {
      if (err?.code === "ER_NO_SUCH_TABLE" || err?.code === "ER_BAD_DB_ERROR") {
        return [];
      }
      console.warn("[CategoryRepository] getActiveCategories failed:", err.message);
      return [];
    }
  }

  async getActiveCategoryById(categoryId) {
    const id = Number(categoryId);
    if (!Number.isInteger(id) || id <= 0) return null;
    try {
      const [rows] = await pool.query(
        `SELECT CategoryId, CategoryName, Description, Image, DisplayOrder, IsActive, CreatedAt, UpdatedAt
         FROM \`ignito_experia_owner\`.\`lab_categories\`
         WHERE CategoryId = ? AND IsActive = 1
         LIMIT 1`,
        [id]
      );
      return rows?.[0] || null;
    } catch (err) {
      if (err?.code === "ER_NO_SUCH_TABLE" || err?.code === "ER_BAD_DB_ERROR") {
        return null;
      }
      console.warn("[CategoryRepository] getActiveCategoryById failed:", err.message);
      return null;
    }
  }

  async getLabCategoryAssignments() {
    try {
      const [rows] = await pool.query(
        `SELECT l.LabId, l.LabCode, l.CategoryId,
                c.CategoryName, c.Image AS CategoryImage,
                c.DisplayOrder AS CategoryDisplayOrder, c.IsActive AS CategoryIsActive
         FROM \`ignito_experia_owner\`.\`labs\` l
         LEFT JOIN \`ignito_experia_owner\`.\`lab_categories\` c ON l.CategoryId = c.CategoryId
         WHERE COALESCE(l.IsDeleted, 0) = 0`
      );
      return rows || [];
    } catch (err) {
      if (
        err?.code === "ER_NO_SUCH_TABLE" ||
        err?.code === "ER_BAD_FIELD_ERROR" ||
        err?.code === "ER_BAD_DB_ERROR"
      ) {
        return null;
      }
      console.warn("[CategoryRepository] getLabCategoryAssignments failed:", err.message);
      return null;
    }
  }
}

export const categoryRepository = new CategoryRepository();
