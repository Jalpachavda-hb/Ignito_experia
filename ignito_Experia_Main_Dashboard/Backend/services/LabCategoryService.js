import { labCategoryRepository } from "../repositories/labCategoryRepository.js";

class ServiceError extends Error {
  constructor(statusCode, code, message) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

const mapAssignedLab = (row) => ({
  dbId: Number(row.LabId),
  id: row.LabCode,
  labCode: row.LabCode,
  title: row.Title,
  subtitle: row.Subtitle || "",
  logoUrl: row.Logo || "",
  runtimeType: row.RuntimeType || "ide",
  baseTokenPrice: row.BaseTokenPrice != null ? Number(row.BaseTokenPrice) : 100,
  status: row.Status || "active",
  displayOrder: Number(row.DisplayOrder) || 0,
  categoryId: row.CategoryId != null ? Number(row.CategoryId) : null,
  categoryName: row.CategoryName || null,
  categoryIsActive: row.CategoryIsActive != null ? Boolean(row.CategoryIsActive) : null,
});

const mapCategory = (row) => ({
  categoryId: Number(row.CategoryId),
  categoryName: row.CategoryName,
  description: row.Description || "",
  image: row.Image || "",
  displayOrder: Number(row.DisplayOrder) || 0,
  isActive: Boolean(row.IsActive),
  status: row.IsActive ? "active" : "inactive",
  labCount: Number(row.LabCount ?? row.assignedLabs?.length ?? 0),
  activeLabCount: Number(row.ActiveLabCount ?? row.LabCount ?? 0),
  createdAt: row.CreatedAt || null,
  updatedAt: row.UpdatedAt || null,
  ...(Array.isArray(row.assignedLabs) ? { labs: row.assignedLabs.map(mapAssignedLab) } : {}),
});

const parsePositiveId = (raw, label = "categoryId") => {
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) {
    throw new ServiceError(400, "INVALID_ID", `Valid numeric ${label} is required`);
  }
  return n;
};

const normalizeCategoryInput = (body = {}) => {
  const rawName = String(body.categoryName ?? body.name ?? "").trim();
  if (!rawName) {
    throw new ServiceError(400, "VALIDATION_ERROR", "Category name is required");
  }
  if (rawName.length > 150) {
    throw new ServiceError(400, "VALIDATION_ERROR", "Category name must be 150 characters or fewer");
  }

  const description = body.description != null ? String(body.description).trim() : "";
  const image = body.image != null ? String(body.image).trim() : "";
  if (image.length > 500) {
    throw new ServiceError(400, "VALIDATION_ERROR", "Category image URL must be 500 characters or fewer");
  }

  let displayOrder = 0;
  if (body.displayOrder !== undefined && body.displayOrder !== null && body.displayOrder !== "") {
    displayOrder = Number(body.displayOrder);
    if (!Number.isFinite(displayOrder) || !Number.isInteger(displayOrder)) {
      throw new ServiceError(400, "VALIDATION_ERROR", "Display order must be a valid integer");
    }
  }

  let isActive = true;
  if (body.isActive !== undefined) {
    isActive = body.isActive === true || body.isActive === 1 || body.isActive === "1" || body.isActive === "true";
  } else if (body.status !== undefined) {
    const s = String(body.status).toLowerCase().trim();
    if (!["active", "inactive"].includes(s)) {
      throw new ServiceError(400, "VALIDATION_ERROR", "Status must be 'active' or 'inactive'");
    }
    isActive = s === "active";
  }

  let labIds;
  if (body.labIds !== undefined) {
    if (!Array.isArray(body.labIds)) {
      throw new ServiceError(400, "VALIDATION_ERROR", "labIds must be an array");
    }
    labIds = [...new Set(body.labIds.map((id) => String(id).trim()).filter(Boolean))];
  }

  return {
    categoryName: rawName,
    description: description || null,
    image: image || null,
    displayOrder,
    isActive,
    labIds,
  };
};

class LabCategoryService {
  async listAdmin({ status, search } = {}) {
    const [rows, uncategorized] = await Promise.all([
      labCategoryRepository.getAll({ status, search }),
      labCategoryRepository.getUncategorizedCounts(),
    ]);
    return {
      categories: rows.map(mapCategory),
      uncategorizedCount: uncategorized.allUncategorizedCount,
      activeUncategorizedCount: uncategorized.activeUncategorizedCount,
    };
  }

  async listActivePublic() {
    const [rows, uncategorized] = await Promise.all([
      labCategoryRepository.getActivePublic(),
      labCategoryRepository.getUncategorizedCounts(),
    ]);
    return {
      categories: rows.map(mapCategory),
      uncategorizedCount: uncategorized.activeUncategorizedCount,
    };
  }

  async getById(categoryId) {
    const id = parsePositiveId(categoryId);
    const found = await labCategoryRepository.getById(id);
    if (!found) {
      throw new ServiceError(404, "CATEGORY_NOT_FOUND", "Lab category not found");
    }
    return mapCategory(found);
  }

  async getAvailableLabs() {
    const rows = await labCategoryRepository.getAvailableLabs();
    return rows.map(mapAssignedLab);
  }

  async validateLabIds(labIds) {
    if (!Array.isArray(labIds) || labIds.length === 0) return;
    const allLabs = await labCategoryRepository.getAvailableLabs();
    const validTokens = new Set();
    for (const l of allLabs) {
      validTokens.add(String(l.LabId));
      validTokens.add(String(l.LabCode).toLowerCase());
    }
    const invalid = labIds.filter(
      (id) => !validTokens.has(String(id)) && !validTokens.has(String(id).toLowerCase())
    );
    if (invalid.length > 0) {
      throw new ServiceError(400, "INVALID_LAB_IDS", `Unknown or deleted lab(s): ${invalid.join(", ")}`);
    }
  }

  async create(body, ownerId) {
    const parsed = normalizeCategoryInput(body);
    const existing = await labCategoryRepository.findByName(parsed.categoryName);
    if (existing) {
      throw new ServiceError(409, "DUPLICATE_CATEGORY", `Category "${parsed.categoryName}" already exists`);
    }
    if (parsed.labIds) {
      await this.validateLabIds(parsed.labIds);
    }
    const created = await labCategoryRepository.insert({ ...parsed, createdBy: ownerId });
    return mapCategory(created);
  }

  async update(categoryId, body, ownerId) {
    const id = parsePositiveId(categoryId);
    const current = await labCategoryRepository.getById(id);
    if (!current) {
      throw new ServiceError(404, "CATEGORY_NOT_FOUND", "Lab category not found");
    }
    const parsed = normalizeCategoryInput(body);
    const dup = await labCategoryRepository.findByName(parsed.categoryName, id);
    if (dup) {
      throw new ServiceError(409, "DUPLICATE_CATEGORY", `Category "${parsed.categoryName}" already exists`);
    }
    if (parsed.labIds) {
      await this.validateLabIds(parsed.labIds);
    }
    const updated = await labCategoryRepository.update(id, { ...parsed, updatedBy: ownerId });
    return mapCategory(updated);
  }

  async updateStatus(categoryId, body, ownerId) {
    const id = parsePositiveId(categoryId);
    const current = await labCategoryRepository.getById(id);
    if (!current) {
      throw new ServiceError(404, "CATEGORY_NOT_FOUND", "Lab category not found");
    }

    let nextActive;
    if (typeof body?.isActive === "boolean") {
      nextActive = body.isActive;
    } else if (body?.isActive === 1 || body?.isActive === 0 || body?.isActive === "1" || body?.isActive === "0") {
      nextActive = Number(body.isActive) === 1;
    } else if (body?.status) {
      const s = String(body.status).toLowerCase().trim();
      if (!["active", "inactive"].includes(s)) {
        throw new ServiceError(400, "VALIDATION_ERROR", "status must be 'active' or 'inactive'");
      }
      nextActive = s === "active";
    } else {
      throw new ServiceError(400, "VALIDATION_ERROR", "isActive (boolean) or status ('active'|'inactive') is required");
    }

    const updated = await labCategoryRepository.updateStatus(id, nextActive, ownerId);
    return mapCategory(updated);
  }

  async delete(categoryId) {
    const id = parsePositiveId(categoryId);
    const current = await labCategoryRepository.getById(id);
    if (!current) {
      throw new ServiceError(404, "CATEGORY_NOT_FOUND", "Lab category not found");
    }
    await labCategoryRepository.deleteById(id);
    return { categoryId: id, unassignedLabs: Number(current.LabCount || 0) };
  }

  async assignLabs(categoryId, body, ownerId, defaultMode = "replace") {
    const id = parsePositiveId(categoryId);
    const current = await labCategoryRepository.getById(id);
    if (!current) {
      throw new ServiceError(404, "CATEGORY_NOT_FOUND", "Lab category not found");
    }

    const labIds = body?.labIds;
    if (!Array.isArray(labIds)) {
      throw new ServiceError(400, "VALIDATION_ERROR", "labIds array is required");
    }
    const cleanIds = [...new Set(labIds.map((v) => String(v).trim()).filter(Boolean))];
    await this.validateLabIds(cleanIds);

    const mode = body?.mode === "add" ? "add" : (body?.mode === "replace" ? "replace" : defaultMode);
    const updated = await labCategoryRepository.syncCategoryLabs(id, current.CategoryName, cleanIds, ownerId, mode);
    return mapCategory(updated);
  }

  async removeLab(categoryId, labIdOrCode, ownerId) {
    const id = parsePositiveId(categoryId);
    const current = await labCategoryRepository.getById(id);
    if (!current) {
      throw new ServiceError(404, "CATEGORY_NOT_FOUND", "Lab category not found");
    }
    if (!labIdOrCode) {
      throw new ServiceError(400, "VALIDATION_ERROR", "labId is required");
    }
    const removed = await labCategoryRepository.removeLabFromCategory(id, labIdOrCode, ownerId);
    if (!removed) {
      throw new ServiceError(404, "LAB_NOT_IN_CATEGORY", "Lab is not assigned to this category");
    }
    const updated = await labCategoryRepository.getById(id);
    return mapCategory(updated);
  }
}

export const labCategoryService = new LabCategoryService();
