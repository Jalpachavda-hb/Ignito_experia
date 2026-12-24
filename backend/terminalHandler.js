import pty from 'node-pty';
import os from 'os';
import fs from 'fs';
import path from 'path';
import { getSession } from './services/sessionRepository.js';
import { ENV } from './config/env.js';
import { verifyAccessToken } from './lib/jwt.js';
import { authorizeLabSession } from './lib/sessionAccess.js';
import { toWorkspacePath } from './lib/workspacePath.js';

const activePtys = new Map();
const tabPtys = new Map(); // `${sessionId}:${tabId}` -> persistent PTY entry across brief reconnects
const readySessionContainers = new Map(); // sessionId -> containerName
const readyTaskContainers = new Map(); // taskId -> containerName
const TAB_PTY_GRACE_MS = Number(process.env.TERMINAL_REATTACH_GRACE_MS || 120000);
const MISSED_OUTPUT_MAX_BYTES = 64 * 1024;
let pluginInstalledChecked = false;

const VLAB_BASHRC = `[ -f /etc/bash.bashrc ] && . /etc/bash.bashrc
[ -f ~/.bashrc ] && . ~/.bashrc
if [ -d /workspace ] && [ -w /workspace ]; then
  export HISTFILE=/workspace/.bash_history
else
  export HISTFILE=\${HOME:-/tmp}/.bash_history
fi
touch "$HISTFILE" 2>/dev/null || true
export HISTSIZE=5000 HISTFILESIZE=10000 HISTCONTROL=ignoredups
shopt -s histappend 2>/dev/null || true
shopt -s checkwinsize 2>/dev/null || true
history -r "$HISTFILE" 2>/dev/null || true
if [ -n "$PROMPT_COMMAND" ]; then
  case "$PROMPT_COMMAND" in
    *"history -a"*) ;;
    *) PROMPT_COMMAND="history -a; $PROMPT_COMMAND" ;;
  esac
else
  PROMPT_COMMAND="history -a"
fi
`;

export const buildPersistentShellCommand = () => {
  const bashrcB64 = Buffer.from(VLAB_BASHRC, "utf-8").toString("base64");
  return `sh -c "if [ -x /bin/bash ]; then printf %s ${bashrcB64} | base64 -d > /tmp/.vlab_bashrc && exec bash --rcfile /tmp/.vlab_bashrc -i; else exec sh; fi"`;
};

const forcePtyResize = (entry) => {
  if (!entry?.ptyProcess || !entry?.size) return;
  const { cols, rows } = entry.size;
  const bounceCols = cols > 20 ? cols - 1 : cols + 1;
  try {
    entry.ptyProcess.resize(bounceCols, rows);
    setTimeout(() => {
      try {
        if (entry.ptyProcess) {
          entry.ptyProcess.resize(entry.size.cols, entry.size.rows);
        }
      } catch {}
    }, 60);
  } catch (err) {
    console.warn('Force resize failed:', err.message);
  }
};

const bindSocketToTabEntry = (socket, entry, tabKey) => {
  socket.on('terminal-input', (data) => {
    try {
      entry.ptyProcess.write(data);
    } catch (err) {
      console.error('[PTY WRITE ERROR]', err.message);
    }
  });

  socket.on('terminal-run-file', ({ path: filePath, content, language }) => {
    try {
      const located = toWorkspacePath(filePath);
      const containerFile = located.containerPath;
      const b64 = Buffer.from(content || "").toString('base64');
      const syncCmd = `echo "${b64}" | base64 -d > "${containerFile}"`;

      let runCmd = '';
      if (language === 'python') runCmd = `python3 "${containerFile}"`;
      else if (language === 'java') runCmd = `javac "${containerFile}" && java Main`;
      else if (language === 'javascript') runCmd = `node "${containerFile}"`;
      else runCmd = `echo "Language ${language} not supported for direct run"`;

      entry.ptyProcess.write(`\nclear || cls\n${syncCmd} > /dev/null 2>&1\n${runCmd}\n`);
    } catch (err) {
      console.error('[PTY RUN FILE ERROR]', err.message);
      socket.emit('terminal-output', `\r\n\x1b[31m[Rejected path]\x1b[0m\r\n`);
    }
  });

  socket.on('terminal-resize', ({ cols, rows }) => {
    const safeCols = Math.max(20, Number(cols) || 120);
    const safeRows = Math.max(5, Number(rows) || 30);
    entry.size = { cols: safeCols, rows: safeRows };
    try {
      entry.ptyProcess.resize(safeCols, safeRows);
    } catch (err) {
      console.warn('Resize failed:', err.message);
    }
  });

  socket.on('disconnect', () => {
    console.log('Terminal disconnected:', socket.id);
    activePtys.delete(socket.id);
    if (entry.socket !== socket) return;
    entry.socket = null;
    entry.killTimer = setTimeout(() => {
      try {
        if (!entry.socket && entry.ptyProcess) {
          console.log('[KILLING PTY AFTER DISCONNECT]', tabKey || socket.id);
          entry.ptyProcess.kill();
        }
        if (tabKey && tabPtys.get(tabKey) === entry) {
          tabPtys.delete(tabKey);
        }
        if (fs.existsSync(entry.userTempDir)) {
          fs.rmSync(entry.userTempDir, { recursive: true, force: true });
        }
      } catch (err) {
        console.warn('PTY clean up failed:', err.message);
      }
    }, TAB_PTY_GRACE_MS);
  });
};

const authFromSocket = (socket) => {
  const header = socket.handshake.headers?.authorization || "";
  const bearer = String(header).replace(/^(?:Bearer\s+)+/i, "").trim();
  const token = socket.handshake.auth?.token || socket.handshake.query?.token || bearer;
  if (!token) return null;
  try {
    const claims = verifyAccessToken(token);
    return {
      userId: claims.sub || claims.userId,
      id: claims.sub || claims.userId,
      email: claims.email,
      role: claims.role,
      tenantId: claims.tenantId || claims.universityId || null,
    };
  } catch {
    return null;
  }
};

// OSC window-title sequences (\x1b]0;…\x07) and orphaned "0;…" when ESC is dropped (SSM/ECS).
const stripOscTitleSequences = (data) => {
  return data
    .replace(/\x1b\]0;[^\x07]*\x07/g, "")
    .replace(/^0;[^\r\n]*\r/g, "");
};

// Strips early SSM noise from early stream chunks.
const stripStartupNoise = (data) => {
  let cleaned = data.toString()
    .replace(/The Session Manager plugin was installed successfully\.\s*Use the AWS CLI to start a session\.[\r\n]*/g, '')
    .replace(/Starting session with SessionId:\s*[a-zA-Z0-9-]+[\r\n]*/g, '');

  const promptIndex = cleaned.indexOf('bash-');
  if (promptIndex !== -1) {
    cleaned = cleaned.substring(promptIndex);
  }
  return cleaned;
};

export const setupTerminal = (io) => {
  io.on("connection", async (socket) => {
    console.log("[Terminal] Client connected:", socket.id);

    const sessionId = socket.handshake.query.sessionId;
    const rawTabId = String(socket.handshake.query.tabId || "default").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 48) || "default";
    const tabKey = sessionId ? `${sessionId}:${rawTabId}` : null;
    const pendingSize = { cols: 120, rows: 30 };
    const onPreReadyResize = ({ cols, rows } = {}) => {
      if (Number(cols) > 0) pendingSize.cols = Math.max(20, Number(cols));
      if (Number(rows) > 0) pendingSize.rows = Math.max(5, Number(rows));
    };
    socket.on('terminal-resize', onPreReadyResize);
    if (!sessionId) {
      socket.emit("terminal-output", "\r\n\x1b[31m[ERROR: Session ID required]\x1b[0m\r\n");
      socket.disconnect();
      return;
    }

    const auth = authFromSocket(socket);
    if (!auth?.userId) {
      socket.emit("terminal-status", { status: "error", message: "Authentication required" });
      socket.emit("terminal-output", "\r\n\x1b[31m[ERROR: Authentication required]\x1b[0m\r\n");
      socket.disconnect();
      return;
    }
    try {
      await authorizeLabSession(auth, sessionId);
    } catch (err) {
      socket.emit("terminal-status", { status: "error", message: err.message || "Forbidden" });
      socket.emit("terminal-output", `\r\n\x1b[31m[ERROR: ${err.message || "Forbidden"}]\x1b[0m\r\n`);
      socket.disconnect();
      return;
    }

    let session = null;
    try {
      session = await getSession(sessionId);
    } catch (err) {
      console.error('[Session Error]', err.message);
    }

    const cluster = process.env.ECS_CLUSTER || session?.cluster;

    console.log('[Terminal Debug - Session Setup]', {
      event: 'START_LAB_TERMINAL_CONNECTION',
      sessionId: sessionId,
      socketId: socket.id,
      sessionExists: !!session,
      taskArn: session?.taskArn || null,
      taskId: session?.taskArn ? session.taskArn.split('/').pop() : null,
      cluster: cluster,
      labId: session?.labId || null,
      containerName: ENV.ecsContainerName || 'lab-runtime'
    });

    const taskId = session?.taskArn ? session.taskArn.split('/').pop() : null;

    // Re-attach seamlessly if the browser/Socket.IO reconnected within the grace window
    // so running commands and terminal state stay alive instead of resetting to a new shell.
    const existingTabEntry = tabKey ? tabPtys.get(tabKey) : null;
    if (existingTabEntry && existingTabEntry.ptyProcess) {
      if (existingTabEntry.killTimer) {
        clearTimeout(existingTabEntry.killTimer);
        existingTabEntry.killTimer = null;
      }
      existingTabEntry.socket = socket;
      activePtys.set(socket.id, existingTabEntry.ptyProcess);

      socket.off('terminal-resize', onPreReadyResize);
      bindSocketToTabEntry(socket, existingTabEntry, tabKey);
      forcePtyResize(existingTabEntry);
      if (existingTabEntry.missedOutput) {
        socket.emit('terminal-output', existingTabEntry.missedOutput);
        existingTabEntry.missedOutput = "";
      }
      socket.emit('terminal-status', { status: 'ready', message: 'Terminal Reconnected' });
      console.log(`[Terminal] Reattached socket ${socket.id} to existing PTY for ${tabKey}`);
      return;
    }

    let ptyProcess = null;
    let isContainer = false;
    let hasSentContainerOutput = false;

    // Create a unique temporary home directory for this socket connection.
    // This isolates the AWS CLI and Session Manager Plugin configs (telemetry, logs, locks)
    // to prevent TargetNotConnectedException/lock clashing when running multiple concurrent terminals.
    const userTempDir = path.join(os.tmpdir(), `aws_ssm_term_${socket.id}`);
    try {
      fs.mkdirSync(userTempDir, { recursive: true });
    } catch (e) {
      console.warn('[Terminal] Failed to create temp isolation directory:', e.message);
    }

    if (session && session.taskArn && cluster) {
      try {
        const containerName = ENV.ecsContainerName || 'lab-runtime';
        let interactiveShell = process.env.ECS_INTERACTIVE_SHELL || buildPersistentShellCommand();
        if (session.labId === 'oracle' || session.labType === 'oracle') {
          interactiveShell = buildPersistentShellCommand();
        }

        console.log(`Connecting terminal socket ${socket.id} to ECS container...`);

        const { getSsmEnv, resolveSessionManagerPluginPath, resolveAwsCliPath, ensureSessionManagerPluginInstalled } = await import('./services/awsExecuteCommand.js');
        if (!pluginInstalledChecked) {
          await ensureSessionManagerPluginInstalled();
          pluginInstalledChecked = true;
        }
        let pluginPath = resolveSessionManagerPluginPath();
        let awsExePath = resolveAwsCliPath();

        let actualContainerName = readySessionContainers.get(sessionId) || readyTaskContainers.get(taskId) || containerName;
        let agentReady = readySessionContainers.has(sessionId) || readyTaskContainers.has(taskId);

        if (!agentReady) {
          try {
            const { describeTask } = await import('./services/ecsService.js'); 

            const checkReadiness = (task) => {
              if (!task || task.lastStatus !== 'RUNNING') return false;
              const runningAgentContainer = task.containers?.find(c => 
                c.managedAgents?.some(a => a.name === 'ExecuteCommandAgent' && a.lastStatus === 'RUNNING')
              );
              if (runningAgentContainer && runningAgentContainer.name) {
                actualContainerName = runningAgentContainer.name;
                return true;
              }
              return false;
            };

            const initialTaskDetails = await describeTask(session.taskArn, cluster);
            if (checkReadiness(initialTaskDetails)) {
              agentReady = true;
            } else {
              socket.emit('terminal-status', { status: 'polling', message: 'Waiting for container agent...' });
              console.log('[Terminal] Polling ExecuteCommandAgent readiness...');

              for (let i = 0; i < 40; i++) {
                await new Promise(resolve => setTimeout(resolve, 1500));
                const taskDetails = await describeTask(session.taskArn, cluster);
                if (checkReadiness(taskDetails)) {
                  agentReady = true;
                  break;
                }
                socket.emit('terminal-status', {
                  status: 'polling',
                  message: `Connecting to container shell (${i + 1}/40)...`,
                });
              }
            }
          } catch (err) {
            console.warn('[Readiness Check Error]', err.message);
          }
        }

        if (!agentReady) {
          console.warn('[ExecuteCommandAgent NOT READY] Timeout reached.');
          socket.emit('terminal-status', {
            status: 'timeout',
            message: 'Could not open a shell in the container. If BUILD/RUN is active, wait for it to finish and retry.',
          });
          return;
        } else {
          console.log('[ExecuteCommandAgent READY] Container:', actualContainerName);
        }

        const region = process.env.AWS_REGION || "ap-south-1";
        const ptyArgs = [
          "ecs",
          "execute-command",
          "--cluster",
          cluster,
          "--task",
          taskId,
          "--container",
          actualContainerName,
          "--interactive",
          "--command",
          interactiveShell,
          "--region",
          region,
        ];

        const ptyEnv = {
          ...process.env,
          ...getSsmEnv(),
          HOME: userTempDir,
          USERPROFILE: userTempDir,
          HOMEPATH: userTempDir,
          TERM: "xterm-256color",
          AWS_PAGER: "",
        };

        if (os.platform() === 'win32') {
          const pathDelimiter = ';';
          const pathKey = Object.keys(ptyEnv).find(k => k.toUpperCase() === 'PATH') || 'PATH';
          const additions = [];
          
          if (ENV.awsPtyPathAdditions) {
            additions.push(...ENV.awsPtyPathAdditions.split(';').map(p => p.trim()).filter(Boolean));
          } else {
            additions.push(
              'C:\\Program Files\\Amazon\\SessionManagerPlugin\\bin',
              'C:\\Program Files\\Amazon\\AWSCLIV2'
            );
            const userHome = os.homedir();
            const pythonDir = path.join(userHome, 'AppData', 'Local', 'Python');
            if (fs.existsSync(pythonDir)) {
              try {
                const folders = fs.readdirSync(pythonDir);
                for (const folder of folders) {
                  additions.push(path.join(pythonDir, folder, 'Scripts'));
                }
              } catch (e) {}
            }
          }
          const pathString = additions.join(pathDelimiter);
          ptyEnv[pathKey] = `${pathString}${pathDelimiter}${ptyEnv[pathKey] || ''}`;
        }

        // Direct session-manager-plugin PTY connection via pure AWS SDK ExecuteCommand
        if (pluginPath && (fs.existsSync(pluginPath) || os.platform() !== "win32")) {
          try {
            const { ECSClient, ExecuteCommandCommand } = await import('@aws-sdk/client-ecs');
            const ecsClient = new ECSClient({ region });
            let ecsRes = null;
            const maxSdkAttempts = 8;

            for (let attempt = 1; attempt <= maxSdkAttempts; attempt++) {
              try {
                console.log(`[ECS TERMINAL] Initiating ExecuteCommand via AWS SDK (attempt ${attempt}/${maxSdkAttempts}) for task: ${taskId}...`);
                ecsRes = await ecsClient.send(new ExecuteCommandCommand({
                  cluster,
                  task: taskId,
                  container: actualContainerName,
                  interactive: true,
                  command: interactiveShell,
                }));

                if (ecsRes?.session) {
                  break;
                }
              } catch (sdkErr) {
                const errMsg = sdkErr?.message || '';
                const isAgentLag =
                  sdkErr?.name === 'InvalidParameterException' ||
                  sdkErr?.name === 'TargetNotConnectedException' ||
                  errMsg.includes("isn't running") ||
                  errMsg.includes("not running") ||
                  errMsg.includes("not enabled") ||
                  errMsg.includes("TargetNotConnected");

                if (isAgentLag && attempt < maxSdkAttempts) {
                  console.warn(`[ECS TERMINAL SDK RETRY] Agent handshake pending (${errMsg}). Retrying in 2.5s (${attempt}/${maxSdkAttempts})...`);
                  socket.emit('terminal-status', {
                    status: 'polling',
                    message: `Connecting to shell (${attempt}/${maxSdkAttempts})...`,
                  });
                  await new Promise((r) => setTimeout(r, 2500));
                } else {
                  throw sdkErr;
                }
              }
            }

            if (ecsRes?.session) {
              const pluginArgs = [JSON.stringify(ecsRes.session), region, "StartSession", ""];
              console.log("========== SESSION MANAGER PLUGIN TERMINAL ==========");
              console.log("Plugin   :", pluginPath);
              console.log("Session  :", ecsRes.session.sessionId);
              console.log("====================================================");

              ptyProcess = pty.spawn(pluginPath, pluginArgs, {
                name: "xterm-256color",
                cols: pendingSize.cols,
                rows: pendingSize.rows,
                cwd: process.cwd(),
                useConpty: process.env.USE_CONPTY !== 'false',
                env: ptyEnv,
              });

              activePtys.set(socket.id, ptyProcess);
              isContainer = true;
              readySessionContainers.set(sessionId, actualContainerName);
              readyTaskContainers.set(taskId, actualContainerName);
              socket.emit('terminal-status', { status: 'ready', message: 'Terminal Connected' });
              console.log(`[SUCCESS] ECS terminal connected via session-manager-plugin for socket ${socket.id}`);
            }
          } catch (sdkTermErr) {
            console.warn(`[ECS TERMINAL SDK WARNING] ${sdkTermErr.message}. Trying AWS CLI fallback...`);
          }
        }

        // AWS CLI fallback only IF aws executable actually exists on disk and SDK didn't succeed
        if (!ptyProcess && awsExePath && (fs.existsSync(awsExePath) || (os.platform() !== 'win32' && awsExePath !== 'aws'))) {
          console.log("========== AWS EXECUTE COMMAND CLI FALLBACK ==========");
          console.log("AWS CLI :", awsExePath);
          console.log("Cluster :", cluster);
          console.log("Command :", ptyArgs.join(" "));
          console.log("=====================================================");

          ptyProcess = pty.spawn(awsExePath, ptyArgs, {
            name: "xterm-256color",
            cols: pendingSize.cols,
            rows: pendingSize.rows,
            cwd: process.cwd(),
            useConpty: process.env.USE_CONPTY !== 'false',
            env: ptyEnv,
          });

          activePtys.set(socket.id, ptyProcess);
          isContainer = true;
          readySessionContainers.set(sessionId, actualContainerName);
          readyTaskContainers.set(taskId, actualContainerName);
          socket.emit('terminal-status', { status: 'ready', message: 'Terminal Connected' });
          console.log(`[SUCCESS] ECS terminal connected via AWS CLI for socket ${socket.id}`);
        }

      } catch (err) {
        console.error('[ECS TERMINAL FAILED]', err.message);
        socket.emit('terminal-output', `\r\n\x1b[31m[ECS TERMINAL FAILED: ${err.message}]\x1b[0m\r\n`);
        return;
      }
    }

    if (!ptyProcess) {
      console.warn("[Terminal] Refusing API-server shell. Container PTY was not created.");
      socket.emit("terminal-status", {
        status: "error",
        message: "Container shell is unavailable. The lab terminal does not run on the API server.",
      });
      socket.emit("terminal-output", "\r\n\x1b[31m[Container shell is unavailable]\x1b[0m\r\n");
      socket.disconnect();
      return;
    }

    // =====================================
    // TERMINAL EVENT LISTENERS
    // =====================================
    const tabEntry = {
      ptyProcess,
      socket,
      userTempDir,
      size: { ...pendingSize },
      missedOutput: "",
      killTimer: null,
    };
    socket.off('terminal-resize', onPreReadyResize);
    if (tabKey) {
      tabPtys.set(tabKey, tabEntry);
    }

    ptyProcess.onData((data) => {
      if (isContainer) {
        if (!hasSentContainerOutput) {
          data = stripStartupNoise(data);
          // Re-apply size with a 1-col bounce once SSM stream is active so ConPTY/SSM
          // always transmits SIGWINCH with actual cols/rows to the container shell.
          forcePtyResize(tabEntry);
        } else {
          data = stripOscTitleSequences(data)
            .replace(/The Session Manager plugin was installed successfully\.\s*Use the AWS CLI to start a session\.[\r\n]*/g, '')
            .replace(/Starting session with SessionId:\s*[a-zA-Z0-9-]+[\r\n]*/g, '');
        }
        if (!data) return;
        hasSentContainerOutput = true;
      }
      if (tabEntry.socket && tabEntry.socket.connected) {
        tabEntry.socket.emit('terminal-output', data);
      } else {
        tabEntry.missedOutput += data;
        if (tabEntry.missedOutput.length > MISSED_OUTPUT_MAX_BYTES) {
          tabEntry.missedOutput = tabEntry.missedOutput.slice(-MISSED_OUTPUT_MAX_BYTES);
        }
      }
    });

    ptyProcess.onExit(({ exitCode }) => {
      console.log('PTY EXIT CODE:', exitCode);
      if (exitCode !== 0) {
        if (sessionId) readySessionContainers.delete(sessionId);
        if (taskId) readyTaskContainers.delete(taskId);
      }
      if (tabEntry.killTimer) {
        clearTimeout(tabEntry.killTimer);
        tabEntry.killTimer = null;
      }
      if (tabKey && tabPtys.get(tabKey) === tabEntry) {
        tabPtys.delete(tabKey);
      }
      if (tabEntry.socket && tabEntry.socket.connected) {
        tabEntry.socket.emit('terminal-output', `\r\n[Terminal exited with code ${exitCode}]\r\n`);
      }
      activePtys.delete(socket.id);
    });

    ptyProcess.on('error', (err) => {
      console.error('[PTY ERROR]', err);
      if (tabEntry.socket && tabEntry.socket.connected) {
        tabEntry.socket.emit('terminal-output', `\r\n\x1b[31m${err.message}\x1b[0m\r\n`);
      }
    });

    // =====================================
    // SOCKET LISTENERS
    // =====================================
    bindSocketToTabEntry(socket, tabEntry, tabKey);

    // Signal ready for frontend tab
    if (isContainer) {
      socket.emit('terminal-status', { status: 'ready', message: 'Terminal Connected' });
    }
  });
};
