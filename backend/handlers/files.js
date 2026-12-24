import path from "path";
import { ok } from "../lib/apigw.js";
import { badRequest, notFound, HttpError } from "../lib/errors.js";
import { authorizeLabSession } from "../lib/sessionAccess.js";
import { toWorkspacePath } from "../lib/workspacePath.js";
import { canUseContainerWorkspace, isWorkspaceReady, isWorkspaceSwitching } from "../lib/workspaceState.js";
import {
  listFilesShared,
  getFile,
  upsertFile,
  deleteFile,
  renameFile,
  cacheFileContent,
} from "../services/fileRepository.js";
import { readFromContainer, readBinaryFromContainer } from "../services/containerClient.js";
import { validateFile } from "../utils/validation.js";

const languageFromPath = (filePath) => {
  const lower = String(filePath || "").toLowerCase();
  const base = lower.split("/").pop() || "";
  if (base === "dockerfile" || base.startsWith("dockerfile.")) return "dockerfile";
  if (base === "jenkinsfile") return "groovy";
  if (base === "makefile") return "makefile";
  if (lower.endsWith(".py")) return "python";
  if (lower.endsWith(".js") || lower.endsWith(".jsx") || lower.endsWith(".mjs") || lower.endsWith(".cjs")) return "javascript";
  if (lower.endsWith(".ts") || lower.endsWith(".tsx")) return "typescript";
  if (lower.endsWith(".java")) return "java";
  if (lower.endsWith(".c") || lower.endsWith(".h")) return "c";
  if (lower.endsWith(".cpp") || lower.endsWith(".cc") || lower.endsWith(".cxx") || lower.endsWith(".hpp")) return "cpp";
  if (lower.endsWith(".php")) return "php";
  if (lower.endsWith(".dart")) return "dart";
  if (lower.endsWith(".r")) return "r";
  if (lower.endsWith(".m")) return "matlab";
  if (lower.endsWith(".cshtml") || lower.endsWith(".razor")) return "razor";
  if (lower.endsWith(".cs")) return "csharp";
  if (lower.endsWith(".html")) return "html";
  if (lower.endsWith(".css") || lower.endsWith(".scss")) return "css";
  if (lower.endsWith(".json")) return "json";
  if (lower.endsWith(".xml")) return "xml";
  if (lower.endsWith(".yml") || lower.endsWith(".yaml")) return "yaml";
  if (lower.endsWith(".tf") || lower.endsWith(".tfvars") || lower.endsWith(".hcl")) return "hcl";
  if (lower.endsWith(".sql")) return "sql";
  if (lower.endsWith(".groovy")) return "groovy";
  if (lower.endsWith(".ini") || lower.endsWith(".conf") || lower.endsWith(".cfg")) return "ini";
  if (lower.endsWith(".sh") || lower.endsWith(".bash") || lower.endsWith(".zsh") || lower.endsWith(".bats")) return "shell";
  return "plaintext";
};

const getSessionId = (event) =>
  event.headers?.["x-session-id"] ||
  event.queryStringParameters?.sessionId ||
  event.body?.sessionId;

const assertSessionAccess = async (event) => {
  const sessionId = getSessionId(event);
  const { session, dbSession } = await authorizeLabSession(event.auth, sessionId);
  if (!session) throw notFound("Session not found");
  return { sessionId, session, dbSession };
};

// Lab sessions in these states can no longer change their workspace.
const ENDED_DB_STATUSES = new Set(["STOPPING", "STOPPED", "EXPIRED", "COMPLETED", "FAILED", "TERMINATED"]);
const ENDED_RUNTIME_STATUSES = new Set(["stopping", "stopped", "expired", "completed", "failed", "terminated"]);

/**
 * Workspace writes (save / upload / delete / rename) need an owned (checked by
 * authorizeLabSession) and still-active session. The frontend disables these actions while the
 * workspace loads; this is the server-side guard for ended, failed or expired sessions.
 * Saves while the starter bootstrap still runs remain allowed: they are kept in the session store
 * (syncPending) and replayed over the starter files when the bootstrap finishes.
 */
export const assertWorkspaceWritable = ({ session, dbSession }) => {
  const dbStatus = String(dbSession?.Status || "").toUpperCase();
  const runtimeStatus = String(session?.status || "").toLowerCase();
  const bootstrap = String(session?.bootstrapState || "").toUpperCase();
  if (bootstrap === "FAILED") {
    throw new HttpError("The lab workspace failed to initialize. Restart the lab to change files.", 409, { code: "WORKSPACE_FAILED", retryable: false });
  }
  if (ENDED_DB_STATUSES.has(dbStatus) || ENDED_RUNTIME_STATUSES.has(runtimeStatus)) {
    throw new HttpError("This lab session has ended. Start the lab again to change files.", 409, { code: "SESSION_NOT_ACTIVE", retryable: false });
  }
  const sessionId = session?.sessionId || dbSession?.SessionId;
  if (sessionId && isWorkspaceSwitching(sessionId)) {
    throw new HttpError("The .NET project is being switched. Try again when the switch has finished.", 409, { code: "WORKSPACE_SWITCHING", retryable: true });
  }
};

const requireWorkspacePath = (filePath) => toWorkspacePath(filePath).workspacePath;

const FILES_LIST_TIMEOUT_MS = Number(process.env.FILES_LIST_TIMEOUT_MS || 20000);
const LIST_TIMED_OUT = Symbol("list-timed-out");

export const filesListHandler = async (event) => {
  const NO_CACHE_HEADERS = {
    "Cache-Control": "no-cache, no-store, must-revalidate",
    "Pragma": "no-cache",
    "Expires": "0"
  };
  const { sessionId, session } = await assertSessionAccess(event);
  const ready = isWorkspaceReady(session) || !session?.taskArn;
  const bootstrapState = String(session?.bootstrapState || (ready ? "READY" : "NOT_STARTED")).toUpperCase();
  const refresh = ["1", "true"].includes(String(event.queryStringParameters?.refresh || ""));

  // Bounded wait: the container/SSM listing can take minutes when the runtime is slow. The
  // lookup keeps running in the background (and fills the cache); the request returns in time.
  let timer;
  const shared = listFilesShared(sessionId, { refresh });
  const outcome = await Promise.race([
    shared,
    new Promise((resolve) => { timer = setTimeout(() => resolve(LIST_TIMED_OUT), FILES_LIST_TIMEOUT_MS); }),
  ]).catch((err) => ({ error: err })).finally(() => clearTimeout(timer));
  if (outcome === LIST_TIMED_OUT) shared.catch(() => {});

  const strip = (list) => (list || []).map(({ content, ...rest }) => rest);

  if (outcome?.error?.code === "STARTER_FETCH_FAILED") {
    // A real S3 failure is reported as such, never as an empty workspace.
    console.error(`[filesListHandler] starter files unavailable for session ${sessionId}: ${outcome.error.message}`);
    return {
      statusCode: 502,
      headers: { ...NO_CACHE_HEADERS, "Retry-After": "5" },
      body: { success: false, retryable: true, code: "STARTER_FILES_UNAVAILABLE", message: outcome.error.message, bootstrapState },
    };
  }

  if (outcome === LIST_TIMED_OUT || outcome?.error) {
    const cached = session?.files;
    if (cached?.length) {
      return ok({ files: strip(cached), stale: true, ready, bootstrapState }, 200, NO_CACHE_HEADERS);
    }
    const reason = outcome === LIST_TIMED_OUT ? "The lab workspace is still loading." : (outcome.error?.message || "Could not read the lab workspace.");
    console.warn(`[filesListHandler] list ${outcome === LIST_TIMED_OUT ? "timed out" : "failed"} for session ${sessionId}: ${reason}`);
    return {
      statusCode: 503,
      headers: { ...NO_CACHE_HEADERS, "Retry-After": "3" },
      body: { success: false, retryable: true, code: outcome === LIST_TIMED_OUT ? "WORKSPACE_LOADING" : "WORKSPACE_LIST_FAILED", message: reason, bootstrapState },
    };
  }

  // Omit bodies from the tree payload; content is served via /files/content
  return ok({
    files: strip(outcome),
    ready,
    bootstrapState,
  }, 200, NO_CACHE_HEADERS);
};

export const filesContentHandler = async (event) => {
  const { sessionId, session } = await assertSessionAccess(event);
  const filePath = requireWorkspacePath(event.queryStringParameters?.path);
  const forceFresh = event.queryStringParameters?.fresh === "1" || event.queryStringParameters?.fresh === "true";

  const NO_CACHE_HEADERS = {
    "Cache-Control": "no-cache, no-store, must-revalidate",
    "Pragma": "no-cache",
    "Expires": "0"
  };

  // Serve the cached body unless fresh was requested. Content that is saved but not yet in the
  // container (syncPending) is always served from the cache: the container copy is older.
  const cached = session?.files?.find((f) => f.path === filePath);
  const suspiciousEmptyXml =
    typeof cached?.content === "string" &&
    cached.content.trim() === "" &&
    /\/res\/.+\.xml$/i.test(filePath || "");
  const cacheUsable = cached && typeof cached.content === "string" && !suspiciousEmptyXml;
  if (cacheUsable && (!forceFresh || cached.syncPending || !canUseContainerWorkspace(session))) {
    return ok({
      path: filePath,
      content: cached.content,
      language: cached.language || languageFromPath(filePath),
      rev: cached.rev ?? 0,
    }, 200, NO_CACHE_HEADERS);
  }

  // Never read the container while the starter bootstrap is still extracting over it.
  if (canUseContainerWorkspace(session)) {
    try {
      const containerContent = await readFromContainer(session, filePath);
      if (containerContent !== null) {
        // If a save landed while we were reading, the saved content is returned instead.
        const record = await cacheFileContent(
          sessionId,
          { path: filePath, content: containerContent, language: languageFromPath(filePath) },
          { expectedRev: cached?.rev ?? 0 },
        );
        return ok({
          path: filePath,
          content: record.content,
          language: record.language,
        }, 200, NO_CACHE_HEADERS);
      }
    } catch (err) {
      console.warn("[filesContentHandler] Failed to read container file content:", err.message);
    }
  }

  // Use fileRepository getFile which utilizes fast in-memory fileContentCache (< 1ms)!
  const file = await getFile(sessionId, filePath);
  if (!file) throw notFound("File not found");

  return ok({
    path: file.path,
    content: file.content ?? "",
    language: file.language,
  }, 200, NO_CACHE_HEADERS);
};

export const filesSaveHandler = async (event) => {
  const { sessionId, session, dbSession } = await assertSessionAccess(event);
  assertWorkspaceWritable({ session, dbSession });
  const { path: rawPath, content, name, language } = event.body || {};
  const filePath = requireWorkspacePath(rawPath);
  if (content === undefined || content === null) {
    throw badRequest("content is required (refusing to overwrite with undefined)");
  }
  // Empty Android resource XML breaks Gradle with "Premature end of file"
  if (
    typeof content === "string" &&
    content.trim() === "" &&
    /\/res\/.+\.xml$/i.test(filePath)
  ) {
    throw badRequest(
      "Refusing to save empty Android resource XML (this breaks the build). Open the file, restore its content, then save."
    );
  }

  // Enforce runtime-specific validation before saving/uploading
  const validation = validateFile(filePath, content, session?.labType || session?.labId);
  if (!validation.valid) {
    throw badRequest(validation.error);
  }

  let record;
  try {
    record = await upsertFile(sessionId, { path: filePath, content, name, language });
  } catch (err) {
    if (err.code === "SAVE_SYNC_FAILED") {
      throw new HttpError(err.message, 502, { code: "SAVE_SYNC_FAILED", retryable: true, path: filePath });
    }
    if (err.code === "WORKSPACE_STATE_TOO_LARGE") {
      // Nothing was written; the editor keeps the change as unsaved.
      throw new HttpError(err.message, 413, { code: "WORKSPACE_STATE_TOO_LARGE", retryable: false, path: filePath });
    }
    throw err;
  }
  return ok({ message: "File saved successfully", path: filePath, rev: record?.rev ?? null });
};

export const filesDeleteHandler = async (event) => {
  const { sessionId, session, dbSession } = await assertSessionAccess(event);
  assertWorkspaceWritable({ session, dbSession });
  const filePath = requireWorkspacePath(event.queryStringParameters?.path);

  console.log(`[filesDeleteHandler] Deleting file: sessionId=${sessionId}, filePath=${filePath}`);

  // deleteFile also removes the file from the container (once; it used to be deleted twice).
  try {
    await deleteFile(sessionId, filePath);
  } catch (e) {
    console.warn("deleteFile error (ignoring):", e.message);
  }

  return ok({ message: "File deleted successfully" });
};

export const filesRenameHandler = async (event) => {
  const { sessionId, session, dbSession } = await assertSessionAccess(event);
  assertWorkspaceWritable({ session, dbSession });
  const { oldPath, newPath } = event.body || {};

  if (!oldPath || !newPath) throw badRequest("oldPath and newPath are required");
  const from = requireWorkspacePath(oldPath);
  const to = requireWorkspacePath(newPath);
  if (from === to) return ok({ message: "No change", oldPath: from, newPath: to });
  const newName = to.split("/").pop();
  if (!newName || /[<>:"|?*\u0000-\u001f]/.test(newName)) {
    throw badRequest("Invalid file or folder name");
  }

  if (session?.status !== "running") {
    throw badRequest("Session is not running");
  }
  if (session?.taskArn && !isWorkspaceReady(session)) {
    throw new HttpError("The lab workspace is still initializing. Try again in a moment.", 409, { code: "WORKSPACE_INITIALIZING", retryable: true });
  }

  const updatedFiles = await renameFile(sessionId, from, to);

  return ok({ message: "Renamed successfully", oldPath: from, newPath: to, files: updatedFiles });
};

export const filesDownloadHandler = async (event) => {
  const { sessionId, session } = await assertSessionAccess(event);
  const filePath = requireWorkspacePath(event.queryStringParameters?.path);

  if (session?.status === "running") {
    try {
      const buffer = await readBinaryFromContainer(session, filePath);
      if (buffer) {
        return {
          statusCode: 200,
          headers: {
            "Content-Type": "application/octet-stream",
            "Content-Disposition": `attachment; filename="${path.basename(filePath)}"`,
            "Content-Length": buffer.length.toString(),
            "Access-Control-Allow-Origin": "*",
          },
          body: buffer,
        };
      }
    } catch (err) {
      console.warn("[filesDownloadHandler] Failed to download container file:", err.message);
    }
  }
  throw notFound("File not found or session not running");
};
