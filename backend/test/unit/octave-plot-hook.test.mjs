import test, { mock } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";

import {
  FALLBACK_FREESANS_TTF_B64,
  buildOctaveSetupScript,
  shouldInjectOctaveHook,
  wrapOctaveCode,
} from "../../lib/octavePlotHook.js";

test("FALLBACK_FREESANS_TTF_B64 decodes to a valid TrueType SFNT binary", () => {
  const buf = Buffer.from(FALLBACK_FREESANS_TTF_B64, "base64");
  assert.ok(buf.length > 1000);
  // TrueType sfnt version header 0x00010000
  assert.equal(buf.readUInt32BE(0), 0x00010000);
  assert.ok(buf.toString("ascii").includes("FreeSans") === false); // UTF-16BE in name table
  assert.ok(buf.includes(Buffer.from("FreeSans", "utf16le").swap16()));
});

test("buildOctaveSetupScript sets up FreeSans.otf fallback, fontconfig, vlab_init, and vlab_flush_plots", () => {
  const sh = buildOctaveSetupScript();
  assert.ok(sh.includes("/usr/share/fonts/opentype/freefont/FreeSans.otf"));
  assert.ok(sh.includes("/tmp/vlab_fonts.conf"));
  assert.ok(sh.includes("/tmp/_vlab_oct/vlab_init.m"));
  assert.ok(sh.includes("/tmp/_vlab_oct/vlab_flush_plots.m"));
});

test("shouldInjectOctaveHook skips standalone function/classdef files and injects scripts", () => {
  assert.equal(shouldInjectOctaveHook("% header comment\nA = [1 2];\nplot(A);\n"), true);
  assert.equal(shouldInjectOctaveHook("% helper\nfunction y = f(x)\n  y = x + 1;\nend\n"), false);
  assert.equal(shouldInjectOctaveHook("classdef MyClass\nend\n"), false);
  assert.equal(shouldInjectOctaveHook("try, vlab_init(); catch, end;"), false);
});

test("wrapOctaveCode preserves user line count and handles local functions via atexit", () => {
  const script = "% Line 1\nA = [3, 2; 1, 4];\nfigure;\nplot(A);";
  const wrapped = wrapOctaveCode(script);
  const firstLine = wrapped.split("\n")[0];
  assert.ok(firstLine.includes("vlab_init()"));
  assert.ok(firstLine.endsWith("% Line 1"));
  assert.ok(wrapped.includes("vlab_flush_plots()"));
  assert.ok(wrapped.includes("FONTCONFIG_FILE=/tmp/vlab_fonts.conf"));
  assert.ok(wrapped.includes("VLAB_OCTAVE_BOOTED=1"));
  assert.ok(wrapped.includes("/tmp/_vlab_oct/run_target.m"));

  const withLocalFn = "x = sq(3);\nfunction y = sq(a)\n  y = a^2;\nend";
  const wrappedFn = wrapOctaveCode(withLocalFn);
  assert.equal(wrappedFn.trimEnd().endsWith("end"), true);
  assert.ok(!wrappedFn.endsWith("try, vlab_flush_plots(); catch, end\n"));
});

test("ExecutionService.executeCode injects Octave hook for matlab and extracts plotHtml", async () => {
  let receivedBody = null;
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      receivedBody = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          success: true,
          exitCode: 0,
          output:
            "Solution vector x:\n   1\n   2\n<!-- VLAB_PLOT_START -->\n<img src=\"data:image/png;base64,AAA\"/>\n<!-- VLAB_PLOT_END -->",
        })
      );
    });
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();

  try {
    const labToolsActual = await import("../../lib/labTools.js");
    mock.module("../../lib/labTools.js", {
      exports: {
        ...labToolsActual,
        getContainerPort: async () => port,
        getContainerHost: () => "127.0.0.1",
      },
    });
    const { executeCode } = await import("../../services/ExecutionService.js");
    const result = await executeCode(
      { sessionId: "oct-1", labId: "matlab-lab", status: "running", publicIp: "127.0.0.1" },
      {
        path: "/workspace/script.m",
        language: "matlab",
        labType: "matlab",
        content: "% test\nx = [1; 2];\ndisp(x);\nfigure; plot(x);",
      },
      { runId: "run_oct_1" }
    );

    assert.equal(result.success, true);
    assert.ok(receivedBody?.content?.includes("vlab_init()"));
    assert.ok(receivedBody?.content?.includes("vlab_flush_plots()"));
    assert.equal(result.output, "Solution vector x:\n   1\n   2");
    assert.equal(result.plotHtml, '<img src="data:image/png;base64,AAA"/>');
  } finally {
    mock.restoreAll();
    await new Promise((resolve) => server.close(resolve));
  }
});
