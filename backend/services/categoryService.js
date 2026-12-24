import { categoryRepository } from "../repositories/categoryRepository.js";
import { labService } from "./labService.js";
import { enrichLabWithCatalog, filterAndSortLabs, getCatalog } from "./labCatalog.js";
import { awsLabsInfra } from "../config/awsLabs.js";
import { listAwsLabs } from "./awsLabs/awsLabService.js";

const awsConsoleCatalogLabs = () =>
  awsLabsInfra.enabled
    ? listAwsLabs().map((l) => ({
        id: l.id,
        labCode: l.id,
        title: l.title,
        category: "Cloud",
        categoryId: null,
        categoryName: null,
        description: `Work in a real AWS account using the ${l.title} console.`,
        durationMinutes: l.durationMinutes,
        complexity: "Beginner",
        kind: "aws-console",
        status: "active",
        runtimeType: "aws-console",
      }))
    : [];

const mapCategory = (row, labCount = 0) => ({
  categoryId: Number(row.CategoryId),
  categoryName: row.CategoryName,
  description: row.Description || "",
  image: row.Image || "",
  displayOrder: Number(row.DisplayOrder) || 0,
  isActive: Boolean(row.IsActive),
  labCount,
  createdAt: row.CreatedAt || null,
  updatedAt: row.UpdatedAt || null,
});

/**
 * Overlay fresh MySQL category assignments onto cached labs so Owner category changes
 * (create/rename/deactivate/delete/assign) appear immediately in Student Catalog.
 */
export async function attachLiveCategoriesToLabs(labs) {
  const assignments = await categoryRepository.getLabCategoryAssignments();
  if (!Array.isArray(assignments)) {
    return labs;
  }

  const byKey = new Map();
  for (const row of assignments) {
    if (row.LabId != null) byKey.set(String(row.LabId), row);
    if (row.LabCode) byKey.set(String(row.LabCode).toLowerCase(), row);
  }

  return labs.map((lab) => {
    const match =
      byKey.get(String(lab.dbId ?? "")) ||
      byKey.get(String(lab.labCode || lab.id || "").toLowerCase());
    if (!match) return lab;

    const isActive = match.CategoryId != null && match.CategoryName != null && Boolean(match.CategoryIsActive);
    return {
      ...lab,
      categoryId: isActive ? Number(match.CategoryId) : null,
      categoryName: isActive ? match.CategoryName : null,
      categoryImage: isActive ? (match.CategoryImage || null) : null,
      categoryDisplayOrder: isActive && match.CategoryDisplayOrder != null ? Number(match.CategoryDisplayOrder) : null,
      category: isActive ? match.CategoryName : lab.category,
    };
  });
}

export async function getVisibleCatalogLabs(query = {}) {
  const baseLabs = [...(await labService.getAllActive()), ...awsConsoleCatalogLabs()];
  const withLiveCategories = await attachLiveCategoriesToLabs(baseLabs);
  const enriched = withLiveCategories.map(enrichLabWithCatalog);
  return filterAndSortLabs(enriched, query);
}

class CategoryService {
  async getActiveCategoriesWithCounts(query = {}) {
    // Counts reflect actual eligible visible labs (not retired/inactive/deleted)
    const countFilterQuery = { level: query.level, kind: query.kind };
    const [activeCategoryRows, visibleLabs] = await Promise.all([
      categoryRepository.getActiveCategories(),
      getVisibleCatalogLabs(countFilterQuery),
    ]);

    const countsByCatId = new Map();
    let uncategorizedCount = 0;

    for (const lab of visibleLabs) {
      if (lab.categoryId != null) {
        const cid = Number(lab.categoryId);
        countsByCatId.set(cid, (countsByCatId.get(cid) || 0) + 1);
      } else {
        uncategorizedCount += 1;
      }
    }

    const categories = activeCategoryRows.map((row) =>
      mapCategory(row, countsByCatId.get(Number(row.CategoryId)) || 0)
    );

    return {
      categories,
      uncategorizedCount,
      totalLabs: visibleLabs.length,
    };
  }

  async getLabsByCategory(categoryIdParam, query = {}) {
    const raw = String(categoryIdParam || "").trim().toLowerCase();
    if (!raw || raw === "all") {
      const labs = await getVisibleCatalogLabs(query);
      return {
        category: { categoryId: "all", categoryName: "All Labs", isAll: true },
        labs,
        levels: getCatalog().levels,
      };
    }

    if (raw === "uncategorized") {
      const labs = await getVisibleCatalogLabs({ ...query, categoryId: "uncategorized" });
      return {
        category: { categoryId: null, categoryName: "Uncategorized", isUncategorized: true },
        labs,
        levels: getCatalog().levels,
      };
    }

    const id = Number(raw);
    if (!Number.isInteger(id) || id <= 0) {
      const err = new Error("Invalid categoryId");
      err.statusCode = 400;
      throw err;
    }

    const catRow = await categoryRepository.getActiveCategoryById(id);
    if (!catRow) {
      const err = new Error("Category not found or inactive");
      err.statusCode = 404;
      throw err;
    }

    const labs = await getVisibleCatalogLabs({ ...query, categoryId: id });
    return {
      category: mapCategory(catRow, labs.length),
      labs,
      levels: getCatalog().levels,
    };
  }

  async getCategoryCounts(query = {}) {
    const { categories, uncategorizedCount, totalLabs } = await this.getActiveCategoriesWithCounts(query);
    return {
      totalLabs,
      uncategorizedCount,
      counts: categories.map((c) => ({
        categoryId: c.categoryId,
        categoryName: c.categoryName,
        displayOrder: c.displayOrder,
        labCount: c.labCount,
      })),
    };
  }
}

export const categoryService = new CategoryService();
