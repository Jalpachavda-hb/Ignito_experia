import test, { mock } from "node:test";
import assert from "node:assert/strict";

const mockCategories = [
  { CategoryId: 1, CategoryName: "Programming", Description: "Code labs", Image: "", DisplayOrder: 1, IsActive: 1 },
  { CategoryId: 2, CategoryName: "Data Science", Description: "DS labs", Image: "", DisplayOrder: 2, IsActive: 1 },
  { CategoryId: 3, CategoryName: "Hidden Draft", Description: "Inactive", Image: "", DisplayOrder: 3, IsActive: 0 },
];

const mockLabs = [
  { LabId: 1, LabCode: "python-lab", Title: "Python Programming Lab", Status: "active", IsDeleted: 0, Complexity: "Beginner", RuntimeType: "ide", BaseTokenPrice: 100, CategoryId: 1 },
  { LabId: 2, LabCode: "data-science-lab", Title: "Data Science Lab", Status: "active", IsDeleted: 0, Complexity: "Intermediate", RuntimeType: "jupyter", BaseTokenPrice: 150, CategoryId: 2 },
  { LabId: 3, LabCode: "linux-lab", Title: "Linux Lab", Status: "active", IsDeleted: 0, Complexity: "Beginner", RuntimeType: "terminal", BaseTokenPrice: 80, CategoryId: null },
  { LabId: 4, LabCode: "java-lab", Title: "Java Development Lab", Status: "active", IsDeleted: 0, Complexity: "Intermediate", RuntimeType: "ide", BaseTokenPrice: 100, CategoryId: 3 }, // inactive category -> treated as Uncategorized
];

mock.module("../../repositories/categoryRepository.js", {
  namedExports: {
    categoryRepository: {
      async getActiveCategories() {
        return mockCategories.filter((c) => c.IsActive === 1);
      },
      async getActiveCategoryById(id) {
        return mockCategories.find((c) => c.CategoryId === Number(id) && c.IsActive === 1) || null;
      },
      async getLabCategoryAssignments() {
        return mockLabs.map((l) => {
          const cat = mockCategories.find((c) => c.CategoryId === l.CategoryId);
          return {
            LabId: l.LabId,
            LabCode: l.LabCode,
            CategoryId: l.CategoryId,
            CategoryName: cat ? cat.CategoryName : null,
            CategoryImage: cat ? cat.Image : null,
            CategoryDisplayOrder: cat ? cat.DisplayOrder : null,
            CategoryIsActive: cat ? cat.IsActive : null,
          };
        });
      },
    },
  },
});

mock.module("../../services/labService.js", {
  namedExports: {
    labService: {
      async getAllActive() {
        return mockLabs.map((l) => ({
          id: l.LabCode,
          dbId: l.LabId,
          labCode: l.LabCode,
          title: l.Title,
          complexity: l.Complexity,
          runtimeType: l.RuntimeType,
          baseTokenPrice: l.BaseTokenPrice,
          status: l.Status,
        }));
      },
    },
  },
});

const { categoryService } = await import("../../services/categoryService.js");
const { categoriesListHandler, categoriesCountsHandler, categoryLabsHandler } = await import("../../handlers/categories.js");
const { labsListHandler } = await import("../../handlers/labs.js");

test("student categories API returns only active categories and accurate counts including uncategorized", async () => {
  const res = await categoriesListHandler({});
  assert.equal(res.statusCode, 200);
  const body = typeof res.body === "string" ? JSON.parse(res.body) : res.body;

  assert.equal(body.categories.length, 2);
  assert.deepEqual(
    body.categories.map((c) => ({ id: c.categoryId, name: c.categoryName, count: c.labCount })),
    [
      { id: 1, name: "Programming", count: 1 },
      { id: 2, name: "Data Science", count: 1 },
    ]
  );
  // linux-lab (CategoryId=null) + java-lab (inactive category 3) + built-in chemistry, physics & mathematics labs = 5 uncategorized visible labs
  assert.equal(body.uncategorizedCount, 5);
  assert.equal(body.totalLabs, 7);
});

test("student category counts endpoint matches active category & uncategorized counts", async () => {
  const res = await categoriesCountsHandler({});
  assert.equal(res.statusCode, 200);
  const body = typeof res.body === "string" ? JSON.parse(res.body) : res.body;
  assert.equal(body.totalLabs, 7);
  assert.equal(body.uncategorizedCount, 5);
  assert.equal(body.counts.length, 2);
});

test("student category labs endpoint filters by active category, uncategorized, and rejects inactive category", async () => {
  const dsRes = await categoryLabsHandler({ pathParameters: { categoryId: "2" }, queryStringParameters: {} });
  assert.equal(dsRes.statusCode, 200);
  const dsBody = typeof dsRes.body === "string" ? JSON.parse(dsRes.body) : dsRes.body;
  assert.equal(dsBody.category.categoryName, "Data Science");
  assert.deepEqual(dsBody.labs.map((l) => l.id), ["data-science-lab"]);

  const uncatRes = await categoryLabsHandler({ pathParameters: { categoryId: "uncategorized" }, queryStringParameters: {} });
  assert.equal(uncatRes.statusCode, 200);
  const uncatBody = typeof uncatRes.body === "string" ? JSON.parse(uncatRes.body) : uncatRes.body;
  assert.equal(uncatBody.labs.length, 5);
  assert.deepEqual(uncatBody.labs.map((l) => l.id).sort(), ["chemistry-virtual-lab", "java-lab", "linux-lab", "mathematics-virtual-lab", "physics-virtual-lab"]);

  const inactiveRes = await categoryLabsHandler({ pathParameters: { categoryId: "3" }, queryStringParameters: {} });
  assert.equal(inactiveRes.statusCode, 404);
});

test("GET /labs returns labs with live categoryId/categoryName and supports ?categoryId filter", async () => {
  const allRes = await labsListHandler({ queryStringParameters: {} });
  assert.equal(allRes.statusCode, 200);
  const allBody = typeof allRes.body === "string" ? JSON.parse(allRes.body) : allRes.body;
  assert.equal(allBody.labs.length, 7);
  const java = allBody.labs.find((l) => l.id === "java-lab");
  assert.equal(java.categoryId, null);
  assert.equal(java.categoryName, null);

  const filteredRes = await labsListHandler({ queryStringParameters: { categoryId: "1" } });
  const filteredBody = typeof filteredRes.body === "string" ? JSON.parse(filteredRes.body) : filteredRes.body;
  assert.deepEqual(filteredBody.labs.map((l) => l.id), ["python-lab"]);
});
