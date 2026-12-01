// Shell scripts for the ASP.NET Core MVC workflow (build / run / stop / status / logs) and the
// parsers for their output. Pure functions only: no I/O here, so all of it is unit-tested
// (test/unit/mvc-runtime.test.mjs).
//
// Every script reports its facts on lines of the form `@@MVC key=value`; build output and
// application logs are plain lines (logs are fenced by @@MVC-LOG-BEGIN / @@MVC-LOG-END).
// The scripts never print a result they did not observe: "running" is only reported after an
// HTTP request to the application answered.

export const MVC_STATE_DIR = "/tmp/vlab-mvc";
export const WORKSPACE_ROOTS = ["/tmp/workspace/workspace", "/workspace"];
export const ROOT_PROBE_FILE = ".vlab-mvc-root";

const shQuote = (value) => `'${String(value).replace(/'/g, `'\\''`)}'`;

const assertPort = (port) => {
  const n = Number(port);
  if (!Number.isInteger(n) || n < 1 || n > 65535) throw new Error(`Invalid application port: ${port}`);
  return n;
};

// After the app's process group is stopped, whatever still listens on the app port is an orphan
// of that app (e.g. the web process started by "dotnet run" when setsid is unavailable). Linux
// /proc only; called only when our app was running, so a foreign listener is never touched.
const KILL_PORT_OWNER = `
kill_port_owner() {
  [ -n "$1" ] && [ -r /proc/net/tcp ] && command -v python3 >/dev/null 2>&1 || return 0
  python3 - "$1" <<'PY'
import os, sys, signal
port = int(sys.argv[1]); inodes = set()
for name in ("/proc/net/tcp", "/proc/net/tcp6"):
    try:
        for line in open(name).read().splitlines()[1:]:
            p = line.split()
            if p[3] == "0A" and int(p[1].rsplit(":", 1)[1], 16) == port:
                inodes.add(p[9])
    except OSError:
        pass
me = os.getpid()
for pid in filter(str.isdigit, os.listdir("/proc")):
    if int(pid) == me:
        continue
    try:
        for fd in os.listdir("/proc/%s/fd" % pid):
            link = os.readlink("/proc/%s/fd/%s" % (pid, fd))
            if link.startswith("socket:[") and link[8:-1] in inodes:
                os.kill(int(pid), signal.SIGKILL)
                break
    except OSError:
        pass
PY
}
`;

/**
 * Older bootstraps copied the web project's Program.cs (e.g. MyWebApp/Program.cs) to the
 * workspace root, so the file tree showed two Program.cs. The root copy is never compiled (the
 * project builds only its own folder), so edits to it silently did nothing.
 *
 * Only for an MVC workspace: the project is a web SDK project in a sub-folder, it has its own
 * Program.cs, and the root has a Program.cs but no project file of its own. Then:
 *   - identical root copy  -> removed (it is the untouched duplicate);
 *   - edited root copy     -> renamed to Program.cs.root-copy.txt, so the student's text is kept
 *                             and visible but no second Program.cs remains.
 * The project's own Program.cs is never touched. Safe to run any number of times.
 * Prints "@@MVC dedupe=removed|renamed" when it changed something.
 */
export const DEDUPE_ROOT_PROGRAM_FN = `
dedupe_root_program() {
  D_ROOT="$1"; D_PROJ="$2"
  [ -n "$D_ROOT" ] && [ -n "$D_PROJ" ] && [ -f "$D_PROJ" ] || return 0
  D_DIR=$(dirname "$D_PROJ")
  [ "$D_DIR" != "$D_ROOT" ] || return 0
  grep -q 'Microsoft.NET.Sdk.Web' "$D_PROJ" 2>/dev/null || return 0
  [ -f "$D_ROOT/Program.cs" ] && [ -f "$D_DIR/Program.cs" ] || return 0
  ls "$D_ROOT"/*.csproj >/dev/null 2>&1 && return 0
  if [ "$(md5sum < "$D_ROOT/Program.cs" | cut -d' ' -f1)" = "$(md5sum < "$D_DIR/Program.cs" | cut -d' ' -f1)" ]; then
    rm -f "$D_ROOT/Program.cs" && echo "@@MVC dedupe=removed"
  else
    D_TARGET="$D_ROOT/Program.cs.root-copy.txt"
    [ -e "$D_TARGET" ] && D_TARGET="$D_ROOT/Program.cs.root-copy-$(date +%s).txt"
    mv -f "$D_ROOT/Program.cs" "$D_TARGET" && echo "@@MVC dedupe=renamed"
  fi
  return 0
}
`;

/**
 * Standalone duplicate cleanup for every workspace root (run once after an MVC workspace is
 * bootstrapped). Finds the single web project of each root; does nothing when there is none or
 * more than one.
 */
export const dedupeRootProgramScript = ({ roots = WORKSPACE_ROOTS } = {}) => `#!/bin/sh
${DEDUPE_ROOT_PROGRAM_FN}
for R in ${roots.map(shQuote).join(" ")}; do
  [ -d "$R" ] || continue
  WEB=$(find "$R" -maxdepth 4 -name '*.csproj' -not -path '*/bin/*' -not -path '*/obj/*' 2>/dev/null | while read -r f; do grep -l 'Microsoft.NET.Sdk.Web' "$f" 2>/dev/null; done)
  [ "$(printf '%s\\n' "$WEB" | grep -c .)" -eq 1 ] || continue
  dedupe_root_program "$R" "$WEB"
done
echo "@@MVC dedupe_done=1"
`;

// Shared prelude: environment, helpers, workspace root and project discovery.
// Exit codes: 3 = project problem, 4 = port problem, 2 = build failed, 5 = start failed.
const prelude = ({ root, probe, projectHint, stateDir }) => `#!/bin/sh
STATE=${shQuote(stateDir || MVC_STATE_DIR)}
mkdir -p "$STATE" 2>/dev/null
# The script may run as root (ECS exec) or as the lab user (container agent): keep the state
# files usable by both.
chmod 0777 "$STATE" 2>/dev/null
trap 'chmod -R a+rwX "$STATE" 2>/dev/null' EXIT
export DOTNET_CLI_TELEMETRY_OPTOUT=1
export DOTNET_NOLOGO=1
export DOTNET_CLI_WORKLOAD_UPDATE_NOTIFY_DISABLE=1
export DOTNET_SKIP_FIRST_TIME_EXPERIENCE=1
export DOTNET_GENERATE_ASPNET_CERTIFICATE=false

emit() { echo "@@MVC $1=$2"; }

# HTTP status of a URL without following redirects ("000" when nothing answered).
http_status() {
  if command -v python3 >/dev/null 2>&1; then
    python3 - "$1" <<'PY'
import sys, urllib.request, urllib.error
class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None
try:
    r = urllib.request.build_opener(NoRedirect).open(sys.argv[1], timeout=3)
    print(r.status)
except urllib.error.HTTPError as e:
    print(e.code)
except Exception:
    print("000")
PY
  elif command -v curl >/dev/null 2>&1; then
    curl -s -o /dev/null -m 3 -w '%{http_code}' "$1" 2>/dev/null || echo "000"
  else
    echo "000"
  fi
}

# 0 when something accepts TCP connections on 127.0.0.1:$1.
port_in_use() {
  if command -v python3 >/dev/null 2>&1; then
    python3 - "$1" <<'PY'
import socket, sys
s = socket.socket()
s.settimeout(1)
sys.exit(0 if s.connect_ex(("127.0.0.1", int(sys.argv[1]))) == 0 else 1)
PY
  else
    [ "$(http_status "http://127.0.0.1:$1/")" != "000" ]
  fi
}

app_pid() {
  [ -f "$STATE/app.pid" ] || return 1
  P=$(cat "$STATE/app.pid" 2>/dev/null)
  [ -n "$P" ] && kill -0 "$P" 2>/dev/null && echo "$P"
}

${KILL_PORT_OWNER}
stop_app() {
  P=$(cat "$STATE/app.pid" 2>/dev/null)
  OLD_PORT=$(cat "$STATE/app.port" 2>/dev/null)
  if [ -n "$P" ]; then
    WAS_ALIVE=0
    kill -0 "$P" 2>/dev/null && WAS_ALIVE=1
    # The app runs in its own process group (setsid): stop the whole group, never other dotnet
    # processes (a console run or the build server must not be killed).
    kill -TERM -"$P" 2>/dev/null || kill -TERM "$P" 2>/dev/null
    pkill -TERM -P "$P" 2>/dev/null
    i=0
    while kill -0 "$P" 2>/dev/null && [ $i -lt 10 ]; do sleep 0.5; i=$((i+1)); done
    kill -KILL -"$P" 2>/dev/null || kill -KILL "$P" 2>/dev/null
    pkill -KILL -P "$P" 2>/dev/null
    [ "$WAS_ALIVE" = "1" ] && kill_port_owner "$OLD_PORT"
  fi
  rm -f "$STATE/app.pid" "$STATE/app.fingerprint" "$STATE/app.exit" "$STATE/app.cfgport" 2>/dev/null
}

# Workspace root: where the editor's saves land. The backend wrote a nonce probe through the
# same save path just before this script; the root that holds it is the authoritative one.
ROOT=${shQuote(root || "")}
PROBE=${shQuote(probe || "")}
if [ -z "$ROOT" ] && [ -n "$PROBE" ]; then
  for c in ${WORKSPACE_ROOTS.map(shQuote).join(" ")}; do
    if [ -f "$c/${ROOT_PROBE_FILE}" ] && [ "$(cat "$c/${ROOT_PROBE_FILE}" 2>/dev/null)" = "$PROBE" ]; then ROOT="$c"; break; fi
  done
fi
for c in ${WORKSPACE_ROOTS.map(shQuote).join(" ")}; do rm -f "$c/${ROOT_PROBE_FILE}" 2>/dev/null; done
if [ -z "$ROOT" ]; then
  for c in ${WORKSPACE_ROOTS.map(shQuote).join(" ")}; do
    if [ -d "$c" ]; then ROOT="$c"; break; fi
  done
fi
if [ -z "$ROOT" ] || [ ! -d "$ROOT" ]; then
  emit error NO_WORKSPACE
  exit 3
fi
emit root "$ROOT"

# Project discovery: never assumes a project name. Exactly one .csproj, or exactly one web
# project (Sdk="Microsoft.NET.Sdk.Web") among several, or the hint the student chose.
PROJ_FILE=""
HINT=${shQuote(projectHint || "")}
if [ -n "$HINT" ] && [ -f "$ROOT/$HINT" ]; then
  PROJ_FILE="$ROOT/$HINT"
else
  ALL=$(find "$ROOT" -maxdepth 4 -name '*.csproj' -not -path '*/bin/*' -not -path '*/obj/*' -not -path '*/node_modules/*' 2>/dev/null | sort)
  COUNT=$(printf '%s\\n' "$ALL" | grep -c . )
  if [ "$COUNT" -eq 0 ]; then
    emit error NO_PROJECT
    exit 3
  elif [ "$COUNT" -eq 1 ]; then
    PROJ_FILE="$ALL"
  else
    WEB=$(printf '%s\\n' "$ALL" | while read -r f; do grep -l 'Microsoft.NET.Sdk.Web' "$f" 2>/dev/null; done)
    WEBCOUNT=$(printf '%s\\n' "$WEB" | grep -c . )
    if [ "$WEBCOUNT" -eq 1 ]; then
      PROJ_FILE="$WEB"
    else
      emit error MULTIPLE_PROJECTS
      printf '%s\\n' "$ALL" | while read -r f; do emit candidate "\${f#$ROOT/}"; done
      exit 3
    fi
  fi
fi
PROJ_DIR=$(dirname "$PROJ_FILE")
emit project "\${PROJ_FILE#$ROOT/}"
${DEDUPE_ROOT_PROGRAM_FN}
dedupe_root_program "$ROOT" "$PROJ_FILE"

# Fingerprint of everything that is compiled (wwwroot is served from disk, so static file edits
# need neither a build nor a restart).
fingerprint() {
  find "$PROJ_DIR" -type f \\( -name '*.cs' -o -name '*.cshtml' -o -name '*.razor' -o -name '*.csproj' -o -name '*.json' -o -name '*.props' -o -name '*.targets' \\) \\
    -not -path '*/bin/*' -not -path '*/obj/*' -not -path '*/wwwroot/*' -exec md5sum {} + 2>/dev/null | sort | md5sum | cut -d' ' -f1
}

do_build() {
  cd "$PROJ_DIR" || { emit error NO_PROJECT; exit 3; }
  chmod -R u+rwX "$PROJ_DIR" 2>/dev/null
  rm -f "$PROJ_DIR"/obj/*.tmp 2>/dev/null
  rm -f "$STATE/build.ok" 2>/dev/null
  BUILD_FP=$(fingerprint)
  echo "@@MVC-BUILD-BEGIN"
  dotnet build "$PROJ_FILE" --nologo > "$STATE/build.log" 2>&1 < /dev/null
  BUILD_EXIT=$?
  cat "$STATE/build.log"
  echo "@@MVC-BUILD-END"
  emit build_exit "$BUILD_EXIT"
  if [ "$BUILD_EXIT" -eq 0 ]; then
    echo "$BUILD_FP" > "$STATE/build.ok"
  fi
  return "$BUILD_EXIT"
}

# Port from the first "Now listening on: http://<host>:<port>" line of the app log. Program.cs may
# choose its own URL (app.Run("http://..."), UseUrls), which overrides ASPNETCORE_URLS.
listen_port() {
  grep -o 'Now listening on: http://[^[:space:]]*' "$STATE/app.log" 2>/dev/null | head -n 1 | sed -n 's#^Now listening on: http://.*:\\([0-9][0-9]*\\)/*$#\\1#p'
}

print_log() {
  echo "@@MVC-LOG-BEGIN"
  tail -c "\${1:-32768}" "$STATE/app.log" 2>/dev/null
  echo ""
  echo "@@MVC-LOG-END"
}
`;

/**
 * `dotnet build` only. Never starts the application. With `ifStale`, the build is skipped when
 * the last successful build compiled exactly the current sources (used by Run).
 */
export const buildScript = ({ root = "", probe = "", projectHint = "", ifStale = false, stateDir } = {}) => `${prelude({ root, probe, projectHint, stateDir })}
if [ "${ifStale ? "1" : "0"}" = "1" ] && [ -n "$(cat "$STATE/build.ok" 2>/dev/null)" ] && [ "$(cat "$STATE/build.ok" 2>/dev/null)" = "$(fingerprint)" ]; then
  emit build_reused 1
  emit build_exit 0
  exit 0
fi
do_build
exit $?
`;

/**
 * Build when needed, then start Kestrel on 0.0.0.0:<port> in its own process group and wait
 * until it answers HTTP. Clicking Run while the same code is already running does not start a
 * second process; changed code restarts it.
 */
export const runScript = ({ root = "", probe = "", projectHint = "", port, startTimeoutSec = 90, restart = false, stateDir } = {}) => {
  const p = assertPort(port);
  const timeout = Math.max(5, Math.min(600, Math.round(Number(startTimeoutSec) || 90)));
  return `${prelude({ root, probe, projectHint, stateDir })}
PORT=${p}
FP=$(fingerprint)
emit fingerprint "$FP"

RUNNING_PID=$(app_pid)
if [ -n "$RUNNING_PID" ] && [ "${restart ? "1" : "0"}" = "0" ] && [ "$(cat "$STATE/app.fingerprint" 2>/dev/null)" = "$FP" ] && [ "$(cat "$STATE/app.cfgport" 2>/dev/null)" = "$PORT" ]; then
  LIVE_PORT=$(cat "$STATE/app.port" 2>/dev/null)
  [ -n "$LIVE_PORT" ] || LIVE_PORT=$PORT
  CODE=$(http_status "http://127.0.0.1:$LIVE_PORT/")
  if [ "$CODE" != "000" ]; then
    emit app_state already_running
    emit pid "$RUNNING_PID"
    emit listen_port "$LIVE_PORT"
    emit http_status "$CODE"
    print_log 16384
    exit 0
  fi
fi
if [ -n "$RUNNING_PID" ] || [ -f "$STATE/app.pid" ]; then
  stop_app
  emit stopped_previous 1
fi

if port_in_use "$PORT"; then
  emit error PORT_IN_USE
  (command -v ss >/dev/null 2>&1 && ss -ltnp 2>/dev/null | grep ":$PORT ") | head -n 5
  exit 4
fi

if [ "$(cat "$STATE/build.ok" 2>/dev/null)" = "$FP" ]; then
  emit build_reused 1
else
  do_build || exit 2
fi

cd "$PROJ_DIR" || exit 3
: > "$STATE/app.log"
rm -f "$STATE/app.exit"
export ASPNETCORE_URLS="http://0.0.0.0:$PORT"
export ASPNETCORE_ENVIRONMENT=Development
unset ASPNETCORE_HTTP_PORTS ASPNETCORE_HTTPS_PORTS
if command -v setsid >/dev/null 2>&1; then
  setsid sh -c 'dotnet run --project "$1" --no-build --no-launch-profile; echo "$?" > "$2"' vlab-mvc "$PROJ_FILE" "$STATE/app.exit" > "$STATE/app.log" 2>&1 < /dev/null &
else
  nohup sh -c 'dotnet run --project "$1" --no-build --no-launch-profile; echo "$?" > "$2"' vlab-mvc "$PROJ_FILE" "$STATE/app.exit" > "$STATE/app.log" 2>&1 < /dev/null &
fi
PID=$!
echo "$PID" > "$STATE/app.pid"
echo "$FP" > "$STATE/app.fingerprint"
echo "$PORT" > "$STATE/app.port"
echo "$PORT" > "$STATE/app.cfgport"
emit pid "$PID"

i=0
STATE_OUT=timeout
while [ $i -lt ${timeout * 2} ]; do
  if ! kill -0 "$PID" 2>/dev/null || [ -f "$STATE/app.exit" ]; then
    STATE_OUT=crashed
    break
  fi
  CHECK_PORT=$(listen_port)
  [ -n "$CHECK_PORT" ] || CHECK_PORT=$PORT
  CODE=$(http_status "http://127.0.0.1:$CHECK_PORT/")
  if [ "$CODE" != "000" ]; then
    STATE_OUT=running
    echo "$CHECK_PORT" > "$STATE/app.port"
    emit listen_port "$CHECK_PORT"
    emit http_status "$CODE"
    break
  fi
  sleep 0.5
  i=$((i+1))
done

if [ "$STATE_OUT" = "crashed" ]; then
  sleep 0.3
  emit exit_code "$(cat "$STATE/app.exit" 2>/dev/null || echo unknown)"
  rm -f "$STATE/app.pid" "$STATE/app.fingerprint"
elif [ "$STATE_OUT" = "timeout" ]; then
  stop_app
fi
emit app_state "$STATE_OUT"
print_log 32768
[ "$STATE_OUT" = "running" ] && exit 0
exit 5
`;
};

/** Stop the application started by runScript (only that process group). */
export const stopScript = ({ stateDir } = {}) => `#!/bin/sh
STATE=${shQuote(stateDir || MVC_STATE_DIR)}
${KILL_PORT_OWNER}
P=$(cat "$STATE/app.pid" 2>/dev/null)
if [ -n "$P" ] && kill -0 "$P" 2>/dev/null; then
  kill -TERM -"$P" 2>/dev/null || kill -TERM "$P" 2>/dev/null
  pkill -TERM -P "$P" 2>/dev/null
  i=0
  while kill -0 "$P" 2>/dev/null && [ $i -lt 10 ]; do sleep 0.5; i=$((i+1)); done
  kill -KILL -"$P" 2>/dev/null || kill -KILL "$P" 2>/dev/null
  pkill -KILL -P "$P" 2>/dev/null
  kill_port_owner "$(cat "$STATE/app.port" 2>/dev/null)"
  echo "@@MVC was_running=1"
else
  echo "@@MVC was_running=0"
fi
rm -f "$STATE/app.pid" "$STATE/app.fingerprint" "$STATE/app.exit" "$STATE/app.cfgport" 2>/dev/null
echo "@@MVC app_state=stopped"
`;

/** Is the application process alive and answering? Includes the log tail. */
export const statusScript = ({ port, logBytes = 32768, stateDir } = {}) => {
  const p = assertPort(port);
  const bytes = Math.max(1024, Math.min(262144, Number(logBytes) || 32768));
  return `#!/bin/sh
STATE=${shQuote(stateDir || MVC_STATE_DIR)}
P=$(cat "$STATE/app.pid" 2>/dev/null)
LP=$(cat "$STATE/app.port" 2>/dev/null)
case "$LP" in ''|*[!0-9]*) LP=${p} ;; esac
if [ -n "$P" ] && kill -0 "$P" 2>/dev/null && [ ! -f "$STATE/app.exit" ]; then
  echo "@@MVC pid=$P"
  echo "@@MVC listen_port=$LP"
  if command -v python3 >/dev/null 2>&1; then
    CODE=$(python3 - "http://127.0.0.1:$LP/" <<'PY'
import sys, urllib.request, urllib.error
class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None
try:
    print(urllib.request.build_opener(NoRedirect).open(sys.argv[1], timeout=3).status)
except urllib.error.HTTPError as e:
    print(e.code)
except Exception:
    print("000")
PY
)
  else
    CODE=$(curl -s -o /dev/null -m 3 -w '%{http_code}' "http://127.0.0.1:$LP/" 2>/dev/null || echo 000)
  fi
  echo "@@MVC http_status=$CODE"
  if [ "$CODE" = "000" ]; then echo "@@MVC app_state=not_responding"; else echo "@@MVC app_state=running"; fi
elif [ -f "$STATE/app.exit" ]; then
  echo "@@MVC exit_code=$(cat "$STATE/app.exit" 2>/dev/null)"
  echo "@@MVC app_state=crashed"
elif [ -n "$P" ]; then
  echo "@@MVC app_state=crashed"
else
  echo "@@MVC app_state=stopped"
fi
echo "@@MVC-LOG-BEGIN"
tail -c ${bytes} "$STATE/app.log" 2>/dev/null
echo ""
echo "@@MVC-LOG-END"
`;
};

// ---------------------------------------------------------------------------------------------
// Output parsing
// ---------------------------------------------------------------------------------------------

const stripAnsi = (text) =>
  String(text || "")
    .replace(/\x1b\[[0-9;?]*[a-zA-Z]/g, "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n");

/** Split script output into `@@MVC key=value` facts, the build section and the log section. */
export const parseScriptOutput = (raw) => {
  const text = stripAnsi(raw);
  const facts = {};
  const candidates = [];
  const other = [];
  const buildLines = [];
  const logLines = [];
  let section = null;
  for (const line of text.split("\n")) {
    if (line === "@@MVC-BUILD-BEGIN") { section = "build"; continue; }
    if (line === "@@MVC-BUILD-END") { section = null; continue; }
    if (line === "@@MVC-LOG-BEGIN") { section = "log"; continue; }
    if (line === "@@MVC-LOG-END") { section = null; continue; }
    if (section === "build") { buildLines.push(line); continue; }
    if (section === "log") { logLines.push(line); continue; }
    const m = line.match(/^@@MVC ([a-z_]+)=(.*)$/);
    if (m) {
      if (m[1] === "candidate") candidates.push(m[2]);
      else facts[m[1]] = m[2];
      continue;
    }
    other.push(line);
  }
  return {
    facts,
    candidates,
    buildOutput: buildLines.join("\n").replace(/\n+$/, ""),
    logs: logLines.join("\n").replace(/\n+$/, ""),
    other: other.join("\n").trim(),
  };
};

// MSBuild diagnostic: "<file>(<line>,<col>): error CS1002: ; expected [<proj>]"
const DIAGNOSTIC_RE = /^(?:\s*)(.*?)(?:\((\d+),(\d+)(?:,\d+,\d+)?\))?\s*:\s+(error|warning)\s+([A-Z]+\d+)\s*:\s*(.*?)(?:\s+\[[^\]]+\])?\s*$/;

/**
 * Errors and warnings from `dotnet build` output, de-duplicated (MSBuild repeats every
 * diagnostic in its summary). Restore failures (NUxxxx, or "restore" failures) are flagged.
 */
export const parseBuildDiagnostics = (output, root = "") => {
  const seen = new Set();
  const errors = [];
  const warnings = [];
  const rootPrefix = root ? `${root.replace(/\/+$/, "")}/` : "";
  for (const line of String(output || "").split("\n")) {
    const m = line.match(DIAGNOSTIC_RE);
    if (!m) continue;
    const [, rawFile, ln, col, severity, code, message] = m;
    let file = (rawFile || "").trim();
    if (rootPrefix && file.startsWith(rootPrefix)) file = file.slice(rootPrefix.length);
    if (/^(MSBUILD|CSC|dotnet)$/i.test(file)) file = "";
    const key = `${severity}|${file}|${ln}|${col}|${code}|${message}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const item = { severity, code, message: message.trim(), file: file || null, line: ln ? Number(ln) : null, column: col ? Number(col) : null };
    (severity === "error" ? errors : warnings).push(item);
  }
  const restoreFailed =
    errors.some((e) => e.code.startsWith("NU")) ||
    /error\s*:\s*.*(unable to load the service index|failed to restore|restore failed)/i.test(String(output || ""));
  return { errors, warnings, restoreFailed };
};

/** Readable reasons for the codes the scripts emit. */
export const SCRIPT_ERROR_MESSAGES = {
  NO_WORKSPACE: "The lab workspace folder was not found in the container.",
  NO_PROJECT: "No .csproj project file was found in your workspace. An ASP.NET Core MVC project needs one (for example MyWebApp/MyWebApp.csproj).",
  MULTIPLE_PROJECTS: "Your workspace contains several .csproj files and none of them is the only web project, so it is not clear which one to build.",
  PORT_IN_USE: "The application port is already used by another process in the lab container.",
};
