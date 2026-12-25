import express from "express";
import { authMiddleware, internalServiceAuthMiddleware, requireOwner } from "./middleware/auth.js";
import {
  ownerGetLabDetailsHandler,
  ownerSaveLabDetailsHandler,
  ownerUploadLabFilesHandler,
  ownerReplaceLabFileHandler,
  ownerDeleteLabFileHandler,
  ownerDownloadLabFileHandler,
  internalGetLabDetailsHandler,
  internalDownloadLabFileHandler,
} from "./handlers/labDetails.js";
import { loginHandler, meHandler, getProfileHandler, updateProfileHandler } from "./handlers/auth.js";

import {
  labsAdminListHandler,
  labsListHandler,
  labsGetHandler,
  createLabHandler,
  updateLabHandler,
  updateLabStatusHandler,
  deleteLabHandler,
} from "./handlers/labs.js";
import {
  adminListCategoriesHandler,
  adminAvailableLabsHandler,
  adminGetCategoryHandler,
  adminCreateCategoryHandler,
  adminUpdateCategoryHandler,
  adminUpdateCategoryStatusHandler,
  adminDeleteCategoryHandler,
  adminAssignCategoryLabsHandler,
  adminRemoveCategoryLabHandler,
  publicCategoriesListHandler,
} from "./handlers/labCategories.js";
import { runtimeTypesListHandler } from "./handlers/runtimeTypes.js";
import { chemistryAdminHandler } from "./handlers/chemistry.js";
import { physicsAdminHandler } from "./handlers/physics.js";
import { scienceAdminHandler } from "./handlers/science.js";
import {
  universitiesListHandler,
  universitiesCreateHandler,
  universitiesStatusHandler,
  universitiesUpdateHandler,
  universitiesDeleteHandler,
} from "./handlers/universities.js";
import { uploadMiddleware, uploadFileHandler } from "./handlers/upload.js";
import {
  internalTenantBySlugHandler,
  internalTenantLoginHandler,
} from "./handlers/internal.js";

import { usersListHandler } from "./handlers/users.js";
import { dashboardStatsHandler } from "./handlers/dashboard.js";
import { revenueStatsHandler } from "./handlers/revenue.js";
import { reportsListHandler, exportReportHandler } from "./handlers/reports.js";

export function setupRoutes(app, apiPrefix) {
  const router = express.Router();

  // ── Health ──────────────────────────────────────────────────
  router.get("/health", (req, res) =>
    res.json({ success: true, service: "ignito-experia-owner-backend", status: "ok" })
  );

  // ── Internal Backend-to-Backend APIs ──────────────────────────
  router.get("/internal/tenants/by-slug/:slug", internalServiceAuthMiddleware, internalTenantBySlugHandler);
  router.post("/internal/auth/tenant-login", internalServiceAuthMiddleware, internalTenantLoginHandler);

  // ── Image / File Upload ─────────────────────────────────────
  router.post("/upload", uploadMiddleware, uploadFileHandler);

  // ── Auth & Profile ───────────────────────────────────────────
  router.post("/auth/login", loginHandler);
  router.get("/auth/me", authMiddleware, meHandler);
  router.get("/admin/profile", authMiddleware, getProfileHandler);
  router.put("/admin/profile", authMiddleware, updateProfileHandler);

  // ── Executive Dashboard Real Stats (Direct Students & Lab Purchases) ──
  router.get("/admin/dashboard/stats", authMiddleware, dashboardStatsHandler);

  // ── Revenue & Monetization Analytics ─────────────────────────
  router.get("/admin/revenue/stats", authMiddleware, revenueStatsHandler);

  // ── Reports & Diagnostic Exports ─────────────────────────────
  router.get("/admin/reports", authMiddleware, reportsListHandler);
  router.get("/admin/reports/:reportType/export", authMiddleware, exportReportHandler);

  // ── Users / Students Management (Owner Cross-Tenant) ──────────
  router.get("/admin/users", authMiddleware, usersListHandler);

  // ── Labs (Owner — full CRUD) ─────────────────────────────────
  // Writes are owner-only: this backend also issues TENANT_ADMIN tokens (see requireOwner).
  router.get("/admin/labs", authMiddleware, labsAdminListHandler);
  router.post("/admin/labs", authMiddleware, requireOwner, createLabHandler);
  router.get("/admin/labs/:labId", authMiddleware, labsGetHandler);
  router.put("/admin/labs/:labId", authMiddleware, requireOwner, updateLabHandler);
  router.patch("/admin/labs/:labId/status", authMiddleware, requireOwner, updateLabStatusHandler);
  router.delete("/admin/labs/:labId", authMiddleware, requireOwner, deleteLabHandler);

  // ── Lab Details (Owner-managed description, Markdown content, supporting files) ──
  // Independent of lab pricing: saving details never changes BaseTokenPrice or runtime config.
  router.get("/admin/labs/:labId/details", authMiddleware, requireOwner, ownerGetLabDetailsHandler);
  router.put("/admin/labs/:labId/details", authMiddleware, requireOwner, ownerSaveLabDetailsHandler);
  router.post("/admin/labs/:labId/details/files", authMiddleware, requireOwner, ownerUploadLabFilesHandler);
  router.put("/admin/labs/:labId/details/files/:fileId", authMiddleware, requireOwner, ownerReplaceLabFileHandler);
  router.delete("/admin/labs/:labId/details/files/:fileId", authMiddleware, requireOwner, ownerDeleteLabFileHandler);
  router.get("/admin/labs/:labId/details/files/:fileId", authMiddleware, requireOwner, ownerDownloadLabFileHandler);

  // Read access for the student backend (students and tenant admins are authorised there).
  router.get("/internal/labs/:labId/details", internalServiceAuthMiddleware, internalGetLabDetailsHandler);
  router.get("/internal/labs/:labId/details/files/:fileId", internalServiceAuthMiddleware, internalDownloadLabFileHandler);

  // ── Lab Categories (Owner — full CRUD & lab assignment) ───────
  router.get("/admin/categories", authMiddleware, requireOwner, adminListCategoriesHandler);
  router.get("/admin/categories/available-labs", authMiddleware, requireOwner, adminAvailableLabsHandler);
  router.get("/admin/categories/:categoryId", authMiddleware, requireOwner, adminGetCategoryHandler);
  router.post("/admin/categories", authMiddleware, requireOwner, adminCreateCategoryHandler);
  router.put("/admin/categories/:categoryId", authMiddleware, requireOwner, adminUpdateCategoryHandler);
  router.patch("/admin/categories/:categoryId/status", authMiddleware, requireOwner, adminUpdateCategoryStatusHandler);
  router.delete("/admin/categories/:categoryId", authMiddleware, requireOwner, adminDeleteCategoryHandler);
  router.post("/admin/categories/:categoryId/labs", authMiddleware, requireOwner, adminAssignCategoryLabsHandler);
  router.put("/admin/categories/:categoryId/labs", authMiddleware, requireOwner, adminAssignCategoryLabsHandler);
  router.delete("/admin/categories/:categoryId/labs/:labId", authMiddleware, requireOwner, adminRemoveCategoryLabHandler);

  // ── Chemistry Virtual Laboratory (records live in the student backend) ──
  router.all("/admin/chemistry/*", authMiddleware, requireOwner, chemistryAdminHandler);

  // ── Physics Virtual Laboratory (records live in the student backend) ──
  router.all("/admin/physics/*", authMiddleware, requireOwner, physicsAdminHandler);

  // ── 3D Science Lab simulations: availability and descriptions (stored in the student backend) ──
  router.all("/admin/science/*", authMiddleware, requireOwner, scienceAdminHandler);

  // Public active categories & labs (for university catalog browsing — no auth required)
  router.get("/categories", publicCategoriesListHandler);
  router.get("/labs", labsListHandler);
  router.get("/labs/:labId", labsGetHandler);

  // ── Runtime Types ────────────────────────────────────────────
  router.get("/admin/runtime-types", authMiddleware, runtimeTypesListHandler);

  // ── University Tenants (Phase 1 Tenant Provisioning) ────────
  router.get("/admin/universities", universitiesListHandler);
  router.post("/admin/universities", universitiesCreateHandler);
  router.put("/admin/universities/:tenantId", universitiesUpdateHandler);
  router.patch("/admin/universities/:tenantId/status", universitiesStatusHandler);
  router.delete("/admin/universities/:tenantId", universitiesDeleteHandler);

  app.use(apiPrefix, router);
}
