/**
 * Tunnel transport for the MVC preview (services/mvc/previewTunnel.js): script generation, output
 * parsing (python3 and curl formats), the static asset cache.
 * The real script is executed against a live server in test/integration/mvc-tunnel-shell.test.mjs.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {
  tunnelScript,
  parseTunnelOutput,
  parseRawHeaders,
  headersToObject,
  createTunnelCache,
  isCacheableStatic,
} from "../../services/mvc/previewTunnel.js";

const b64 = (s) => Buffer.from(s).toString("base64");
const wrap = (s) => s.match(/.{1,76}/g).join("\n");

test("tunnel script targets only 127.0.0.1:<port> inside the container and validates its inputs", () => {
  const s = tunnelScript({ port: 5000, method: "post", path: "/Home/Contact?x=1", headers: [["Content-Type", "application/x-www-form-urlencoded"]], body: Buffer.from("a=1") });
  assert.match(s, /HTTPConnection\("127\.0\.0\.1", port/);
  assert.match(s, /'http:\/\/127\.0\.0\.1:5000\/Home\/Contact\?x=1'/);
  assert.match(s, /python3 - 5000 /);
  assert.match(s, /-X POST/);
  assert.doesNotMatch(s, /\$\(.*a=1/, "request data is never evaluated by the shell");
  assert.throws(() => tunnelScript({ port: 5000, method: "GET", path: "http://evil/" }), /Invalid request path/);
  assert.throws(() => tunnelScript({ port: 5000, method: "GET", path: "/a b" }), /Invalid request path/);
  assert.throws(() => tunnelScript({ port: 5000, method: "G;rm", path: "/" }), /Invalid HTTP method/);
  assert.throws(() => tunnelScript({ port: 99999, method: "GET", path: "/" }), /Invalid application port/);
});

test("header names/values that could inject into the request are dropped", () => {
  const s = tunnelScript({ port: 5000, method: "GET", path: "/", headers: [["X-Ok", "1"], ["Bad Name", "x"], ["X-Evil", "a\r\nInjected: 1"]] });
  assert.match(s, /-H 'X-Ok: 1'/);
  assert.doesNotMatch(s, /Bad Name|Injected/);
});

test("the script deletes only its own temp file", () => {
  const s = tunnelScript({ port: 5000, method: "GET", path: "/" });
  assert.match(s, /case "\$0" in \/tmp\/vlab-mvc-fetch-\*\.sh\) rm -f "\$0"/);
});

test("python3 output is parsed into status, headers and a binary-safe body", () => {
  const body = Buffer.from([0, 1, 2, 255, 254, 10, 13]);
  const head = b64(JSON.stringify({ s: 302, h: [["Location", "/Home"], ["Set-Cookie", "a=1"], ["Set-Cookie", "b=2"]] }));
  const out = `noise\r\n@@MVC-RESP-HEAD ${head}\r\n@@MVC-RESP-BODY-BEGIN\r\n${body.toString("base64")}\r\n@@MVC-RESP-BODY-END\r\n###EXIT_CODE:0`;
  const r = parseTunnelOutput(out);
  assert.equal(r.status, 302);
  assert.deepEqual(r.body, body);
  assert.deepEqual(headersToObject(r.headers), { location: "/Home", "set-cookie": ["a=1", "b=2"] });
});

test("large bodies split over many base64 lines are reassembled", () => {
  const text = "x".repeat(10000) + "END";
  const out = `@@MVC-RESP-HEAD ${b64(JSON.stringify({ s: 200, h: [] }))}\n@@MVC-RESP-BODY-BEGIN\n${wrap(b64(text))}\n@@MVC-RESP-BODY-END\n`;
  assert.equal(parseTunnelOutput(out).body.toString(), text);
});

test("curl output (raw header block, 100 Continue skipped) is parsed too", () => {
  const raw = "HTTP/1.1 100 Continue\r\n\r\nHTTP/1.1 200 OK\r\nContent-Type: text/html\r\nSet-Cookie: s=1; path=/\r\n\r\n";
  assert.deepEqual(parseRawHeaders(raw), { status: 200, headers: [["Content-Type", "text/html"], ["Set-Cookie", "s=1; path=/"]] });
  const out = `@@MVC-RESP-RAWHEAD-BEGIN\n${wrap(b64(raw))}\n@@MVC-RESP-RAWHEAD-END\n@@MVC-RESP-BODY-BEGIN\n${b64("<p>hi</p>")}\n@@MVC-RESP-BODY-END\n`;
  const r = parseTunnelOutput(out);
  assert.equal(r.status, 200);
  assert.equal(r.body.toString(), "<p>hi</p>");
});

test("errors from inside the container are reported, never a fake response", () => {
  assert.deepEqual(parseTunnelOutput(`@@MVC-RESP-HEAD ${b64('{"e":"ConnectionRefusedError: [Errno 111]"}')}\n`), { error: "ConnectionRefusedError: [Errno 111]" });
  assert.deepEqual(parseTunnelOutput(""), { error: "NO_RESPONSE" });
  assert.deepEqual(parseTunnelOutput("Container unreachable"), { error: "NO_RESPONSE" });
});

test("static assets are cached per session, concurrent requests share one fetch, clear() drops them", async () => {
  const cache = createTunnelCache();
  let loads = 0;
  const load = async () => {
    loads++;
    await new Promise((r) => setTimeout(r, 10));
    return { status: 200, headers: [], body: Buffer.from("css") };
  };
  const [a, b] = await Promise.all([cache.get("s1", "5000 /css/site.css", load), cache.get("s1", "5000 /css/site.css", load)]);
  assert.equal(loads, 1);
  assert.equal(a, b);
  await cache.get("s1", "5000 /css/site.css", load);
  assert.equal(loads, 1, "served from the cache");
  await cache.get("s2", "5000 /css/site.css", load);
  assert.equal(loads, 2, "never shared between sessions");
  cache.clear("s1");
  await cache.get("s1", "5000 /css/site.css", load);
  assert.equal(loads, 3);
  let notFound = 0;
  const missing = async () => { notFound++; return { status: 404, headers: [], body: Buffer.alloc(0) }; };
  await cache.get("s1", "5000 /x.js", missing);
  await cache.get("s1", "5000 /x.js", missing);
  assert.equal(notFound, 2, "only 200 responses are cached");
});

test("only GETs of static file types are cacheable (pages and form posts never)", () => {
  assert.equal(isCacheableStatic("GET", "/lib/bootstrap/dist/css/bootstrap.min.css"), true);
  assert.equal(isCacheableStatic("GET", "/js/site.js?v=1"), true);
  assert.equal(isCacheableStatic("GET", "/Home/Privacy"), false);
  assert.equal(isCacheableStatic("GET", "/"), false);
  assert.equal(isCacheableStatic("POST", "/css/site.css"), false);
});
