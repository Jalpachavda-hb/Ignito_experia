import { labCategoryService } from "../services/LabCategoryService.js";

const sendError = (res, err, context) => {
  if (err?.statusCode && err.statusCode < 500) {
    return res.status(err.statusCode).json({
      success: false,
      code: err.code || "BAD_REQUEST",
      message: err.message,
    });
  }
  console.error(`[${context}]`, err);
  return res.status(500).json({
    success: false,
    code: "LAB_CATEGORY_ERROR",
    message: err?.message || "Failed to process lab category request",
  });
};

export async function adminListCategoriesHandler(req, res) {
  try {
    const { status, search } = req.query || {};
    const result = await labCategoryService.listAdmin({ status, search });
    return res.status(200).json({ success: true, ...result });
  } catch (err) {
    return sendError(res, err, "adminListCategoriesHandler");
  }
}

export async function adminAvailableLabsHandler(req, res) {
  try {
    const labs = await labCategoryService.getAvailableLabs();
    return res.status(200).json({ success: true, labs });
  } catch (err) {
    return sendError(res, err, "adminAvailableLabsHandler");
  }
}

export async function adminGetCategoryHandler(req, res) {
  try {
    const category = await labCategoryService.getById(req.params.categoryId);
    return res.status(200).json({ success: true, category });
  } catch (err) {
    return sendError(res, err, "adminGetCategoryHandler");
  }
}

export async function adminCreateCategoryHandler(req, res) {
  try {
    const category = await labCategoryService.create(req.body, req.auth?.ownerId ?? null);
    return res.status(201).json({
      success: true,
      message: "Lab category created successfully",
      category,
    });
  } catch (err) {
    return sendError(res, err, "adminCreateCategoryHandler");
  }
}

export async function adminUpdateCategoryHandler(req, res) {
  try {
    const category = await labCategoryService.update(
      req.params.categoryId,
      req.body,
      req.auth?.ownerId ?? null
    );
    return res.status(200).json({
      success: true,
      message: "Lab category updated successfully",
      category,
    });
  } catch (err) {
    return sendError(res, err, "adminUpdateCategoryHandler");
  }
}

export async function adminUpdateCategoryStatusHandler(req, res) {
  try {
    const category = await labCategoryService.updateStatus(
      req.params.categoryId,
      req.body,
      req.auth?.ownerId ?? null
    );
    return res.status(200).json({
      success: true,
      message: `Category ${category.isActive ? "activated" : "deactivated"} successfully`,
      category,
    });
  } catch (err) {
    return sendError(res, err, "adminUpdateCategoryStatusHandler");
  }
}

export async function adminDeleteCategoryHandler(req, res) {
  try {
    const result = await labCategoryService.delete(req.params.categoryId);
    return res.status(200).json({
      success: true,
      message: "Lab category deleted successfully",
      data: result,
    });
  } catch (err) {
    return sendError(res, err, "adminDeleteCategoryHandler");
  }
}

export async function adminAssignCategoryLabsHandler(req, res) {
  try {
    const defaultMode = req.method === "POST" ? "add" : "replace";
    const category = await labCategoryService.assignLabs(
      req.params.categoryId,
      req.body,
      req.auth?.ownerId ?? null,
      defaultMode
    );
    return res.status(200).json({
      success: true,
      message: "Category labs updated successfully",
      category,
    });
  } catch (err) {
    return sendError(res, err, "adminAssignCategoryLabsHandler");
  }
}

export async function adminRemoveCategoryLabHandler(req, res) {
  try {
    const category = await labCategoryService.removeLab(
      req.params.categoryId,
      req.params.labId,
      req.auth?.ownerId ?? null
    );
    return res.status(200).json({
      success: true,
      message: "Lab removed from category successfully",
      category,
    });
  } catch (err) {
    return sendError(res, err, "adminRemoveCategoryLabHandler");
  }
}

export async function publicCategoriesListHandler(req, res) {
  try {
    const result = await labCategoryService.listActivePublic();
    return res.status(200).json({ success: true, ...result });
  } catch (err) {
    return sendError(res, err, "publicCategoriesListHandler");
  }
}
