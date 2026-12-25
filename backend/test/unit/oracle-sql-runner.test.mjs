import test, { mock } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";

process.env.DISABLE_SSM = "true";

import { buildOracleSqlRunnerScript, isOracleSqlPayload, prepareOracleSqlText } from "../../lib/oracleSqlRunner.js";

test("isOracleSqlPayload detects oracle SQL runs only", () => {
  assert.equal(isOracleSqlPayload({ labType: "oracle", language: "sql", path: "/workspace/query.sql" }), true);
  assert.equal(isOracleSqlPayload({ labId: "oracle-lab", language: "sql", path: "/workspace/test.sql" }), true);
  assert.equal(isOracleSqlPayload({ labType: "mysql", language: "sql", path: "/workspace/query.sql" }), false);
  assert.equal(isOracleSqlPayload({ labType: "postgres", language: "sql", path: "/workspace/query.sql" }), false);
  assert.equal(isOracleSqlPayload({ labType: "oracle", language: "python", path: "/workspace/helper.py" }), false);
});

test("prepareOracleSqlText sets formatting headers and appends EXIT when omitted", () => {
  const prepared = prepareOracleSqlText("SELECT 1 FROM DUAL;\r\n");
  assert.ok(prepared.includes("SET SERVEROUTPUT ON SIZE UNLIMITED"));
  assert.ok(!prepared.includes("\r\n"));
  assert.ok(prepared.trimEnd().endsWith("EXIT;"));

  const withExit = prepareOracleSqlText("SELECT 1 FROM DUAL;\nEXIT;\n");
  assert.equal(withExit.match(/EXIT;/gi)?.length, 1);
});

test("buildOracleSqlRunnerScript emits valid shell loop and base64-encoded SQL", () => {
  const script = buildOracleSqlRunnerScript("CREATE TABLE t (id NUMBER);");
  assert.ok(script.includes('for CAND in "system/$PW@//localhost:1521/XEPDB1"'));
  assert.ok(script.includes('"$SQLPLUS_BIN" -S -L "$CONN" @"$SQL_FILE"'));
  assert.ok(script.includes("VLAB_ORACLE_B64_EOF"));
});

test("ExecutionService wraps oracle SQL runs into shell sqlplus runner instead of passing labType=oracle", async () => {
  let receivedBody = null;
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => { body += c; });
    req.on("end", () => {
      receivedBody = JSON.parse(body || "{}");
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ success: true, output: "Table created.\n", exitCode: 0 }));
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const port = server.address().port;
  test.after(() => server.close());

  const realLabTools = await import("../../lib/labTools.js");
  mock.module("../../lib/labTools.js", {
    namedExports: {
      ...realLabTools,
      getContainerHost: () => "127.0.0.1",
      getContainerPort: async () => port,
    },
  });

  const { executeCode } = await import("../../services/ExecutionService.js");
  const result = await executeCode(
    { sessionId: "o1", labId: "oracle-lab", labType: "oracle", status: "running", containerPort: port },
    { path: "/workspace/query.sql", content: "SELECT 1 FROM DUAL;", language: "sql", labType: "oracle" },
  );

  assert.equal(result.success, true);
  assert.equal(receivedBody.language, "shell");
  assert.equal(receivedBody.labType, "linux");
  assert.equal(receivedBody.path, "/workspace/.vlab_tmp/run_oracle.sh");
  assert.ok(receivedBody.content.includes("SQLPLUS_BIN"));
});
