/**
 * MVC preview reverse proxy (mvcPreviewProxy.js) against a real local HTTP server that plays the
 * student's ASP.NET Core application. Covers authorization (token, session, owner, tenant,
 * application state), routing, query strings, static CSS/JS, form posts, redirects, cookies,
 * header hygiene, upstream failures and WebSocket upgrades.
 * Run with: node --test --experimental-test-module-mocks
 */
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import net from "node:net";
import { createMvcPreviewProxy, parsePreviewUrl, rewriteHtml, rewriteCss, rewriteLocation, rewriteSetCookie } from "../../mvcPreviewProxy.js";
import { signMvcPreviewToken, signJupyterEmbedToken } from "../../lib/jwt.js";

// ---------- the student's "ASP.NET Core MVC" application ----------
const seen = [];
const PAGE = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Home Page - MyWebApp</title>
<link rel="stylesheet" href="/lib/bootstrap/dist/css/bootstrap.min.css" />
<link rel="stylesheet" href="/css/site.css?v=abc" />
<link rel="stylesheet" href="//cdn.example.com/x.css" />
</head><body><header><a class="navbar-brand" href="/">MyWebApp</a>
<a class="nav-link" href="/Home/Privacy">Privacy</a><a href="https://example.org/docs">Docs</a></header>
<h1 class="display-4">Welcome from the edited view</h1>
<img src="/images/logo.png" srcset="/images/logo.png 1x, /images/logo@2x.png 2x">
<form action="/Home/Contact" method="post"><input name="__RequestVerificationToken" value="tok"><input name="name"></form>
<script src="/js/site.js?v=1"></script></body></html>`;

const app = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    seen.push({ method: req.method, url: req.url, headers: req.headers, body });
    const u = new URL(req.url, "http://app");
    if (u.pathname === "/" || u.pathname === "/Home/Index") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "x-frame-options": "DENY", "content-security-policy": "frame-ancestors 'self'" });
      return res.end(PAGE);
    }
    if (u.pathname === "/css/site.css") {
      res.writeHead(200, { "content-type": "text/css" });
      return res.end("body{background:url(/images/bg.png)} .a{background:url('/images/a.png')} .b{background:url(//cdn/x.png)}");
    }
    if (u.pathname === "/js/site.js") {
      res.writeHead(200, { "content-type": "application/javascript" });
      return res.end("console.log('/not/rewritten');");
    }
    if (u.pathname === "/images/logo.png") {
      res.writeHead(200, { "content-type": "image/png" });
      return res.end(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0xff]));
    }
    if (u.pathname.startsWith("/Products/Details/")) {
      res.writeHead(200, { "content-type": "application/json" });
      return res.end(JSON.stringify({ id: u.pathname.split("/").pop(), sort: u.searchParams.get("sort"), q: u.searchParams.get("q") }));
    }
    if (u.pathname === "/Home/Contact" && req.method === "POST") {
      res.writeHead(302, { location: "/Home/Thanks?name=" + encodeURIComponent(new URLSearchParams(body).get("name") || ""), "set-cookie": ["flash=sent; path=/; samesite=lax; httponly", ".AspNetCore.Antiforgery.x=abc; Path=/; Domain=localhost; SameSite=Strict"] });
      return res.end();
    }
    if (u.pathname === "/upload" && req.method === "POST") {
      res.writeHead(200, { "content-type": "text/plain" });
      return res.end(`${req.headers["content-type"].split(";")[0]}:${body.length}`);
    }
    if (u.pathname === "/absolute-redirect") {
      res.writeHead(301, { location: `http://${req.headers.host}/Home/Privacy` });
      return res.end();
    }
    res.writeHead(404, { "content-type": "text/plain" });
    res.end("not found");
  });
});
const upgraded = new Set();
app.on("upgrade", (req, socket) => {
  upgraded.add(socket);
  seen.push({ upgrade: true, url: req.url, headers: req.headers });
  socket.write("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n");
  socket.on("data", (d) => socket.write(`echo:${d}`));
});
await new Promise((r) => app.listen(0, "127.0.0.1", r));
const APP_PORT = app.address().port;

// ---------- sessions & proxy ----------
const sessions = new Map([
  ["s1", { sessionId: "s1", userId: "7", tenantId: "uniA", status: "running", taskArn: "arn:1", appRunning: true }],
  ["s2", { sessionId: "s2", userId: "8", tenantId: "uniA", status: "running", taskArn: "arn:2", appRunning: true }],
  ["s3", { sessionId: "s3", userId: "9", tenantId: "uniB", status: "running", taskArn: "arn:3", appRunning: false }],
  ["s4", { sessionId: "s4", userId: "10", tenantId: "uniA", status: "stopped", taskArn: "arn:4", appRunning: true }],
  ["s5", { sessionId: "s5", userId: "11", tenantId: "uniA", status: "running", taskArn: "arn:5", appRunning: true, deadPort: true }],
]);
const failures = [];
let closedPort;
{
  const tmp = net.createServer();
  await new Promise((r) => tmp.listen(0, "127.0.0.1", r));
  closedPort = tmp.address().port;
  await new Promise((r) => tmp.close(r));
}
const proxy = createMvcPreviewProxy({
  getSession: async (id) => (sessions.has(id) ? { ...sessions.get(id) } : null),
  getHost: () => "127.0.0.1",
  getTarget: (s) => (s.appRunning ? { port: s.deadPort ? closedPort : APP_PORT } : null),
  onUpstreamFailure: (id, err) => failures.push({ id, code: err.code }),
  frameAncestors: ["https://app.example.com"],
});
const front = http.createServer((req, res) => proxy.middleware(req, res, () => { res.writeHead(404); res.end("next"); }));
front.on("upgrade", (req, socket, head) => { proxy.handleUpgrade(req, socket, head); });
await new Promise((r) => front.listen(0, "127.0.0.1", r));
const FRONT = `http://127.0.0.1:${front.address().port}`;
test.after(() => {
  for (const s of upgraded) s.destroy();
  app.closeAllConnections();
  front.closeAllConnections();
  app.close();
  front.close();
});

const tokenFor = (sessionId, userId, tenantId = "uniA") => signMvcPreviewToken({ sessionId, userId, tenantId });
const base = (sid, token) => `/api/lab-sessions/${sid}/mvc-preview/${token}`;
const T1 = tokenFor("s1", "7");
const B1 = base("s1", T1);
const get = (path, opts = {}) => fetch(`${FRONT}${path}`, { redirect: "manual", ...opts });

// ------------------------------------------------------------------ pure helpers

test("preview URL parsing keeps the app path and query", () => {
  const p = parsePreviewUrl(`/api/lab-sessions/abc/mvc-preview/TOK/Home/Privacy?x=1&y=2`);
  assert.deepEqual(p, { basePath: "/api/lab-sessions/abc/mvc-preview/TOK", sessionId: "abc", token: "TOK", rest: "/Home/Privacy", query: "?x=1&y=2" });
  assert.equal(parsePreviewUrl("/api/lab-sessions/abc/jupyter/x"), null);
  assert.equal(parsePreviewUrl("/api/files"), null);
});

test("rewriters: root-relative URLs go under the preview prefix; external and protocol-relative ones do not", () => {
  const b = "/api/lab-sessions/s/mvc-preview/T";
  const html = rewriteHtml(PAGE, b);
  assert.match(html, new RegExp(`href="${b}/css/site\\.css\\?v=abc"`));
  assert.match(html, new RegExp(`href="${b}/Home/Privacy"`));
  assert.match(html, new RegExp(`href="${b}/"`));
  assert.match(html, new RegExp(`action="${b}/Home/Contact"`));
  assert.match(html, new RegExp(`src="${b}/js/site\\.js\\?v=1"`));
  assert.match(html, new RegExp(`srcset="${b}/images/logo\\.png 1x, ${b}/images/logo@2x\\.png 2x"`));
  assert.match(html, /href="\/\/cdn\.example\.com\/x\.css"/);
  assert.match(html, /href="https:\/\/example\.org\/docs"/);
  assert.match(html, /<head><script data-vlab-preview>/);
  assert.equal(rewriteHtml(html, b).split(`${b}${b}`).length, 1, "rewriting twice never double-prefixes");
  assert.equal(rewriteCss("a{b:url(/x.png)} c{d:url(\"/y.png\")} e{f:url(//cdn/z.png)}", b), `a{b:url(${b}/x.png)} c{d:url("${b}/y.png")} e{f:url(//cdn/z.png)}`);
  assert.equal(rewriteLocation("/Home/Index", b), `${b}/Home/Index`);
  assert.equal(rewriteLocation("http://10.0.1.5:5000/Home?x=1", b, ["http://10.0.1.5:5000"]), `${b}/Home?x=1`);
  assert.equal(rewriteLocation("https://login.example.com/", b, []), "https://login.example.com/");
  assert.equal(rewriteSetCookie("a=1; Path=/; Domain=x.com; SameSite=Strict; HttpOnly", b, { secure: true }), `a=1; Path=${b}/; HttpOnly; SameSite=None; Secure`);
  assert.equal(rewriteSetCookie("a=1; path=/Account", b, { secure: false }), `a=1; Path=${b}/Account`);
});

// ------------------------------------------------------------------ authorization

test("valid link: the real application page is served with routes rewritten and a sandboxing CSP", async () => {
  const r = await get(`${B1}/`);
  assert.equal(r.status, 200);
  const html = await r.text();
  assert.match(html, /Welcome from the edited view/);
  assert.match(html, new RegExp(`href="${B1}/Home/Privacy"`));
  assert.equal(r.headers.get("x-frame-options"), null, "the app's DENY would block the lab iframe");
  const csp = r.headers.get("content-security-policy");
  assert.match(csp, /^sandbox allow-scripts allow-forms/);
  assert.doesNotMatch(csp, /allow-same-origin/, "student pages must not run in the API origin");
  assert.match(csp, /frame-ancestors https:\/\/app\.example\.com/);
  assert.equal(r.headers.get("referrer-policy"), "no-referrer");
  assert.equal(r.headers.get("cache-control"), "no-store");
});

test("unauthorized requests never reach the application", async () => {
  const before = seen.length;
  const cases = [
    [`${base("s1", "garbage")}/`, 401],
    [`${base("s1", signJupyterEmbedToken("s1", "7"))}/`, 401], // another token scope
    [`${base("s2", T1)}/`, 403], // s1's link used for s2: tenant-mate's container
    [`${base("s2", tokenFor("s2", "7"))}/`, 403], // token claims a user who does not own s2
    [`${base("s1", tokenFor("s1", "7", "uniB"))}/`, 403], // tenant mismatch
    [`${base("nope", tokenFor("nope", "7"))}/`, 404],
    [`${base("s4", tokenFor("s4", "10"))}/`, 410], // session stopped
  ];
  for (const [path, status] of cases) {
    const r = await get(path);
    assert.equal(r.status, status, path);
    assert.match(r.headers.get("content-type"), /text\/html/);
  }
  assert.equal(seen.length, before);
});

test("application not running: clear message, nothing proxied", async () => {
  const r = await get(`${base("s3", tokenFor("s3", "9", "uniB"))}/`);
  assert.equal(r.status, 409);
  assert.match(await r.text(), /Please build and run your MVC application before opening the final view\./);
});

test("missing trailing slash redirects into the preview (so relative links resolve)", async () => {
  const r = await get(`${B1}?a=1`);
  assert.equal(r.status, 302);
  assert.equal(r.headers.get("location"), `${B1}/?a=1`);
});

test("non-preview paths fall through to the API", async () => {
  const r = await get(`/api/files?sessionId=s1`);
  assert.equal(await r.text(), "next");
});

// ------------------------------------------------------------------ routing & assets

test("routes, route parameters and query strings reach the application unchanged", async () => {
  const r = await get(`${B1}/Products/Details/42?sort=price&q=a%20b`);
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { id: "42", sort: "price", q: "a b" });
  assert.equal(seen.at(-1).url, "/Products/Details/42?sort=price&q=a%20b");
});

test("static CSS is rewritten, JS and images are streamed byte-for-byte", async () => {
  const css = await (await get(`${B1}/css/site.css`)).text();
  assert.equal(css, `body{background:url(${B1}/images/bg.png)} .a{background:url('${B1}/images/a.png')} .b{background:url(//cdn/x.png)}`);
  const js = await get(`${B1}/js/site.js?v=1`);
  assert.equal(js.headers.get("content-type"), "application/javascript");
  assert.equal(await js.text(), "console.log('/not/rewritten');");
  const img = await get(`${B1}/images/logo.png`);
  assert.deepEqual([...new Uint8Array(await img.arrayBuffer())], [0x89, 0x50, 0x4e, 0x47, 0x00, 0xff]);
  const missing = await get(`${B1}/nope`);
  assert.equal(missing.status, 404, "the application's own status codes are kept");
});

test("form POST: body forwarded, redirect and cookies scoped to the preview", async () => {
  const r = await get(`${B1}/Home/Contact`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: "__RequestVerificationToken=tok&name=Asha",
  });
  assert.equal(r.status, 302);
  assert.equal(r.headers.get("location"), `${B1}/Home/Thanks?name=Asha`);
  assert.equal(seen.at(-1).body, "__RequestVerificationToken=tok&name=Asha");
  const cookies = r.headers.getSetCookie();
  assert.equal(cookies.length, 2);
  for (const c of cookies) {
    assert.match(c, new RegExp(`Path=${B1}/`));
    assert.doesNotMatch(c, /Domain=/i);
    assert.match(c, /SameSite=None; Secure/, "sandboxed pages send cross-site requests");
  }
});

test("multipart uploads stream through untouched (no API body parser in front)", async () => {
  const fd = new FormData();
  fd.append("file", new Blob(["x".repeat(5000)]), "a.txt");
  const r = await get(`${B1}/upload`, { method: "POST", body: fd });
  const [type, len] = (await r.text()).split(":");
  assert.equal(type, "multipart/form-data");
  assert.ok(Number(len) > 5000);
});

test("absolute redirects to the container address are rewritten (no internal address leaks)", async () => {
  const r = await get(`${B1}/absolute-redirect`);
  assert.equal(r.status, 301);
  assert.equal(r.headers.get("location"), `${B1}/Home/Privacy`);
});

test("platform credentials are never forwarded into the student's container", async () => {
  await get(`${B1}/`, {
    headers: {
      authorization: "Bearer student-jwt",
      "x-lms-token": "lms",
      cookie: "refreshToken=secret; jupyter_sess_s9=abc; .AspNetCore.Antiforgery.x=abc; theme=dark",
    },
  });
  const h = seen.at(-1).headers;
  assert.equal(h.authorization, undefined);
  assert.equal(h["x-lms-token"], undefined);
  assert.equal(h.cookie, ".AspNetCore.Antiforgery.x=abc; theme=dark");
  assert.equal(h.host, `127.0.0.1:${APP_PORT}`);
  assert.equal(h["x-forwarded-prefix"], B1);
});

test("sandboxed fetch/XHR (Origin: null) to the app gets CORS for that opaque origin only", async () => {
  const r = await get(`${B1}/Products/Details/1`, { headers: { origin: "null" } });
  assert.equal(r.headers.get("access-control-allow-origin"), "null");
  const r2 = await get(`${B1}/Products/Details/1`, { headers: { origin: "https://evil.example" } });
  assert.equal(r2.headers.get("access-control-allow-origin"), null);
});

// ------------------------------------------------------------------ failures & websockets

test("application down (connection refused): 502 page and the runtime is told to re-check", async () => {
  const r = await get(`${base("s5", tokenFor("s5", "11"))}/`);
  assert.equal(r.status, 502);
  assert.match(await r.text(), /not responding/);
  assert.equal(failures.at(-1).id, "s5");
});

test("WebSocket upgrades are proxied for the owner and refused otherwise", async () => {
  const handshake = (path) =>
    new Promise((resolve, reject) => {
      const sock = net.connect(front.address().port, "127.0.0.1", () => {
        sock.write(`GET ${path} HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nAuthorization: Bearer leak\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n`);
      });
      let data = "";
      sock.on("data", (d) => {
        data += d;
        if (data.includes("\r\n\r\n") && !data.includes("echo:") && data.startsWith("HTTP/1.1 101")) sock.write("ping");
        if (data.includes("echo:ping") || !data.startsWith("HTTP/1.1 101")) { sock.destroy(); resolve(data); }
      });
      sock.on("error", reject);
      sock.on("close", () => resolve(data));
    });
  const ok = await handshake(`${B1}/hub?id=1`);
  assert.match(ok, /^HTTP\/1\.1 101/);
  assert.match(ok, /echo:ping/);
  const up = seen.filter((s) => s.upgrade).at(-1);
  assert.equal(up.url, "/hub?id=1");
  assert.equal(up.headers.authorization, undefined);
  const denied = await handshake(`${base("s2", T1)}/hub`);
  assert.match(denied, /^HTTP\/1\.1 403/);
});
