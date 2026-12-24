import pool from "../config/db.js";

// Tables: database/006_lab_details.sql (also ensured at startup by config/db.js).
//   labs.Description     short description (existing column, shown on lab cards)
//   lab_details          detailed Markdown content, one row per lab
//   lab_detail_files     supporting-file metadata; the bytes live in S3 / private storage

const LAB_COLUMNS = "LabId, LabCode, Title, Subtitle, Description, Status, IsDeleted, BaseTokenPrice, Category, Complexity, Logo";

class LabDetailsRepository {
  /** Lab by LabCode or numeric LabId (same lookup rule as labRepository.getById). */
  async findLab(labIdOrCode) {
    const raw = String(labIdOrCode ?? "").trim();
    if (!raw) return null;
    const isNum = /^\d+$/.test(raw);
    const [rows] = await pool.query(
      isNum
        ? `SELECT ${LAB_COLUMNS} FROM labs WHERE (LabCode = ? OR LabId = ?) AND COALESCE(IsDeleted, 0) = 0 LIMIT 1`
        : `SELECT ${LAB_COLUMNS} FROM labs WHERE LabCode = ? AND COALESCE(IsDeleted, 0) = 0 LIMIT 1`,
      isNum ? [raw, Number(raw)] : [raw],
    );
    return rows[0] || null;
  }

  async getDetails(labDbId) {
    const [rows] = await pool.query(
      "SELECT LabId, DetailsContent, ContentFormat, UpdatedBy, CreatedDate, UpdatedDate FROM lab_details WHERE LabId = ? LIMIT 1",
      [labDbId],
    );
    return rows[0] || null;
  }

  /** Saves short description and detailed content together (one transaction). Price is untouched. */
  async saveDetails(labDbId, { shortDescription, detailsContent, updatedBy }) {
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      await conn.query(
        "UPDATE labs SET Description = ?, UpdatedBy = ?, UpdatedDate = NOW() WHERE LabId = ?",
        [shortDescription || null, updatedBy ?? null, labDbId],
      );
      await conn.query(
        `INSERT INTO lab_details (LabId, DetailsContent, ContentFormat, UpdatedBy, UpdatedDate)
         VALUES (?, ?, 'markdown', ?, NOW())
         ON DUPLICATE KEY UPDATE DetailsContent = VALUES(DetailsContent), ContentFormat = 'markdown',
           UpdatedBy = VALUES(UpdatedBy), UpdatedDate = NOW()`,
        [labDbId, detailsContent || null, updatedBy ?? null],
      );
      await conn.commit();
    } catch (err) {
      await conn.rollback().catch(() => {});
      throw err;
    } finally {
      conn.release();
    }
  }

  async listFiles(labDbId) {
    const [rows] = await pool.query(
      `SELECT FileId, LabId, OriginalName, MimeType, SizeBytes, StorageDriver, StorageKey, UploadedBy, CreatedDate, UpdatedDate
       FROM lab_detail_files WHERE LabId = ? ORDER BY CreatedDate ASC, FileId ASC`,
      [labDbId],
    );
    return rows;
  }

  async countFiles(labDbId) {
    const [rows] = await pool.query("SELECT COUNT(*) AS n FROM lab_detail_files WHERE LabId = ?", [labDbId]);
    return Number(rows[0]?.n || 0);
  }

  async getFile(labDbId, fileId) {
    const [rows] = await pool.query(
      `SELECT FileId, LabId, OriginalName, MimeType, SizeBytes, StorageDriver, StorageKey, UploadedBy, CreatedDate, UpdatedDate
       FROM lab_detail_files WHERE LabId = ? AND FileId = ? LIMIT 1`,
      [labDbId, String(fileId)],
    );
    return rows[0] || null;
  }

  async insertFile(row) {
    await pool.query(
      `INSERT INTO lab_detail_files (FileId, LabId, OriginalName, MimeType, SizeBytes, StorageDriver, StorageKey, Sha256, UploadedBy)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [row.fileId, row.labDbId, row.name, row.mimeType, row.size, row.driver, row.storageKey, row.sha256 || null, row.uploadedBy ?? null],
    );
  }

  async replaceFile(labDbId, fileId, row) {
    const [res] = await pool.query(
      `UPDATE lab_detail_files
       SET OriginalName = ?, MimeType = ?, SizeBytes = ?, StorageDriver = ?, StorageKey = ?, Sha256 = ?, UploadedBy = ?, UpdatedDate = NOW()
       WHERE LabId = ? AND FileId = ?`,
      [row.name, row.mimeType, row.size, row.driver, row.storageKey, row.sha256 || null, row.uploadedBy ?? null, labDbId, String(fileId)],
    );
    return res.affectedRows > 0;
  }

  async deleteFile(labDbId, fileId) {
    const [res] = await pool.query("DELETE FROM lab_detail_files WHERE LabId = ? AND FileId = ?", [labDbId, String(fileId)]);
    return res.affectedRows > 0;
  }

  async deleteAllForLab(labDbId) {
    await pool.query("DELETE FROM lab_detail_files WHERE LabId = ?", [labDbId]);
    await pool.query("DELETE FROM lab_details WHERE LabId = ?", [labDbId]);
  }
}

export const labDetailsRepository = new LabDetailsRepository();
