/**
 * Builds a POSIX shell runner for Oracle SQL/PLSQL scripts executed inside
 * vlab-dev-oracle-task (gvenzl/oracle-xe), bypassing the container agent's broken
 * sqlplus invocation that prints Usage help and exits 1.
 */

export const isOracleSqlPayload = ({ labType, labId, language, path: filePath } = {}) => {
  const lt = String(labType || "").toLowerCase().trim();
  const lid = String(labId || "").toLowerCase().trim();
  const isOracle = lt === "oracle" || lid === "oracle" || lid === "oracle-lab";
  if (!isOracle) return false;
  const lang = String(language || "").toLowerCase().trim();
  return lang === "sql" || /\.sql$/i.test(String(filePath || ""));
};

export const prepareOracleSqlText = (rawSql = "") => {
  const normalized = String(rawSql || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const header = [
    "SET ECHO OFF",
    "SET FEEDBACK ON",
    "SET HEADING ON",
    "SET LINESIZE 200",
    "SET PAGESIZE 100",
    "SET SERVEROUTPUT ON SIZE UNLIMITED",
  ].join("\n");
  const hasExit = /(?:^|\n)\s*(?:exit|quit)\b[^;\n]*;?\s*$/i.test(normalized);
  const body = normalized.endsWith("\n") ? normalized : `${normalized}\n`;
  return `${header}\n${body}${hasExit ? "" : "EXIT;\n"}`;
};

export const buildOracleSqlRunnerScript = (rawSql = "") => {
  const preparedSql = prepareOracleSqlText(rawSql);
  const sqlB64 = Buffer.from(preparedSql, "utf8").toString("base64");

  return `#!/bin/sh
SQL_FILE="/tmp/vlab_oracle_$$.sql"
trap 'rm -f "$SQL_FILE"' EXIT

cat << 'VLAB_ORACLE_B64_EOF' | base64 -d > "$SQL_FILE"
${sqlB64}
VLAB_ORACLE_B64_EOF

SQLPLUS_BIN=$(command -v sqlplus 2>/dev/null || true)
if [ -z "$SQLPLUS_BIN" ] && [ -n "\${ORACLE_HOME:-}" ] && [ -x "$ORACLE_HOME/bin/sqlplus" ]; then
  SQLPLUS_BIN="$ORACLE_HOME/bin/sqlplus"
fi
if [ -z "$SQLPLUS_BIN" ]; then
  for p in /opt/oracle/product/*/dbhome*/bin/sqlplus /u01/app/oracle/product/*/dbhome*/bin/sqlplus /usr/lib/oracle/*/client*/bin/sqlplus; do
    if [ -x "$p" ]; then
      SQLPLUS_BIN="$p"
      OH=$(dirname "$(dirname "$p")")
      export ORACLE_HOME="\${ORACLE_HOME:-$OH}"
      export PATH="$ORACLE_HOME/bin:$PATH"
      export LD_LIBRARY_PATH="$ORACLE_HOME/lib:\${LD_LIBRARY_PATH:-}"
      break
    fi
  done
fi

if [ -z "$SQLPLUS_BIN" ]; then
  echo "sqlplus binary not found inside Oracle container" >&2
  exit 127
fi

PW="\${ORACLE_PASSWORD:-oracle}"
CONN=""

try_conn() {
  printf 'EXIT;\\n' | "$SQLPLUS_BIN" -S -L "$1" >/dev/null 2>&1
}

if [ -n "\${APP_USER:-}" ] && [ -n "\${APP_USER_PASSWORD:-}" ]; then
  CAND="$APP_USER/$APP_USER_PASSWORD@//localhost:1521/XEPDB1"
  if try_conn "$CAND"; then CONN="$CAND"; fi
fi

if [ -z "$CONN" ]; then
  for CAND in "system/$PW@//localhost:1521/XEPDB1" "system/$PW@//localhost:1521/XE" "sys/$PW@//localhost:1521/XEPDB1 as sysdba" "/ as sysdba"; do
    if try_conn "$CAND"; then
      CONN="$CAND"
      break
    fi
  done
fi

if [ -z "$CONN" ]; then
  CONN="system/$PW@//localhost:1521/XEPDB1"
fi

"$SQLPLUS_BIN" -S -L "$CONN" @"$SQL_FILE"
`;
};
