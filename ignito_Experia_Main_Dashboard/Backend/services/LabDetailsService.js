import crypto from "crypto";
import { labDetailsRepository } from "../repositories/labDetailsRepository.js";
import { getLabDocsStorage, storageKeyFor } from "./labDocsStorage.js";
import {
  ValidationError,
  sanitizeShortDescription,
  sanitizeDetailsContent,
  validateLabDocument,
  LAB_DOC_MAX_FILES_PER_LAB,
} from "../lib/labDetailsRules.js";

export class NotFoundError extends Error {
  constructor(message) {
    super(message);
    this.statusCode = 404;
    this.code = "NOT_FOUND";
  }
}

const iso = (value) => (value ? new Date(value).toISOString() : null);

const toFileDto = (row) => ({
  id: row.FileId,
  name: row.OriginalName,
  mimeType: row.MimeType,
  size: Number(row.SizeBytes || 0),
  uploadedAt: iso(row.CreatedDate),
  updatedAt: iso(row.UpdatedDate || row.CreatedDate),
});

/**
 * Lab details as returned to clients. `audience: "owner"` adds management metadata; the public
 * shape (students, tenant admins via the student API) carries no storage keys, owner ids,
 * runtime/ECS configuration or task definitions.
 */
const toDetailsDto = (lab, details, files, audience) => {
  const dto = {
    labId: lab.LabCode,
    dbId: Number(lab.LabId),
    title: lab.Title,
    subtitle: lab.Subtitle || "",
    shortDescription: lab.Description || "",
    detailsContent: details?.DetailsContent || "",
    contentFormat: details?.ContentFormat || "markdown",
    files: files.map(toFileDto),
    hasDetails: Boolean(details?.DetailsContent) || files.length > 0,
    updatedAt: iso(details?.UpdatedDate || details?.CreatedDate),
  };
  if (audience === "owner") dto.updatedBy = details?.UpdatedBy ?? null;
  return dto;
};

class LabDetailsService {
  async requireLab(labIdOrCode, { activeOnly = false } = {}) {
    const lab = await labDetailsRepository.findLab(labIdOrCode);
    if (!lab) throw new NotFoundError("Lab not found");
    if (activeOnly && String(lab.Status || "").toLowerCase() !== "active") throw new NotFoundError("Lab not found");
    return lab;
  }

  async getDetails(labIdOrCode, { audience = "public" } = {}) {
    const lab = await this.requireLab(labIdOrCode, { activeOnly: audience !== "owner" });
    const [details, files] = await Promise.all([
      labDetailsRepository.getDetails(lab.LabId),
      labDetailsRepository.listFiles(lab.LabId),
    ]);
    return toDetailsDto(lab, details, files, audience);
  }

  /** Short description + detailed content. Lab price and runtime settings are not touched. */
  async saveDetails(labIdOrCode, body, ownerId) {
    const lab = await this.requireLab(labIdOrCode);
    if (!body || typeof body !== "object") throw new ValidationError("Request body is required");
    const shortDescription = sanitizeShortDescription(body.shortDescription);
    const detailsContent = sanitizeDetailsContent(body.detailsContent);
    await labDetailsRepository.saveDetails(lab.LabId, { shortDescription, detailsContent, updatedBy: ownerId });
    return this.getDetails(lab.LabCode, { audience: "owner" });
  }

  async #store(lab, file, fileId) {
    const meta = validateLabDocument(file);
    const storage = getLabDocsStorage();
    const storageKey = storageKeyFor(lab.LabId, fileId, meta.ext);
    await storage.put(storageKey, file.buffer, meta.mimeType);
    return {
      ...meta,
      driver: storage.driver,
      storageKey,
      sha256: crypto.createHash("sha256").update(file.buffer).digest("hex"),
    };
  }

  /** Adds supporting files. Every file is validated before anything is stored. */
  async addFiles(labIdOrCode, files, ownerId) {
    const lab = await this.requireLab(labIdOrCode);
    const list = Array.isArray(files) ? files : [];
    if (!list.length) throw new ValidationError("No file uploaded");
    list.forEach((f) => validateLabDocument(f));
    const existing = await labDetailsRepository.countFiles(lab.LabId);
    if (existing + list.length > LAB_DOC_MAX_FILES_PER_LAB) {
      throw new ValidationError(
        `A lab can have at most ${LAB_DOC_MAX_FILES_PER_LAB} supporting files (it has ${existing}).`,
        "TOO_MANY_FILES",
      );
    }
    const added = [];
    for (const file of list) {
      const fileId = crypto.randomUUID();
      const stored = await this.#store(lab, file, fileId);
      try {
        await labDetailsRepository.insertFile({ fileId, labDbId: lab.LabId, uploadedBy: ownerId, ...stored });
      } catch (err) {
        // Metadata could not be written: do not leave an orphaned object behind.
        await getLabDocsStorage(stored.driver).remove(stored.storageKey).catch(() => {});
        throw err;
      }
      added.push(fileId);
    }
    const details = await this.getDetails(lab.LabCode, { audience: "owner" });
    return { ...details, addedFileIds: added };
  }

  /** Replaces one file's content. The old object is removed only after the new one is recorded. */
  async replaceFile(labIdOrCode, fileId, file, ownerId) {
    const lab = await this.requireLab(labIdOrCode);
    const current = await labDetailsRepository.getFile(lab.LabId, fileId);
    if (!current) throw new NotFoundError("File not found");
    const previous = { driver: current.StorageDriver, key: current.StorageKey };
    // A new object id per version: the old object stays readable until the row points elsewhere.
    const stored = await this.#store(lab, file, crypto.randomUUID());
    const updated = await labDetailsRepository.replaceFile(lab.LabId, fileId, { uploadedBy: ownerId, ...stored });
    if (!updated) {
      await getLabDocsStorage(stored.driver).remove(stored.storageKey).catch(() => {});
      throw new NotFoundError("File not found");
    }
    await getLabDocsStorage(previous.driver).remove(previous.key).catch((err) =>
      console.warn(`[LabDetailsService] old file object not removed (${previous.key}): ${err.message}`),
    );
    return this.getDetails(lab.LabCode, { audience: "owner" });
  }

  async removeFile(labIdOrCode, fileId) {
    const lab = await this.requireLab(labIdOrCode);
    const current = await labDetailsRepository.getFile(lab.LabId, fileId);
    if (!current) throw new NotFoundError("File not found");
    await labDetailsRepository.deleteFile(lab.LabId, fileId);
    await getLabDocsStorage(current.StorageDriver).remove(current.StorageKey).catch((err) =>
      console.warn(`[LabDetailsService] file object not removed (${current.StorageKey}): ${err.message}`),
    );
    return this.getDetails(lab.LabCode, { audience: "owner" });
  }

  /** Bytes + metadata of one file. Public callers only reach files of active labs. */
  async readFile(labIdOrCode, fileId, { audience = "public" } = {}) {
    const lab = await this.requireLab(labIdOrCode, { activeOnly: audience !== "owner" });
    const row = await labDetailsRepository.getFile(lab.LabId, fileId);
    if (!row) throw new NotFoundError("File not found");
    const body = await getLabDocsStorage(row.StorageDriver).get(row.StorageKey);
    if (!body) throw new NotFoundError("File content is no longer available");
    return { file: toFileDto(row), body };
  }

  /** Best-effort removal of every stored document of a lab that is being deleted. */
  async purgeLab(labIdOrCode) {
    const lab = await labDetailsRepository.findLab(labIdOrCode);
    if (!lab) return;
    const files = await labDetailsRepository.listFiles(lab.LabId).catch(() => []);
    for (const row of files) {
      await getLabDocsStorage(row.StorageDriver).remove(row.StorageKey).catch(() => {});
    }
    await labDetailsRepository.deleteAllForLab(lab.LabId).catch(() => {});
  }
}

export const labDetailsService = new LabDetailsService();
