import fs from "fs";
import path from "path";
import https from "https";
import net from "net";
import { exec } from "child_process";
import { promisify } from "util";
import { getSession, updateSession } from "./sessionRepository.js";
import { getPresignedUrl, saveToContainer } from "./containerClient.js";
import { getContainerPort, getContainerHost, isDirectContainerMode } from "../lib/labTools.js";
import { getLabById } from "../config/labs.js";
import { ENV } from "../config/env.js";
import { executeCode } from "./ExecutionService.js";
import { executeViaSsm } from "./executeCommandService.js";
import { clearDiskWorkspace, listFiles, replayPendingSaves, fitFilesToBudget } from "./fileRepository.js";
import { withSessionLock, runWhileSwitching } from "../lib/workspaceState.js";
import labSessionRepository from "../repositories/LabSessionRepository.js";
import { ExecuteCommand } from "../execution/ExecuteCommand.js";
import { HttpError } from "../lib/errors.js";
import { switchProjectScript, parseSwitchOutput, SWITCH_ERROR_MESSAGES, dotnetStarterKey, normalizeDotnetSubtype } from "./dotnetProjectSwitch.js";
import { dedupeRootProgramScript } from "./mvc/mvcScripts.js";

const execAsync = promisify(exec);

const isMvcBootstrap = (session) =>
  normalizeDotnetSubtype(session?.dotnetSubtype || session?.subtype || session?.Subtype) === "mvc";
const BOOTSTRAP_VERSION = "1.0.0";
const BOOTSTRAP_TIMEOUT_MS = Number(process.env.WORKSPACE_BOOTSTRAP_TIMEOUT_MS || 120000); // per window

const checkPort = (host, port) => {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let connected = false;

    socket.setTimeout(1500);

    socket.on("connect", () => {
      connected = true;
      socket.destroy();
    });

    socket.on("timeout", () => {
      socket.destroy();
    });

    socket.on("error", () => {
      socket.destroy();
    });

    socket.on("close", () => {
      resolve(connected);
    });

    socket.connect(port, host);
  });
};

const getLocalWorkspaceRoot = () => {
  if (process.env.LAB_WORKSPACE) {
    return path.join(process.env.LAB_WORKSPACE, "workspace");
  }
  return path.join(path.resolve(process.cwd(), ".."), "workspace");
};

const downloadFile = (url, dest) => {
  return new Promise((resolve, reject) => {
    const file = fs.createWriteStream(dest);
    https.get(url, (response) => {
      if (response.statusCode !== 200) {
        reject(new Error(`Failed to download starter archive: HTTP ${response.statusCode}`));
        return;
      }
      response.pipe(file);
      file.on("finish", () => {
        file.close(resolve);
      });
    }).on("error", (err) => {
      fs.unlink(dest, () => {});
      reject(err);
    });
  });
};

const extractTar = async (tarPath, destDir) => {
  if (!fs.existsSync(destDir)) {
    fs.mkdirSync(destDir, { recursive: true });
  }
  await execAsync(`tar -xzf "${tarPath}" -C "${destDir}"`);
};

// Data-driven template configuration resolver
const getTemplateConfig = (session, lab) => {
  // 0. .NET: Console and MVC each have their own template; the session's subtype decides, even
  //    when the lab definition names one template (it cannot serve both projects).
  const dotnetSubtype = normalizeDotnetSubtype(session.dotnetSubtype || session.subtype || session.Subtype);
  const sessionLabId = (session.labId || "").toLowerCase();
  if (dotnetSubtype && ((session.labType || "").toLowerCase() === "dotnet" || sessionLabId.includes("dotnet"))) {
    return { assetKey: dotnetStarterKey(dotnetSubtype), requiredFiles: ["Program.cs"] };
  }

  // 1. Check data-driven overrides in lab definition
  if (lab?.requiresStarterFiles || lab?.starterAssetKey || lab?.runtime?.bootstrap?.assetKey) {
    const assetKey = lab.starterAssetKey || lab.runtime.bootstrap?.assetKey;
    const requiredFiles = lab.requiredFiles || lab.runtime.bootstrap?.requiredFiles || [];
    return { assetKey, requiredFiles };
  }

  // 2. Fall back to matching session labId / labType
  const labId = (session.labId || "").toLowerCase();
  const labType = (session.labType || "").toLowerCase();

  const isAndroid = labId === "mobile-app-lab" || labId === "android-emulator-lab" || labId === "android" || labType === "android" || labType === "android-emulator";
  const isDotnet = labType === "dotnet" || labId === "dotnet-lab" || labId.includes("dotnet");
  const isDataScience = labType === "datascience" || labId === "data-science-lab" || labId.includes("datascience") || labId.includes("jupyter") || labId.includes("notebook");

  if (isAndroid) {
    return {
      assetKey: "lab-assets/android/starter/latest.tar.gz",
      requiredFiles: ["gradlew", "settings.gradle", "app/"],
    };
  }

  if (isDotnet) {
    let isMvc = false;
    const subtype = String(session.dotnetSubtype || session.subtype || session.Subtype || "").toLowerCase();
    if (subtype) {
      isMvc = subtype.includes("mvc");
    } else {
      isMvc = labId.includes("mvc") || labId.includes("mvc-app") || labType.includes("mvc");
    }
    return { assetKey: dotnetStarterKey(isMvc ? "mvc" : "console"), requiredFiles: ["Program.cs"] };
  }

  if (isDataScience) {
    const runtimeType = String(lab?.runtime?.type || lab?.RuntimeType || lab?.runtimeType || session?.runtimeType || "").toLowerCase();
    if (runtimeType === "ide") {
      return null;
    }
    return {
      assetKey: "lab-assets/datascience/notebook/latest.tar.gz",
      requiredFiles: ["lab.ipynb"],
    };
  }

  return null; // Starter files not required for this lab
};

const waitForContainerReady = async (session, timeoutMs = 45000) => {
  const host = getContainerHost(session);
  const port = (await getContainerPort(session.labId)) || session.containerPort || 8080;
  if (!host) {
    throw new Error("Container unreachable (no host IP resolved)");
  }

  console.log(`[WorkspaceBootstrap] Probing container port health check at ${host}:${port}...`);
  const startTime = Date.now();
  while (Date.now() - startTime < timeoutMs) {
    const ok = await checkPort(host, port);
    if (ok) {
      console.log(`[WorkspaceBootstrap] Container port health check PASSED at ${host}:${port}`);
      return { host, port };
    }
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  throw new Error(`Container health check timed out (unreachable at ${host}:${port})`);
};

const runContainerSsmBootstrap = async (session, presignedUrl) => {
  const subtype = String(
    session.dotnetSubtype || session.subtype || session.Subtype || ""
  ).toLowerCase().trim();
  const isMvc = subtype === "mvc" || (session.labId || "").toLowerCase().includes("mvc");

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
elif command -v python >/dev/null 2>&1; then
    python -c "import urllib.request; urllib.request.urlretrieve('$PRESIGNED_URL', '$TMP_TAR')"
else
    echo "ERROR: Neither curl, wget, nor python is available"
    exit 1
fi

if [ -f "$TMP_TAR" ]; then
    tar -xzf "$TMP_TAR" -C "$DEST_DIR"
    if [ -d "/workspace" ] && [ "$DEST_DIR" != "/workspace" ]; then
        tar -xzf "$TMP_TAR" -C "/workspace" 2>/dev/null || true
    fi
    rm -f "$TMP_TAR"
    
    # Fix CRLF line endings for gradlew and build.sh and make executable
    for filename in gradlew build.sh; do
        filepath="$DEST_DIR/$filename"
        if [ -f "$filepath" ]; then
            sed -i 's/\\r$//' "$filepath"
            chmod +x "$filepath"
        fi
    done

    if [ "${isMvc ? "1" : "0"}" = "1" ]; then
        # MVC Lab: all starter files come directly from S3 (MyWebApp/...). The project's
        # Program.cs is NOT copied to the workspace root any more: that created a second
        # Program.cs in the file tree that the build never compiled.
        if [ -d "/workspace" ] && [ "$DEST_DIR" != "/workspace" ]; then
            cp -ru "$DEST_DIR"/* /workspace/ 2>/dev/null || true
        fi
        # Remove any lingering console snippet Program.cs
        rm -f /opt/dotnet-snippet/Program.cs /opt/dotnet_snippet/Program.cs 2>/dev/null || true
    else
        # Console Lab: If .NET workspace has Program.cs but no .csproj anywhere in workspace, initialize console project
        if [ -f "$DEST_DIR/Program.cs" ] && ! find "$DEST_DIR" -maxdepth 2 -name "*.csproj" 2>/dev/null | grep -q .; then
            cp "$DEST_DIR/Program.cs" /tmp/Program.cs.bak 2>/dev/null || true
            (cd "$DEST_DIR" && dotnet new console --force >/dev/null 2>&1 || true)
            if [ -f /tmp/Program.cs.bak ]; then
                mv /tmp/Program.cs.bak "$DEST_DIR/Program.cs"
            fi
        fi

        # Ensure /workspace has csproj and obj from DEST_DIR if they exist
        if [ -d "/workspace" ] && [ "$DEST_DIR" != "/workspace" ]; then
            for proj in "$DEST_DIR"/*.csproj; do
                if [ -f "$proj" ]; then
                    cp "$proj" /workspace/ 2>/dev/null || true
                fi
            done
            if [ -d "$DEST_DIR/obj" ]; then
                cp -r "$DEST_DIR/obj" /workspace/ 2>/dev/null || true
            fi
            if [ -f "$DEST_DIR/Program.cs" ] && [ ! -f "/workspace/Program.cs" ]; then
                cp "$DEST_DIR/Program.cs" /workspace/ 2>/dev/null || true
            fi
        fi

        # Ensure /opt/dotnet-snippet and /opt/dotnet_snippet directories have project file & obj assets
        for snip_dir in /opt/dotnet-snippet /opt/dotnet_snippet; do
            mkdir -p "$snip_dir" 2>/dev/null || true
            for csproj in "$DEST_DIR"/*.csproj "/workspace"/*.csproj; do
                if [ -f "$csproj" ]; then
                    cp "$csproj" "$snip_dir/" 2>/dev/null || true
                fi
            done
            if [ -d "$DEST_DIR/obj" ]; then
                cp -r "$DEST_DIR/obj" "$snip_dir/" 2>/dev/null || true
            elif [ -d "/workspace/obj" ]; then
                cp -r "/workspace/obj" "$snip_dir/" 2>/dev/null || true
            fi
            if ! find "$snip_dir" -maxdepth 1 -name "*.csproj" 2>/dev/null | grep -q .; then
                (cd "$snip_dir" && dotnet new console --force >/dev/null 2>&1 || true)
            fi
            chown -R labuser:labuser "$snip_dir" 2>/dev/null || true
        done
    fi

    # Change ownership and grant write permissions back to container's non-root user
    if [ -f "/app/lab_server.py" ]; then
        chown -R $(stat -c '%U:%G' /app/lab_server.py) /tmp/workspace /workspace 2>/dev/null || true
    else
        chown -R labuser:labuser /tmp/workspace /workspace 2>/dev/null || true
    fi
    chmod -R u+rwX,g+rX,o-rwx /tmp/workspace /workspace 2>/dev/null || true

    echo "SUCCESS"
else
    echo "ERROR: Failed to download archive"
    exit 1
fi
`;

  const payload = {
    action: "run",
    path: "/tmp/bootstrap.sh",
    language: "shell",
    labType: "linux",
    content: shellScript,
  };

  console.log(`[WorkspaceBootstrap] Executing SSM bootstrap sync inside container...`);
  const result = await executeViaSsm(session, payload);
  console.log(`[WorkspaceBootstrap] Container SSM bootstrap outcome:`, result?.output || "No output");
  if (!result || !result.success || !result.output.includes("SUCCESS")) {
    throw new Error(`SSM Bootstrap shell script failed: ${result?.error || result?.output}`);
  }
};

const verifyContainerWorkspace = async (session, requiredFiles) => {
  if (!requiredFiles || requiredFiles.length === 0) return;

  const checks = requiredFiles.map((file) => {
    const isDir = file.endsWith("/");
    const cleanFile = isDir ? file.slice(0, -1) : file;
    const testFlag = isDir ? "-d" : "-f";
    
    return `( [ ${testFlag} "/tmp/workspace/workspace/${cleanFile}" ] || [ ${testFlag} "/workspace/${cleanFile}" ] || find /tmp/workspace/workspace /workspace -maxdepth 3 -name "${cleanFile}" 2>/dev/null | grep -q . )`;
  }).join(" && ");

  const shellScript = `#!/bin/sh
if ${checks}; then
    echo "VERIFY_SUCCESS"
else
    echo "VERIFY_FAILED"
    exit 1
fi
`;

  const payload = {
    action: "run",
    path: "/tmp/verify_workspace.sh",
    language: "shell",
    labType: "linux",
    content: shellScript,
  };

  console.log(`[WorkspaceBootstrap] Verifying container workspace with required files: ${requiredFiles.join(", ")}`);
  const result = await executeViaSsm(session, payload);
  if (!result || !result.success || !result.output.includes("VERIFY_SUCCESS")) {
    throw new Error(`Workspace verification failed. Required files not found: ${requiredFiles.join(", ")}. Container output: ${result?.output || "None"}`);
  }
  console.log(`[WorkspaceBootstrap] Container workspace verification PASSED.`);
};

const verifyLocalWorkspace = (localDestDir, requiredFiles) => {
  if (!requiredFiles || requiredFiles.length === 0) return;

  for (const file of requiredFiles) {
    const fullPath = path.join(localDestDir, file);
    if (!fs.existsSync(fullPath)) {
      // Check if it exists in any immediate subdirectory (like MyWebApp)
      let found = false;
      try {
        const subdirs = fs.readdirSync(localDestDir).filter(f => fs.statSync(path.join(localDestDir, f)).isDirectory());
        for (const subdir of subdirs) {
          if (fs.existsSync(path.join(localDestDir, subdir, file))) {
            found = true;
            break;
          }
        }
      } catch (err) {
        console.warn(`[verifyLocalWorkspace] Subdirectory scan failed:`, err.message);
      }
      if (!found) {
        throw new Error(`Workspace verification failed. Required local file or folder missing: ${file}`);
      }
    }
  }
  console.log(`[WorkspaceBootstrap] Local workspace verification PASSED.`);
};

const PREBAKED_WORKSPACE_LAB_TYPES = new Set([
  "php-laravel", "react", "flutter", "ansible", "jenkins", "terraform",
]);

const hasPrebakedWorkspaceFiles = (session) => {
  const labType = String(session?.labType || "").toLowerCase();
  const labId = String(session?.labId || "").toLowerCase();
  for (const t of PREBAKED_WORKSPACE_LAB_TYPES) {
    if (labType === t || labId === `${t}-lab` || labId.includes(t)) return true;
  }
  return false;
};

// Two overlapping status polls can both read bootstrapState NOT_STARTED before either writes
// BOOTSTRAPPING (the DB flag is check-then-set, not atomic). Within this process the second call
// joins the first instead of starting a second unpack. Not a distributed lock: see
// lib/workspaceState.js.
const bootstrapsInFlight = new Map();

export const bootstrap = (session, netInfo = null) => {
  const sessionId = session?.sessionId;
  const running = bootstrapsInFlight.get(sessionId);
  if (running) return running;
  const promise = bootstrapOnce(session, netInfo).finally(() => bootstrapsInFlight.delete(sessionId));
  bootstrapsInFlight.set(sessionId, promise);
  return promise;
};

// Main bootstrap execution
const bootstrapOnce = async (session, netInfo = null) => {
  const sessionId = session.sessionId;

  // Re-fetch session to ensure fresh state check
  const freshSession = await getSession(sessionId);
  if (!freshSession) {
    console.warn(`[WorkspaceBootstrap] Session ${sessionId} not found during start.`);
    return;
  }

  // Idempotency: Skip if already successfully bootstrapped
  if (freshSession.isBootstrapped && freshSession.bootstrapState === "READY" && freshSession.bootstrapVersion === BOOTSTRAP_VERSION) {
    console.log(`[WorkspaceBootstrap] Session ${sessionId} is already bootstrapped (READY). Skipping.`);
    return;
  }

  // DB Coordination: Check if another replica/process is already bootstrapping
  if (freshSession.bootstrapState === "BOOTSTRAPPING") {
    const now = Date.now();
    const startedAt = freshSession.bootstrapStartedAt ? new Date(freshSession.bootstrapStartedAt).getTime() : now;
    // If it has been running for less than timeout, do not duplicate
    if (now - startedAt < BOOTSTRAP_TIMEOUT_MS) {
      console.log(`[WorkspaceBootstrap] Bootstrap already in progress by another worker for session ${sessionId}.`);
      return;
    }
    console.warn(`[WorkspaceBootstrap] Previous bootstrap for session ${sessionId} hung or timed out. Re-initiating.`);
  }

  const bootstrapT0 = Date.now();
  // Atomically update DB status to BOOTSTRAPPING to acquire lock
  await updateSession(sessionId, {
    bootstrapState: "BOOTSTRAPPING",
    bootstrapStartedAt: new Date().toISOString(),
    message: "Initializing workspace and downloading templates...",
  });

  let hadTemplateConfig = false;
  const runBootstrapOnce = async () => {
    const lab = await getLabById(freshSession.labId);
    const config = getTemplateConfig(freshSession, lab);

    if (!config) {
      // Fresh cold containers and unclaimed warm-pool tasks already start with a clean
      // workspace; running an SSM shell script here blocked READY for 10-30s on ExecuteCommandAgent.
      console.log(`[WorkspaceBootstrap] Lab ${freshSession.labId} does not require template archive.`);
      return;
    }
    hadTemplateConfig = true;

    if (config.skipBootstrap) {
      console.log(`[WorkspaceBootstrap] Lab ${freshSession.labId} has skipBootstrap configured. Skipping template sync.`);
      return;
    }

    const { assetKey, requiredFiles } = config;
    const bucket = ENV.testCasesBucket || "vlab-dev-lab-files-0kdrg0q8";
    const ttl = ENV.labBootstrapPresignTtlSeconds || 3600;

    console.log(`[WorkspaceBootstrap] Resolving starter files for key: s3://${bucket}/${assetKey}`);
    const presignedUrl = await getPresignedUrl(bucket, assetKey, ttl);

    const isEcs = !!freshSession.taskArn && (ENV.ecsCluster || netInfo);

    if (isEcs) {
      // Container boot
      console.log(`[WorkspaceBootstrap] Performing container bootstrap for session ${sessionId}`);
      
      let ssmFallbackNeeded = false;
      let baseUrl = "";
      const readyTimeout = isDirectContainerMode() ? 30000 : 6000;
      try {
        const ready = await waitForContainerReady(freshSession, readyTimeout);
        baseUrl = `http://${ready.host}:${ready.port}`;
      } catch (err) {
        console.warn(`[WorkspaceBootstrap] Container TCP probe failed: ${err.message}. Direct HTTP REST is unreachable.`);
        ssmFallbackNeeded = true;
      }

      if (!ssmFallbackNeeded) {
        console.log(`[WorkspaceBootstrap] Sending POST /bootstrap to container API: ${baseUrl}/bootstrap`);
        const headers = { "Content-Type": "application/json" };
        if (freshSession.sessionToken) {
          headers["X-Session-Token"] = freshSession.sessionToken;
        }
        
        try {
          const response = await fetch(`${baseUrl}/bootstrap`, {
            method: "POST",
            headers,
            body: JSON.stringify({
              sessionId: freshSession.sessionId,
              labType: freshSession.labType,
              starterUrl: presignedUrl,
              bootstrapVersion: "1"
            }),
          });

          if (response.status === 404) {
            console.warn(`[WorkspaceBootstrap] Container bootstrap endpoint returned HTTP 404. Falling back to SSM...`);
            ssmFallbackNeeded = true;
          } else if (!response.ok) {
            throw new Error(`Container bootstrap endpoint returned HTTP ${response.status}`);
          } else {
            const resData = await response.json();
            console.log(`[WorkspaceBootstrap] Container bootstrap response:`, resData);

            if (resData.success !== true || resData.bootstrapped !== true || resData.verified !== true) {
              throw new Error(resData.reason || resData.message || "Workspace verification failed inside the container runtime");
            }
            console.log(`[WorkspaceBootstrap] Container bootstrap and verification passed.`);
          }
        } catch (err) {
          console.warn(`[WorkspaceBootstrap] HTTP bootstrap attempt failed: ${err.message}. Checking SSM fallback...`);
          if (err.message.includes("404") || err.message.includes("fetch failed") || err.message.includes("refused") || err.message.includes("timeout")) {
            ssmFallbackNeeded = true;
          } else {
            throw err;
          }
        }
      }

      if (ssmFallbackNeeded && process.env.DISABLE_SSM !== "true") {
        console.log(`[WorkspaceBootstrap] Running SSM-based S3 bootstrap fallback...`);
        await runContainerSsmBootstrap(freshSession, presignedUrl);
        await verifyContainerWorkspace(freshSession, requiredFiles);
      }
    } else {
      // Local boot
      console.log(`[WorkspaceBootstrap] Performing local mock bootstrap for session ${sessionId}`);
      const root = getLocalWorkspaceRoot();
      if (!fs.existsSync(root)) {
        fs.mkdirSync(root, { recursive: true });
      }

      const tempTarPath = path.join(root, `bootstrap_${sessionId}.tar.gz`);

      console.log(`[WorkspaceBootstrap] Downloading starter archive to: ${tempTarPath}`);
      await downloadFile(presignedUrl, tempTarPath);

      console.log(`[WorkspaceBootstrap] Extracting archive...`);
      await extractTar(tempTarPath, root);

      if (fs.existsSync(tempTarPath)) {
        fs.unlinkSync(tempTarPath);
      }

      // Script normalization
      for (const filename of ["gradlew", "build.sh"]) {
        const filepath = path.join(root, filename);
        if (fs.existsSync(filepath)) {
          try {
            let content = fs.readFileSync(filepath, "utf8");
            content = content.replace(/\r\n/g, "\n");
            fs.writeFileSync(filepath, content, "utf8");
            fs.chmodSync(filepath, 0o755);
          } catch (e) {
            console.warn(`[WorkspaceBootstrap] Local script normalization failed: ${e.message}`);
          }
        }
      }

      // Verify local workspace contents
      verifyLocalWorkspace(root, requiredFiles);
    }
  };

  // A timed-out attempt is still running (it cannot be cancelled). Starting a retry next to it
  // would unpack twice at once, so a slow attempt gets one more window to finish instead; a retry
  // only follows an attempt that actually ended with an error.
  const withinWindow = (attempt) => {
    let timer;
    const timeout = new Promise((resolve) => { timer = setTimeout(() => resolve("TIMEOUT"), BOOTSTRAP_TIMEOUT_MS); });
    return Promise.race([attempt.then(() => "DONE"), timeout]).finally(() => clearTimeout(timer));
  };
  const runAttempt = async () => {
    const attempt = runBootstrapOnce();
    if ((await withinWindow(attempt)) === "DONE") return;
    console.warn(`[WorkspaceBootstrap] Bootstrap for ${sessionId} exceeded ${BOOTSTRAP_TIMEOUT_MS / 1000}s; waiting for the same attempt instead of starting a parallel one.`);
    if ((await withinWindow(attempt)) === "DONE") return;
    attempt.catch(() => {});
    const err = new Error(`Bootstrap timed out (exceeded ${(2 * BOOTSTRAP_TIMEOUT_MS) / 1000}s)`);
    err.timedOut = true;
    throw err;
  };

  try {
    // Attempt 1
    await runAttempt();
  } catch (err) {
    console.warn(`[WorkspaceBootstrap] First bootstrap attempt failed for session ${sessionId}: ${err.message}.${err.timedOut ? "" : " Retrying once..."}`);
    try {
      if (err.timedOut) throw err; // the hung attempt may still be writing: never run a second one
      // Attempt 2 (Exactly one retry)
      await runAttempt();
    } catch (retryErr) {
      console.error(`[WorkspaceBootstrap] Fatal bootstrap failure (including retry) for session ${sessionId}:`, retryErr.message);
      await updateSession(sessionId, {
        bootstrapState: "FAILED",
        bootstrapError: retryErr.message,
        status: "failed",
        message: `Workspace initialization failed: ${retryErr.message}`,
      });
      return;
    }
  }

  // MVC: whatever extracted the starter (the container agent's /bootstrap or the SSM script), the
  // workspace must hold exactly one Program.cs (see dedupeRootProgramScript). Best effort: a
  // failure here only leaves a duplicate that the next MVC Build/Run removes.
  if (isMvcBootstrap(freshSession) && freshSession.taskArn) {
    try {
      const res = await ExecuteCommand.execute(freshSession, `mvc_dedupe_${Date.now().toString(36)}`, {
        path: "/tmp/vlab-mvc-dedupe.sh",
        content: dedupeRootProgramScript(),
        language: "shell",
        labType: "linux",
        action: "run",
      });
      const changed = String(res?.output || "").match(/@@MVC dedupe=(\w+)/);
      if (changed) console.log(`[WorkspaceBootstrap] ${sessionId}: duplicate root Program.cs ${changed[1]}.`);
    } catch (err) {
      console.warn(`[WorkspaceBootstrap] ${sessionId}: Program.cs duplicate check skipped: ${err.message}`);
    }
  }

  // Finish atomically with respect to saves (upsertFile takes the same lock). Files the student
  // saved while the archive was being extracted were kept in the session store (syncPending);
  // write them over the extracted starter files, then mark the workspace READY. Starter-only
  // cache entries are dropped so the next listing reads the real container tree.
  await withSessionLock(sessionId, async () => {
    const latest = (await getSession(sessionId)) || freshSession;
    const saved = (Array.isArray(latest.files) ? latest.files : []).filter((f) => f?.savedAt);
    const replayed = await replayPendingSaves({ ...latest, status: "running" }, saved);
    const pending = replayed.filter((f) => f.syncPending).length;
    let filesToStore = replayed;
    try {
      filesToStore = fitFilesToBudget(replayed).files;
    } catch (err) {
      console.warn(`[WorkspaceBootstrap] ${sessionId}: ${err.message}`);
    }
    if (saved.length) {
      console.log(`[WorkspaceBootstrap] Replayed ${saved.length - pending}/${saved.length} file(s) saved during bootstrap for session ${sessionId}.`);
    }
    // Non-template labs with clean empty container images (e.g. cpp, c, python, java, nodejs)
    // already start with 0 files (plus any student saves replayed above): mark filesIndexed=true so
    // the Editor opens immediately without failing if GET /files is unimplemented and SSM is off.
    const markIndexed = !hadTemplateConfig && !hasPrebakedWorkspaceFiles(latest);
    await updateSession(sessionId, {
      bootstrapState: "READY",
      lifecycleStage: "EDITOR_READY",
      isBootstrapped: true,
      bootstrapCompletedAt: new Date().toISOString(),
      bootstrapVersion: BOOTSTRAP_VERSION,
      status: "running",
      files: filesToStore,
      filesIndexed: markIndexed,
      message: "Lab Ready",
    });
  });
  console.log(`[WorkspaceBootstrap] [TIMING] Bootstrap COMPLETED for session ${sessionId} in ${Date.now() - bootstrapT0} ms. Lifecycle: EDITOR_READY.`);
};

/**
 * Console <-> MVC switch of a running .NET session (see services/dotnetProjectSwitch.js).
 * The container is switched first; the session is only updated when the container confirmed the
 * switch, so a failure can never leave "Console" selected with the MVC project still in place.
 * The project being left is kept (stashed in the container), never deleted.
 */
export const switchDotnetSubtypeWorkspace = async (dbSession, targetSubtype, { exec, execAsRoot } = {}) => {
  const sessionId = dbSession.SessionId;
  const normalizedSubtype = normalizeDotnetSubtype(targetSubtype) === "mvc" ? "mvc" : "console";
  const assetKey = dotnetStarterKey(normalizedSubtype);
  const previousSubtype = normalizeDotnetSubtype(dbSession.Subtype) || null;

  console.log(`[WorkspaceBootstrap] Switching session ${sessionId} from .NET '${previousSubtype || "unknown"}' to '${normalizedSubtype}' (template: ${assetKey})`);

  // New file writes are refused while the switch runs (isWorkspaceSwitching); writes already
  // queued finish first (session lock), so nothing is written into the wrong project.
  try {
    await runWhileSwitching(sessionId, () =>
      withSessionLock(sessionId, () => switchProjectLocked({ dbSession, sessionId, normalizedSubtype, assetKey, previousSubtype, exec, execAsRoot })),
    );
  } catch (err) {
    if (err?.code === "WORKSPACE_SWITCHING") {
      throw new HttpError(err.message, 409, { code: "WORKSPACE_SWITCHING", retryable: true });
    }
    throw err;
  }

  const files = await listFiles(sessionId, { refresh: true }).catch(() => []);
  return {
    success: true,
    subtype: normalizedSubtype,
    dotnetSubtype: normalizedSubtype,
    starterAssetKey: assetKey,
    files,
    message: `Switched to .NET ${normalizedSubtype === "mvc" ? "MVC Web App" : "Console App"} successfully.`,
  };
};

const switchProjectLocked = async ({ dbSession, sessionId, normalizedSubtype, assetKey, previousSubtype, exec, execAsRoot }) => {
  let session = await getSession(sessionId);
  if (!session) {
    session = {
      sessionId,
      labId: dbSession.LabId,
      userId: dbSession.UserId,
      taskArn: dbSession.TaskArn,
      containerPort: dbSession.ContainerPort,
      publicIp: dbSession.PublicIp,
      status: "running",
    };
  }
  const taskArn = session?.taskArn || dbSession?.TaskArn || dbSession?.taskArn;
  if (taskArn) session.taskArn = taskArn;

  const bucket = ENV.testCasesBucket || "vlab-dev-lab-files-0kdrg0q8";
  const presignedUrl = await getPresignedUrl(bucket, assetKey, ENV.labBootstrapPresignTtlSeconds || 3600);

  if (taskArn) {
    // Same channel as Build/Run (direct HTTP to the container agent, SSM fallback).
    const run = exec || ((s, payload) => ExecuteCommand.execute(s, `switch_${sessionId}_${Date.now()}`, payload));
    const payload = {
      action: "run",
      path: "/tmp/vlab-dotnet-switch.sh",
      language: "shell",
      labType: "linux",
      content: switchProjectScript({ from: previousSubtype, to: normalizedSubtype, templateUrl: presignedUrl }),
    };
    const logOutcome = (label, o, r) => {
      console.log(`[WorkspaceBootstrap] ${label} ${sessionId}:`, JSON.stringify({ ok: o.ok, error: o.error, rollback: o.rollback, kept: o.kept, restored: o.restored, extracted: o.extracted }));
      // The container's own message (e.g. "mv: cannot move ...: Permission denied") names the cause.
      if (!o.ok) console.warn(`[WorkspaceBootstrap] ${label} ${sessionId} container output:`, String(r?.output || r?.error || "").replace(/https?:\/\/\S+/g, "<url>").slice(-1500));
    };
    let res = await run(session, payload);
    let outcome = parseSwitchOutput(res?.output);
    logOutcome("Switch", outcome, res);
    // The container agent runs as the lab user and cannot move folders that were created as root
    // (files saved through ECS exec). The script undid its steps, so run it once more as root.
    if (["STASH_FAILED", "RESTORE_FAILED", "EXTRACT_FAILED", "NO_STASH"].includes(outcome.error) && outcome.rollback !== "failed" && process.env.DISABLE_SSM !== "true") {
      res = await (execAsRoot || executeViaSsm)(session, payload);
      outcome = parseSwitchOutput(res?.output);
      logOutcome("Switch (as root)", outcome, res);
    }
    if (!outcome.ok) {
      const reason = (outcome.error && SWITCH_ERROR_MESSAGES[outcome.error]) || res?.error || "the lab container did not confirm the switch";
      throw new HttpError(`Could not switch to the .NET ${normalizedSubtype === "mvc" ? "MVC" : "Console"} project: ${reason} ${outcome.rollback === "failed" ? "Some files could not be put back in the workspace; they are kept in the lab container. Please do not stop the lab and contact support." : "Your current project was not changed."}`, 502, {
        code: "SUBTYPE_SWITCH_FAILED",
        reason: outcome.error || null,
        retryable: true,
      });
    }
  } else {
    // Local development without ECS: one workspace folder on disk.
    const root = getLocalWorkspaceRoot();
    clearDiskWorkspace();
    const tempTarPath = path.join(root, `switch_${sessionId}.tar.gz`);
    await downloadFile(presignedUrl, tempTarPath);
    await extractTar(tempTarPath, root);
    if (fs.existsSync(tempTarPath)) fs.unlinkSync(tempTarPath);
  }

  // The container holds the new project: now record it everywhere (MySQL row and session store),
  // and drop file listings/caches of the previous project. Saved user code is not touched.
  await labSessionRepository.updateSession(sessionId, { Subtype: normalizedSubtype });
  await updateSession(sessionId, {
    dotnetSubtype: normalizedSubtype,
    subtype: normalizedSubtype,
    starterAssetKey: assetKey,
    files: [],
    filesIndexed: false,
    bootstrapState: "READY",
    isBootstrapped: true,
  });
};

