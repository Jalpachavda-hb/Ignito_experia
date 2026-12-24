import pool from "../config/db.js";

class RuntimeTypesRepository {
  async getAll() {
    const [rows] = await pool.query(
      "SELECT `Value` as value, `Label` as label FROM `runtime_types` ORDER BY `Id`"
    );
    const hasBrowser = rows.some((r) => String(r.value).toLowerCase() === "browser");
    return hasBrowser
      ? rows
      : [{ value: "browser", label: "Browser / Virtual 3D Lab (No Container)" }, ...rows];
  }
}

export const runtimeTypesRepository = new RuntimeTypesRepository();
