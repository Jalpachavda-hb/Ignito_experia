import { labRepository } from "../repositories/labRepository.js";
import { legacyIdsFor } from "../lib/labAliases.js";
import { isFreeAccessType, normalizeLabAccessType } from "../lib/labAccessType.js";

const OWNER_API_URL = (process.env.OWNER_API_URL || "http://localhost:4000").replace(/\/+$/, "");
const FETCH_TIMEOUT_MS = parseInt(process.env.OWNER_API_TIMEOUT_MS || "5000", 10);

let lastOwnerFailureTime = 0;
const OWNER_COOLDOWN_MS = 20000;

async function fetchFromOwner(endpoint) {
  if (Date.now() - lastOwnerFailureTime < OWNER_COOLDOWN_MS) {
    return null;
  }
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), Math.min(FETCH_TIMEOUT_MS, 1500));
  try {
    const url = `${OWNER_API_URL}${endpoint}`;
    const response = await fetch(url, {
      method: "GET",
      headers: { "Accept": "application/json" },
      signal: controller.signal,
    });
    clearTimeout(timeoutId);

    if (!response.ok) {
      console.warn(`[LabService] Owner API request returned ${response.status} for ${url}`);
      return null;
    }
    const data = await response.json();
    return data;
  } catch (err) {
    clearTimeout(timeoutId);
    lastOwnerFailureTime = Date.now();
    console.warn(`[LabService] Owner API unavailable for ${endpoint} (${err.message}). Using database fallback.`);
    return null;
  }
}

const normalizeLabObject = (lab) => {
  if (!lab) return null;
  const labCode = lab.labCode || lab.lab_code || lab.LabCode || lab.id || lab.labId || lab.LabId || (lab.dbId ? String(lab.dbId) : "") || (lab._id ? String(lab._id) : "");

  // Active category check: students only see active categories
  const rawCategoryId = lab.categoryId ?? lab.CategoryId ?? null;
  const rawCategoryIsActive = lab.categoryIsActive ?? lab.CategoryIsActive;
  const hasJoinedName = Boolean(lab.categoryName || lab.JoinedCategoryName);
  const isCategoryActive = rawCategoryId != null && hasJoinedName && (rawCategoryIsActive === undefined || rawCategoryIsActive === null ? true : Boolean(rawCategoryIsActive));

  const categoryId = isCategoryActive ? Number(rawCategoryId) : null;
  const categoryName = isCategoryActive ? (lab.categoryName || lab.JoinedCategoryName || null) : null;
  const categoryImage = isCategoryActive ? (lab.categoryImage || lab.CategoryImage || null) : null;
  const categoryDisplayOrder = isCategoryActive && (lab.categoryDisplayOrder ?? lab.CategoryDisplayOrder) != null
    ? Number(lab.categoryDisplayOrder ?? lab.CategoryDisplayOrder)
    : null;

  return {
    id: labCode,
    dbId: lab.dbId || lab.LabId || lab._id || lab.id,
    labCode: labCode,
    title: lab.title || lab.Title || lab.name || lab.Name || "Untitled Lab",
    subtitle: lab.subtitle || lab.Subtitle || "",
    semester: lab.semester || lab.Semester || "",
    logo: lab.logo || lab.logoUrl || lab.Logo || "",
    logoUrl: lab.logoUrl || lab.logo || lab.Logo || "",
    durationMinutes: lab.durationMinutes ?? lab.DurationMinutes ?? 60,
    credits: lab.credits ?? lab.Credits ?? (lab.baseTokenPrice != null ? Number(lab.baseTokenPrice) : (lab.BaseTokenPrice != null ? Number(lab.BaseTokenPrice) : 0)),
    baseTokenPrice: lab.baseTokenPrice != null ? Number(lab.baseTokenPrice) : (lab.BaseTokenPrice != null ? Number(lab.BaseTokenPrice) : (lab.credits != null ? Number(lab.credits) : (lab.tokenCost != null ? Number(lab.tokenCost) : 100))),
    pricePer60Tokens: lab.baseTokenPrice != null ? Number(lab.baseTokenPrice) : (lab.BaseTokenPrice != null ? Number(lab.BaseTokenPrice) : (lab.credits != null ? Number(lab.credits) : (lab.tokenCost != null ? Number(lab.tokenCost) : 100))),
    // Display only (the start handler re-reads AccessType from the database). Named labAccessType
    // because the student UI already uses accessType for university/personal.
    labAccessType: normalizeLabAccessType(lab.AccessType ?? lab.accessType ?? lab.labAccessType),
    isFree: isFreeAccessType(lab.AccessType ?? lab.accessType ?? lab.labAccessType),
    complexity: lab.complexity || lab.Complexity || "Intermediate",
    category: categoryName || lab.category || lab.Category || "Development",
    categoryId,
    categoryName,
    categoryImage,
    categoryDisplayOrder,
    description: lab.description || lab.Description || "",
    status: lab.status || lab.Status || "active",
    taskDefinition: lab.taskDefinition || lab.TaskDefinition || "",
    runtimeType: lab.runtimeType || lab.RuntimeType || lab.runtime?.type || "ide",
    runtimePort: lab.runtimePort ?? lab.RuntimePort ?? lab.runtime?.port ?? null,
    runtimePath: lab.runtimePath || lab.RuntimePath || lab.runtime?.path || "",
    runtime: lab.runtime || {
      type: lab.runtimeType || lab.RuntimeType || "ide",
      port: lab.runtimePort ?? lab.RuntimePort ?? null,
      path: lab.runtimePath || lab.RuntimePath || "",
      containerApi: {
        enabled: Boolean(lab.containerApiEnabled ?? lab.ContainerApiEnabled),
        port: lab.containerApiPort ?? lab.ContainerApiPort ?? null,
      },
    },
    containerApiEnabled: Boolean(lab.containerApiEnabled ?? lab.ContainerApiEnabled),
    containerApiPort: lab.containerApiPort ?? lab.ContainerApiPort ?? null,
    // Port a student's web application listens on inside the task (ASP.NET Core MVC preview).
    appPort: lab.appPort ?? lab.AppPort ?? lab.runtime?.appPort ?? null,
    displayOrder: lab.displayOrder ?? lab.DisplayOrder ?? 0,
    createdAt: lab.createdAt || lab.CreatedDate || new Date().toISOString(),
    updatedAt: lab.updatedAt || lab.UpdatedDate || new Date().toISOString(),
  };
};

// The active catalog is the same for every student, so a short shared cache is safe.
// It saves an owner-API round trip (up to 1.5 s) plus a mappings query on every /labs call.
const ACTIVE_CACHE_TTL_MS = Number(process.env.LAB_CATALOG_CACHE_TTL_MS || 30000);
const activeCache = new Map(); // tenantKey -> { at, labs, pending }

export function resetLabServiceCache() {
  activeCache.clear();
}

class LabService {
  async getAllAdmin(status, tenantId = null) {
    const endpoint = status ? `/api/labs?status=${encodeURIComponent(status)}` : "/api/labs";
    const data = await fetchFromOwner(endpoint);
    let labs = [];
    if (data && Array.isArray(data.labs)) {
      labs = data.labs.map(normalizeLabObject);
    } else {
      console.warn("[LabService] Falling back to repository for getAllAdmin");
      const dbLabs = await labRepository.getAllAdmin(status);
      labs = (dbLabs || []).map(normalizeLabObject);
    }

    try {
      const pool = (await import("../lib/mysql.js")).default;
      const [mappings] = tenantId
        ? await pool.query(
            "SELECT program_id, semester_id, course_code, lab_id FROM course_lab_mappings WHERE tenant_id = ?",
            [tenantId]
          )
        : await pool.query(
            "SELECT program_id, semester_id, course_code, lab_id FROM course_lab_mappings"
          );
      const mapDict = new Map();
      (mappings || []).forEach(m => mapDict.set(String(m.lab_id), m));

      labs.forEach(lab => {
        const m = mapDict.get(String(lab.id)) || mapDict.get(String(lab.labCode)) ||
          legacyIdsFor(lab.id).map((alias) => mapDict.get(alias)).find(Boolean);
        if (m) {
          lab.program = m.program_id === '1' ? 'MBAIBOL' : (m.program_id === '2' ? 'MCAOL' : m.program_id);
          lab.semester = `Semester ${m.semester_id}`;
          lab.course = m.course_code;
        } else {
          lab.program = null;
          lab.semester = null;
          lab.course = null;
        }
      });
    } catch (e) {
      console.warn("[LabService] Error attaching course_lab_mappings:", e.message);
    }

    return labs;
  }

  async getAllActive(tenantId = null) {
    const cacheKey = String(tenantId || "*");
    const hit = activeCache.get(cacheKey);
    if (hit?.labs && Date.now() - hit.at < ACTIVE_CACHE_TTL_MS) return structuredClone(hit.labs);
    if (hit?.pending) return structuredClone(await hit.pending);
    const pending = this._loadAllActive(tenantId);
    activeCache.set(cacheKey, { ...(hit || {}), pending });
    try {
      const labs = await pending;
      activeCache.set(cacheKey, { at: Date.now(), labs });
      return structuredClone(labs);
    } catch (err) {
      activeCache.delete(cacheKey);
      throw err;
    }
  }

  async _loadAllActive(tenantId = null) {
    const data = await fetchFromOwner("/api/labs");
    let labs = [];
    if (data && Array.isArray(data.labs)) {
      labs = data.labs.map(normalizeLabObject);
    } else {
      console.warn("[LabService] Falling back to repository for getAllActive");
      const dbLabs = await labRepository.getAllActive();
      labs = (dbLabs || []).map(normalizeLabObject);
    }

    try {
      const pool = (await import("../lib/mysql.js")).default;
      const [mappings] = tenantId
        ? await pool.query(
            "SELECT program_id, semester_id, course_code, lab_id FROM course_lab_mappings WHERE tenant_id = ?",
            [tenantId]
          )
        : await pool.query(
            "SELECT program_id, semester_id, course_code, lab_id FROM course_lab_mappings"
          );
      const mapDict = new Map();
      (mappings || []).forEach(m => mapDict.set(String(m.lab_id), m));

      labs.forEach(lab => {
        const m = mapDict.get(String(lab.id)) || mapDict.get(String(lab.labCode)) ||
          legacyIdsFor(lab.id).map((alias) => mapDict.get(alias)).find(Boolean);
        if (m) {
          lab.program = m.program_id === '1' ? 'MBAIBOL' : (m.program_id === '2' ? 'MCAOL' : m.program_id);
          lab.semester = `Semester ${m.semester_id}`;
          lab.course = m.course_code;
        } else {
          lab.program = null;
          lab.semester = null;
          lab.course = null;
        }
      });
    } catch (e) {
      console.warn("[LabService] Error attaching course_lab_mappings:", e.message);
    }

    return labs;
  }

  async getById(labCodeOrId) {
    if (!labCodeOrId) return null;
    const target = String(labCodeOrId).toLowerCase().trim();
    const cleanTarget = target.replace(/-lab$/, '').replace(/^lab-/, '');

    const dbLab = await labRepository.getById(labCodeOrId);
    if (dbLab) return normalizeLabObject(dbLab);

    const data = await fetchFromOwner(`/api/labs/${encodeURIComponent(labCodeOrId)}`);
    if (data && data.lab) {
      return normalizeLabObject(data.lab);
    }

    const all = await this.getAllActive();
    return all.find((l) => {
      const id = String(l.id || '').toLowerCase();
      const code = String(l.labCode || '').toLowerCase();
      const title = String(l.title || '').toLowerCase();
      const dbId = String(l.dbId || '').toLowerCase();

      return (
        id === target ||
        code === target ||
        title === target ||
        dbId === target ||
        id.replace(/-lab$/, '').replace(/^lab-/, '') === cleanTarget ||
        code.replace(/-lab$/, '').replace(/^lab-/, '') === cleanTarget ||
        title.replace(/\s+/g, '-').replace(/-lab$/, '') === cleanTarget
      );
    }) || null;
  }
}

export const labService = new LabService();
