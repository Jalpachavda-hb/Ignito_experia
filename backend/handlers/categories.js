import { ok, notFound, serverError } from "../lib/apigw.js";
import { categoryService } from "../services/categoryService.js";

const badRequestResponse = (message) => ({
  statusCode: 400,
  headers: {},
  body: { success: false, message },
});

export const categoriesListHandler = async ({ queryStringParameters } = {}) => {
  try {
    const result = await categoryService.getActiveCategoriesWithCounts(queryStringParameters || {});
    return ok(result);
  } catch (error) {
    console.error("[categoriesListHandler Error]", error);
    return serverError({ message: `Categories retrieval failed: ${error.message}` });
  }
};

export const categoriesCountsHandler = async ({ queryStringParameters } = {}) => {
  try {
    const result = await categoryService.getCategoryCounts(queryStringParameters || {});
    return ok(result);
  } catch (error) {
    console.error("[categoriesCountsHandler Error]", error);
    return serverError({ message: `Category counts retrieval failed: ${error.message}` });
  }
};

export const categoryLabsHandler = async ({ pathParameters, queryStringParameters } = {}) => {
  try {
    const categoryId = pathParameters?.categoryId;
    const result = await categoryService.getLabsByCategory(categoryId, queryStringParameters || {});
    return ok(result);
  } catch (error) {
    if (error?.statusCode === 400) return badRequestResponse(error.message);
    if (error?.statusCode === 404) return notFound(error.message);
    console.error("[categoryLabsHandler Error]", error);
    return serverError({ message: `Category labs retrieval failed: ${error.message}` });
  }
};
