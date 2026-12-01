// Console <-> MVC switch of a .NET lab session, inside the session's existing container.
//
// Each subtype has its own project:
//   console -> s3://<lab-files bucket>/lab-assets/dotnet/console-snippet/latest.tar.gz
//   mvc     -> s3://<lab-files bucket>/lab-assets/dotnet/mvc/latest.tar.gz
// The workspace only ever holds ONE of them. Switching moves the project being left into a stash
// outside the workspace (nothing is deleted) and brings back the stashed project being entered,
// or extracts its own S3 template the first time. So Console code saved before a switch to MVC
// is exactly there again after switching back, and files of one project never appear in (or get
// compiled with) the other.
//
// Pure functions only (script + output parser); test/integration/dotnet-project-switch.test.mjs
// runs the script for real against temporary directories.

export const DOTNET_STARTER_KEYS = Object.freeze({
  mvc: "lab-assets/dotnet/mvc/latest.tar.gz",
  console: "lab-assets/dotnet/console-snippet/latest.tar.gz",
});

/** S3 key of a .NET subtype's starter project. Anything that is not "mvc" is the Console lab. */
export const dotnetStarterKey = (subtype) => (String(subtype || "").toLowerCase().includes("mvc") ? DOTNET_STARTER_KEYS.mvc : DOTNET_STARTER_KEYS.console);

export const normalizeDotnetSubtype = (value) => {
  const v = String(value || "").toLowerCase().trim();
  if (v.includes("mvc")) return "mvc";
  if (v.includes("console")) return "console";
  return null;
};

export const WORKSPACE_ROOTS = ["/tmp/workspace/workspace", "/workspace"];
export const PROJECT_STASH_DIR = "/tmp/vlab-dotnet-projects";

const shQuote = (value) => `'${String(value).replace(/'/g, `'\\''`)}'`;

/**
 * @param from        subtype being left ("console" | "mvc" | null = detect from the files)
 * @param to          subtype being entered
 * @param templateUrl presigned URL of `to`'s S3 archive (used only when no stashed project exists)
 */
export const switchProjectScript = ({ from, to, templateUrl, roots = WORKSPACE_ROOTS, stashDir = PROJECT_STASH_DIR, snippetDirs = ["/opt/dotnet-snippet", "/opt/dotnet_snippet"] }) => {
  const target = normalizeDotnetSubtype(to);
  if (!target) throw new Error(`Unknown .NET subtype: ${to}`);
  const source = normalizeDotnetSubtype(from) || "";
  return `#!/bin/sh
FROM=${shQuote(source)}
TO=${shQuote(target)}
URL=${shQuote(templateUrl || "")}
STASH=${shQuote(stashDir)}
TMP_TAR="/tmp/vlab-dotnet-switch-$$.tar.gz"
emit() { echo "@@SWITCH $1=$2"; }

# Physical workspace roots, one per line (paths may contain spaces; one root may be a link to
# the other: handle each directory once). Lists below are split on newlines only.
NL='
'
ROOTS=""
for r in ${roots.map(shQuote).join(" ")}; do
  [ -d "$r" ] || continue
  real=$(cd "$r" 2>/dev/null && pwd -P) || continue
  case "$NL$ROOTS" in *"$NL$real$NL"*) ;; *) ROOTS="$ROOTS$real$NL" ;; esac
done
if [ -z "$ROOTS" ]; then
  mkdir -p ${shQuote(roots[0])} || { emit error NO_WORKSPACE; exit 3; }
  ROOTS="$(cd ${shQuote(roots[0])} && pwd -P)$NL"
fi
IFS="$NL"
mkdir -p "$STASH" || { emit error NO_STASH; exit 3; }
stash_of() { echo "$STASH/$1/$(echo "$2" | tr '/' '_')"; }
has_files() { [ -d "$1" ] && [ -n "$(ls -A "$1" 2>/dev/null)" ]; }
# Which project a folder holds: a web SDK project file means MVC.
kind_of() {
  if find "$1" -maxdepth 3 -name '*.csproj' -not -path '*/bin/*' -not -path '*/obj/*' 2>/dev/null | while read -r f; do grep -l 'Microsoft.NET.Sdk.Web' "$f" 2>/dev/null; done | grep -q .; then echo mvc; else echo console; fi
}

# 1. Download the template first (only if some root has no stashed project to bring back), so a
#    failed download changes nothing.
NEED_TEMPLATE=0
for R in $ROOTS; do has_files "$(stash_of "$TO" "$R")" || NEED_TEMPLATE=1; done
if [ "$NEED_TEMPLATE" = "1" ]; then
  if [ -z "$URL" ]; then emit error NO_TEMPLATE_URL; exit 4; fi
  rm -f "$TMP_TAR"
  if command -v curl >/dev/null 2>&1; then curl -sSfL -o "$TMP_TAR" "$URL"
  elif command -v wget >/dev/null 2>&1; then wget -q -O "$TMP_TAR" "$URL"
  elif command -v python3 >/dev/null 2>&1; then python3 -c 'import sys, urllib.request; urllib.request.urlretrieve(sys.argv[1], sys.argv[2])' "$URL" "$TMP_TAR"
  fi
  if [ ! -s "$TMP_TAR" ] || ! tar -tzf "$TMP_TAR" >/dev/null 2>&1; then
    rm -f "$TMP_TAR"
    emit error TEMPLATE_DOWNLOAD_FAILED
    exit 4
  fi
fi

for R in $ROOTS; do
  # 2. Keep the project being left: move it out of the workspace (never deleted).
  if has_files "$R"; then
    # Named after what the folder really holds (after an earlier failed switch the recorded
    # subtype may not match the files); FROM is only the fallback for an unrecognisable folder.
    LEAVING=$(kind_of "$R")
    [ -n "$LEAVING" ] || LEAVING="$FROM"
    S=$(stash_of "$LEAVING" "$R")
    rm -rf "$S" && mkdir -p "$S" || { emit error STASH_FAILED; exit 5; }
    for item in "$R"/* "$R"/.[!.]* "$R"/..?*; do
      [ -e "$item" ] || [ -L "$item" ] || continue
      mv "$item" "$S"/ || { emit error STASH_FAILED; exit 5; }
    done
    emit kept "$LEAVING:$R"
  fi
  # 3. Bring back the project being entered, or start it from its own S3 template.
  S2=$(stash_of "$TO" "$R")
  if has_files "$S2"; then
    for item in "$S2"/* "$S2"/.[!.]* "$S2"/..?*; do
      [ -e "$item" ] || [ -L "$item" ] || continue
      mv "$item" "$R"/ || { emit error RESTORE_FAILED; exit 5; }
    done
    rmdir "$S2" 2>/dev/null
    emit restored "$TO:$R"
  else
    tar -xzf "$TMP_TAR" -C "$R" || { emit error EXTRACT_FAILED; exit 5; }
    emit extracted "$TO:$R"
  fi
  # 4. The workspace must now hold the right kind of project.
  if [ "$(kind_of "$R")" != "$TO" ]; then emit error WRONG_PROJECT; exit 6; fi
done
rm -f "$TMP_TAR"

# Console runs compile in an isolated snippet project: give it this lab's Console project file.
FIRST=$(printf '%s' "$ROOTS" | head -n 1)
for snip in ${snippetDirs.map(shQuote).join(" ")}; do
  if [ "$TO" = "console" ]; then
    mkdir -p "$snip" 2>/dev/null || continue
    for csproj in "$FIRST"/*.csproj; do
      [ -f "$csproj" ] && cp -f "$csproj" "$snip"/ 2>/dev/null
    done
  else
    rm -f "$snip/Program.cs" 2>/dev/null
  fi
done

if [ -f "/app/lab_server.py" ]; then
  OWNER=$(stat -c '%U:%G' /app/lab_server.py 2>/dev/null)
  [ -n "$OWNER" ] && for R in $ROOTS; do chown -R "$OWNER" "$R" 2>/dev/null; done
fi
for R in $ROOTS; do chmod -R u+rwX "$R" 2>/dev/null; done
emit project "$TO"
echo "SUCCESS"
`;
};

export const SWITCH_ERROR_MESSAGES = {
  NO_WORKSPACE: "The lab workspace folder was not found in the container.",
  NO_STASH: "The lab container has no room to keep your current project.",
  NO_TEMPLATE_URL: "The starter project could not be located.",
  TEMPLATE_DOWNLOAD_FAILED: "The starter project could not be downloaded into the lab container.",
  STASH_FAILED: "Your current project could not be set aside, so nothing was switched.",
  RESTORE_FAILED: "Your saved project could not be restored.",
  EXTRACT_FAILED: "The starter project could not be extracted.",
  WRONG_PROJECT: "The workspace does not contain the expected project after the switch.",
};

/** { ok, project, kept: [], restored: [], extracted: [], error } from the script's output. */
export const parseSwitchOutput = (output) => {
  const result = { ok: false, project: null, kept: [], restored: [], extracted: [], error: null };
  for (const line of String(output || "").replace(/\r/g, "").split("\n")) {
    const m = line.match(/^@@SWITCH ([a-z_]+)=(.*)$/);
    if (m) {
      if (["kept", "restored", "extracted"].includes(m[1])) result[m[1]].push(m[2]);
      else result[m[1]] = m[2];
    } else if (line.trim() === "SUCCESS") {
      result.ok = true;
    }
  }
  if (result.error) result.ok = false;
  return result;
};
