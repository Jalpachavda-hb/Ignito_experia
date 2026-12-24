import { labRepository } from "../repositories/labRepository.js";

const mapDbLabToApi = (dbLab) => {
  const hasCategory = dbLab.CategoryId != null && dbLab.JoinedCategoryName != null;
  const categoryIsActive = hasCategory ? Boolean(dbLab.CategoryIsActive) : null;
  return {
    id: dbLab.LabCode,
    dbId: dbLab.LabId,
    labCode: dbLab.LabCode,
    title: dbLab.Title,
    subtitle: dbLab.Subtitle,
    logo: dbLab.Logo,
    logoUrl: dbLab.Logo,
    baseTokenPrice: dbLab.BaseTokenPrice != null ? Number(dbLab.BaseTokenPrice) : 100,
    pricePer60Tokens: dbLab.BaseTokenPrice != null ? Number(dbLab.BaseTokenPrice) : 100,
    // FREE: students start the lab without tokens. Anything else (incl. a missing column) is PAID.
    accessType: String(dbLab.AccessType || "").toUpperCase() === "FREE" ? "FREE" : "PAID",
    isFree: String(dbLab.AccessType || "").toUpperCase() === "FREE",
    complexity: dbLab.Complexity,
    category: (hasCategory ? dbLab.JoinedCategoryName : dbLab.Category) || null,
    categoryId: hasCategory ? Number(dbLab.CategoryId) : (dbLab.CategoryId != null ? Number(dbLab.CategoryId) : null),
    categoryName: hasCategory ? dbLab.JoinedCategoryName : null,
    categoryImage: dbLab.CategoryImage || null,
    categoryDisplayOrder: dbLab.CategoryDisplayOrder != null ? Number(dbLab.CategoryDisplayOrder) : null,
    categoryIsActive,
    description: dbLab.Description,
    status: dbLab.Status,
    taskDefinition: dbLab.TaskDefinition,
    runtimeType: dbLab.RuntimeType,
    runtimePort: dbLab.RuntimePort,
    runtimePath: dbLab.RuntimePath,
    runtime: {
      type: dbLab.RuntimeType,
      port: dbLab.RuntimePort,
      path: dbLab.RuntimePath,
      containerApi: {
        enabled: Boolean(dbLab.ContainerApiEnabled),
        port: dbLab.ContainerApiPort,
      },
    },
    containerApiEnabled: Boolean(dbLab.ContainerApiEnabled),
    containerApiPort: dbLab.ContainerApiPort,
    displayOrder: dbLab.DisplayOrder,
    isDeleted: Boolean(dbLab.IsDeleted),
    createdAt: dbLab.CreatedDate,
    updatedAt: dbLab.UpdatedDate,
  };
};

class LabService {
  async getAllAdmin(status) {
    const dbLabs = await labRepository.getAllAdmin(status);
    return dbLabs.map(mapDbLabToApi);
  }

  async getAllActive() {
    const dbLabs = await labRepository.getAllActive();
    return dbLabs.map(mapDbLabToApi);
  }

  async getById(labCodeOrId) {
    const found = await labRepository.getById(labCodeOrId);
    return found ? mapDbLabToApi(found) : null;
  }

  async findCategoryById(categoryId) {
    return await labRepository.findCategoryById(categoryId);
  }

  async insertLab(labData) {
    return await labRepository.insert(labData);
  }

  async updateLab(labId, labData) {
    return await labRepository.update(labId, labData);
  }

  async deleteLab(labId, userId) {
    return await labRepository.softDelete(labId, userId);
  }

  async updateLabStatus(labId, status, userId) {
    return await labRepository.updateStatus(labId, status, userId);
  }
}

export const labService = new LabService();
