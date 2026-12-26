import { ok, notFound, serverError } from "../lib/apigw.js";
import { labService } from "../services/labService.js";
import { enrichLabWithCatalog, filterAndSortLabs, getCatalog } from "../services/labCatalog.js";
import { attachLiveCategoriesToLabs } from "../services/categoryService.js";
import { awsLabsInfra } from "../config/awsLabs.js";
import { listAwsLabs } from "../services/awsLabs/awsLabService.js";
import { chemistryCatalogLabs } from "../services/chemistry/catalogue.js";
import { physicsCatalogLabs } from "../services/physics/catalogue.js";
import { isMathematicsVirtualRow, mathematicsCatalogLabs } from "../services/mathematics/catalogue.js";

// AWS console labs appear in the catalog as kind "aws-console" once the feature is enabled.
const awsConsoleCatalogLabs = () =>
  awsLabsInfra.enabled
    ? listAwsLabs().map((l) => ({
        id: l.id,
        labCode: l.id,
        title: l.title,
        category: "Cloud",
        description: `Work in a real AWS account using the ${l.title} console.`,
        durationMinutes: l.durationMinutes,
        complexity: "Beginner",
        kind: "aws-console",
        status: "active",
        runtimeType: "aws-console",
      }))
    : [];
import requirePermission from "../middleware/PermissionMiddleware.js";
import { getLabDetails, getLabDetailFile } from "../services/labDetailsReadService.js";

/**
 * Read-only Lab Consumption Handlers for VLab Platform.
 * All Lab Management write operations (Create, Edit, Delete, Status Toggle)
 * exist exclusively in the Owner Platform.
 */

export const mergeVirtualCatalogLabs = (dbLabs, extraLabs) => {
  const seenIds = new Set(dbLabs.map((l) => String(l.labCode || l.id || "").toLowerCase()));
  const hasPhysics = dbLabs.some((l) => {
    const id = String(l.labCode || l.id || "").toLowerCase();
    const title = String(l.title || "").toLowerCase();
    return id.includes("physics") || id.includes("physical") || (String(l.runtimeType || "").toLowerCase() === "browser" && (title.includes("physics") || title.includes("physical")));
  });
  const hasChemistry = dbLabs.some((l) => {
    const id = String(l.labCode || l.id || "").toLowerCase();
    const title = String(l.title || "").toLowerCase();
    return id.includes("chemistry") || /\bchem\b/.test(id) || (String(l.runtimeType || "").toLowerCase() === "browser" && (title.includes("chemistry") || /\bchem\b/.test(title)));
  });
  const filteredExtras = extraLabs.filter((ex) => {
    const exId = String(ex.id || ex.labCode || "").toLowerCase();
    if (seenIds.has(exId)) return false;
    if (exId === "physics-virtual-lab" && hasPhysics) return false;
    if (exId === "chemistry-virtual-lab" && hasChemistry) return false;
    if (exId === "mathematics-virtual-lab" && dbLabs.some(isMathematicsVirtualRow)) return false;
    return true;
  });
  return [...dbLabs, ...filteredExtras];
};

export const labsListHandler = async ({ queryStringParameters } = {}) => {
  try {
    const dbLabs = await labService.getAllActive();
    const rawLabs = mergeVirtualCatalogLabs(dbLabs, [...awsConsoleCatalogLabs(), ...chemistryCatalogLabs(), ...physicsCatalogLabs(), ...mathematicsCatalogLabs()]);
    const withCategories = await attachLiveCategoriesToLabs(rawLabs);
    const labs = withCategories.map(enrichLabWithCatalog);
    return ok({
      labs: filterAndSortLabs(labs, queryStringParameters || {}),
      levels: getCatalog().levels,
    });
  } catch (error) {
    console.error("[labsListHandler Error]", error);
    return serverError({ success: false, message: `Lab catalog retrieval failed: ${error.message}` });
  }
};

export const labsAdminListHandler = async (parsed) => {
  try {
    await requirePermission(parsed, "LAB_MANAGEMENT", "read");
    const { queryStringParameters } = parsed;
    const status = queryStringParameters?.status;
    const labs = await labService.getAllAdmin(status);
    return ok({ labs });
  } catch (error) {
    console.error("[labsAdminListHandler Error]", error);
    throw error;
  }
};

export const labsGetHandler = async ({ pathParameters }) => {
  try {
    const labId = pathParameters?.labId;
    const lab = enrichLabWithCatalog(
      (await labService.getById(labId)) || [...awsConsoleCatalogLabs(), ...chemistryCatalogLabs(), ...physicsCatalogLabs(), ...mathematicsCatalogLabs()].find((l) => l.id === labId) || null,
    );
    if (!lab) return notFound("Lab not found");
    return ok({ lab, levels: getCatalog().levels });
  } catch (error) {
    console.error("[labsGetHandler Error]", error);
    return serverError({ success: false, message: `Lab details retrieval failed: ${error.message}` });
  }
};

/**
 * GET /labs/:labId/details — Owner-managed short description, Markdown details and supporting
 * file list, for the Read More modal (students and tenant admins). Read-only: lab details are
 * managed exclusively in the Owner Platform.
 */
export const labDetailsHandler = async ({ pathParameters, queryStringParameters }) => {
  const fresh = ["1", "true"].includes(String(queryStringParameters?.fresh || ""));
  const details = await getLabDetails(pathParameters?.labId, { fresh });
  return ok({ details }, 200, { "Cache-Control": "private, no-store" });
};

/** GET /labs/:labId/details/files/:fileId[?inline=1] — one supporting file (open or download). */
export const labDetailFileHandler = async ({ pathParameters, queryStringParameters }) =>
  getLabDetailFile(pathParameters?.labId, pathParameters?.fileId, {
    inline: String(queryStringParameters?.inline || "") === "1",
  });

export const subLabsHandler = async () => {
  try {
    const labs = await labService.getAllActive();
    const grouped = {};

    labs.forEach((lab) => {
      const semester = lab.semester || "Other";
      if (!grouped[semester]) {
        grouped[semester] = [];
      }
      grouped[semester].push(lab);
    });

    return ok({ subLabs: grouped });
  } catch (error) {
    console.error("[subLabsHandler Error]", error);
    return serverError({ success: false, message: `Sub labs retrieval failed: ${error.message}` });
  }
};
