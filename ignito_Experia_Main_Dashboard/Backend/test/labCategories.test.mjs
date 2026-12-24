import test, { mock, after } from "node:test";
import assert from "node:assert/strict";

const categories = new Map();
let nextCatId = 1;
const labs = new Map([
  [1, { LabId: 1, LabCode: "python-lab", Title: "Python Programming Lab", Subtitle: "", Logo: "", RuntimeType: "ide", BaseTokenPrice: 100, Status: "active", IsDeleted: 0, DisplayOrder: 1, CategoryId: null, Category: "Programming" }],
  [2, { LabId: 2, LabCode: "mysql-lab", Title: "MySQL Lab", Subtitle: "", Logo: "", RuntimeType: "ide", BaseTokenPrice: 120, Status: "active", IsDeleted: 0, DisplayOrder: 2, CategoryId: null, Category: "Databases" }],
  [3, { LabId: 3, LabCode: "inactive-lab", Title: "Inactive Lab", Subtitle: "", Logo: "", RuntimeType: "ide", BaseTokenPrice: 100, Status: "inactive", IsDeleted: 0, DisplayOrder: 3, CategoryId: null, Category: null }],
]);

const countLabsForCategory = (catId) => {
  let all = 0;
  let active = 0;
  for (const l of labs.values()) {
    if (!l.IsDeleted && l.CategoryId === catId) {
      all += 1;
      if (l.Status === "active") active += 1;
    }
  }
  return { all, active };
};

mock.module("../repositories/labCategoryRepository.js", {
  namedExports: {
    labCategoryRepository: {
      async getAll({ status, search } = {}) {
        const list = [];
        for (const c of categories.values()) {
          if (status === "active" && !c.IsActive) continue;
          if (status === "inactive" && c.IsActive) continue;
          if (search && !c.CategoryName.toLowerCase().includes(search.toLowerCase())) continue;
          const { all, active } = countLabsForCategory(c.CategoryId);
          list.push({ ...c, LabCount: all, ActiveLabCount: active });
        }
        return list.sort((a, b) => a.DisplayOrder - b.DisplayOrder || a.CategoryName.localeCompare(b.CategoryName));
      },
      async getActivePublic() {
        const list = [];
        for (const c of categories.values()) {
          if (!c.IsActive) continue;
          const { active } = countLabsForCategory(c.CategoryId);
          list.push({ ...c, LabCount: active });
        }
        return list.sort((a, b) => a.DisplayOrder - b.DisplayOrder);
      },
      async getUncategorizedCounts() {
        let allUncategorizedCount = 0;
        let activeUncategorizedCount = 0;
        for (const l of labs.values()) {
          if (l.IsDeleted) continue;
          const cat = l.CategoryId != null ? categories.get(l.CategoryId) : null;
          if (!cat) allUncategorizedCount += 1;
          if (l.Status === "active" && (!cat || !cat.IsActive)) activeUncategorizedCount += 1;
        }
        return { allUncategorizedCount, activeUncategorizedCount };
      },
      async getById(categoryId) {
        const c = categories.get(Number(categoryId));
        if (!c) return null;
        const assignedLabs = [];
        for (const l of labs.values()) {
          if (!l.IsDeleted && l.CategoryId === c.CategoryId) assignedLabs.push({ ...l });
        }
        const { all, active } = countLabsForCategory(c.CategoryId);
        return { ...c, LabCount: all, ActiveLabCount: active, assignedLabs };
      },
      async findByName(name, excludeId = null) {
        const target = String(name).trim().toLowerCase();
        for (const c of categories.values()) {
          if (excludeId != null && c.CategoryId === Number(excludeId)) continue;
          if (c.CategoryName.trim().toLowerCase() === target) return c;
        }
        return null;
      },
      async getAvailableLabs() {
        const out = [];
        for (const l of labs.values()) {
          if (l.IsDeleted) continue;
          const cat = l.CategoryId != null ? categories.get(l.CategoryId) : null;
          out.push({
            ...l,
            CategoryName: cat ? cat.CategoryName : null,
            CategoryIsActive: cat ? cat.IsActive : null,
          });
        }
        return out;
      },
      async insert({ categoryName, description, image, displayOrder, isActive, labIds }) {
        const id = nextCatId++;
        categories.set(id, {
          CategoryId: id,
          CategoryName: categoryName,
          Description: description,
          Image: image,
          DisplayOrder: displayOrder || 0,
          IsActive: isActive ? 1 : 0,
          CreatedAt: new Date().toISOString(),
          UpdatedAt: null,
        });
        if (Array.isArray(labIds)) {
          for (const ref of labIds) {
            for (const l of labs.values()) {
              if (String(l.LabId) === String(ref) || l.LabCode === String(ref)) {
                l.CategoryId = id;
                l.Category = categoryName;
              }
            }
          }
        }
        return await this.getById(id);
      },
      async update(categoryId, { categoryName, description, image, displayOrder, isActive, labIds }) {
        const id = Number(categoryId);
        const c = categories.get(id);
        c.CategoryName = categoryName;
        c.Description = description;
        c.Image = image;
        c.DisplayOrder = displayOrder || 0;
        c.IsActive = isActive ? 1 : 0;
        c.UpdatedAt = new Date().toISOString();
        if (Array.isArray(labIds)) {
          const wanted = new Set(labIds.map(String));
          for (const l of labs.values()) {
            const match = wanted.has(String(l.LabId)) || wanted.has(l.LabCode);
            if (match) {
              l.CategoryId = id;
              l.Category = categoryName;
            } else if (l.CategoryId === id) {
              l.CategoryId = null;
              l.Category = null;
            }
          }
        }
        return await this.getById(id);
      },
      async updateStatus(categoryId, isActive) {
        const id = Number(categoryId);
        const c = categories.get(id);
        c.IsActive = isActive ? 1 : 0;
        c.UpdatedAt = new Date().toISOString();
        return await this.getById(id);
      },
      async deleteById(categoryId) {
        const id = Number(categoryId);
        for (const l of labs.values()) {
          if (l.CategoryId === id) {
            l.CategoryId = null;
            l.Category = null;
          }
        }
        return categories.delete(id);
      },
      async syncCategoryLabs(categoryId, categoryName, labIds, _updatedBy, mode = "replace") {
        const id = Number(categoryId);
        const wanted = new Set(labIds.map(String));
        for (const l of labs.values()) {
          const match = wanted.has(String(l.LabId)) || wanted.has(l.LabCode);
          if (match) {
            l.CategoryId = id;
            l.Category = categoryName;
          } else if (mode === "replace" && l.CategoryId === id) {
            l.CategoryId = null;
            l.Category = null;
          }
        }
        return await this.getById(id);
      },
      async removeLabFromCategory(categoryId, labRef) {
        const id = Number(categoryId);
        for (const l of labs.values()) {
          if (l.CategoryId === id && (String(l.LabId) === String(labRef) || l.LabCode === String(labRef))) {
            l.CategoryId = null;
            l.Category = null;
            return true;
          }
        }
        return false;
      },
    },
  },
});

const express = (await import("express")).default;
const jwt = (await import("jsonwebtoken")).default;
const { ENV } = await import("../config/env.js");
const { setupRoutes } = await import("../router.js");

const app = express();
app.use(express.json());
setupRoutes(app, "/api");
const server = app.listen(0);
after(() => server.close());
const base = `http://127.0.0.1:${server.address().port}/api`;

const ownerToken = jwt.sign({ ownerId: 1, role: "owner" }, ENV.jwtSecret);
const tenantToken = jwt.sign({ userId: 5, role: "TENANT_ADMIN", tenantId: "uni-1" }, ENV.jwtSecret);
const studentToken = jwt.sign({ userId: 9, role: "STUDENT" }, ENV.jwtSecret);
const auth = (t) => ({ Authorization: `Bearer ${t}`, "Content-Type": "application/json" });

test("only platform owners can access /admin/categories endpoints", async () => {
  const unauth = await fetch(`${base}/admin/categories`);
  assert.equal(unauth.status, 401);

  const tenantRes = await fetch(`${base}/admin/categories`, { headers: auth(tenantToken) });
  assert.equal(tenantRes.status, 403);

  const studentRes = await fetch(`${base}/admin/categories`, {
    method: "POST",
    headers: auth(studentToken),
    body: JSON.stringify({ categoryName: "Unauthorized" }),
  });
  assert.equal(studentRes.status, 403);
});

test("owner full category lifecycle: create, duplicate rejection, assign/move labs, deactivate, delete", async () => {
  // 1. Validation rejects empty name & unknown labIds
  const emptyName = await fetch(`${base}/admin/categories`, {
    method: "POST",
    headers: auth(ownerToken),
    body: JSON.stringify({ categoryName: "  " }),
  });
  assert.equal(emptyName.status, 400);

  const badLab = await fetch(`${base}/admin/categories`, {
    method: "POST",
    headers: auth(ownerToken),
    body: JSON.stringify({ categoryName: "Programming", labIds: [999] }),
  });
  assert.equal(badLab.status, 400);

  // 2. Create category with python-lab assigned
  const createProg = await fetch(`${base}/admin/categories`, {
    method: "POST",
    headers: auth(ownerToken),
    body: JSON.stringify({
      categoryName: "Programming",
      description: "Core programming labs",
      displayOrder: 1,
      isActive: true,
      labIds: [1],
    }),
  });
  assert.equal(createProg.status, 201);
  const progCat = (await createProg.json()).category;
  assert.equal(progCat.categoryName, "Programming");
  assert.equal(progCat.labCount, 1);
  assert.equal(progCat.labs[0].labCode, "python-lab");

  // 3. Duplicate category name rejected (case-insensitive)
  const dup = await fetch(`${base}/admin/categories`, {
    method: "POST",
    headers: auth(ownerToken),
    body: JSON.stringify({ categoryName: "programming" }),
  });
  assert.equal(dup.status, 409);

  // 4. Create second category and move python-lab to it (one category per lab)
  const createDb = await fetch(`${base}/admin/categories`, {
    method: "POST",
    headers: auth(ownerToken),
    body: JSON.stringify({
      categoryName: "Databases",
      displayOrder: 2,
      isActive: true,
      labIds: ["mysql-lab", 1],
    }),
  });
  assert.equal(createDb.status, 201);
  const dbCat = (await createDb.json()).category;
  assert.equal(dbCat.labCount, 2);

  // Verify Programming now has 0 labs
  const progAfterMove = await (await fetch(`${base}/admin/categories/${progCat.categoryId}`, { headers: auth(ownerToken) })).json();
  assert.equal(progAfterMove.category.labCount, 0);

  // 5. Remove python-lab from Databases
  const removeRes = await fetch(`${base}/admin/categories/${dbCat.categoryId}/labs/python-lab`, {
    method: "DELETE",
    headers: auth(ownerToken),
  });
  assert.equal(removeRes.status, 200);
  assert.equal((await removeRes.json()).category.labCount, 1);

  // 6. Deactivate Databases -> hidden from public /categories, but mysql-lab stays assigned
  const deact = await fetch(`${base}/admin/categories/${dbCat.categoryId}/status`, {
    method: "PATCH",
    headers: auth(ownerToken),
    body: JSON.stringify({ isActive: false }),
  });
  assert.equal(deact.status, 200);
  assert.equal((await deact.json()).category.isActive, false);

  const pub = await (await fetch(`${base}/categories`)).json();
  assert.equal(pub.categories.some((c) => c.categoryId === dbCat.categoryId), false);
  assert.equal(pub.categories.some((c) => c.categoryId === progCat.categoryId), true);
  assert.equal(labs.get(2).CategoryId, dbCat.categoryId);

  // 7. Delete Databases -> mysql-lab remains intact and becomes Uncategorized (CategoryId = null)
  const del = await fetch(`${base}/admin/categories/${dbCat.categoryId}`, {
    method: "DELETE",
    headers: auth(ownerToken),
  });
  assert.equal(del.status, 200);
  assert.equal(labs.get(2).CategoryId, null);
  assert.equal(labs.has(2), true);
});
