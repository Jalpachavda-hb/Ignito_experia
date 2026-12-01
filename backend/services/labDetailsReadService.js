// Read-only access to Owner-managed lab details for students and tenant admins.
//
// The Owner backend owns this data (ignito_experia_owner: labs.Description, lab_details,
// lab_detail_files; bytes in S3 or private storage). This service fetches it over the owner's
// internal API (X-Internal-Service-Token), the same channel used for tenant lookups. When the
// owner API is unreachable, metadata falls back to the owner database (as labRepository does for
// the catalog); file bytes are only available through the owner API.
//
// Visibility: the same as the lab catalog (GET /labs) — every authenticated user can see active,
// non-deleted labs. Lab details are global Owner content, not tenant data.
import pool from "../lib/mysql.js";
import { ENV } from "../config/env.js";
import { HttpError, notFound, badRequest } from "../lib/errors.js";

const OWNER_BASE = (process.env.OWNER_API_URL || "http://localhost:4000").replace(/\/+$/, "").replace(/\/(api|owner-api)$/, "");
const TIMEOUT_MS = Number(process.env.LAB_DETAILS_OWNER_TIMEOUT_MS || 5000);
const FILE_TIMEOUT_MS = Number(process.env.LAB_DETAILS_FILE_TIMEOUT_MS || 30000);
const CACHE_TTL_MS = Number(process.env.LAB_DETAILS_CACHE_TTL_MS || 15000);

const LAB_ID_RE = /^[A-Za-z0-9._-]{1,100}$/;
const FILE_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const unavailable = () =>
  new HttpError("Lab details are temporarily unavailable. Please try again.", 503, { code: "LAB_DETAILS_UNAVAILABLE", retryable: true });

const cache = new Map(); // labId -> { at, details } | { at, notFound: true }
export const resetLabDetailsCache = () => cache.clear();

let fetchImpl = (...args) => fetch(...args);
let dbImpl = pool;
/** Tests only. */
export const __setDepsForTests = ({ fetch: f, db } = {}) => {
  if (f) fetchImpl = f;
  if (db) dbImpl = db;
};

const ownerFetch = async (pathname, timeoutMs) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchImpl(`${OWNER_BASE}/api${pathname}`, {
      headers: { "X-Internal-Service-Token": ENV.internalServiceToken, Accept: "application/json" },
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
};

const iso = (v) => (v ? new Date(v).toISOString() : null);

/** Same public shape as the owner API, built from the owner database. */
const loadFromDb = async (labId) => {
  const isNum = /^\d+$/.test(labId);
  const [labs] = await dbImpl.query(
    `SELECT LabId, LabCode, Title, Subtitle, Description, Status FROM \`ignito_experia_owner\`.\`labs\`
     WHERE (LabCode = ?${isNum ? " OR LabId = ?" : ""}) AND COALESCE(IsDeleted, 0) = 0 LIMIT 1`,
    isNum ? [labId, Number(labId)] : [labId],
  );
  const lab = labs?.[0];
  if (!lab || String(lab.Status || "").toLowerCase() !== "active") return null;
  const [[details], [files]] = await Promise.all([
    dbImpl.query("SELECT DetailsContent, ContentFormat, CreatedDate, UpdatedDate FROM `ignito_experia_owner`.`lab_details` WHERE LabId = ? LIMIT 1", [lab.LabId]),
    dbImpl.query(
      "SELECT FileId, OriginalName, MimeType, SizeBytes, CreatedDate, UpdatedDate FROM `ignito_experia_owner`.`lab_detail_files` WHERE LabId = ? ORDER BY CreatedDate ASC, FileId ASC",
      [lab.LabId],
    ),
  ]);
  const d = details?.[0];
  const fileList = (files || []).map((f) => ({
    id: f.FileId,
    name: f.OriginalName,
    mimeType: f.MimeType,
    size: Number(f.SizeBytes || 0),
    uploadedAt: iso(f.CreatedDate),
    updatedAt: iso(f.UpdatedDate || f.CreatedDate),
  }));
  return {
    labId: lab.LabCode,
    dbId: Number(lab.LabId),
    title: lab.Title,
    subtitle: lab.Subtitle || "",
    shortDescription: lab.Description || "",
    detailsContent: d?.DetailsContent || "",
    contentFormat: d?.ContentFormat || "markdown",
    files: fileList,
    hasDetails: Boolean(d?.DetailsContent) || fileList.length > 0,
    updatedAt: iso(d?.UpdatedDate || d?.CreatedDate),
  };
};

/** Only the fields the dashboards render: nothing else from upstream is passed through. */
const publicShape = (d) => ({
  labId: String(d.labId || ""),
  title: String(d.title || ""),
  subtitle: String(d.subtitle || ""),
  shortDescription: String(d.shortDescription || ""),
  detailsContent: String(d.detailsContent || ""),
  contentFormat: "markdown", // the only format the dashboards render
  files: (Array.isArray(d.files) ? d.files : []).map((f) => ({
    id: String(f.id),
    name: String(f.name || "file"),
    mimeType: String(f.mimeType || "application/octet-stream"),
    size: Number(f.size || 0),
    updatedAt: f.updatedAt || null,
  })),
  hasDetails: Boolean(d.hasDetails),
  updatedAt: d.updatedAt || null,
});

export async function getLabDetails(labId, { fresh = false } = {}) {
  const id = String(labId || "").trim();
  if (!LAB_ID_RE.test(id)) throw badRequest("Invalid lab id");

  const hit = cache.get(id);
  if (!fresh && hit && Date.now() - hit.at < CACHE_TTL_MS) {
    if (hit.notFound) throw notFound("Lab not found");
    return structuredClone(hit.details);
  }

  let details = null;
  let ownerAnswered = false;
  try {
    const res = await ownerFetch(`/internal/labs/${encodeURIComponent(id)}/details`, TIMEOUT_MS);
    if (res.status === 404) {
      cache.set(id, { at: Date.now(), notFound: true });
      throw notFound("Lab not found");
    }
    if (res.ok) {
      const json = await res.json();
      if (json?.details) {
        details = publicShape(json.details);
        ownerAnswered = true;
      }
    } else {
      console.warn(`[labDetailsReadService] owner API answered ${res.status} for ${id}`);
    }
  } catch (err) {
    if (err instanceof HttpError) throw err;
    console.warn(`[labDetailsReadService] owner API unavailable for ${id}: ${err.message}`);
  }

  if (!ownerAnswered) {
    try {
      const fromDb = await loadFromDb(id);
      if (!fromDb) {
        cache.set(id, { at: Date.now(), notFound: true });
        throw notFound("Lab not found");
      }
      details = publicShape(fromDb);
    } catch (err) {
      if (err instanceof HttpError) throw err;
      console.error(`[labDetailsReadService] owner DB fallback failed for ${id}: ${err.message}`);
      // A failure is reported as such, never as "this lab has no details".
      throw unavailable();
    }
  }

  cache.set(id, { at: Date.now(), details });
  return structuredClone(details);
}

const safeHeader = (value, fallback) => {
  const text = String(value || "");
  return /^[\x20-\x7e]*$/.test(text) && text ? text : fallback;
};

/** Raw response (bytes + headers) for one supporting file. */
export async function getLabDetailFile(labId, fileId, { inline = false } = {}) {
  const id = String(labId || "").trim();
  if (!LAB_ID_RE.test(id)) throw badRequest("Invalid lab id");
  if (!FILE_ID_RE.test(String(fileId || ""))) throw badRequest("Invalid file id");

  let res;
  try {
    res = await ownerFetch(
      `/internal/labs/${encodeURIComponent(id)}/details/files/${encodeURIComponent(fileId)}${inline ? "?inline=1" : ""}`,
      FILE_TIMEOUT_MS,
    );
  } catch (err) {
    console.warn(`[labDetailsReadService] file fetch failed for ${id}/${fileId}: ${err.message}`);
    throw unavailable();
  }
  if (res.status === 404) throw notFound("File not found");
  if (!res.ok) {
    console.warn(`[labDetailsReadService] owner API answered ${res.status} for file ${id}/${fileId}`);
    throw unavailable();
  }
  const body = Buffer.from(await res.arrayBuffer());
  return {
    statusCode: 200,
    headers: {
      "Content-Type": safeHeader(res.headers.get("content-type"), "application/octet-stream"),
      "Content-Disposition": safeHeader(res.headers.get("content-disposition"), "attachment"),
      "Content-Length": String(body.length),
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
      "Content-Security-Policy": "sandbox; default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'",
    },
    body,
  };
}
