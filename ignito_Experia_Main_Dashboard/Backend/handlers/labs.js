import { labService } from "../services/LabService.js";
import { labDetailsService } from "../services/LabDetailsService.js";
import { ok, notFound, serverError, badRequest } from "../lib/apigw.js";

const LAB_ACCESS_TYPES = ["PAID", "FREE"];

/**
 * Lab access type from the request: "PAID" | "FREE", undefined when not sent (create: PAID,
 * update: keep the stored value), or null when the value is not one of the two.
 */
export const parseLabAccessType = (body) => {
  const raw = body?.accessType ?? body?.labAccessType;
  if (raw === undefined || raw === null || raw === "") return undefined;
  const value = String(raw).trim().toUpperCase();
  return LAB_ACCESS_TYPES.includes(value) ? value : null;
};

const validateLabPayload = (body) => {
  const code = body.labCode || body.id;
  if (!code) return "labCode (or id) is required";
  if (!body.title) return "title is required";
  if (parseLabAccessType(body) === null) return "accessType must be 'PAID' or 'FREE'";
  return null;
};

export async function labsAdminListHandler(req, res) {
  try {
    const status = req.query?.status;
    const labs = await labService.getAllAdmin(status);
    return res.status(200).json({ success: true, labs });
  } catch (err) {
    console.error("[labsAdminListHandler]", err);
    return res.status(500).json({ success: false, message: err.message });
  }
}

export async function labsListHandler(req, res) {
  try {
    const labs = await labService.getAllActive();
    return res.status(200).json({ success: true, labs });
  } catch (err) {
    console.error("[labsListHandler]", err);
    return res.status(500).json({ success: false, message: err.message });
  }
}

export async function labsGetHandler(req, res) {
  try {
    const labId = req.params?.labId;
    const lab = await labService.getById(labId);
    if (!lab) {
      return res.status(404).json({ success: false, message: "Lab not found" });
    }
    return res.status(200).json({ success: true, lab });
  } catch (err) {
    console.error("[labsGetHandler]", err);
    return res.status(500).json({ success: false, message: err.message });
  }
}

export async function createLabHandler(req, res) {
  try {
    const body = req.body;
    const errorMsg = validateLabPayload(body);
    if (errorMsg) {
      return res.status(400).json({ success: false, message: errorMsg });
    }

    let resolvedCategoryId = undefined;
    let resolvedCategoryName = body.category;
    if (body.categoryId !== undefined) {
      if (body.categoryId === null || body.categoryId === "") {
        resolvedCategoryId = null;
        resolvedCategoryName = null;
      } else {
        const catIdNum = Number(body.categoryId);
        if (!Number.isInteger(catIdNum) || catIdNum <= 0) {
          return res.status(400).json({ success: false, message: "Invalid categoryId" });
        }
        const catRow = await labService.findCategoryById(catIdNum);
        if (!catRow) {
          return res.status(400).json({ success: false, message: "Selected category does not exist" });
        }
        resolvedCategoryId = catRow.CategoryId;
        resolvedCategoryName = catRow.CategoryName;
      }
    }

    const payload = {
      LabCode: body.labCode || body.id,
      Title: body.title,
      Subtitle: body.subtitle,
      BaseTokenPrice: body.baseTokenPrice != null && body.baseTokenPrice !== "" 
        ? parseFloat(body.baseTokenPrice) 
        : (body.credits != null && body.credits !== "" 
            ? parseFloat(body.credits) 
            : (body.tokenCost != null && body.tokenCost !== "" ? parseFloat(body.tokenCost) : 100)),
      Category: resolvedCategoryName,
      CategoryId: resolvedCategoryId ?? null,
      Description: body.description,
      TaskDefinition: body.taskDefinition,
      RuntimeType: String(body.runtimeType || "").trim() || "browser",
      RuntimePort: body.runtimePort != null && body.runtimePort !== "" ? parseInt(body.runtimePort, 10) : null,
      RuntimePath: body.runtimePath,
      ContainerApiEnabled: body.containerApiEnabled === "true" || body.containerApiEnabled === true || body.containerApiEnabled === 1,
      ContainerApiPort: body.containerApiPort != null && body.containerApiPort !== "" ? parseInt(body.containerApiPort, 10) : null,
      DisplayOrder: parseInt(body.displayOrder, 10) || 0,
      // New labs are PAID unless the Owner chose FREE.
      AccessType: parseLabAccessType(body) || "PAID",
      CreatedBy: req.auth?.ownerId,
    };

    const result = await labService.insertLab(payload);
    return res.status(201).json({ success: true, message: "Lab created successfully", data: result });
  } catch (err) {
    console.error("[createLabHandler]", err);
    return res.status(500).json({ success: false, message: err.message });
  }
}

export async function updateLabHandler(req, res) {
  try {
    const labId = req.params?.labId;
    if (!labId) {
      return res.status(400).json({ success: false, message: "labId is required" });
    }

    const body = req.body;
    const errorMsg = validateLabPayload(body);
    if (errorMsg) {
      return res.status(400).json({ success: false, message: errorMsg });
    }

    let resolvedCategoryId = undefined;
    let resolvedCategoryName = body.category;
    if (body.categoryId !== undefined) {
      if (body.categoryId === null || body.categoryId === "") {
        resolvedCategoryId = null;
        resolvedCategoryName = null;
      } else {
        const catIdNum = Number(body.categoryId);
        if (!Number.isInteger(catIdNum) || catIdNum <= 0) {
          return res.status(400).json({ success: false, message: "Invalid categoryId" });
        }
        const catRow = await labService.findCategoryById(catIdNum);
        if (!catRow) {
          return res.status(400).json({ success: false, message: "Selected category does not exist" });
        }
        resolvedCategoryId = catRow.CategoryId;
        resolvedCategoryName = catRow.CategoryName;
      }
    }

    const payload = {
      LabCode: body.labCode || body.id,
      Title: body.title,
      Subtitle: body.subtitle,
      Logo: body.logoUrl || body.logo,
      BaseTokenPrice: body.baseTokenPrice != null && body.baseTokenPrice !== "" 
        ? parseFloat(body.baseTokenPrice) 
        : (body.credits != null && body.credits !== "" 
            ? parseFloat(body.credits) 
            : (body.tokenCost != null && body.tokenCost !== "" ? parseFloat(body.tokenCost) : 100)),
      Complexity: body.complexity,
      Category: resolvedCategoryName,
      CategoryId: resolvedCategoryId,
      // undefined = keep the stored short description (edited in the Lab Details section).
      Description: body.description === undefined ? undefined : body.description,
      TaskDefinition: body.taskDefinition,
      RuntimeType: String(body.runtimeType || "").trim() || "browser",
      RuntimePort: body.runtimePort != null && body.runtimePort !== "" ? parseInt(body.runtimePort, 10) : null,
      RuntimePath: body.runtimePath,
      ContainerApiEnabled: body.containerApiEnabled === "true" || body.containerApiEnabled === true || body.containerApiEnabled === 1,
      ContainerApiPort: body.containerApiPort != null && body.containerApiPort !== "" ? parseInt(body.containerApiPort, 10) : null,
      DisplayOrder: parseInt(body.displayOrder, 10) || 0,
      // undefined = keep the stored access type; PAID <-> FREE never touches price or runtime.
      AccessType: parseLabAccessType(body),
      UpdatedBy: req.auth?.ownerId,
    };

    const result = await labService.updateLab(labId, payload);
    return res.status(200).json({ success: true, message: "Lab updated successfully", data: result });
  } catch (err) {
    console.error("[updateLabHandler]", err);
    return res.status(500).json({ success: false, message: err.message });
  }
}

export async function updateLabStatusHandler(req, res) {
  try {
    const labId = req.params?.labId;
    const status = req.body?.status;

    if (!labId) {
      return res.status(400).json({ success: false, message: "labId is required" });
    }
    if (!status || !["active", "inactive"].includes(status)) {
      return res.status(400).json({ success: false, message: "status must be 'active' or 'inactive'" });
    }

    const result = await labService.updateLabStatus(labId, status, req.auth?.ownerId);
    return res.status(200).json({ success: true, message: "Lab status updated successfully", data: result });
  } catch (err) {
    console.error("[updateLabStatusHandler]", err);
    return res.status(500).json({ success: false, message: err.message });
  }
}

export async function deleteLabHandler(req, res) {
  try {
    const labId = req.params?.labId;
    if (!labId) {
      return res.status(400).json({ success: false, message: "labId is required" });
    }

    // Supporting documents are stored outside the DB: remove them before the lab row goes.
    await labDetailsService.purgeLab(labId).catch((e) => console.warn("[deleteLabHandler] lab documents not purged:", e.message));
    const result = await labService.deleteLab(labId, req.auth?.ownerId);
    return res.status(200).json({ success: true, message: "Lab deleted successfully", data: result });
  } catch (err) {
    console.error("[deleteLabHandler]", err);
    return res.status(500).json({ success: false, message: err.message });
  }
}
