/**
 * The MVC preview tunnel end to end, without a network path to the application port:
 *   browser -> mvcPreviewProxy (transport "tunnel") -> tunnelScript run with `sh` (as the lab
 *   container would run it) -> 127.0.0.1:<app port>
 * A local HTTP server plays the ASP.NET Core application. Needs sh + python3 (and curl for the
 * curl fallback test); skipped when they are missing.
 */
import test, { after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { spawnSync, spawn } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { tunnelScript, parseTunnelOutput } from "../../services/mvc/previewTunnel.js";
import { createMvcPreviewProxy } from "../../mvcPreviewProxy.js";
import { signMvcPreviewToken } from "../../lib/jwt.js";

const has = (cmd) => spawnSync("sh", ["-c", `command -v ${cmd}`]).status === 0;
const HAS_SH = spawnSync("sh", ["-c", "exit 0"]).status === 0;
const HAS_PY = HAS_SH && has("python3") && spawnSync("python3", ["-c", "print(1)"]).status === 0;
const HAS_CURL = HAS_SH && has("curl") && has("base64");

const dir = mkdtempSync(join(tmpdir(), "vlab-tunnel-"));
let n = 0;
const runInContainer = (script) =>
  new Promise((resolve) => {
    const file = join(dir, `fetch-${++n}.sh`);
    writeFileSync(file, script);
    const child = spawn("sh", [file]);
    let output = "";
    child.stdout.on("data", (c) => { output += c; });
    child.stderr.on("data", (c) => { output += c; });
    child.on("close", (code) => resolve({ output, exitCode: code }));
  });

const PAGE = `<!DOCTYPE html><html><head><link rel="stylesheet" href="/css/site.css"></head>
<body><a href="/Home/Privacy">Privacy</a><form action="/Home/Contact" method="post"></form><img src="/img/logo.png"></body></html>`;
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0xff, 0x10, 0x0a, 0x0d]);
const seen = [];
const app = http.createServer((req, res) => {
  const chunks = [];
  req.on("data", (c) => chunks.push(c));
  req.on("end", () => {
    const body = Buffer.concat(chunks).toString();
    seen.push({ method: req.method, url: req.url, headers: req.headers, body });
    if (req.url === "/") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "set-cookie": ".AspNetCore.Antiforgery.x=tok; path=/; samesite=strict; httponly" });
      return res.end(PAGE);
    }
    if (req.url === "/css/site.css") {
      res.writeHead(200, { "content-type": "text/css" });
      return res.end("body{background:url(/img/bg.png)}");
    }
    if (req.url === "/img/logo.png") {
      res.writeHead(200, { "content-type": "image/png" });
      return res.end(PNG);
    }
    if (req.url === "/Home/Contact" && req.method === "POST") {
      res.writeHead(302, { location: "/Home/Thanks?name=" + encodeURIComponent(new URLSearchParams(body).get("name") || "") });
      return res.end();
    }
    res.writeHead(404, { "content-type": "text/plain" });
    res.end("not found");
  });
});
await new Promise((r) => app.listen(0, "127.0.0.1", r));
const APP_PORT = app.address().port;

after(async () => {
  app.closeAllConnections?.();
  await new Promise((r) => app.close(r));
  rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
});

test("python3 tunnel: GET, binary body, POST with body, 404 and a closed port", { skip: !HAS_PY && "needs sh + python3" }, async () => {
  const page = parseTunnelOutput((await runInContainer(tunnelScript({ port: APP_PORT, method: "GET", path: "/", headers: [["Host", "localhost"]] }))).output);
  assert.equal(page.status, 200);
  assert.match(page.body.toString(), /Privacy/);

  const png = parseTunnelOutput((await runInContainer(tunnelScript({ port: APP_PORT, method: "GET", path: "/img/logo.png" }))).output);
  assert.deepEqual(png.body, PNG, "binary bodies survive byte for byte");

  const post = parseTunnelOutput((await runInContainer(tunnelScript({
    port: APP_PORT, method: "POST", path: "/Home/Contact",
    headers: [["Host", "localhost"], ["Content-Type", "application/x-www-form-urlencoded"]], body: Buffer.from("name=Ann%20O%27Neil&x=%24(id)"),
  }))).output);
  assert.equal(post.status, 302);
  assert.equal(seen.at(-1).body, "name=Ann%20O%27Neil&x=%24(id)");

  const missing = parseTunnelOutput((await runInContainer(tunnelScript({ port: APP_PORT, method: "GET", path: "/nope" }))).output);
  assert.equal(missing.status, 404);

  const closed = parseTunnelOutput((await runInContainer(tunnelScript({ port: 1, method: "GET", path: "/" }))).output);
  assert.ok(closed.error, "an error, not a fake page");
});

test("curl fallback (no python3 in the container)", { skip: !HAS_CURL && "needs sh + curl + base64" }, async () => {
  const noPy = (s) => s.replace("if command -v python3 >/dev/null 2>&1; then", "if false; then");
  const png = parseTunnelOutput((await runInContainer(noPy(tunnelScript({ port: APP_PORT, method: "GET", path: "/img/logo.png" })))).output);
  assert.equal(png.status, 200);
  assert.deepEqual(png.body, PNG);
  const post = parseTunnelOutput((await runInContainer(noPy(tunnelScript({
    port: APP_PORT, method: "POST", path: "/Home/Contact", headers: [["Content-Type", "application/x-www-form-urlencoded"]], body: Buffer.from("name=Bo"),
  })))).output);
  assert.equal(post.status, 302);
  assert.equal(seen.at(-1).body, "name=Bo");
  const closed = parseTunnelOutput((await runInContainer(noPy(tunnelScript({ port: 1, method: "GET", path: "/" })))).output);
  assert.ok(closed.error);
});

test("full preview through the proxy with NO network path to the app port", { skip: !HAS_PY && "needs sh + python3" }, async () => {
  const SESSION = { sessionId: "sess_t", userId: "7", tenantId: "t1", status: "running", taskArn: "arn:task/1" };
  const proxy = createMvcPreviewProxy({
    getSession: async (id) => (id === SESSION.sessionId ? SESSION : null),
    getHost: () => { throw new Error("the tunnel must not need the container address"); },
    getTarget: () => ({ port: APP_PORT, transport: "tunnel" }),
    tunnelFetch: async (_session, req) => {
      const parsed = parseTunnelOutput((await runInContainer(tunnelScript(req))).output);
      if (parsed.error) throw Object.assign(new Error(parsed.error), { code: "ECONNREFUSED" });
      return parsed;
    },
    sandbox: true,
    frameAncestors: ["http://localhost:5173"],
  });
  const server = http.createServer((req, res) => proxy.middleware(req, res, () => { res.writeHead(404); res.end(); }));
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = `/api/lab-sessions/${SESSION.sessionId}/mvc-preview/${signMvcPreviewToken({ sessionId: SESSION.sessionId, userId: "7", tenantId: "t1" })}`;
  const url = (p) => `http://127.0.0.1:${server.address().port}${base}${p}`;
  try {
    const page = await fetch(url("/"), { headers: { cookie: "refreshToken=secret; theme=dark" } });
    assert.equal(page.status, 200);
    const html = await page.text();
    assert.ok(html.includes(`href="${base}/Home/Privacy"`), "links stay inside the preview");
    assert.ok(html.includes(`action="${base}/Home/Contact"`));
    assert.match(page.headers.get("content-security-policy"), /sandbox/);
    assert.match(page.headers.get("set-cookie"), new RegExp(`Path=${base.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/`));
    const appSaw = seen.at(-1);
    assert.equal(appSaw.headers.cookie, "theme=dark", "platform cookies never reach the app");

    const css = await fetch(url("/css/site.css"));
    assert.ok((await css.text()).includes(`url(${base}/img/bg.png)`));

    const png = await fetch(url("/img/logo.png"));
    assert.deepEqual(Buffer.from(await png.arrayBuffer()), PNG);

    const post = await fetch(url("/Home/Contact"), { method: "POST", redirect: "manual", headers: { "content-type": "application/x-www-form-urlencoded" }, body: "name=Ann" });
    assert.equal(post.status, 302);
    assert.equal(post.headers.get("location"), `${base}/Home/Thanks?name=Ann`);
    assert.equal(seen.at(-1).body, "name=Ann");

    const missing = await fetch(url("/nope"));
    assert.equal(missing.status, 404);
  } finally {
    server.closeAllConnections?.();
    await new Promise((r) => server.close(r));
  }
});

test("tunnel failure gives an error page, never a hang", { skip: !HAS_PY && "needs sh + python3" }, async () => {
  const SESSION = { sessionId: "sess_u", userId: "7", status: "running", taskArn: "arn:task/1" };
  const failures = [];
  const proxy = createMvcPreviewProxy({
    getSession: async () => SESSION,
    getHost: () => null,
    getTarget: () => ({ port: 1, transport: "tunnel" }),
    tunnelFetch: async (_s, req) => {
      const parsed = parseTunnelOutput((await runInContainer(tunnelScript(req))).output);
      throw Object.assign(new Error(parsed.error || "x"), { code: "ECONNREFUSED" });
    },
    onUpstreamFailure: (id) => failures.push(id),
  });
  const server = http.createServer((req, res) => proxy.middleware(req, res, () => {}));
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  try {
    const token = signMvcPreviewToken({ sessionId: SESSION.sessionId, userId: "7" });
    const r = await fetch(`http://127.0.0.1:${server.address().port}/api/lab-sessions/${SESSION.sessionId}/mvc-preview/${token}/`);
    assert.equal(r.status, 502);
    assert.match(await r.text(), /not responding/);
    assert.deepEqual(failures, [SESSION.sessionId]);
  } finally {
    server.closeAllConnections?.();
    await new Promise((r) => server.close(r));
  }
});
