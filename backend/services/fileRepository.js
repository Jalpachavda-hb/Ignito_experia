import fs from "fs";
import path from "path";
import zlib from "zlib";
import { getSession, updateSession } from "./sessionRepository.js";
import {
  getFilesFromContainer,
  getFileContentFromContainer,
  saveToContainer,
  deleteFromContainer,
  renameInContainer,
  getPresignedUrl,
  getStarterAssetKey,
} from "./containerClient.js";
import labSessionRepository from "../repositories/LabSessionRepository.js";
import { ENV } from "../config/env.js";
import userWorkspaceService from "./UserWorkspaceService.js";
import { resolveInsideWorkspace } from "../lib/workspacePath.js";
import { canUseContainerWorkspace, isWorkspaceReady, withSessionLock } from "../lib/workspaceState.js";

// Dynamically resolve the parent directory of backend as the local workspace root
const getLocalWorkspaceRoot = () => {
  if (process.env.LAB_WORKSPACE) {
    return path.join(process.env.LAB_WORKSPACE, "workspace");
  }
  return path.join(path.resolve(process.cwd(), ".."), "workspace");
};

const getLocalFilePath = (filePath) => {
  return resolveInsideWorkspace(getLocalWorkspaceRoot(), filePath).absolute;
};


// downloadFile, extractTar, and bootstrapLocalWorkspace helper functions were refactored and moved to WorkspaceBootstrapService.

const scanLocalFiles = (dir, baseDir = dir) => {
  let results = [];
  if (!fs.existsSync(dir)) return results;
  
  let list;
  try {
    list = fs.readdirSync(dir);
  } catch (err) {
    console.error(`Error reading directory ${dir}:`, err.message);
    return results;
  }

  // Repo-level folders that must never appear as student lab workspace files.
  const ignored = [
    ".git",
    "node_modules",
    "backend",
    "vlab_admin",
    "ignito_Experia_Main_Dashboard",
    "ignito_experia_main_dashboard",
    "__pycache__",
    ".gradle",
    "intermediates",
    "generated",
    "tmp",
    "kotlin",
    ".tanstack",
    "sitecustomize.py",
  ];

  for (const file of list) {
    if (ignored.includes(file)) continue;
    const fullPath = path.join(dir, file);
    
    let stat;
    try {
      stat = fs.statSync(fullPath);
    } catch (e) {
      continue;
    }

    if (stat.isDirectory()) {
      results = results.concat(scanLocalFiles(fullPath, baseDir));
    } else {
      const relPath = "/workspace/" + path.relative(baseDir, fullPath).replace(/\\/g, "/");
      const ext = file.split(".").pop()?.toLowerCase();
      
      let language = "plaintext";
      if (ext === "py") language = "python";
      else if (ext === "java") language = "java";
      else if (ext === "cs") language = "csharp";
      else if (ext === "cshtml") language = "razor";
      else if (ext === "sh") language = "shell";
      else if (ext === "json") language = "json";
      else if (ext === "html") language = "html";
      else if (ext === "css") language = "css";
      else if (ext === "xml") language = "xml";
      else if (ext === "gradle") language = "groovy";
      else if (ext === "properties") language = "properties";

      let content = "";
      if (stat.size < 500 * 1024) {
        try {
          content = fs.readFileSync(fullPath, "utf8");
        } catch (_) {}
      }

      results.push({
        name: file,
        path: relPath, // e.g. /workspace/filename.py
        type: "file",
        language,
        content,
      });
    }
  }
  return results;
};

const filterDotnetFiles = (files, session) => {
  const labId = (session?.labId || "").toLowerCase();
  const labType = (session?.labType || "").toLowerCase();
  const isDotnet = labType === "dotnet" || labId === "dotnet-lab" || labId.includes("dotnet");

  if (!isDotnet) return files;

  return files.filter(file => {
    const pathLower = (file.path || "").toLowerCase();
    const nameLower = (file.name || "").toLowerCase();

    // 1. Hide build artifacts, binary outputs and IDE metadata
    if (
      pathLower.includes("/obj/") ||
      pathLower.includes("/bin/") ||
      pathLower.includes("/properties/") ||
      pathLower.includes("/.vs/") ||
      pathLower.includes("/.idea/")
    ) {
      return false;
    }

    // 2. Hide static libraries and assets in wwwroot (bootstrap, jquery, etc.)
    if (
      pathLower.includes("/wwwroot/lib/") ||
      pathLower.includes("/wwwroot/favicon.ico")
    ) {
      return false;
    }

    // 3. Hide project files and build configurations
    if (
      nameLower.endsWith(".csproj") ||
      nameLower.endsWith(".sln") ||
      nameLower.endsWith(".suo") ||
      nameLower.endsWith(".user")
    ) {
      return false;
    }

    // 4. Hide package restore/build manifests
    if (
      nameLower === "appsettings.json" ||
      nameLower === "appsettings.development.json" ||
      nameLower === "project.assets.json" ||
      nameLower.endsWith(".nuget.g.props") ||
      nameLower.endsWith(".nuget.g.targets") ||
      nameLower === "project.nuget.cache"
    ) {
      return false;
    }

    // 5. Hide map files
    if (nameLower.endsWith(".map")) {
      return false;
    }

    // 6. Hide licenses and readmes
    if (
      nameLower === "license" ||
      nameLower === "license.txt" ||
      nameLower === "readme.md"
    ) {
      return false;
    }

    // 7. Hide boilerplate MVC helpers that students do not edit
    if (
      nameLower === "_viewimports.cshtml" ||
      nameLower === "_viewstart.cshtml" ||
      nameLower === "_validationscriptspartial.cshtml"
    ) {
      return false;
    }

    return true;
  });
};

const detectLanguageFromPath = (filePath) => {
  const base = (String(filePath || "").split("/").pop() || "").toLowerCase();
  if (base === "dockerfile" || base.startsWith("dockerfile.")) return "dockerfile";
  if (base === "jenkinsfile") return "groovy";
  if (base === "makefile") return "makefile";
  const ext = base.includes(".") ? base.split(".").pop() || "" : "";
  if (["js", "jsx", "mjs", "cjs"].includes(ext)) return "javascript";
  if (["ts", "tsx"].includes(ext)) return "typescript";
  if (ext === "java") return "java";
  if (["c", "h"].includes(ext)) return "c";
  if (["cpp", "cc", "cxx", "hpp"].includes(ext)) return "cpp";
  if (ext === "php") return "php";
  if (ext === "dart") return "dart";
  if (ext === "r") return "r";
  if (ext === "m") return "matlab";
  if (ext === "cs") return "csharp";
  if (ext === "cshtml" || ext === "razor") return "razor";
  if (["sh", "bash", "zsh", "bats"].includes(ext)) return "shell";
  if (ext === "gradle" || ext === "groovy") return "groovy";
  if (ext === "properties" || ext === "ini" || ext === "conf" || ext === "cfg") return "ini";
  if (ext === "xml") return "xml";
  if (ext === "json") return "json";
  if (ext === "yml" || ext === "yaml") return "yaml";
  if (["tf", "tfvars", "hcl"].includes(ext)) return "hcl";
  if (ext === "sql") return "sql";
  if (ext === "html") return "html";
  if (ext === "css" || ext === "scss") return "css";
  if (ext === "md") return "markdown";
  if (["txt", "csv", "log"].includes(ext)) return "text";
  if (ext === "py") return "python";
  if (ext === "ipynb") return "json";
  return "plaintext";
};

const BINARY_EXTENSIONS = new Set([
  "png", "jpg", "jpeg", "gif", "ico", "webp", "bmp", "svgz", "pdf",
  "jar", "aar", "war", "class", "so", "dll", "exe", "zip", "tar", "gz", "tgz", "7z",
  "jks", "keystore", "apk", "aab", "ttf", "otf", "woff", "woff2", "mp3", "mp4", "wav",
]);
const isBinaryExt = (name) => BINARY_EXTENSIONS.has((String(name).split(".").pop() || "").toLowerCase());

const cloneFileRecord = (f) => ({
  name: f.name,
  path: f.path,
  type: f.type,
  language: f.language,
  content: typeof f.content === "string" ? f.content : "",
  size: f.size ?? (typeof f.content === "string" ? Buffer.byteLength(f.content) : 0),
});

const errorWithCode = (message, code, extra = {}) => Object.assign(new Error(message), { code, ...extra });

// ---------------------------------------------------------------------------------------------
// S3 starter templates
//
// Each starter template is ONE gzip tarball in the lab-files bucket (see getStarterAssetKey):
//   lab-assets/android/starter/latest.tar.gz
//   lab-assets/dotnet/console-snippet/latest.tar.gz
//   lab-assets/dotnet/mvc/latest.tar.gz
//   lab-assets/datascience/notebook/latest.tar.gz
// Student edits are NOT written to S3 (session store + container + MySQL user_lab_workspaces).
// ---------------------------------------------------------------------------------------------

/** Minimal tar reader: ustar prefix, GNU long names ('L') and pax 'path' records ('x'). */
export const parseTarEntries = (tar) => {
  const entries = [];
  let offset = 0;
  let longName = null;
  let paxPath = null;
  const readStr = (buf, start, end) => buf.subarray(start, end).toString("utf8").replace(/\0.*$/s, "");
  while (offset + 512 <= tar.length) {
    const header = tar.subarray(offset, offset + 512);
    if (header.every((b) => b === 0)) break;
    let name = readStr(header, 0, 100);
    const magic = readStr(header, 257, 263);
    const prefix = magic.startsWith("ustar") ? readStr(header, 345, 500) : "";
    if (prefix) name = `${prefix}/${name}`;
    const size = parseInt(readStr(header, 124, 136).trim() || "0", 8) || 0;
    const typeflag = String.fromCharCode(header[156]);
    const dataStart = offset + 512;
    const data = tar.subarray(dataStart, dataStart + size);
    offset = dataStart + Math.ceil(size / 512) * 512;

    if (typeflag === "L") { longName = data.toString("utf8").replace(/\0.*$/s, ""); continue; }
    if (typeflag === "x") {
      const match = /\d+ path=([^\n]*)\n/.exec(data.toString("utf8"));
      paxPath = match ? match[1] : null;
      continue;
    }
    if (typeflag === "g") continue;
    const fullName = paxPath || longName || name;
    longName = null;
    paxPath = null;
    if (typeflag === "0" || typeflag === "\0" || typeflag === "7") {
      entries.push({ name: fullName, size, data });
    }
  }
  return entries;
};

const STARTER_CACHE_TTL_MS = Number(process.env.STARTER_CACHE_TTL_MS || 10 * 60 * 1000);
// key -> { at, files }   (templates are shared by every student of a lab; "latest" can be republished)
const s3StarterCache = new Map();
const s3StarterInFlight = new Map();

const downloadStarterTemplate = async (bucket, key) => {
  const t0 = Date.now();
  const presignedUrl = await getPresignedUrl(bucket, key, 3600);
  let res;
  try {
    res = await fetch(presignedUrl);
  } catch (err) {
    throw errorWithCode(`Could not reach S3 for starter files: ${err.message}`, "STARTER_FETCH_FAILED");
  }
  if (res.status === 404) {
    console.warn(`[fileRepository] Starter template s3://${bucket}/${key} does not exist (HTTP 404)`);
    return [];
  }
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    const awsCode = /<Code>([^<]+)<\/Code>/.exec(body)?.[1] || `HTTP ${res.status}`;
    console.error(`[fileRepository] Starter template download failed for s3://${bucket}/${key}: ${awsCode}`);
    throw errorWithCode(`Starter files could not be downloaded (${awsCode}).`, "STARTER_FETCH_FAILED", { awsCode });
  }
  const buf = Buffer.from(await res.arrayBuffer());
  let tar;
  try {
    tar = zlib.gunzipSync(buf);
  } catch (err) {
    throw errorWithCode(`Starter archive is not a valid .tar.gz: ${err.message}`, "STARTER_FETCH_FAILED");
  }
  const files = [];
  for (const entry of parseTarEntries(tar)) {
    const rawName = entry.name.replace(/^\.\//, "");
    if (!rawName || rawName.endsWith("/")) continue;
    const fileName = rawName.split("/").pop();
    const filePath = "/workspace/" + rawName;
    files.push({
      name: fileName,
      path: filePath,
      type: "file",
      language: detectLanguageFromPath(filePath),
      content: !isBinaryExt(fileName) && entry.size < 500 * 1024 ? entry.data.toString("utf8") : "",
      size: entry.size,
    });
  }
  console.log(`[fileRepository] [TIMING] starter s3://${bucket}/${key}: ${files.length} files, ${buf.length} bytes, ${Date.now() - t0} ms`);
  return files;
};

export const clearStarterCache = () => {
  s3StarterCache.clear();
  s3StarterInFlight.clear();
};

/**
 * Starter files for the session's template. [] when the lab has no template or the template does
 * not exist. Throws code STARTER_FETCH_FAILED on a real S3/network failure (never "empty").
 */
export const fetchStarterFilesFromS3 = async (session) => {
  if (session && !session.dotnetSubtype && session.sessionId) {
    try {
      const dbSess = await labSessionRepository.getSessionById(session.sessionId);
      if (dbSess?.Subtype) session.dotnetSubtype = dbSess.Subtype;
    } catch (_) {}
  }
  const key = getStarterAssetKey(session);
  if (!key) return [];

  const hit = s3StarterCache.get(key);
  if (hit && Date.now() - hit.at < STARTER_CACHE_TTL_MS) return hit.files.map(cloneFileRecord);

  const bucket = ENV.testCasesBucket || "vlab-dev-lab-files-0kdrg0q8";
  let pending = s3StarterInFlight.get(key);
  if (!pending) {
    pending = downloadStarterTemplate(bucket, key)
      .then((files) => {
        s3StarterCache.set(key, { at: Date.now(), files: files.map(cloneFileRecord) });
        return files;
      })
      .finally(() => s3StarterInFlight.delete(key));
    s3StarterInFlight.set(key, pending);
  }
  const files = await pending;
  return files.map(cloneFileRecord);
};

// ---------------------------------------------------------------------------------------------
// Session file records
//
// session.files holds the workspace tree. Entries written through the IDE carry:
//   savedAt      when the student saved it          rev   per-path save counter
//   syncPending  true while the container does not have this content yet (saved before the
//                workspace was READY, or the container write failed). The bootstrap replays
//                these into the container when it finishes.
// session.filesIndexed = true once the tree was listed from a READY container; afterwards the
// tree is maintained by save/delete/rename and only re-listed on an explicit refresh.
// ---------------------------------------------------------------------------------------------

// ---------------------------------------------------------------------------------------------
// DynamoDB item-size safety
//
// session.files lives inside ONE DynamoDB item (400 KB hard limit, including every other session
// attribute). DynamoDB rejects an oversized UpdateItem as a whole (ValidationException), so there
// are no partial writes, but a rejected write after the container was updated would leave the
// store stale. Rule: keep the serialized files array under SESSION_FILES_BUDGET_BYTES by dropping
// CACHED bodies the container already has (re-read on demand). Bodies that exist only here
// (syncPending) are never dropped; if they alone do not fit, the write is refused up front.
// ---------------------------------------------------------------------------------------------
const SESSION_FILES_BUDGET_BYTES = Number(process.env.SESSION_FILES_BUDGET_BYTES || 300 * 1024);
const jsonBytes = (value) => Buffer.byteLength(JSON.stringify(value ?? null));

export const fitFilesToBudget = (files, { keepPath = null, budget = SESSION_FILES_BUDGET_BYTES } = {}) => {
  let size = jsonBytes(files);
  if (size <= budget) return { files, size, evicted: 0 };
  const out = [...files];
  const candidates = out
    .map((f, i) => ({ f, i }))
    .filter(({ f }) => typeof f?.content === "string" && f.content.length > 0 && !f.syncPending)
    .sort((a, b) => (a.f.path === keepPath) - (b.f.path === keepPath) || b.f.content.length - a.f.content.length);
  let evicted = 0;
  for (const { i } of candidates) {
    if (size <= budget) break;
    const { content, ...rest } = out[i];
    out[i] = rest;
    size = jsonBytes(out);
    evicted += 1;
  }
  if (size > budget) {
    throw errorWithCode(
      `The lab's unsynced files (${Math.ceil(size / 1024)} KB) exceed the ${Math.floor(budget / 1024)} KB the session can hold before the lab is ready. Wait until the lab finishes starting, then save again.`,
      "WORKSPACE_STATE_TOO_LARGE",
      { size, budget },
    );
  }
  return { files: out, size, evicted };
};

const isItemTooLarge = (err) =>
  err?.name === "ValidationException" && /size|exceed/i.test(err?.message || "");

/** Write session.files (budget-fitted); DynamoDB size rejections become WORKSPACE_STATE_TOO_LARGE. */
const writeSessionFiles = async (sessionId, files, extra = {}, { keepPath = null } = {}) => {
  const fitted = fitFilesToBudget(files, { keepPath });
  if (fitted.evicted) {
    console.log(`[fileRepository] session ${sessionId}: dropped ${fitted.evicted} cached body(ies) to stay under the item size budget (${Math.ceil(fitted.size / 1024)} KB)`);
  }
  try {
    await updateSession(sessionId, { files: fitted.files, ...extra });
  } catch (err) {
    if (isItemTooLarge(err)) {
      throw errorWithCode("The lab session record is too large to store this change.", "WORKSPACE_STATE_TOO_LARGE", { cause: err.message });
    }
    throw err;
  }
  return fitted.files;
};

/** Kept for callers; the in-memory tree index was removed (the session store is the cache). */
export const invalidateWorkspaceIndex = (_sessionId) => {};

const isUserSaved = (f) => Boolean(f && f.savedAt);

const overlaySaved = (tree, savedEntries) => {
  const byPath = new Map(tree.map((f) => [f.path, f]));
  for (const saved of savedEntries) byPath.set(saved.path, { ...(byPath.get(saved.path) || {}), ...saved });
  return [...byPath.values()];
};

const hasUsableCachedContent = (entry, filePath) =>
  Boolean(entry) &&
  typeof entry.content === "string" &&
  !(entry.content.trim() === "" && /\/res\/.+\.xml$/i.test(filePath || ""));

const labFlags = (session) => {
  const labId = (session?.labId || "").toLowerCase();
  const labType = (session?.labType || "").toLowerCase();
  const isDataScience =
    labType === "datascience" ||
    labType === "data-science" ||
    labId === "data-science-lab" ||
    labId === "datascience-lab";
  return {
    isDotnet: labType === "dotnet" || labId === "dotnet-lab" || labId.includes("dotnet"),
    isDataScience,
  };
};

const hydrateSubtype = async (session, sessionId) => {
  if (session && !session.dotnetSubtype) {
    try {
      const dbSess = await labSessionRepository.getSessionById(sessionId);
      if (dbSess?.Subtype) session.dotnetSubtype = dbSess.Subtype;
    } catch (_) {}
  }
};

const HIDDEN_PATH_FILTER = (file) =>
  file.name !== "run_android_build.sh" &&
  file.name !== "sitecustomize.py" &&
  file.name !== ".bash_history" &&
  !file.path.endsWith("/sitecustomize.py") &&
  !file.path.includes(".vlab_tmp") &&
  !file.path.includes(".tmp") &&
  !file.path.includes("/build/") &&
  !file.path.includes("/.gradle/") &&
  !file.path.includes("/intermediates/") &&
  !file.path.includes("/generated/");

// Concurrent list requests for one session share a single lookup (the editor, refresh button
// and cache-busted retries used to start one container/SSM listing each).
const listInFlight = new Map();

export const listFilesShared = (sessionId, options = {}) => {
  const key = `${sessionId}:${options.refresh ? "r" : ""}`;
  const running = listInFlight.get(key);
  if (running) return running;
  const promise = listFiles(sessionId, options).finally(() => listInFlight.delete(key));
  listInFlight.set(key, promise);
  return promise;
};

const listFromContainer = async (sessionId, session) => {
  const cached = Array.isArray(session.files) ? session.files : [];
  let containerFiles;
  try {
    containerFiles = (await getFilesFromContainer(session)) || [];
  } catch (err) {
    console.error("[listFiles] Container list failed:", err.message);
    // Fall back to the last good cached tree; with nothing cached, report the failure
    // instead of pretending the workspace is empty.
    if (cached.length) return cached;
    throw errorWithCode("Could not read the lab workspace. Please retry.", "WORKSPACE_LIST_FAILED");
  }

  // Merge under the session lock with the LATEST record, so a save that finished while the
  // container was being listed is not dropped.
  return withSessionLock(sessionId, async () => {
    const latest = (await getSession(sessionId)) || session;
    const prev = Array.isArray(latest.files) ? latest.files : [];
    const prevByPath = new Map(prev.map((f) => [f.path, f]));
    const merged = containerFiles.map((file) => {
      const { content, ...rest } = file;
      const before = prevByPath.get(rest.path);
      if (before && typeof before.content === "string") {
        const { name, path: p, type, language, ...meta } = before;
        return { ...rest, ...meta, content: before.content };
      }
      if (typeof content === "string" && content.length < 100000) return { ...rest, content };
      return rest;
    });
    // Saved content the container does not have yet stays visible (never silently dropped).
    const listed = new Set(merged.map((f) => f.path));
    for (const entry of prev) {
      if (entry.syncPending && !listed.has(entry.path)) merged.push(entry);
    }
    try {
      return await writeSessionFiles(sessionId, merged, { filesIndexed: true });
    } catch (e) {
      console.warn(`[listFiles] Failed to update session files cache: ${e.message}`);
      return merged;
    }
  });
};

const syncStartersToLocalDisk = (files) => {
  try {
    const root = getLocalWorkspaceRoot();
    if (!fs.existsSync(root)) return;
    for (const f of files) {
      const localFilePath = getLocalFilePath(f.path);
      if (fs.existsSync(localFilePath)) continue; // never overwrite an existing local file
      fs.mkdirSync(path.dirname(localFilePath), { recursive: true });
      if (typeof f.content === "string") fs.writeFileSync(localFilePath, f.content, "utf8");
    }
  } catch (syncErr) {
    console.warn("[listFiles] Failed to sync S3 starter files to local disk:", syncErr.message);
  }
};

/**
 * Workspace tree for a session.
 *  - READY container: cached tree once indexed (refresh=true re-lists the container).
 *  - Not READY yet:   the S3 starter template (in-memory cache) overlaid with files the student
 *                     already saved. Never touches the container while the bootstrap runs.
 *  - No container (local runs): local disk scan, else S3 starters.
 * Throws WORKSPACE_LIST_FAILED / STARTER_FETCH_FAILED on real failures.
 */
export const listFiles = async (sessionId, options = {}) => {
  const refresh = Boolean(options?.refresh);
  const session = await getSession(sessionId);
  if (!session) return [];
  await hydrateSubtype(session, sessionId);
  const { isDotnet, isDataScience } = labFlags(session);
  const cached = Array.isArray(session.files) ? session.files : [];
  const savedEntries = cached.filter(isUserSaved);

  let tree;
  if (isDataScience) {
    // Data Science-I uses the IDE editor without preloading files from the Jupyter container.
    tree = cached;
  } else if (canUseContainerWorkspace(session)) {
    tree = session.filesIndexed && !refresh ? cached : await listFromContainer(sessionId, session);
  } else if (session.taskArn) {
    // Container exists but the workspace is still bootstrapping (or not up yet).
    const starters = getStarterAssetKey(session) ? await fetchStarterFilesFromS3(session) : [];
    tree = overlaySaved(starters, savedEntries);
  } else {
    // No ECS task: local development runner.
    tree = [];
    if (!isDotnet) {
      try {
        tree = scanLocalFiles(getLocalWorkspaceRoot());
      } catch (err) {
        console.error("[listFiles] Local scan error:", err.message);
      }
    }
    if (tree.length === 0) {
      const starters = await fetchStarterFilesFromS3(session);
      if (starters.length) syncStartersToLocalDisk(starters);
      tree = starters;
    }
    tree = overlaySaved(tree, savedEntries);
  }

  return filterDotnetFiles(tree.filter(HIDDEN_PATH_FILTER), session);
};

const readStarterFile = async (session, filePath) => {
  try {
    const starters = await fetchStarterFilesFromS3(session);
    return starters.find((f) => f.path === filePath) || null;
  } catch (err) {
    console.warn("[getFile] Starter lookup failed:", err.message);
    return null;
  }
};

/** Content of one file. Cached/saved content first, then the READY container, then S3 starters. */
export const getFile = async (sessionId, filePath) => {
  const session = await getSession(sessionId);
  if (!session) return null;
  await hydrateSubtype(session, sessionId);

  const cached = session.files?.find((f) => f.path === filePath);
  if (hasUsableCachedContent(cached, filePath)) {
    return {
      name: cached.name || filePath.split("/").pop(),
      path: filePath,
      type: "file",
      content: cached.content,
      language: cached.language || detectLanguageFromPath(filePath),
    };
  }

  const { isDataScience } = labFlags(session);
  if (canUseContainerWorkspace(session) && !isDataScience) {
    try {
      const content = await getFileContentFromContainer(session, filePath);
      if (content !== null && content !== undefined) {
        return await cacheFileContent(sessionId, { path: filePath, content }, { expectedRev: cached?.rev ?? 0 });
      }
    } catch (err) {
      console.warn("[getFile] Failed to read container file content:", err.message);
    }
  }

  if (!isWorkspaceReady(session) || !session.taskArn) {
    const starter = await readStarterFile(session, filePath);
    if (starter) return starter;
  }

  const files = await listFilesShared(sessionId).catch(() => []);
  return files.find((f) => f.path === filePath) || null;
};

/**
 * Read-through cache fill for content read from the container. Never overwrites content that was
 * saved after the read started (expectedRev) and never writes to long-term storage: a read must
 * not be able to replace newer student code. Returns the authoritative record.
 */
export const cacheFileContent = async (sessionId, fileData, { expectedRev = 0 } = {}) => {
  const filePath = fileData.path;
  const record = {
    name: fileData.name || filePath.split("/").pop(),
    path: filePath,
    type: "file",
    content: fileData.content ?? "",
    language: fileData.language || detectLanguageFromPath(filePath),
  };
  return withSessionLock(sessionId, async () => {
    const session = await getSession(sessionId);
    if (!session) return record;
    const files = Array.isArray(session.files) ? [...session.files] : [];
    const index = files.findIndex((f) => f.path === filePath);
    const current = index >= 0 ? files[index] : null;
    if (current && ((current.rev ?? 0) !== expectedRev || current.syncPending)) {
      // A save landed while we were reading: the saved content wins.
      if (typeof current.content === "string") return { ...record, content: current.content, language: current.language || record.language };
      return record;
    }
    if (index >= 0) files[index] = { ...current, ...record };
    else files.push(record);
    // A cache fill is optional: if it does not fit, the content is simply not cached.
    await writeSessionFiles(sessionId, files).catch((e) => console.warn(`[cacheFileContent] ${e.message}`));
    return record;
  });
};

// MySQL user_lab_workspaces writes are queued per (user, lab, path) so an older save can never
// complete after a newer one.
const mysqlQueues = new Map();
const queueMysql = (key, task) => {
  const previous = mysqlQueues.get(key) || Promise.resolve();
  const next = previous.catch(() => {}).then(task);
  const tail = next.catch((err) => console.warn("[fileRepository] workspace persistence failed:", err?.message));
  mysqlQueues.set(key, tail);
  tail.then(() => { if (mysqlQueues.get(key) === tail) mysqlQueues.delete(key); });
  return next;
};
const persistUserFile = (session, record) => {
  if (labFlags(session).isDotnet || !session?.userId || !session?.labId) return;
  const key = `${session.userId}:${String(session.labId).toLowerCase()}:${record.path}`;
  queueMysql(key, () => userWorkspaceService.saveUserWorkspaceFile(session.userId, session.labId, record));
};

/**
 * Save one file. Order: container (when the workspace is READY) -> session store -> MySQL (queued).
 * Throws when the content could not be stored; throws SAVE_SYNC_FAILED (content kept in the session
 * store with syncPending) when the container could not be updated, so the client keeps it dirty.
 */
export const upsertFile = async (sessionId, fileData) =>
  withSessionLock(sessionId, async () => {
    const t0 = Date.now();
    const session = await getSession(sessionId);
    if (!session) throw errorWithCode("Session not found", "SESSION_NOT_FOUND");

    const files = Array.isArray(session.files) ? [...session.files] : [];
    const index = files.findIndex((f) => f.path === fileData.path);
    const prev = index >= 0 ? files[index] : null;
    const content = fileData.content ?? "";
    const record = {
      ...(prev || {}),
      name: fileData.name || fileData.path.split("/").pop(),
      path: fileData.path,
      type: "file",
      content,
      language: fileData.language || prev?.language || detectLanguageFromPath(fileData.path),
      savedAt: Date.now(),
      rev: (prev?.rev ?? 0) + 1,
      syncPending: Boolean(session.taskArn),
    };

    if (index >= 0) files[index] = record;
    else files.push(record);

    const { isDataScience } = labFlags(session);
    const live = canUseContainerWorkspace(session);
    // Before the workspace is ready (or when Data Science skips container sync) the session store holds the code.
    if (!live || isDataScience) fitFilesToBudget(files, { keepPath: fileData.path });

    let syncError = null;
    if (live && !isDataScience) {
      try {
        await saveToContainer(session, { path: fileData.path, content });
        record.syncPending = false;
      } catch (err) {
        syncError = err;
        console.warn("[upsertFile] Failed to save to container:", err.message);
      }
    }

    await writeSessionFiles(sessionId, files, {}, { keepPath: fileData.path });
    persistUserFile(session, record);
    console.log(`[upsertFile] [TIMING] ${sessionId} ${fileData.path} rev=${record.rev} container=${record.syncPending ? "pending" : "ok"} ${Date.now() - t0} ms`);

    if (syncError) {
      throw errorWithCode(
        `Saved, but the lab workspace could not be updated (${syncError.message}). It will be retried.`,
        "SAVE_SYNC_FAILED",
      );
    }
    return record;
  });

/**
 * Push files saved before the workspace was READY (syncPending) into the container.
 * Called by the bootstrap after the starter archive is extracted. Returns the updated list.
 */
export const replayPendingSaves = async (session, files) => {
  const result = [];
  for (const entry of files || []) {
    if (!entry?.syncPending || typeof entry.content !== "string") {
      result.push(entry);
      continue;
    }
    try {
      await saveToContainer(session, { path: entry.path, content: entry.content });
      result.push({ ...entry, syncPending: false });
    } catch (err) {
      console.warn(`[replayPendingSaves] ${session.sessionId} ${entry.path}: ${err.message}`);
      result.push(entry);
    }
  }
  return result;
};

/**
 * Before a build: make sure every save the store holds is also in the container. Returns the
 * paths that are still not synced (the caller must not build stale code then).
 */
export const syncPendingSavesToContainer = async (sessionId) =>
  withSessionLock(sessionId, async () => {
    const session = await getSession(sessionId);
    if (!session) throw errorWithCode("Session not found", "SESSION_NOT_FOUND");
    const files = Array.isArray(session.files) ? session.files : [];
    if (!files.some((f) => f?.syncPending)) return { synced: 0, pending: [] };
    const updated = await replayPendingSaves(session, files);
    const synced = files.filter((f) => f?.syncPending).length - updated.filter((f) => f?.syncPending).length;
    await writeSessionFiles(sessionId, updated);
    return { synced, pending: updated.filter((f) => f?.syncPending).map((f) => f.path) };
  });

export const deleteFile = async (sessionId, filePath) =>
  withSessionLock(sessionId, async () => {
    const session = await getSession(sessionId);
    if (session?.userId && session?.labId) {
      userWorkspaceService.deleteUserWorkspaceFile(session.userId, session.labId, filePath).catch((err) => {
        console.warn("[deleteFile] Failed to delete from persistent storage:", err.message);
      });
    }
    const currentFiles = (session?.files || []).filter((f) => f.path !== filePath && !f.path.startsWith(`${filePath}/`));
    await writeSessionFiles(sessionId, currentFiles).catch((e) => console.warn(`[deleteFile] ${e.message}`));
    const { isDataScience } = labFlags(session);
    if (canUseContainerWorkspace(session) && !isDataScience) {
      try {
        await deleteFromContainer(session, filePath);
      } catch (err) {
        console.warn("[deleteFile] Failed to delete from container:", err.message);
      }
    }
  });

export const renameFile = async (sessionId, oldPath, newPath) =>
  withSessionLock(sessionId, async () => {
    const session = await getSession(sessionId);
    const newName = newPath.split("/").pop();
    const prefix = oldPath.endsWith("/") ? oldPath : `${oldPath}/`;

    if (session?.userId && session?.labId) {
      userWorkspaceService.renameUserWorkspaceFile(session.userId, session.labId, oldPath, newPath).catch((err) => {
        console.warn("[renameFile] Failed to persist rename to MySQL:", err.message);
      });
    }

    const updatedFiles = (session?.files || []).map((f) => {
      if (f.path === oldPath) {
        return { ...f, path: newPath, name: newName, language: detectLanguageFromPath(newPath) };
      }
      if (f.path.startsWith(prefix)) {
        const nextPath = newPath + f.path.slice(oldPath.length);
        return { ...f, path: nextPath, name: nextPath.split("/").pop(), language: detectLanguageFromPath(nextPath) };
      }
      return f;
    });

    if (!session?.taskArn) {
      try {
        const localFrom = getLocalFilePath(oldPath);
        const localTo = getLocalFilePath(newPath);
        if (fs.existsSync(localFrom)) {
          fs.mkdirSync(path.dirname(localTo), { recursive: true });
          fs.renameSync(localFrom, localTo);
        }
      } catch (e) {
        console.warn("[renameFile] Local disk rename error:", e.message);
      }
    }

    const { isDataScience } = labFlags(session);
    if (canUseContainerWorkspace(session) && !isDataScience) {
      await renameInContainer(session, oldPath, newPath);
    }

    await writeSessionFiles(sessionId, updatedFiles).catch((e) => {
      console.warn("[renameFile] Failed to update session in DB:", e.message);
    });
    return updatedFiles;
  });

export const clearDiskWorkspace = () => {
  try {
    const root = getLocalWorkspaceRoot();
    if (fs.existsSync(root)) {
      const items = fs.readdirSync(root);
      for (const item of items) {
        if ([".git", "node_modules", "backend", "vlab_admin", "ignito_Experia_Main_Dashboard"].includes(item)) {
          continue;
        }
        const itemPath = path.join(root, item);
        try {
          fs.rmSync(itemPath, { recursive: true, force: true });
        } catch (e) {
          console.warn(`[clearDiskWorkspace] Failed to remove ${itemPath}:`, e.message);
        }
      }
      console.log(`[clearDiskWorkspace] Workspace at ${root} cleared`);
    }
  } catch (err) {
    console.warn(`[clearDiskWorkspace] Error clearing local workspace:`, err.message);
  }
};

// Existing retention policy (unchanged): stopping a lab discards its workspace so the next
// session starts from the starter template.
export const clearSessionFiles = (sessionId, session = null) => {
  // Clear disk workspace files so modified files do not persist between sessions
  clearDiskWorkspace();

  // Discard lab changes from persistent storage on lab stop so new session starts fresh
  const labId = (session?.labId || session?.LabId || "").toLowerCase();
  const userId = session?.userId || session?.UserId;
  if (userId && labId) {
    userWorkspaceService.clearUserWorkspace(userId, labId).catch(() => {});
  }
};
