import { getContainerPort, getContainerHost, isDirectContainerMode } from "../lib/labTools.js";
import { ENV } from "../config/env.js";
import { toWorkspacePath } from "../lib/workspacePath.js";
import { updateSession } from "./sessionRepository.js";
import { executeCode } from "./ExecutionService.js";
import { executeViaSsm } from "./executeCommandService.js";
import crypto from "crypto";
import { dotnetStarterKey, normalizeDotnetSubtype } from "./dotnetProjectSwitch.js";
import path from "path";

const activeS3Bootstraps = new Set();

/**
 * Pure Node.js cryptographic helper to generate S3 presigned URLs without AWS CLI.
 */
export const getPresignedUrl = async (bucket, key, ttlSeconds = 3600) => {
  const region = ENV.awsRegion || "ap-south-1";
  const accessKeyId = process.env.AWS_ACCESS_KEY_ID || process.env.AWS_ACCESS_KEY;
  const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY || process.env.AWS_SECRET_KEY;
  const sessionToken = process.env.AWS_SESSION_TOKEN;

  if (!accessKeyId || !secretAccessKey) {
    console.warn("[S3 Presign] AWS credentials not found in env. Falling back to public URL.");
    return `https://${bucket}.s3.${region}.amazonaws.com/${key}`;
  }

  try {
    const datetime = new Date().toISOString().replace(/[:-]/g, "").split(".")[0] + "Z";
    const date = datetime.substring(0, 8);
    const host = `${bucket}.s3.${region}.amazonaws.com`;
    const endpoint = `https://${host}/${key}`;

    const service = "s3";
    const algorithm = "AWS4-HMAC-SHA256";
    const credentialScope = `${date}/${region}/${service}/aws4_request`;

    const queryParams = {
      "X-Amz-Algorithm": algorithm,
      "X-Amz-Credential": `${accessKeyId}/${credentialScope}`,
      "X-Amz-Date": datetime,
      "X-Amz-Expires": ttlSeconds.toString(),
      "X-Amz-SignedHeaders": "host",
    };
    if (sessionToken) {
      queryParams["X-Amz-Security-Token"] = sessionToken;
    }

    const sortedQueryString = Object.keys(queryParams)
      .sort()
      .map(k => `${encodeURIComponent(k)}=${encodeURIComponent(queryParams[k])}`)
      .join("&");

    const canonicalRequest = [
      "GET",
      `/${key}`,
      sortedQueryString,
      `host:${host}\n`,
      "host",
      "UNSIGNED-PAYLOAD"
    ].join("\n");

    const hash = crypto.createHash("sha256").update(canonicalRequest).digest("hex");
    const stringToSign = [
      algorithm,
      datetime,
      credentialScope,
      hash
    ].join("\n");

    const hmac = (key, val) => crypto.createHmac("sha256", key).update(val).digest();
    const kDate = hmac(`AWS4${secretAccessKey}`, date);
    const kRegion = hmac(kDate, region);
    const kService = hmac(kRegion, service);
    const kSigning = hmac(kService, "aws4_request");
    const signature = crypto.createHmac("sha256", kSigning).update(stringToSign).digest("hex");

    return `${endpoint}?${sortedQueryString}&X-Amz-Signature=${signature}`;
  } catch (err) {
    console.error("[S3 Presign] Failed to generate presigned URL:", err.message);
    return `https://${bucket}.s3.${region}.amazonaws.com/${key}`;
  }
};

/**
 * Resolves the private runtime base URL for direct HTTP VPC communication.
 */
const getPrivateBaseUrl = async (session) => {
  const host = getContainerHost(session);
  if (!host) return null;
  const port = (await getContainerPort(session.labId)) || session.containerPort || 8080;
  return `http://${host}:${port}`;
};

/** Dynamic timeout: In direct mode on AWS instance, allow generous timeout (15s); in local dev mode, fail fast (2s) to fall back to SSM. */
const getContainerHttpTimeoutMs = () => {
  if (process.env.CONTAINER_HTTP_TIMEOUT_MS) return Number(process.env.CONTAINER_HTTP_TIMEOUT_MS);
  return isDirectContainerMode() ? 15000 : 2000;
};

/** Shorter timeout for quick workspace file metadata/read/write calls so unreachable HTTP fails over promptly. */
const getFastContainerHttpTimeoutMs = () => {
  if (process.env.CONTAINER_FAST_HTTP_TIMEOUT_MS) return Number(process.env.CONTAINER_FAST_HTTP_TIMEOUT_MS);
  return Math.min(getContainerHttpTimeoutMs(), isDirectContainerMode() ? 5000 : 3500);
};

const HTTP_FAIL_THRESHOLD = isDirectContainerMode() ? 6 : 2;
const HTTP_CIRCUIT_COOLDOWN_MS = Number(process.env.CONTAINER_HTTP_CIRCUIT_MS || 5 * 60 * 1000);
const BASE_URL_UNREACHABLE_TTL_MS = Number(process.env.CONTAINER_UNREACHABLE_TTL_MS || 60 * 1000);
let httpFailCount = 0;
let httpCircuitOpenUntil = 0;
const unreachableBaseUrls = new Map();

export const canUseSsmFallback = () => {
  return process.env.DISABLE_SSM !== "true";
};

const shouldAttemptHttp = (baseUrl = null) => {
  if (process.env.CONTAINER_HTTP_ENABLED === "false") return false;
  // Never short-circuit HTTP when SSM fallback is disabled: HTTP is the only transport.
  if (!canUseSsmFallback()) return true;
  if (baseUrl) {
    const until = unreachableBaseUrls.get(baseUrl);
    if (until && Date.now() < until) return false;
    if (until) unreachableBaseUrls.delete(baseUrl);
  }
  // On AWS instance, direct HTTP communication is always the primary route
  if (isDirectContainerMode()) return true;
  return Date.now() >= httpCircuitOpenUntil;
};

const recordHttpSuccess = (baseUrl = null) => {
  httpFailCount = 0;
  httpCircuitOpenUntil = 0;
  if (baseUrl) unreachableBaseUrls.delete(baseUrl);
};

const isNetworkFailure = (err) => {
  const code = err?.cause?.code || err?.code || "";
  const msg = String(err?.message || "").toLowerCase();
  return (
    ["ECONNREFUSED", "EHOSTUNREACH", "ENETUNREACH", "ETIMEDOUT", "ENOTFOUND", "ECONNRESET"].includes(code) ||
    msg.includes("timed out") ||
    msg.includes("fetch failed") ||
    msg.includes("econnrefused") ||
    msg.includes("ehostunreach") ||
    msg.includes("enetunreach")
  );
};

const recordHttpFailure = (baseUrl = null, err = null) => {
  if (baseUrl && err && isNetworkFailure(err)) {
    unreachableBaseUrls.set(baseUrl, Date.now() + BASE_URL_UNREACHABLE_TTL_MS);
  }
  httpFailCount += 1;
  // Do not disable direct HTTP on AWS instances
  if (!isDirectContainerMode() && httpFailCount >= HTTP_FAIL_THRESHOLD && Date.now() >= httpCircuitOpenUntil) {
    httpCircuitOpenUntil = Date.now() + HTTP_CIRCUIT_COOLDOWN_MS;
    console.warn(
      `[containerClient] Container HTTP unreachable — skipping HTTP for ${Math.round(HTTP_CIRCUIT_COOLDOWN_MS / 1000)}s (using SSM).`,
    );
  }
};

const fetchWithTimeout = async (url, options = {}, timeoutOverrideMs = null) => {
  const timeoutMs = timeoutOverrideMs ?? getContainerHttpTimeoutMs();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (err) {
    if (err?.name === "AbortError") {
      throw new Error(`Container HTTP timed out after ${timeoutMs}ms`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
};

/**
 * Build request headers.
 */
const buildHeaders = (session) => {
  const headers = { "Content-Type": "application/json" };
  if (session?.sessionToken) {
    headers["X-Session-Token"] = session.sessionToken;
  }
  return headers;
};

/* --- SSM FALLBACK HELPERS --- */

export const getStarterAssetKey = (session) => {
  const labId = (session?.labId || "").toLowerCase();
  const labType = (session?.labType || "").toLowerCase();
  // .NET: the session's subtype decides (Console and MVC have separate templates); a stored key
  // left over from before a Console/MVC switch must never win over it.
  const configuredSubtype = normalizeDotnetSubtype(session?.dotnetSubtype || session?.subtype || session?.Subtype);
  if (configuredSubtype && (labType === "dotnet" || labId.includes("dotnet"))) return dotnetStarterKey(configuredSubtype);
  if (session?.starterAssetKey) return session.starterAssetKey;

  const isAndroid = labId === "mobile-app-lab" || labId === "android-emulator-lab" || labId === "android" || labType === "android" || labType === "android-emulator";
  const isDotnet = labType === "dotnet" || labId === "dotnet-lab" || labId.includes("dotnet");
  const isDataScience = labType === "datascience" || labId === "data-science-lab" || labId.includes("datascience") || labId.includes("jupyter") || labId.includes("notebook");

  if (isAndroid) {
    return "lab-assets/android/starter/latest.tar.gz";
  }
  if (isDotnet) {
    let isMvc = false;
    const subtype = String(session?.dotnetSubtype || session?.subtype || session?.Subtype || "").toLowerCase();
    if (subtype) {
      isMvc = subtype.includes("mvc");
    } else {
      isMvc = labId.includes("mvc") || labId.includes("mvc-app") || labType.includes("mvc");
    }
    return dotnetStarterKey(isMvc ? "mvc" : "console");
  }
  if (isDataScience) {
    if (String(session?.runtimeType || "").toLowerCase() === "ide") {
      return null;
    }
    return "lab-assets/datascience/notebook/latest.tar.gz";
  }
  return null;
};

const WORKSPACE_LIST_SHELL_SCRIPT = `#!/bin/sh
PY_LIST_SCRIPT='
import os, json
candidates = ["/tmp/workspace/workspace", "/workspace"]
seen_dirs = set()
seen_paths = set()
result = []
for base in candidates:
    if not os.path.exists(base):
        continue
    real_base = os.path.realpath(base)
    if real_base in seen_dirs:
        continue
    seen_dirs.add(real_base)
    for root, dirs, files in os.walk(base):
        dirs[:] = [d for d in dirs if d not in [".git", "node_modules", ".gradle", ".idea", "__pycache__", "tmp", ".vlab_tmp"]]
        for f in files:
            if f.endswith(".pyc") or f.endswith(".class") or f == ".DS_Store":
                continue
            full_path = os.path.join(root, f)
            rel_path = os.path.relpath(full_path, base).replace("\\\\", "/")
            vpath = "/workspace/" + rel_path
            if vpath in seen_paths:
                continue
            seen_paths.add(vpath)
            result.append({"name": f, "path": vpath, "type": "file"})
print("---FILES_START---" + json.dumps(result) + "---FILES_END---")
'
if command -v python3 >/dev/null 2>&1; then
  python3 -c "$PY_LIST_SCRIPT"
elif command -v python >/dev/null 2>&1; then
  python -c "$PY_LIST_SCRIPT"
else
  echo "---FILES_START---[]---FILES_END---"
fi
`;

const parseListedFilesOutput = (output) => {
  const text = String(output || "");
  const startIdx = text.indexOf("---FILES_START---");
  const endIdx = text.indexOf("---FILES_END---");
  if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
    const jsonStr = text.substring(startIdx + 17, endIdx).trim();
    const parsed = JSON.parse(jsonStr);
    if (Array.isArray(parsed)) return parsed;
  }
  return null;
};

const execContainerCode = async (session, baseUrl, { path: scriptPath, content, language, labType, timeoutMs = null }) => {
  const response = await fetchWithTimeout(
    `${baseUrl}/execute`,
    {
      method: "POST",
      headers: buildHeaders(session),
      body: JSON.stringify({
        path: scriptPath,
        content,
        language,
        labType,
        sessionId: session.sessionId,
      }),
    },
    timeoutMs ?? getFastContainerHttpTimeoutMs(),
  );
  if (response.status === 400 || response.status === 404 || response.status === 405 || response.status === 422) {
    return { unsupported: true, output: "" };
  }
  if (!response.ok) {
    throw new Error(`Container /execute returned HTTP ${response.status}`);
  }
  const data = await response.json();
  return { unsupported: false, success: data?.success !== false, output: String(data?.output || "") };
};

const execContainerShell = (session, baseUrl, { path: scriptPath, content, timeoutMs = null }) =>
  execContainerCode(session, baseUrl, {
    path: scriptPath,
    content,
    language: "shell",
    labType: "linux",
    timeoutMs,
  });

const C_CPP_LIST_SOURCE = `#include <dirent.h>
#include <stdio.h>
#include <string.h>
#include <sys/stat.h>

static void print_json_str(const char *s) {
  putchar('"');
  for (; *s; s++) {
    unsigned char c = (unsigned char)*s;
    if (c == '"' || c == '\\\\') { putchar('\\\\'); putchar(c); }
    else if (c == '\\n') printf("\\\\n");
    else if (c == '\\r') printf("\\\\r");
    else if (c == '\\t') printf("\\\\t");
    else if (c < 0x20) printf("\\\\u%04x", c);
    else putchar(c);
  }
  putchar('"');
}

static int skip_dir(const char *n) {
  return !strcmp(n, ".") || !strcmp(n, "..") || !strcmp(n, ".git") ||
         !strcmp(n, "node_modules") || !strcmp(n, ".gradle") || !strcmp(n, ".idea") ||
         !strcmp(n, "__pycache__") || !strcmp(n, "tmp") || !strcmp(n, ".vlab_tmp");
}

static int skip_file(const char *n) {
  size_t len = strlen(n);
  if (!strcmp(n, ".DS_Store")) return 1;
  if (len >= 4 && !strcmp(n + len - 4, ".pyc")) return 1;
  if (len >= 6 && !strcmp(n + len - 6, ".class")) return 1;
  return 0;
}

static int first = 1;
static void walk(const char *base, const char *rel) {
  char dirpath[4096];
  if (rel[0]) snprintf(dirpath, sizeof(dirpath), "%s/%s", base, rel);
  else snprintf(dirpath, sizeof(dirpath), "%s", base);
  DIR *d = opendir(dirpath);
  if (!d) return;
  struct dirent *ent;
  while ((ent = readdir(d)) != NULL) {
    const char *name = ent->d_name;
    char full[4096], next_rel[4096];
    struct stat st;
    snprintf(full, sizeof(full), "%s/%s", dirpath, name);
    if (stat(full, &st) != 0) continue;
    if (rel[0]) snprintf(next_rel, sizeof(next_rel), "%s/%s", rel, name);
    else snprintf(next_rel, sizeof(next_rel), "%s", name);
    if (S_ISDIR(st.st_mode)) {
      if (!skip_dir(name)) walk(base, next_rel);
    } else if (S_ISREG(st.st_mode) && !skip_file(name)) {
      char wpath[4120];
      snprintf(wpath, sizeof(wpath), "/workspace/%s", next_rel);
      if (!first) putchar(',');
      first = 0;
      printf("{\\"name\\":"); print_json_str(name);
      printf(",\\"path\\":"); print_json_str(wpath);
      printf(",\\"type\\":\\"file\\"}");
    }
  }
  closedir(d);
}

int main(void) {
  struct stat st;
  const char *root = (stat("/tmp/workspace/workspace", &st) == 0 && S_ISDIR(st.st_mode))
    ? "/tmp/workspace/workspace"
    : "/workspace";
  printf("---FILES_START---[");
  walk(root, "");
  printf("]---FILES_END---\\n");
  return 0;
}
`;

const buildNativeListPayload = (session) => {
  const lt = String(session?.labType || session?.labId || "").toLowerCase();
  if (lt === "cpp" || lt.includes("cpp") || lt === "dsa" || lt === "oop") {
    return { path: "/workspace/.vlab_tmp/list_files.cpp", content: C_CPP_LIST_SOURCE, language: "cpp", labType: "cpp" };
  }
  if (lt === "c" || lt === "c-lab") {
    return { path: "/workspace/.vlab_tmp/list_files.c", content: C_CPP_LIST_SOURCE, language: "c", labType: "c" };
  }
  if (["python", "datascience", "data-science", "ai", "ml", "deep-learning", "data-analytics", "data-visualization", "statistical-computing", "probability-statistics"].some((k) => lt.includes(k))) {
    const py = `import os, json
workspace = "/tmp/workspace/workspace"
if not os.path.exists(workspace) and os.path.exists("/workspace"):
    workspace = "/workspace"
result = []
if os.path.exists(workspace):
    for root, dirs, files in os.walk(workspace):
        dirs[:] = [d for d in dirs if d not in ['.git', 'node_modules', '.gradle', '.idea', '__pycache__', 'tmp', '.vlab_tmp']]
        for f in files:
            if f.endswith('.pyc') or f.endswith('.class') or f == '.DS_Store':
                continue
            rel = os.path.relpath(os.path.join(root, f), workspace).replace('\\\\', '/')
            result.append({"name": f, "path": "/workspace/" + rel, "type": "file"})
print("---FILES_START---" + json.dumps(result) + "---FILES_END---")
`;
    return { path: "/workspace/.vlab_tmp/list_files.py", content: py, language: "python", labType: "python" };
  }
  if (lt === "nodejs" || lt === "react" || lt.includes("node")) {
    const js = `const fs = require('fs'), path = require('path');
const root = fs.existsSync('/tmp/workspace/workspace') ? '/tmp/workspace/workspace' : '/workspace';
const skip = new Set(['.git','node_modules','.gradle','.idea','__pycache__','tmp','.vlab_tmp']);
const out = [];
function walk(dir, rel) {
  if (!fs.existsSync(dir)) return;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ent.isDirectory()) { if (!skip.has(ent.name)) walk(path.join(dir, ent.name), rel ? rel + '/' + ent.name : ent.name); }
    else if (ent.isFile() && !ent.name.endsWith('.pyc') && !ent.name.endsWith('.class') && ent.name !== '.DS_Store') {
      const r = rel ? rel + '/' + ent.name : ent.name;
      out.push({ name: ent.name, path: '/workspace/' + r, type: 'file' });
    }
  }
}
walk(root, '');
console.log('---FILES_START---' + JSON.stringify(out) + '---FILES_END---');
`;
    return { path: "/workspace/.vlab_tmp/list_files.js", content: js, language: "javascript", labType: "nodejs" };
  }
  if (lt.includes("php")) {
    const php = `<?php
$root = is_dir('/tmp/workspace/workspace') ? '/tmp/workspace/workspace' : '/workspace';
$skip = ['.git','node_modules','.gradle','.idea','__pycache__','tmp','.vlab_tmp'];
$out = [];
$walk = function($dir, $rel) use (&$walk, &$out, $skip) {
  if (!is_dir($dir)) return;
  foreach (scandir($dir) as $n) {
    if ($n === '.' || $n === '..') continue;
    $full = "$dir/$n";
    $r = $rel === '' ? $n : "$rel/$n";
    if (is_dir($full)) { if (!in_array($n, $skip, true)) $walk($full, $r); }
    elseif (is_file($full) && $n !== '.DS_Store') $out[] = ['name' => $n, 'path' => "/workspace/$r", 'type' => 'file'];
  }
};
$walk($root, '');
echo "---FILES_START---" . json_encode($out) . "---FILES_END---\\n";
`;
    return { path: "/workspace/.vlab_tmp/list_files.php", content: php, language: "php", labType: "php-laravel" };
  }
  return null;
};

const buildNativeReadPayload = (session, located) => {
  const lt = String(session?.labType || session?.labId || "").toLowerCase();
  const rel = located.relative;
  const primary = located.containerPath;
  const fallback = `/workspace/${rel}`;
  if (lt === "cpp" || lt.includes("cpp") || lt === "dsa" || lt === "oop" || lt === "c" || lt === "c-lab") {
    const isC = lt === "c" || lt === "c-lab";
    const esc = (s) => s.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
    const code = `#include <stdio.h>
static const char B64[] = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
int main(void) {
  FILE *f = fopen("${esc(primary)}", "rb");
  if (!f) f = fopen("${esc(fallback)}", "rb");
  if (!f) { printf("###NOT_FOUND###\\n"); return 0; }
  printf("###START###\\n");
  unsigned char buf[3];
  size_t n;
  while ((n = fread(buf, 1, 3, f)) > 0) {
    unsigned int v = ((unsigned int)buf[0] << 16) | (n > 1 ? ((unsigned int)buf[1] << 8) : 0) | (n > 2 ? buf[2] : 0);
    putchar(B64[(v >> 18) & 63]);
    putchar(B64[(v >> 12) & 63]);
    putchar(n > 1 ? B64[(v >> 6) & 63] : '=');
    putchar(n > 2 ? B64[v & 63] : '=');
  }
  printf("\\n###END###\\n");
  fclose(f);
  return 0;
}
`;
    return {
      path: isC ? "/workspace/.vlab_tmp/read_file.c" : "/workspace/.vlab_tmp/read_file.cpp",
      content: code,
      language: isC ? "c" : "cpp",
      labType: isC ? "c" : "cpp",
    };
  }
  if (["python", "datascience", "data-science", "ai", "ml", "deep-learning", "data-analytics", "data-visualization", "statistical-computing", "probability-statistics"].some((k) => lt.includes(k))) {
    const py = `import os, base64
p1, p2 = ${JSON.stringify(primary)}, ${JSON.stringify(fallback)}
target = p1 if os.path.isfile(p1) else (p2 if os.path.isfile(p2) else None)
if not target:
    print("###NOT_FOUND###")
else:
    with open(target, "rb") as f:
        print("###START###\\n" + base64.b64encode(f.read()).decode("ascii") + "\\n###END###")
`;
    return { path: "/workspace/.vlab_tmp/read_file.py", content: py, language: "python", labType: "python" };
  }
  if (lt === "nodejs" || lt === "react" || lt.includes("node")) {
    const js = `const fs = require('fs');
const p1 = ${JSON.stringify(primary)}, p2 = ${JSON.stringify(fallback)};
const target = fs.existsSync(p1) ? p1 : (fs.existsSync(p2) ? p2 : null);
if (!target) console.log('###NOT_FOUND###');
else console.log('###START###\\n' + fs.readFileSync(target).toString('base64') + '\\n###END###');
`;
    return { path: "/workspace/.vlab_tmp/read_file.js", content: js, language: "javascript", labType: "nodejs" };
  }
  return null;
};

const buildNativeSavePayload = (session, located, content) => {
  const lt = String(session?.labType || session?.labId || "").toLowerCase();
  const b64 = Buffer.from(content !== undefined && content !== null ? String(content) : "").toString("base64");
  const target = located.containerPath;
  if (lt === "cpp" || lt.includes("cpp") || lt === "dsa" || lt === "oop" || lt === "c" || lt === "c-lab") {
    const isC = lt === "c" || lt === "c-lab";
    const esc = (s) => s.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
    const code = `#include <stdio.h>
#include <string.h>
#include <sys/stat.h>
static int b64val(unsigned char c) {
  if (c >= 'A' && c <= 'Z') return c - 'A';
  if (c >= 'a' && c <= 'z') return c - 'a' + 26;
  if (c >= '0' && c <= '9') return c - '0' + 52;
  if (c == '+') return 62;
  if (c == '/') return 63;
  return -1;
}
static void ensure_dirs(const char *path) {
  char tmp[4096];
  snprintf(tmp, sizeof(tmp), "%s", path);
  for (char *p = tmp + 1; *p; p++) {
    if (*p == '/') { *p = 0; mkdir(tmp, 0755); *p = '/'; }
  }
}
int main(void) {
  const char *dst = "${esc(target)}";
  ensure_dirs(dst);
  FILE *f = fopen(dst, "wb");
  if (!f) return 1;
  const char *s = "${b64}";
  size_t len = strlen(s);
  for (size_t i = 0; i + 3 < len; i += 4) {
    int a = b64val((unsigned char)s[i]), b = b64val((unsigned char)s[i+1]);
    int c = s[i+2] == '=' ? -2 : b64val((unsigned char)s[i+2]);
    int d = s[i+3] == '=' ? -2 : b64val((unsigned char)s[i+3]);
    if (a < 0 || b < 0) break;
    fputc((a << 2) | (b >> 4), f);
    if (c >= 0) fputc(((b & 15) << 4) | (c >> 2), f);
    if (d >= 0) fputc(((c & 3) << 6) | d, f);
  }
  fclose(f);
  printf("SUCCESS\\n");
  return 0;
}
`;
    return {
      path: isC ? "/workspace/.vlab_tmp/save_file.c" : "/workspace/.vlab_tmp/save_file.cpp",
      content: code,
      language: isC ? "c" : "cpp",
      labType: isC ? "c" : "cpp",
    };
  }
  if (["python", "datascience", "data-science", "ai", "ml", "deep-learning", "data-analytics", "data-visualization", "statistical-computing", "probability-statistics"].some((k) => lt.includes(k))) {
    const py = `import os, base64
p = ${JSON.stringify(target)}
os.makedirs(os.path.dirname(p), exist_ok=True)
with open(p, "wb") as f:
    f.write(base64.b64decode(${JSON.stringify(b64)}))
print("SUCCESS")
`;
    return { path: "/workspace/.vlab_tmp/save_file.py", content: py, language: "python", labType: "python" };
  }
  if (lt === "nodejs" || lt === "react" || lt.includes("node")) {
    const js = `const fs = require('fs'), path = require('path');
const p = ${JSON.stringify(target)};
fs.mkdirSync(path.dirname(p), { recursive: true });
fs.writeFileSync(p, Buffer.from(${JSON.stringify(b64)}, 'base64'));
console.log('SUCCESS');
`;
    return { path: "/workspace/.vlab_tmp/save_file.js", content: js, language: "javascript", labType: "nodejs" };
  }
  if (lt.includes("php")) {
    const php = `<?php
$p = ${JSON.stringify(target)};
@mkdir(dirname($p), 0755, true);
file_put_contents($p, base64_decode(${JSON.stringify(b64)}));
echo "SUCCESS\\n";
`;
    return { path: "/workspace/.vlab_tmp/save_file.php", content: php, language: "php", labType: "php-laravel" };
  }
  return null;
};

const buildNativeDeletePayload = (session, located) => {
  const lt = String(session?.labType || session?.labId || "").toLowerCase();
  const target = located.containerPath;
  const fallbackTarget = `/workspace/${located.relative}`;
  if (lt === "cpp" || lt.includes("cpp") || lt === "dsa" || lt === "oop" || lt === "c" || lt === "c-lab") {
    const isC = lt === "c" || lt === "c-lab";
    const esc = (s) => s.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
    return {
      path: isC ? "/workspace/.vlab_tmp/delete_file.c" : "/workspace/.vlab_tmp/delete_file.cpp",
      content: `#include <stdio.h>\nint main(void) { remove("${esc(target)}"); remove("${esc(fallbackTarget)}"); printf("SUCCESS\\n"); return 0; }\n`,
      language: isC ? "c" : "cpp",
      labType: isC ? "c" : "cpp",
    };
  }
  if (["python", "datascience", "data-science", "ai", "ml", "deep-learning", "data-analytics", "data-visualization", "statistical-computing", "probability-statistics"].some((k) => lt.includes(k))) {
    return {
      path: "/workspace/.vlab_tmp/delete_file.py",
      content: `import os, shutil\nfor p in (${JSON.stringify(target)}, ${JSON.stringify(fallbackTarget)}):\n try:\n  if os.path.isdir(p) and not os.path.islink(p): shutil.rmtree(p)\n  else: os.remove(p)\n except FileNotFoundError:\n  pass\nprint("SUCCESS")\n`,
      language: "python",
      labType: "python",
    };
  }
  if (lt === "nodejs" || lt === "react" || lt.includes("node")) {
    return {
      path: "/workspace/.vlab_tmp/delete_file.js",
      content: `const fs = require('fs'); for (const p of [${JSON.stringify(target)}, ${JSON.stringify(fallbackTarget)}]) { try { fs.rmSync(p, { recursive: true, force: true }); } catch (_) {} } console.log('SUCCESS');\n`,
      language: "javascript",
      labType: "nodejs",
    };
  }
  return null;
};

const getFilesSsmFallback = async (session) => {
  console.log(`[containerClient] Running SSM-based files listing fallback for session: ${session.sessionId}`);
  const execRes = await executeViaSsm(session, {
    action: "run",
    path: "/tmp/list_files.sh",
    language: "shell",
    labType: "linux",
    content: WORKSPACE_LIST_SHELL_SCRIPT,
  });

  if (execRes && execRes.success) {
    const filesList = parseListedFilesOutput(execRes.output);
    if (filesList) {
      if (filesList.length === 0 && getStarterAssetKey(session)) {
        if (!activeS3Bootstraps.has(session.sessionId)) {
          activeS3Bootstraps.add(session.sessionId);
          console.log(`[getFilesSsmFallback] Workspace empty. Triggering S3 bootstrap for session ${session.sessionId}...`);
          try {
            await bootstrapWorkspaceFromS3(session);
            // Re-list once after bootstrapping
            return await getFilesSsmFallback(session);
          } catch (err) {
            console.error("[getFilesSsmFallback] S3 bootstrap failed:", err.message);
          } finally {
            activeS3Bootstraps.delete(session.sessionId);
          }
        }
      }
      return filesList;
    }
  }
  return [];
};

const shellInsideWorkspace = (destVar) => `
real_${destVar}=$(readlink -f "$${destVar}" 2>/dev/null || realpath "$${destVar}" 2>/dev/null || echo "")
case "$real_${destVar}" in
  /tmp/workspace/workspace|/tmp/workspace/workspace/*|/workspace|/workspace/*) ;;
  *) echo "PATH_DENIED"; exit 1 ;;
esac
`;

const buildSaveShellScript = (located, content) => {
  const containerPath = located.containerPath;
  const containerDir = path.posix.dirname(containerPath);
  const fallbackPath = `/workspace/${located.relative}`;
  const fallbackDir = path.posix.dirname(fallbackPath);
  const b64 = Buffer.from(content !== undefined && content !== null ? String(content) : "").toString("base64");
  return `#!/bin/sh
mkdir -p "${containerDir}"
PARENT="${containerDir}"
${shellInsideWorkspace("PARENT")}
cat << 'VLAB_B64_EOF' | base64 -d > "${containerPath}"
${b64}
VLAB_B64_EOF
DEST="${containerPath}"
${shellInsideWorkspace("DEST")}
if [ -d /workspace ] && [ -w /workspace ] && [ "${fallbackPath}" != "${containerPath}" ]; then
  mkdir -p "${fallbackDir}" 2>/dev/null || true
  XBIT=0; [ -x "${fallbackPath}" ] && XBIT=1
  cp -f "${containerPath}" "${fallbackPath}" 2>/dev/null || true
  [ "$XBIT" = "1" ] && chmod +x "${fallbackPath}" 2>/dev/null || true
fi
echo "SUCCESS"
`;
};

const shouldMirrorTerminalWorkspace = (session, located, usedPrimarySave = false) => {
  if (!located?.relative || located.relative.startsWith(".vlab_tmp")) return false;
  if (usedPrimarySave) return true;
  const lt = String(session?.labType || session?.labId || "").toLowerCase();
  return ["shell-scripting", "linux", "ansible", "cicd", "docker", "terraform", "kubernetes", "jenkins"].some((k) => lt.includes(k));
};

const buildMirrorToWorkspaceScript = (located) => {
  const containerPath = located.containerPath;
  const fallbackPath = `/workspace/${located.relative}`;
  const fallbackDir = path.posix.dirname(fallbackPath);
  return `#!/bin/sh
if [ -f "${containerPath}" ] && [ -d /workspace ] && [ -w /workspace ] && [ "${fallbackPath}" != "${containerPath}" ]; then
  mkdir -p "${fallbackDir}" 2>/dev/null || true
  XBIT=0; [ -x "${fallbackPath}" ] && XBIT=1
  cp -f "${containerPath}" "${fallbackPath}" 2>/dev/null || true
  [ "$XBIT" = "1" ] && chmod +x "${fallbackPath}" 2>/dev/null || true
elif [ -f "${fallbackPath}" ] && [ ! -f "${containerPath}" ]; then
  mkdir -p "${path.posix.dirname(containerPath)}" 2>/dev/null || true
  cp -f "${fallbackPath}" "${containerPath}" 2>/dev/null || true
fi
echo "SUCCESS"
`;
};

const saveSsmFallback = async (session, filePath, content) => {
  const located = toWorkspacePath(filePath);
  console.log(`[containerClient] Running SSM-based save fallback for file: ${located.workspacePath}`);
  const shellScript = buildSaveShellScript(located, content);

  const execRes = await executeViaSsm(session, {
    action: "run",
    path: "/tmp/save_file.sh",
    language: "shell",
    labType: "linux",
    content: shellScript,
  });

  if (!execRes || !execRes.success || !execRes.output.includes("SUCCESS")) {
    throw new Error(`Failed to save file via SSM fallback: ${execRes?.error || execRes?.output}`);
  }
  return { proxied: true };
};

const buildDeleteShellScript = (located) => {
  const containerPath = located.containerPath;
  const fallbackPath = `/workspace/${located.relative}`;
  return `#!/bin/sh
for DEST in "${containerPath}" "${fallbackPath}"; do
  if [ -e "$DEST" ] || [ -L "$DEST" ]; then
${shellInsideWorkspace("DEST")}
    rm -rf "$DEST"
  fi
done
echo "SUCCESS"`;
};

const deleteSsmFallback = async (session, filePath) => {
  const located = toWorkspacePath(filePath);
  console.log(`[containerClient] Running SSM-based delete fallback for file: ${located.workspacePath}`);
  const shellScript = buildDeleteShellScript(located);

  const execRes = await executeViaSsm(session, {
    action: "run",
    path: "/workspace/.vlab_tmp/delete_file.sh",
    language: "shell",
    labType: "linux",
    content: shellScript,
  });

  if (!execRes || !execRes.success || !execRes.output.includes("SUCCESS")) {
    throw new Error(`Failed to delete file via SSM fallback: ${execRes?.error}`);
  }
};

const buildReadShellScript = (located) => {
  const containerPath = located.containerPath;
  const fallbackPath = `/workspace/${located.relative}`;
  return `#!/bin/sh
target="${containerPath}"
if [ ! -f "$target" ] && [ -f "${fallbackPath}" ]; then
    target="${fallbackPath}"
fi
${shellInsideWorkspace("target")}
if [ -f "$target" ]; then
    echo "###START###"
    cat "$target" | base64
    echo "###END###"
else
    echo "###NOT_FOUND###"
fi
`;
};

const parseReadOutput = (output) => {
  const text = String(output || "");
  if (text.includes("###NOT_FOUND###")) return { found: false, buffer: null };
  const startIdx = text.indexOf("###START###");
  const endIdx = text.indexOf("###END###");
  if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
    const b64 = text.substring(startIdx + 11, endIdx).trim().replace(/\s/g, "");
    return { found: true, buffer: Buffer.from(b64, "base64") };
  }
  return null;
};

const readSsmFallback = async (session, filePath) => {
  const located = toWorkspacePath(filePath);
  console.log(`[containerClient] Running SSM-based read fallback for file: ${located.workspacePath}`);
  const shellScript = buildReadShellScript(located);

  const execRes = await executeViaSsm(session, {
    action: "run",
    path: "/workspace/.vlab_tmp/read_file.sh",
    language: "shell",
    labType: "linux",
    content: shellScript,
  });

  if (execRes && execRes.success) {
    const parsed = parseReadOutput(execRes.output);
    if (parsed) return parsed.buffer;
  }
  return null;
};

/* --- CONTAINER EXPORTS --- */

/**
 * Save file content directly to the ECS container via private HTTP endpoint, or falls back to SSM.
 */
export const saveToContainer = async (session, { path: filePath, content }) => {
  const located = toWorkspacePath(filePath);
  filePath = located.workspacePath;
  const normalizedContent =
    content !== undefined && content !== null
      ? (/\.(?:sh|bash|zsh|bats)$/i.test(filePath) ? String(content).replace(/\r\n/g, "\n") : String(content))
      : "";
  const baseUrl = await getPrivateBaseUrl(session);
  let httpResponded = false;
  if (baseUrl && shouldAttemptHttp(baseUrl)) {
    const payloadStr = JSON.stringify({
      path: filePath,
      content: normalizedContent,
    });
    const fastTimeout = getFastContainerHttpTimeoutMs();
    try {
      let response = await fetchWithTimeout(
        `${baseUrl}/save`,
        { method: "POST", headers: buildHeaders(session), body: payloadStr },
        fastTimeout,
      );
      httpResponded = true;
      let usedPrimarySave = response.ok;

      if (response.status === 404 || response.status === 405) {
        usedPrimarySave = false;
        response = await fetchWithTimeout(
          `${baseUrl}/api/save`,
          { method: "POST", headers: buildHeaders(session), body: payloadStr },
          fastTimeout,
        );
      }

      if (response.status === 404 || response.status === 405) {
        const execRes = await execContainerShell(session, baseUrl, {
          path: "/workspace/.vlab_tmp/save_file.sh",
          content: buildSaveShellScript(located, normalizedContent),
          timeoutMs: fastTimeout,
        });
        if (!execRes.unsupported && execRes.output.includes("SUCCESS")) {
          recordHttpSuccess(baseUrl);
          return { proxied: true };
        }
        const nativePayload = buildNativeSavePayload(session, located, normalizedContent);
        if (nativePayload) {
          const nativeRes = await execContainerCode(session, baseUrl, { ...nativePayload, timeoutMs: fastTimeout });
          if (!nativeRes.unsupported && nativeRes.output.includes("SUCCESS")) {
            recordHttpSuccess(baseUrl);
            return { proxied: true };
          }
        }
        console.warn(`[containerClient] HTTP /save, /api/save and /execute unavailable. Falling back to SSM...`);
      } else if (!response.ok) {
        throw new Error(`Failed to save file to container: HTTP ${response.status}`);
      } else {
        if (shouldMirrorTerminalWorkspace(session, located, usedPrimarySave)) {
          await execContainerShell(session, baseUrl, {
            path: "/workspace/.vlab_tmp/mirror_save.sh",
            content: buildMirrorToWorkspaceScript(located),
            timeoutMs: fastTimeout,
          }).catch(() => {});
        }
        recordHttpSuccess(baseUrl);
        return { proxied: true };
      }
    } catch (err) {
      recordHttpFailure(baseUrl, err);
      console.warn(`[containerClient] HTTP save failed: ${err.message}. Checking SSM fallback...`);
      if (!canUseSsmFallback()) {
        throw err;
      }
    }
  }

  if (canUseSsmFallback()) {
    return await saveSsmFallback(session, filePath, normalizedContent);
  }
  throw new Error(
    httpResponded
      ? "Failed to save file: container /save, /api/save, and /execute routes were unsupported"
      : "Failed to save file: direct container HTTP endpoint unreachable",
  );
};

/**
 * Delete a file directly from the ECS container via private HTTP endpoint, or falls back to SSM.
 */
export const deleteFromContainer = async (session, filePath) => {
  const located = toWorkspacePath(filePath);
  filePath = located.workspacePath;
  const baseUrl = await getPrivateBaseUrl(session);
  let httpResponded = false;
  if (baseUrl && shouldAttemptHttp(baseUrl)) {
    const fastTimeout = getFastContainerHttpTimeoutMs();
    try {
      const url = `${baseUrl}/file?path=${encodeURIComponent(filePath)}`;
      const response = await fetchWithTimeout(url, {
        method: "DELETE",
        headers: buildHeaders(session),
      }, fastTimeout);
      httpResponded = true;

      if (response.status === 404 || response.status === 405) {
        const execRes = await execContainerShell(session, baseUrl, {
          path: "/workspace/.vlab_tmp/delete_file.sh",
          content: buildDeleteShellScript(located),
          timeoutMs: fastTimeout,
        });
        if (!execRes.unsupported && execRes.output.includes("SUCCESS")) {
          recordHttpSuccess(baseUrl);
          return;
        }
        const nativePayload = buildNativeDeletePayload(session, located);
        if (nativePayload) {
          const nativeRes = await execContainerCode(session, baseUrl, { ...nativePayload, timeoutMs: fastTimeout });
          if (!nativeRes.unsupported && nativeRes.output.includes("SUCCESS")) {
            recordHttpSuccess(baseUrl);
            return;
          }
        }
        console.warn(`[containerClient] /file DELETE endpoint returned HTTP ${response.status}. Falling back to SSM...`);
      } else if (!response.ok) {
        throw new Error(`Failed to delete file from container: HTTP ${response.status}`);
      } else {
        // Some container agents only delete under one workspace root (/tmp/workspace/workspace vs /workspace),
        // while listing scans both; clean up any secondary copy best-effort.
        if (located.relative) {
          await execContainerShell(session, baseUrl, {
            path: "/workspace/.vlab_tmp/delete_file.sh",
            content: buildDeleteShellScript(located),
            timeoutMs: fastTimeout,
          }).catch(() => {});
        }
        recordHttpSuccess(baseUrl);
        return;
      }
    } catch (err) {
      recordHttpFailure(baseUrl, err);
      console.warn(`[containerClient] HTTP delete failed: ${err.message}. Checking SSM fallback...`);
      if (!canUseSsmFallback()) {
        throw err;
      }
    }
  }

  if (canUseSsmFallback()) {
    await deleteSsmFallback(session, filePath);
    return;
  }
  throw new Error(
    httpResponded
      ? "Failed to delete file: container DELETE /file and /execute routes were unsupported"
      : "Failed to delete file: direct container HTTP endpoint unreachable",
  );
};

/**
 * Rename/move a file or folder inside the container workspace.
 * Paths are /workspace/... style from the IDE.
 */
export const renameInContainer = async (session, oldPath, newPath) => {
  const cleanSrc = toWorkspacePath(oldPath).relative;
  const cleanDest = toWorkspacePath(newPath).relative;

  const shellScript = `#!/bin/sh
set -e
CLEAN_SRC="${cleanSrc}"
CLEAN_DEST="${cleanDest}"
MOVED=0

for ROOT in "/tmp/workspace/workspace" "/workspace"; do
  if [ -e "$ROOT/$CLEAN_DEST" ] || [ -L "$ROOT/$CLEAN_DEST" ]; then
    echo "DEST_EXISTS"
    exit 1
  fi
done

for ROOT in "/tmp/workspace/workspace" "/workspace"; do
  SRC="$ROOT/$CLEAN_SRC"
  DEST="$ROOT/$CLEAN_DEST"
  if [ -e "$SRC" ] || [ -L "$SRC" ]; then
    DEST_DIR=$(dirname "$DEST")
    mkdir -p "$DEST_DIR" 2>/dev/null || true
    mv "$SRC" "$DEST" 2>/dev/null || { cp -r "$SRC" "$DEST" && rm -rf "$SRC"; } 2>/dev/null || true
    if [ -e "$DEST" ] || [ -L "$DEST" ]; then
      MOVED=1
    fi
  fi
done

if [ "$MOVED" = "0" ]; then
  echo "SOURCE_MISSING"
  exit 1
fi

if [ -e "/tmp/workspace/workspace/$CLEAN_DEST" ] && [ -d /workspace ] && [ -w /workspace ] && [ ! -e "/workspace/$CLEAN_DEST" ]; then
  mkdir -p "$(dirname "/workspace/$CLEAN_DEST")" 2>/dev/null || true
  cp -a "/tmp/workspace/workspace/$CLEAN_DEST" "/workspace/$CLEAN_DEST" 2>/dev/null || true
fi

echo "SUCCESS"
`;

  const tryFileLevelFallback = async () => {
    try {
      const content = await readFromContainer(session, oldPath);
      if (content !== null) {
        await saveToContainer(session, { path: newPath, content });
        await deleteFromContainer(session, oldPath);
        return true;
      }
    } catch (fallbackErr) {
      console.warn(`[containerClient] File-level rename fallback skipped: ${fallbackErr.message}`);
    }
    return false;
  };

  const baseUrl = await getPrivateBaseUrl(session);
  if (baseUrl && shouldAttemptHttp(baseUrl)) {
    try {
      const response = await fetchWithTimeout(`${baseUrl}/execute`, {
        method: "POST",
        headers: buildHeaders(session),
        body: JSON.stringify({
          path: "/workspace/.vlab_tmp/rename_path.sh",
          content: shellScript,
          language: "shell",
          labType: "linux",
          sessionId: session.sessionId,
        }),
      });
      if (response.ok) {
        const data = await response.json();
        const output = data.output || "";
        if (output.includes("SUCCESS")) {
          recordHttpSuccess(baseUrl);
          return { success: true };
        }
        if (output.includes("SOURCE_MISSING")) {
          const fallbackOk = await tryFileLevelFallback();
          if (fallbackOk) {
            recordHttpSuccess(baseUrl);
            return { success: true };
          }
          throw new Error("Source path not found");
        }
        if (output.includes("DEST_EXISTS")) throw new Error("A file or folder with that name already exists");
        
        // If HTTP execute didn't report SUCCESS (e.g., specialized container runner didn't execute shell script),
        // try file-level read/save/delete fallback
        const fallbackOk = await tryFileLevelFallback();
        if (fallbackOk) {
          recordHttpSuccess(baseUrl);
          return { success: true };
        }

        if (data.success === false) throw new Error(data.error || output || "Rename failed");
        recordHttpSuccess(baseUrl);
        return { success: true };
      }
      recordHttpFailure(baseUrl);
    } catch (err) {
      if (!/Source path not found|already exists/i.test(err.message)) recordHttpFailure(baseUrl, err);
      console.warn(`[containerClient] HTTP rename failed: ${err.message}. Checking SSM fallback...`);
      if (/Source path not found|already exists/i.test(err.message)) throw err;
      if (!canUseSsmFallback()) {
        const fallbackOk = await tryFileLevelFallback();
        if (fallbackOk) return { success: true };
        throw err;
      }
    }
  }

  if (!canUseSsmFallback()) {
    const fallbackOk = await tryFileLevelFallback();
    if (fallbackOk) return { success: true };
    throw new Error("Failed to rename: direct container HTTP endpoint unreachable");
  }

  const execRes = await executeViaSsm(session, {
    action: "run",
    path: "/workspace/.vlab_tmp/rename_path.sh",
    language: "shell",
    labType: "linux",
    content: shellScript,
  });
  const output = execRes?.output || "";
  if (output.includes("SUCCESS")) return { success: true };
  if (output.includes("SOURCE_MISSING")) {
    const fallbackOk = await tryFileLevelFallback();
    if (fallbackOk) return { success: true };
    throw new Error("Source path not found");
  }
  if (output.includes("DEST_EXISTS")) throw new Error("A file or folder with that name already exists");

  const fallbackOk = await tryFileLevelFallback();
  if (fallbackOk) return { success: true };
  throw new Error(execRes?.error || output || "Rename failed via SSM");
};

const readFromContainerViaHttp = async (session, located, endpointPath) => {
  const baseUrl = await getPrivateBaseUrl(session);
  if (!baseUrl || !shouldAttemptHttp(baseUrl)) return { handled: false, value: null };
  const fastTimeout = getFastContainerHttpTimeoutMs();
  try {
    const url = `${baseUrl}${endpointPath}?path=${encodeURIComponent(located.workspacePath)}`;
    const response = await fetchWithTimeout(url, {
      method: "GET",
      headers: buildHeaders(session),
    }, fastTimeout);

    if (response.status === 404 || response.status === 405) {
      const execRes = await execContainerShell(session, baseUrl, {
        path: "/workspace/.vlab_tmp/read_file.sh",
        content: buildReadShellScript(located),
        timeoutMs: fastTimeout,
      });
      let parsed = !execRes.unsupported ? parseReadOutput(execRes.output) : null;
      if (!parsed) {
        const nativePayload = buildNativeReadPayload(session, located);
        if (nativePayload) {
          const nativeRes = await execContainerCode(session, baseUrl, { ...nativePayload, timeoutMs: fastTimeout });
          if (!nativeRes.unsupported) parsed = parseReadOutput(nativeRes.output);
        }
      }
      if (parsed) {
        recordHttpSuccess(baseUrl);
        return { handled: true, buffer: parsed.buffer };
      }
      console.warn(`[containerClient] ${endpointPath} GET endpoint returned HTTP ${response.status}. Falling back to SSM...`);
      return { handled: false, value: null };
    }
    if (response.ok) {
      recordHttpSuccess(baseUrl);
      const arrayBuffer = await response.arrayBuffer();
      return { handled: true, buffer: Buffer.from(arrayBuffer) };
    }
    throw new Error(`Failed to read file from container: HTTP ${response.status}`);
  } catch (err) {
    recordHttpFailure(baseUrl, err);
    console.warn(`[containerClient] HTTP read failed: ${err.message}. Checking SSM fallback...`);
    return { handled: false, error: err };
  }
};

/**
 * Read text file content directly from the ECS container via private HTTP endpoint, or falls back to SSM.
 */
export const readFromContainer = async (session, filePath) => {
  const located = toWorkspacePath(filePath);
  const httpRes = await readFromContainerViaHttp(session, located, "/file");
  if (httpRes.handled) {
    return httpRes.buffer ? httpRes.buffer.toString("utf-8") : null;
  }
  if (!canUseSsmFallback()) {
    return null;
  }
  const buffer = await readSsmFallback(session, located.workspacePath);
  return buffer ? buffer.toString("utf-8") : null;
};

export const getFileContentFromContainer = readFromContainer;

/**
 * Download a binary file directly from the ECS container via private HTTP endpoint, or falls back to SSM.
 */
export const readBinaryFromContainer = async (session, filePath) => {
  const located = toWorkspacePath(filePath);
  const httpRes = await readFromContainerViaHttp(session, located, "/download");
  if (httpRes.handled) {
    return httpRes.buffer;
  }
  if (!canUseSsmFallback()) {
    return null;
  }
  return await readSsmFallback(session, located.workspacePath);
};

/**
 * List files directly from the ECS container via private HTTP endpoint, or falls back to SSM.
 */
export const getFilesFromContainer = async (session) => {
  const baseUrl = await getPrivateBaseUrl(session);
  const starterKey = getStarterAssetKey(session);

  const maybeBootstrapIfEmpty = async (filesList, relistFn) => {
    const neverBootstrapped = !session.bootstrapState && !session.isBootstrapped;
    if (starterKey && neverBootstrapped && (!filesList || filesList.length === 0)) {
      if (!activeS3Bootstraps.has(session.sessionId)) {
        activeS3Bootstraps.add(session.sessionId);
        console.log(`[getFilesFromContainer] Workspace empty. Triggering S3 bootstrap for session ${session.sessionId}...`);
        try {
          await bootstrapWorkspaceFromS3(session);
          return await relistFn();
        } catch (err) {
          console.error("[getFilesFromContainer] S3 bootstrap failed:", err.message);
        } finally {
          activeS3Bootstraps.delete(session.sessionId);
        }
      }
    }
    return filesList || [];
  };

  if (baseUrl && shouldAttemptHttp(baseUrl)) {
    const fastTimeout = getFastContainerHttpTimeoutMs();
    try {
      console.log(`[containerClient] Sending GET request to: ${baseUrl}/files`);
      const response = await fetchWithTimeout(`${baseUrl}/files`, {
        method: "GET",
        headers: buildHeaders(session),
      }, fastTimeout);

      if (response.status === 404 || response.status === 405) {
        const execRes = await execContainerShell(session, baseUrl, {
          path: "/workspace/.vlab_tmp/list_files.sh",
          content: WORKSPACE_LIST_SHELL_SCRIPT,
          timeoutMs: fastTimeout,
        });
        let filesList = !execRes.unsupported ? parseListedFilesOutput(execRes.output) : null;
        if (!filesList) {
          const nativePayload = buildNativeListPayload(session);
          if (nativePayload) {
            const nativeRes = await execContainerCode(session, baseUrl, { ...nativePayload, timeoutMs: fastTimeout });
            if (!nativeRes.unsupported) filesList = parseListedFilesOutput(nativeRes.output);
          }
        }
        if (filesList) {
          recordHttpSuccess(baseUrl);
          return await maybeBootstrapIfEmpty(filesList, () => getFilesFromContainer(session));
        }
        console.warn(`[containerClient] /files endpoint returned HTTP ${response.status} and /execute list unavailable. Falling back to SSM...`);
      } else if (response.ok) {
        recordHttpSuccess(baseUrl);
        const filesList = await response.json();
        return await maybeBootstrapIfEmpty(filesList, () => getFilesFromContainer(session));
      } else {
        throw new Error(`Failed to fetch files list from container: HTTP ${response.status}`);
      }
    } catch (err) {
      recordHttpFailure(baseUrl, err);
      console.warn(`[containerClient] HTTP files request failed: ${err.message}. Checking SSM fallback...`);
      if (!canUseSsmFallback()) {
        // A failed request is an error, not an empty workspace.
        throw new Error(`Container file listing failed: ${err.message}`);
      }
    }
  }

  if (canUseSsmFallback()) {
    return await getFilesSsmFallback(session);
  }
  throw new Error("Container file listing is unavailable (no HTTP or SSM path)");
};

export const getContainerFiles = getFilesFromContainer;

/**
 * Triggers workspace extraction from S3 directly inside the container runtime.
 */
export const bootstrapWorkspaceFromS3 = async (session) => {
  const bucket = ENV.testCasesBucket || 'vlab-dev-lab-files-0kdrg0q8';
  const ttl = ENV.labBootstrapPresignTtlSeconds || 3600;
  const key = getStarterAssetKey(session);

  if (!key) {
    console.log(`[bootstrapWorkspaceFromS3] Session ${session?.sessionId} does not require S3 bootstrapping.`);
    return null;
  }

  console.log(`[bootstrapWorkspaceFromS3] Generating presigned URL for s3://${bucket}/${key}...`);
  try {
    const presignedUrl = await getPresignedUrl(bucket, key, ttl);

    // Prefer SSM if direct HTTP is unavailable or in SSM fallback mode
    if (canUseSsmFallback()) {
      const shellScript = `#!/bin/sh
PRESIGNED_URL="${presignedUrl}"
DEST_DIR="/tmp/workspace/workspace"
TMP_TAR="/tmp/bootstrap.tar.gz"

mkdir -p "$DEST_DIR"
if command -v curl >/dev/null 2>&1; then
    curl -sSL -o "$TMP_TAR" "$PRESIGNED_URL"
elif command -v wget >/dev/null 2>&1; then
    wget -q -O "$TMP_TAR" "$PRESIGNED_URL"
elif command -v python3 >/dev/null 2>&1; then
    python3 -c "import urllib.request; urllib.request.urlretrieve('$PRESIGNED_URL', '$TMP_TAR')"
fi

if [ -f "$TMP_TAR" ]; then
    tar -xzf "$TMP_TAR" -C "$DEST_DIR"
    rm -f "$TMP_TAR"
    for filename in gradlew build.sh; do
        filepath="$DEST_DIR/$filename"
        if [ -f "$filepath" ]; then
            sed -i 's/\\r$//' "$filepath"
            chmod +x "$filepath"
        fi
    done
    if [ -f "/app/lab_server.py" ]; then
        chown -R $(stat -c '%U:%G' /app/lab_server.py) /tmp/workspace 2>/dev/null || true
    else
        chown -R labuser:labuser /tmp/workspace 2>/dev/null || true
    fi
    echo "SUCCESS"
else
    echo "ERROR: Failed to download archive"
    exit 1
fi
`;
      const execRes = await executeViaSsm(session, {
        action: "run",
        path: "/tmp/bootstrap.sh",
        language: "shell",
        labType: "linux",
        content: shellScript,
      });
      console.log(`[bootstrapWorkspaceFromS3] Container SSM bootstrap outcome:`, execRes?.output || 'No output');
      return { success: execRes?.success && execRes.output?.includes("SUCCESS") };
    }

    // Direct HTTP execution inside container
    const pythonScript = `import urllib.request
import tarfile
import os

presigned_url = "${presignedUrl}"
dest_dir = "/tmp/workspace/workspace"
tmp_tar = "/tmp/bootstrap.tar.gz"

try:
    os.makedirs(dest_dir, exist_ok=True)
    urllib.request.urlretrieve(presigned_url, tmp_tar)
    with tarfile.open(tmp_tar, "r:gz") as tar:
        tar.extractall(path=dest_dir)
    if os.path.exists(tmp_tar):
        os.remove(tmp_tar)
    
    for filename in ["gradlew", "build.sh"]:
        filepath = os.path.join(dest_dir, filename)
        if os.path.exists(filepath):
            try:
                with open(filepath, "rb") as f:
                    content = f.read()
                content = content.replace(b"\\r\\n", b"\\n")
                with open(filepath, "wb") as f:
                    f.write(content)
            except Exception as e:
                print("CLEAN_ERR:", str(e))
            os.chmod(filepath, 0o755)
    print("SUCCESS")
except Exception as e:
    print("ERROR:", str(e))
`;
    const payload = {
      action: "run",
      path: "/tmp/bootstrap.py",
      language: "python",
      content: pythonScript
    };

    console.log(`[bootstrapWorkspaceFromS3] Executing bootstrap sync inside container...`);
    const result = await executeCode(session, payload);
    console.log(`[bootstrapWorkspaceFromS3] Container bootstrap outcome:`, result?.output || 'No output');

    return { success: result?.success || false };
  } catch (err) {
    console.error(`[bootstrapWorkspaceFromS3] Failed to bootstrap workspace:`, err.message);
    throw err;
  }
};

/**
 * Backward compatibility stub mapping execution requests directly to ExecutionService.
 */
export const executeInContainer = async (session, payload, options = {}) => {
  return await executeCode(session, payload, options);
};
