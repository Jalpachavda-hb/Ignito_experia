import test from "node:test";
import assert from "node:assert/strict";

import { buildPersistentShellCommand } from "../../terminalHandler.js";

test("buildPersistentShellCommand builds quote-safe persistent bashrc shell with immediate history flush", () => {
  const cmd = buildPersistentShellCommand();
  assert.ok(cmd.startsWith('sh -c "if [ -x /bin/bash ]'));
  assert.ok(!cmd.includes("\n"));
  assert.ok(!cmd.includes("'"));
  assert.ok(cmd.includes("--rcfile /tmp/.vlab_bashrc -i"));

  const b64Match = cmd.match(/printf %s ([A-Za-z0-9+/=]+) \| base64 -d/);
  assert.ok(b64Match, "Expected base64-encoded bashrc payload");
  const rc = Buffer.from(b64Match[1], "base64").toString("utf-8");
  assert.ok(rc.includes("HISTFILE=/workspace/.bash_history"));
  assert.ok(rc.includes("shopt -s histappend"));
  assert.ok(rc.includes("shopt -s checkwinsize"));
  assert.ok(rc.includes('history -r "$HISTFILE"'));
  assert.ok(rc.includes("history -a"));
});
