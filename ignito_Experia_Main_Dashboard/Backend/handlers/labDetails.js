import multer from "multer";
import { labDetailsService } from "../services/LabDetailsService.js";
import {
  LAB_DOC_MAX_BYTES,
  LAB_DOC_MAX_FILES_PER_REQUEST,
  contentDisposition,
  isInlineViewable,
} from "../lib/labDetailsRules.js";

// Files are held in memory only long enough to validate them (type, size, magic bytes) and hand
// them to the storage driver; nothing is written to the public /uploads folder.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: LAB_DOC_MAX_BYTES, files: LAB_DOC_MAX_FILES_PER_REQUEST, fields: 10 },
});

const sendError = (res, err, context) => {
  if (err instanceof multer.MulterError) {
    const tooLarge = err.code === "LIMIT_FILE_SIZE";
    return res.status(tooLarge ? 413 : 400).json({
      success: false,
      code: tooLarge ? "FILE_TOO_LARGE" : "UPLOAD_REJECTED",
      message: tooLarge
        ? `A file is larger than ${Math.round(LAB_DOC_MAX_BYTES / 1024 / 1024)} MB`
        : err.code === "LIMIT_FILE_COUNT" || err.code === "LIMIT_UNEXPECTED_FILE"
          ? `Upload at most ${LAB_DOC_MAX_FILES_PER_REQUEST} files at a time, using the "files" field`
          : err.message,
    });
  }
  if (err?.statusCode && err.statusCode < 500) {
    return res.status(err.statusCode).json({ success: false, code: err.code, message: err.message });
  }
  console.error(`[${context}]`, err);
  return res.status(500).json({ success: false, code: "LAB_DETAILS_ERROR", message: "Could not process lab details. Please try again." });
};

const runUpload = (middleware) => (req, res) =>
  new Promise((resolve) => {
    middleware(req, res, (err) => resolve(err || null));
  });

const ownerId = (req) => req.auth?.ownerId ?? null;

// ── Owner (authMiddleware + requireOwner) ──────────────────────────────────

export async function ownerGetLabDetailsHandler(req, res) {
  try {
    const details = await labDetailsService.getDetails(req.params.labId, { audience: "owner" });
    return res.status(200).json({ success: true, details });
  } catch (err) {
    return sendError(res, err, "ownerGetLabDetailsHandler");
  }
}

export async function ownerSaveLabDetailsHandler(req, res) {
  try {
    const details = await labDetailsService.saveDetails(req.params.labId, req.body, ownerId(req));
    return res.status(200).json({ success: true, message: "Lab details saved", details });
  } catch (err) {
    return sendError(res, err, "ownerSaveLabDetailsHandler");
  }
}

export async function ownerUploadLabFilesHandler(req, res) {
  const uploadErr = await runUpload(upload.array("files", LAB_DOC_MAX_FILES_PER_REQUEST))(req, res);
  if (uploadErr) return sendError(res, uploadErr, "ownerUploadLabFilesHandler");
  try {
    const details = await labDetailsService.addFiles(req.params.labId, req.files, ownerId(req));
    return res.status(201).json({ success: true, message: "Files uploaded", details });
  } catch (err) {
    return sendError(res, err, "ownerUploadLabFilesHandler");
  }
}

export async function ownerReplaceLabFileHandler(req, res) {
  const uploadErr = await runUpload(upload.single("file"))(req, res);
  if (uploadErr) return sendError(res, uploadErr, "ownerReplaceLabFileHandler");
  try {
    const details = await labDetailsService.replaceFile(req.params.labId, req.params.fileId, req.file, ownerId(req));
    return res.status(200).json({ success: true, message: "File replaced", details });
  } catch (err) {
    return sendError(res, err, "ownerReplaceLabFileHandler");
  }
}

export async function ownerDeleteLabFileHandler(req, res) {
  try {
    const details = await labDetailsService.removeFile(req.params.labId, req.params.fileId);
    return res.status(200).json({ success: true, message: "File removed", details });
  } catch (err) {
    return sendError(res, err, "ownerDeleteLabFileHandler");
  }
}

const sendFile = (res, { file, body }, wantInline) => {
  res.setHeader("Content-Type", file.mimeType);
  res.setHeader("Content-Length", String(body.length));
  res.setHeader("Content-Disposition", contentDisposition(file.name, wantInline && isInlineViewable(file.mimeType) ? "inline" : "attachment"));
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "private, no-store");
  // Documents are data, never an active page on our origin.
  res.setHeader("Content-Security-Policy", "sandbox; default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'");
  return res.status(200).end(body);
};

export async function ownerDownloadLabFileHandler(req, res) {
  try {
    const result = await labDetailsService.readFile(req.params.labId, req.params.fileId, { audience: "owner" });
    return sendFile(res, result, req.query?.inline === "1");
  } catch (err) {
    return sendError(res, err, "ownerDownloadLabFileHandler");
  }
}

// ── Internal (student backend, X-Internal-Service-Token) ────────────────────
// The student backend checks the student / tenant admin token, then calls these.

export async function internalGetLabDetailsHandler(req, res) {
  try {
    const details = await labDetailsService.getDetails(req.params.labId, { audience: "public" });
    return res.status(200).json({ success: true, details });
  } catch (err) {
    return sendError(res, err, "internalGetLabDetailsHandler");
  }
}

export async function internalDownloadLabFileHandler(req, res) {
  try {
    const result = await labDetailsService.readFile(req.params.labId, req.params.fileId, { audience: "public" });
    return sendFile(res, result, req.query?.inline === "1");
  } catch (err) {
    return sendError(res, err, "internalDownloadLabFileHandler");
  }
}
