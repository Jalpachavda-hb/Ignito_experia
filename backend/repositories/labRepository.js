import pool from "../lib/mysql.js";

const OWNER_LAB_SELECT = `
  SELECT l.*,
         c.CategoryName AS JoinedCategoryName,
         c.Image AS CategoryImage,
         c.DisplayOrder AS CategoryDisplayOrder,
         c.IsActive AS CategoryIsActive
  FROM \`ignito_experia_owner\`.\`labs\` l
  LEFT JOIN \`ignito_experia_owner\`.\`lab_categories\` c ON l.CategoryId = c.CategoryId
`;

class LabRepository {
  async getAllAdmin(status) {
    try {
      let sql = `${OWNER_LAB_SELECT} WHERE 1=1`;
      const params = [];
      if (status === "active") {
        sql += " AND l.`IsDeleted` = 0 AND l.`Status` = 'active'";
      } else if (status === "inactive") {
        sql += " AND l.`IsDeleted` = 0 AND l.`Status` = 'inactive'";
      } else if (status === "deleted") {
        sql += " AND l.`IsDeleted` = 1";
      }
      sql += " ORDER BY l.`DisplayOrder` ASC, l.`CreatedDate` DESC";
      const [rows] = await pool.query(sql, params);
      return rows;
    } catch (err) {
      // Fallback if lab_categories table does not exist yet
      try {
        let sql = "SELECT * FROM `ignito_experia_owner`.`labs` WHERE 1=1";
        const params = [];
        if (status === "active") sql += " AND `IsDeleted` = 0 AND `Status` = 'active'";
        else if (status === "inactive") sql += " AND `IsDeleted` = 0 AND `Status` = 'inactive'";
        else if (status === "deleted") sql += " AND `IsDeleted` = 1";
        sql += " ORDER BY `DisplayOrder` ASC, `CreatedDate` DESC";
        const [rows] = await pool.query(sql, params);
        return rows;
      } catch (innerErr) {
        console.warn("[LabRepository] ignito_experia_owner query failed, falling back to local Labs table:", innerErr.message);
        try {
          const [rows] = await pool.query("CALL sp_Lab_GetAll(?)", [status || null]);
          return rows[0] || [];
        } catch (localErr) {
          console.error("[LabRepository] Local fallback failed:", localErr.message);
          return [];
        }
      }
    }
  }

  async getAllActive() {
    try {
      const sql = `${OWNER_LAB_SELECT} WHERE l.\`IsDeleted\` = 0 AND l.\`Status\` = 'active' ORDER BY l.\`DisplayOrder\` ASC, l.\`CreatedDate\` DESC`;
      const [rows] = await pool.query(sql);
      if (rows && rows.length > 0) return rows;
    } catch (err) {
      try {
        const sql = "SELECT * FROM `ignito_experia_owner`.`labs` WHERE `IsDeleted` = 0 AND `Status` = 'active' ORDER BY `DisplayOrder` ASC, `CreatedDate` DESC";
        const [rows] = await pool.query(sql);
        if (rows && rows.length > 0) return rows;
      } catch (_) {}
    }
    try {
      const [rows] = await pool.query("SELECT * FROM Labs WHERE IsDeleted = 0 AND Status = 'active'");
      return rows || [];
    } catch (localErr) {
      return [];
    }
  }

  async getById(labId) {
    const found = await this.findByCode(labId);
    return found?.row || null;
  }

  async findByCode(labId) {
    const variants = codeVariants(labId);
    if (!variants.length) return { row: null, ownerReachable: false };
    let ownerReachable = false;
    try {
      let row;
      try {
        row = await queryByVariants(OWNER_LAB_SELECT, variants, labId, "l.");
      } catch {
        // lab_categories may not exist yet on an older owner database: read the lab without it.
        row = await queryByVariants("SELECT * FROM `ignito_experia_owner`.`labs`", variants, labId);
      }
      ownerReachable = true;
      if (row) return { row, ownerReachable };
    } catch {
      ownerReachable = false;
    }
    try {
      const row = await queryByVariants("SELECT * FROM Labs", variants, labId);
      return { row, ownerReachable };
    } catch {
      return { row: null, ownerReachable };
    }
  }

  async getByCodes(ids) {
    const list = [...new Set((ids || []).flatMap((id) => codeVariants(id)))];
    if (!list.length) return [];
    const numeric = [...new Set((ids || []).map((id) => String(id)).filter((id) => /^\d+$/.test(id)))];
    const load = async (table) => {
      const placeholders = list.map(() => "?").join(", ");
      const params = [...list];
      let idSql = "";
      if (numeric.length) {
        idSql = ` OR LabId IN (${numeric.map(() => "?").join(", ")})`;
        params.push(...numeric);
      }
      const [rows] = await pool.query(
        `SELECT * FROM ${table} WHERE IsDeleted = 0 AND (LabCode IN (${placeholders})${idSql})`,
        params
      );
      return rows || [];
    };
    try {
      const rows = await load("`ignito_experia_owner`.`labs`");
      if (rows.length) return rows;
    } catch {
      // Owner schema is optional; local Labs is the fallback.
    }
    try {
      return await load("Labs");
    } catch {
      return [];
    }
  }
}

function codeVariants(labId) {
  const raw = String(labId ?? "").trim();
  if (!raw) return [];
  const lower = raw.toLowerCase();
  const clean = lower.replace(/-lab$/, "").replace(/^lab-/, "");
  return [...new Set([
    raw,
    lower,
    clean,
    `${clean}-lab`,
    `lab-${clean}`,
    lower.replace(/\s+/g, "-"),
    clean.replace(/-/g, " "),
  ].filter(Boolean))];
}

/** `select` is a full SELECT ... FROM; `col` is the labs alias prefix when it joins other tables. */
async function queryByVariants(select, variants, labId, col = "") {
  const numeric = /^\d+$/.test(String(labId)) ? String(labId) : null;
  const placeholders = variants.map(() => "?").join(", ");
  const run = async (includeTitle) => {
    const params = [...variants];
    let titleSql = "";
    if (includeTitle) {
      titleSql = ` OR ${col}Title IN (${placeholders})`;
      params.push(...variants);
    }
    if (numeric != null) params.push(numeric);
    const [rows] = await pool.query(
      `${select} WHERE ${col}IsDeleted = 0 AND (${col}LabCode IN (${placeholders})${titleSql}${numeric != null ? ` OR ${col}LabId = ?` : ""}) LIMIT 1`,
      params
    );
    return rows?.[0] || null;
  };
  try {
    return await run(true);
  } catch (err) {
    if (!/title/i.test(String(err?.message || ""))) throw err;
    return run(false);
  }
}

export const labRepository = new LabRepository();
