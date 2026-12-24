import { createHandler } from "./lib/apigw.js";
import { CHEMISTRY_ROUTES } from "./handlers/chemistry.js";
import { PHYSICS_ROUTES } from "./handlers/physics.js";
import { SCIENCE_ROUTES } from "./handlers/science.js";
import { healthHandler, databaseHealthHandler } from "./handlers/health.js";
import {
  authRegisterHandler,
  authLoginHandler,
  authRefreshHandler,
  authLogoutHandler,
  authMeHandler,
  ssoLoginHandler,
  tenantResolveHandler,
  authSetPasswordHandler,
  userChangePasswordHandler,
  authForgotPasswordHandler,
  authResetPasswordHandler,
  studentRefreshProfileHandler,
  studentPurchasedProgrammesHandler,
  studentProgrammeSemestersHandler,
  studentCoursesBySemesterHandler,
  studentSemesterLabsHandler,
  studentAcademicProgressHandler,
  getPracticalAvailableProgramsHandler,
  mapCourseLabHandler,
  userProfileUpdateHandler,
  userProfilePhotoUploadHandler,
  internalTenantDeleteHandler,
} from "./handlers/auth.js";
import {
  labsListHandler,
  labsGetHandler,
  subLabsHandler,
  labsAdminListHandler,
  labDetailsHandler,
  labDetailFileHandler,
} from "./handlers/labs.js";
import {
  categoriesListHandler,
  categoriesCountsHandler,
  categoryLabsHandler,
} from "./handlers/categories.js";
import {
  awsLabsListHandler,
  awsLabsStartHandler,
  awsLabsGetHandler,
  awsLabsConsoleUrlHandler,
  awsLabsValidateHandler,
  awsLabsExtendHandler,
  awsLabsEndHandler,
} from "./handlers/awsLabs.js";
import {
  sessionsStartHandler,
  sessionsGetHandler,
  sessionsStopHandler,
  sessionsHeartbeatHandler,
  sessionsStartMetricsHandler,
  sessionsListByUserHandler,
  sessionsExtendHandler,
  sessionsSwitchSubtypeHandler,
} from "./handlers/sessions.js";
import { runsCreateHandler, runsGetHandler, runLegacyHandler } from "./handlers/runs.js";
import {
  mvcBuildHandler,
  mvcRunHandler,
  mvcStopHandler,
  mvcStatusHandler,
  mvcLogsHandler,
  mvcPreviewHandler,
} from "./handlers/mvc.js";
import {
  filesListHandler,
  filesContentHandler,
  filesSaveHandler,
  filesDeleteHandler,
  filesDownloadHandler,
  filesRenameHandler,
} from "./handlers/files.js";
import { submitHandler } from "./handlers/submit.js";
import { jupyterHealthHandler } from "./handlers/jupyterHealth.js";
import {
  usersListHandler,
  usersGetByIdHandler,
  usersCreateHandler,
  usersUpdateHandler,
  usersUpdateStatusHandler,
  usersDeleteHandler,
  usersResetPasswordHandler,
  usersImportHandler,
  usersAddCreditsHandler,
} from "./handlers/users.js";
import { runtimeTypesListHandler } from "./handlers/runtimeTypes.js";
import {
  getWalletHandler,
  purchaseCreditsHandler,
  getTransactionHistoryHandler,
} from "./handlers/credits.js";
import {
  createRazorpayOrderHandler,
  verifyRazorpaySignatureHandler,
} from "./handlers/razorpayPayment.js";
import { internalOwnerStudentsHandler } from "./handlers/ownerReporting.js";
import {
  ownerCreatePackageHandler,
  ownerListPackagesHandler,
  ownerUpdatePackageHandler,
  ownerSetPackageStatusHandler,
} from "./handlers/ownerTokenPackages.js";
import {
  tokenOrderCreateHandler,
  tokenOrderVerifyPaymentHandler,
  tokenOrderWebhookHandler,
  tokenOrderListHandler,
  tokenOrderGetDetailsHandler,
} from "./handlers/tokenOrders.js";
import {
  studentLabTokensSummaryHandler,
  studentLabSingleTokenBalanceHandler,
  studentAvailableTokenPackagesHandler,
  studentLabTokenUsageHandler,
} from "./handlers/studentTokens.js";

/**
 * Route table — paths match AWS API Gateway (no /api prefix).
 * Local Express mounts these under API_PREFIX (/api by default).
 * Each handler is Lambda-ready via createHandler().
 */
export const ROUTES = [
  { method: "GET", path: "/health", handler: healthHandler, auth: false },
  { method: "GET", path: "/health/database", handler: databaseHealthHandler, auth: false },

  { method: "GET", path: "/tenant/resolve", handler: tenantResolveHandler, auth: false },
  { method: "POST", path: "/auth/register", handler: authRegisterHandler, auth: false },
  { method: "POST", path: "/auth/login", handler: authLoginHandler, auth: false },
  { method: "POST", path: "/auth/refresh", handler: authRefreshHandler, auth: false },
  { method: "POST", path: "/auth/logout", handler: authLogoutHandler, auth: false },
  { method: "POST", path: "/auth/sso-login", handler: ssoLoginHandler, auth: false },
  { method: "POST", path: "/auth/set-password", handler: authSetPasswordHandler, auth: true },
  { method: "POST", path: "/user/change-password", handler: userChangePasswordHandler, auth: true },
  { method: "POST", path: "/auth/forgot-password", handler: authForgotPasswordHandler, auth: false },
  { method: "POST", path: "/auth/reset-password", handler: authResetPasswordHandler, auth: false },
  { method: "GET", path: "/auth/me", handler: authMeHandler, auth: true },
  { method: "GET", path: "/student/me", handler: authMeHandler, auth: true },
  { method: "GET", path: "/student/profile", handler: authMeHandler, auth: true },
  { method: "POST", path: "/student/refresh-profile", handler: studentRefreshProfileHandler, auth: true },
  { method: "POST", path: "/student/purchased-programmes", handler: studentPurchasedProgrammesHandler, auth: true },
  { method: "POST", path: "/student/programme-semesters", handler: studentProgrammeSemestersHandler, auth: true },
  { method: "POST", path: "/student/courses-by-semester", handler: studentCoursesBySemesterHandler, auth: true },
  { method: "GET", path: "/student/courses-by-semester", handler: studentCoursesBySemesterHandler, auth: true },
  { method: "GET", path: "/student/semester-labs", handler: studentSemesterLabsHandler, auth: true },
  { method: "GET", path: "/student/academic-progress", handler: studentAcademicProgressHandler, auth: true },
  { method: "POST", path: "/student/practical-available-programs", handler: getPracticalAvailableProgramsHandler, auth: true },
  { method: "GET", path: "/student/practical-available-programs", handler: getPracticalAvailableProgramsHandler, auth: true },
  { method: "POST", path: "/admin/courses/:courseId/map-lab", handler: mapCourseLabHandler, auth: true },
  { method: "PUT", path: "/user/profile", handler: userProfileUpdateHandler, auth: true },
  { method: "POST", path: "/user/profile-photo", handler: userProfilePhotoUploadHandler, auth: true },
  { method: "POST", path: "/upload", handler: userProfilePhotoUploadHandler, auth: true },

  // Credit Wallet & Transactions
  { method: "GET", path: "/credits/wallet", handler: getWalletHandler, auth: true },
  { method: "POST", path: "/credits/purchase", handler: purchaseCreditsHandler, auth: true },
  { method: "GET", path: "/credits/transactions", handler: getTransactionHistoryHandler, auth: true },

  // Razorpay Payment Gateway (Order Creation & Cryptographic Signature Verification)
  { method: "POST", path: "/payments/razorpay/create-order", handler: createRazorpayOrderHandler, auth: true },
  { method: "POST", path: "/payments/razorpay/verify", handler: verifyRazorpaySignatureHandler, auth: true },

  // Secure Internal Owner Reporting
  { method: "GET", path: "/internal/owner/students", handler: internalOwnerStudentsHandler, auth: false },
  { method: "DELETE", path: "/internal/tenants/:tenantId", handler: internalTenantDeleteHandler, auth: false },

  // Phase 7: App Bootstrap
  { method: "GET", path: "/app/bootstrap", handler: (event) => import("./handlers/bootstrap.js").then(m => m.appBootstrapHandler(event)), auth: true },

  // Admin Student Management
  { method: "GET", path: "/admin/students", handler: (event) => import("./handlers/students.js").then(m => m.studentsListHandler(event)), auth: true },
  { method: "GET", path: "/admin/students/statistics", handler: (event) => import("./handlers/students.js").then(m => m.studentsStatisticsHandler(event)), auth: true },
  { method: "GET", path: "/admin/students/:id", handler: (event) => import("./handlers/students.js").then(m => m.studentsDetailHandler(event)), auth: true },
  { method: "PUT", path: "/admin/students/:id", handler: (event) => import("./handlers/students.js").then(m => m.studentsUpdateHandler(event)), auth: true },
  { method: "PATCH", path: "/admin/students/:id/status", handler: (event) => import("./handlers/students.js").then(m => m.studentsStatusHandler(event)), auth: true },

  // Auth Session Management (Phase 4)
  { method: "GET", path: "/auth/session/current", handler: (event) => import("./handlers/authSessions.js").then(m => m.currentAuthSessionHandler(event)), auth: true },
  { method: "GET", path: "/auth/sessions", handler: (event) => import("./handlers/authSessions.js").then(m => m.userAuthSessionsHandler(event)), auth: true },
  { method: "DELETE", path: "/auth/sessions", handler: (event) => import("./handlers/authSessions.js").then(m => m.revokeAllMyOtherSessionsHandler(event)), auth: true },
  { method: "DELETE", path: "/auth/sessions/:id", handler: (event) => import("./handlers/authSessions.js").then(m => m.revokeMyAuthSessionHandler(event)), auth: true },
  { method: "GET", path: "/admin/sessions", handler: (event) => import("./handlers/authSessions.js").then(m => m.adminListSessionsHandler(event)), auth: true },
  { method: "GET", path: "/admin/sessions/statistics", handler: (event) => import("./handlers/authSessions.js").then(m => m.sessionStatisticsHandler(event)), auth: true },
  { method: "DELETE", path: "/admin/sessions/:id", handler: (event) => import("./handlers/authSessions.js").then(m => m.forceLogoutAdminHandler(event)), auth: true },

  // Enterprise Audit Logging (Phase 5)
  { method: "GET", path: "/admin/audit", handler: (event) => import("./handlers/audit.js").then(m => m.auditListHandler(event)), auth: true },
  { method: "GET", path: "/admin/audit/statistics", handler: (event) => import("./handlers/audit.js").then(m => m.auditStatisticsHandler(event)), auth: true },
  { method: "GET", path: "/admin/audit/export/csv", handler: (event) => import("./handlers/audit.js").then(m => m.auditExportCsvHandler(event)), auth: true },
  { method: "GET", path: "/admin/audit/export/excel", handler: (event) => import("./handlers/audit.js").then(m => m.auditExportExcelHandler(event)), auth: true },
  { method: "GET", path: "/admin/audit/export/pdf", handler: (event) => import("./handlers/audit.js").then(m => m.auditExportPdfHandler(event)), auth: true },



  // Phase 8 Analytics Widgets
  { method: "GET", path: "/admin/analytics/widgets/overview", handler: (event) => import("./handlers/analytics.js").then(m => m.analyticsOverviewWidgetHandler(event)), auth: true },
  { method: "GET", path: "/admin/analytics/widgets/realtime", handler: (event) => import("./handlers/analytics.js").then(m => m.analyticsRealtimeWidgetHandler(event)), auth: true },


  { method: "GET", path: "/users", handler: usersListHandler, auth: true },
  { method: "GET", path: "/users/:userId", handler: usersGetByIdHandler, auth: true },
  { method: "POST", path: "/users", handler: usersCreateHandler, auth: true },
  { method: "PUT", path: "/users/:userId", handler: usersUpdateHandler, auth: true },
  { method: "PATCH", path: "/users/:userId/status", handler: usersUpdateStatusHandler, auth: true },
  { method: "DELETE", path: "/users/:userId", handler: usersDeleteHandler, auth: true },
  { method: "POST", path: "/users/:userId/reset-password", handler: usersResetPasswordHandler, auth: true },
  { method: "POST", path: "/users/:userId/credits", handler: usersAddCreditsHandler, auth: true },
  { method: "POST", path: "/users/import", handler: usersImportHandler, auth: true },



  // Labs (Read-only for VLab Platform; Write/Management belongs exclusively to Owner Platform)
  { method: "GET", path: "/admin/labs", handler: labsAdminListHandler, auth: true },
  { method: "GET", path: "/admin/labs/:labId", handler: labsGetHandler, auth: true },
  { method: "GET", path: "/categories", handler: categoriesListHandler, auth: true },
  { method: "GET", path: "/categories/counts", handler: categoriesCountsHandler, auth: true },
  { method: "GET", path: "/categories/:categoryId/labs", handler: categoryLabsHandler, auth: true },
  { method: "GET", path: "/labs", handler: labsListHandler, auth: true },
  // AWS console labs (docs/aws-console-labs.md)
  { method: "GET", path: "/aws-labs", handler: awsLabsListHandler, auth: true },
  { method: "POST", path: "/aws-labs/sessions", handler: awsLabsStartHandler, auth: true },
  { method: "GET", path: "/aws-labs/sessions/:sessionId", handler: awsLabsGetHandler, auth: true },
  { method: "POST", path: "/aws-labs/sessions/:sessionId/console-url", handler: awsLabsConsoleUrlHandler, auth: true },
  { method: "POST", path: "/aws-labs/sessions/:sessionId/validate", handler: awsLabsValidateHandler, auth: true },
  { method: "POST", path: "/aws-labs/sessions/:sessionId/extend", handler: awsLabsExtendHandler, auth: true },
  { method: "DELETE", path: "/aws-labs/sessions/:sessionId", handler: awsLabsEndHandler, auth: true },
  { method: "GET", path: "/labs/:labId", handler: labsGetHandler, auth: true },
  // Owner-managed lab details (Read More modal). Read-only here; managed in the Owner Platform.
  { method: "GET", path: "/labs/:labId/details", handler: labDetailsHandler, auth: true },
  { method: "GET", path: "/labs/:labId/details/files/:fileId", handler: labDetailFileHandler, auth: true },
  { method: "GET", path: "/sub-labs", handler: subLabsHandler, auth: true },
  
  { method: "GET", path: "/admin/runtime-types", handler: runtimeTypesListHandler, auth: true },

  { method: "POST", path: "/lab-sessions", handler: sessionsStartHandler, auth: true },
  { method: "POST", path: "/lab-sessions/start", handler: sessionsStartHandler, auth: true },
  { method: "GET", path: "/lab-sessions/active", handler: sessionsListByUserHandler, auth: true },
  {
    method: "GET",
    path: "/lab-sessions/user/:userId",
    handler: sessionsListByUserHandler,
    auth: true,
  },
  {
    method: "GET",
    path: "/lab-sessions/:sessionId/jupyter-health",
    handler: jupyterHealthHandler,
    auth: true,
  },
  { method: "GET", path: "/lab-sessions/:sessionId", handler: sessionsGetHandler, auth: true },
  {
    method: "POST",
    path: "/lab-sessions/:sessionId/extend",
    handler: sessionsExtendHandler,
    auth: true,
  },
  {
    method: "POST",
    path: "/lab-sessions/:sessionId/switch-subtype",
    handler: sessionsSwitchSubtypeHandler,
    auth: true,
  },
  {
    method: "POST",
    path: "/lab-sessions/:sessionId/stop",
    handler: sessionsStopHandler,
    auth: true,
  },
  {
    method: "POST",
    path: "/lab-sessions/:sessionId/heartbeat",
    handler: sessionsHeartbeatHandler,
    auth: true,
  },
  {
    method: "POST",
    path: "/lab-sessions/:sessionId/start-metrics",
    handler: sessionsStartMetricsHandler,
    auth: true,
  },
  {
    method: "POST",
    path: "/lab-sessions/stop",
    handler: sessionsStopHandler,
    auth: true,
  },
  {
    method: "POST",
    path: "/lab-sessions/active/stop",
    handler: sessionsStopHandler,
    auth: true,
  },

  // ASP.NET Core MVC lab: Build / Run / Stop / status / logs / preview link (handlers/mvc.js)
  { method: "POST", path: "/lab-sessions/:sessionId/mvc/build", handler: mvcBuildHandler, auth: true },
  { method: "POST", path: "/lab-sessions/:sessionId/mvc/run", handler: mvcRunHandler, auth: true },
  { method: "POST", path: "/lab-sessions/:sessionId/mvc/stop", handler: mvcStopHandler, auth: true },
  { method: "GET", path: "/lab-sessions/:sessionId/mvc/status", handler: mvcStatusHandler, auth: true },
  { method: "GET", path: "/lab-sessions/:sessionId/mvc/logs", handler: mvcLogsHandler, auth: true },
  { method: "GET", path: "/lab-sessions/:sessionId/mvc/preview", handler: mvcPreviewHandler, auth: true },

  { method: "POST", path: "/runs", handler: runsCreateHandler, auth: true },
  { method: "GET", path: "/runs/:runId", handler: runsGetHandler, auth: true },
  { method: "POST", path: "/submit", handler: submitHandler, auth: true },
  { method: "POST", path: "/run", handler: runLegacyHandler, auth: true, aliases: [] },

  { method: "GET", path: "/files", handler: filesListHandler, auth: true },
  { method: "GET", path: "/files/content", handler: filesContentHandler, auth: true },
  { method: "GET", path: "/files/download", handler: filesDownloadHandler, auth: true },
  { method: "POST", path: "/save", handler: filesSaveHandler, auth: true },
  { method: "POST", path: "/files/rename", handler: filesRenameHandler, auth: true },
  { method: "DELETE", path: "/files", handler: filesDeleteHandler, auth: true },

  // Android build pipeline
  { method: "POST", path: "/android/build", handler: (event) => import("./handlers/android.js").then(m => m.androidBuildHandler(event)), auth: true },
  { method: "GET", path: "/android/build/status", handler: (event) => import("./handlers/android.js").then(m => m.androidBuildStatusHandler(event)), auth: true },
  { method: "GET", path: "/android/download", handler: (event) => import("./handlers/android.js").then(m => m.androidDownloadHandler(event)), auth: true },

  // Owner Token Package Pricing Routes
  { method: "POST", path: "/owner/lab-token-packages", handler: ownerCreatePackageHandler, auth: true },
  { method: "GET", path: "/owner/lab-token-packages", handler: ownerListPackagesHandler, auth: true },
  { method: "PUT", path: "/owner/lab-token-packages/:id", handler: ownerUpdatePackageHandler, auth: true },
  { method: "PATCH", path: "/owner/lab-token-packages/:id/status", handler: ownerSetPackageStatusHandler, auth: true },

  // Combined Multi-Lab Token Purchase Orders (Razorpay)
  { method: "POST", path: "/token-orders", handler: tokenOrderCreateHandler, auth: true },
  { method: "POST", path: "/token-orders/webhook", handler: tokenOrderWebhookHandler, auth: false },
  { method: "POST", path: "/token-orders/:orderId/verify-payment", handler: tokenOrderVerifyPaymentHandler, auth: true },
  { method: "GET", path: "/token-orders", handler: tokenOrderListHandler, auth: true },
  { method: "GET", path: "/token-orders/:orderId", handler: tokenOrderGetDetailsHandler, auth: true },

  // Student Lab Token Wallets & Usage
  { method: "GET", path: "/student/lab-tokens", handler: studentLabTokensSummaryHandler, auth: true },
  // Unified lab access: university-assigned ∪ purchased (backend is the source of truth)
  { method: "GET", path: "/student/labs/access", handler: (event) => import("./handlers/studentLabs.js").then(m => m.studentLabAccessHandler(event)), auth: true },
  { method: "GET", path: "/student/labs/:labId/tokens", handler: studentLabSingleTokenBalanceHandler, auth: true },
  { method: "GET", path: "/student/lab-token-packages", handler: studentAvailableTokenPackagesHandler, auth: true },
  { method: "GET", path: "/student/lab-token-usage", handler: studentLabTokenUsageHandler, auth: true },

  // Chemistry Virtual Laboratory (browser simulation; no containers)
  ...CHEMISTRY_ROUTES,

  // Physics Virtual Laboratory (3D browser simulation; no containers, no assessments)
  ...PHYSICS_ROUTES,

  // 3D Science Lab (Chemistry + Physics WebGL simulations): owner availability/description overrides only
  ...SCIENCE_ROUTES,
];

export const lambdaHandlers = Object.fromEntries(
  ROUTES.map((route) => [
    `${route.method} ${route.path}`,
    createHandler(route.handler, { auth: route.auth }),
  ]),
);

export const matchRoute = (method, path) => {
  const normalized = path.split("?")[0].replace(/\/+$/, "") || "/";

  for (const route of ROUTES) {
    if (route.method !== method) continue;
    const pattern = route.path.replace(/:([^/]+)/g, "([^/]+)");
    const regex = new RegExp(`^${pattern}$`);
    const match = normalized.match(regex);
    if (!match) continue;

    const keys = [...route.path.matchAll(/:([^/]+)/g)].map((m) => m[1]);
    const pathParameters = {};
    keys.forEach((key, i) => {
      pathParameters[key] = match[i + 1];
    });
    return { route, pathParameters };
  }
  return null;
};
