// "Tunnel" transport for the MVC preview: each preview HTTP request is executed INSIDE the lab
// container (against 127.0.0.1:<app port>) through the same channel the backend already uses to
// run code there (direct HTTP to the container agent, or ECS Exec / SSM). The API server never
// opens a connection to the application port, so no port has to be opened in the task's
// security group.
//
// Pure functions (script generation, output parsing) plus a small per-session cache for static
// assets, because every tunnelled request costs a container round trip.

const shQuote = (value) => `'${String(value).replace(/'/g, `'\\''`)}'`;

export const MAX_TUNNEL_REQUEST_BYTES = 512 * 1024;
export const MAX_TUNNEL_RESPONSE_BYTES = 8 * 1024 * 1024;

const assertPort = (port) => {
  const n = Number(port);
  if (!Number.isInteger(n) || n < 1 || n > 65535) throw new Error(`Invalid application port: ${port}`);
  return n;
};

const assertMethod = (method) => {
  const m = String(method || "GET").toUpperCase();
  if (!/^[A-Z]{1,16}$/.test(m)) throw new Error(`Invalid HTTP method: ${method}`);
  return m;
};

const assertPath = (path) => {
  const p = String(path || "/");
  // Request target only: absolute path + query. No control characters, no spaces.
  if (!p.startsWith("/") || /[\x00-\x20\x7f]/.test(p)) throw new Error("Invalid request path");
  return p;
};

/**
 * Shell script that performs one HTTP request to the application inside the container and prints
 *   @@MVC-RESP-HEAD <base64 JSON {s: status, h: [[name, value], ...]}>   (or {e: error})
 *   @@MVC-RESP-BODY-BEGIN / base64 lines / @@MVC-RESP-BODY-END
 * python3 is used when present, curl otherwise.
 */
export const tunnelScript = ({ port, method, path, headers = [], body = null, timeoutSec = 55 }) => {
  const p = assertPort(port);
  const m = assertMethod(method);
  const target = assertPath(path);
  const hdrs = headers
    .filter(([k, v]) => /^[A-Za-z0-9!#$%&'*+.^_`|~-]+$/.test(String(k)) && !/[\r\n]/.test(String(v)))
    .map(([k, v]) => [String(k), String(v)]);
  const bodyB64 = body && body.length ? Buffer.from(body).toString("base64") : "";
  const req = Buffer.from(JSON.stringify({ m, p: target, h: hdrs, b: bodyB64 })).toString("base64");
  const t = Math.max(5, Math.min(120, Math.round(Number(timeoutSec) || 55)));
  const curlHeaders = hdrs.map(([k, v]) => `-H ${shQuote(`${k}: ${v}`)}`).join(" ");
  return `#!/bin/sh
cleanup() { case "$0" in /tmp/vlab-mvc-fetch-*.sh) rm -f "$0" 2>/dev/null ;; esac; }
trap cleanup EXIT
if command -v python3 >/dev/null 2>&1; then
python3 - ${p} ${t} ${MAX_TUNNEL_RESPONSE_BYTES} <<'PY'
import sys, json, base64, http.client
port, timeout, cap = int(sys.argv[1]), int(sys.argv[2]), int(sys.argv[3])
req = json.loads(base64.b64decode("${req}"))
out, data = {}, b""
try:
    body = base64.b64decode(req["b"]) if req.get("b") else None
    c = http.client.HTTPConnection("127.0.0.1", port, timeout=timeout)
    c.putrequest(req["m"], req["p"], skip_host=True, skip_accept_encoding=True)
    if not any(k.lower() == "host" for k, v in req["h"]):
        c.putheader("Host", "127.0.0.1:%d" % port)
    for k, v in req["h"]:
        c.putheader(k, v)
    if body is not None:
        c.putheader("Content-Length", str(len(body)))
    c.endheaders(body)
    r = c.getresponse()
    data = r.read(cap + 1)
    if len(data) > cap:
        out, data = {"e": "TOO_LARGE"}, b""
    else:
        out = {"s": r.status, "h": r.getheaders()}
except Exception as e:
    out, data = {"e": "%s: %s" % (type(e).__name__, e)}, b""
sys.stdout.write("@@MVC-RESP-HEAD " + base64.b64encode(json.dumps(out).encode()).decode() + "\\n")
sys.stdout.write("@@MVC-RESP-BODY-BEGIN\\n")
sys.stdout.write(base64.encodebytes(data).decode())
sys.stdout.write("@@MVC-RESP-BODY-END\\n")
PY
elif command -v curl >/dev/null 2>&1; then
D=$(mktemp -d 2>/dev/null || echo /tmp/vlab-mvc-fetch-$$)
mkdir -p "$D"
${bodyB64 ? `echo ${shQuote(bodyB64)} | base64 -d > "$D/req"` : ""}
curl -s -S --http1.1 ${m === "HEAD" ? "--head" : `-X ${m}`} ${curlHeaders} ${bodyB64 ? `--data-binary @"$D/req"` : ""} -D "$D/hdr" -o "$D/body" --max-time ${t} --max-filesize ${MAX_TUNNEL_RESPONSE_BYTES} ${shQuote(`http://127.0.0.1:${p}${target}`)} 2> "$D/err"
RC=$?
if [ "$RC" -ne 0 ]; then
  printf '{"e":"curl exit %s: %s"}' "$RC" "$(head -c 300 "$D/err" | tr -d '"\\\\\\n\\r')" | base64 | tr -d '\\n' | sed 's/^/@@MVC-RESP-HEAD /'
  echo ""
  echo "@@MVC-RESP-BODY-BEGIN"
  echo "@@MVC-RESP-BODY-END"
else
  echo "@@MVC-RESP-RAWHEAD-BEGIN"
  base64 < "$D/hdr"
  echo "@@MVC-RESP-RAWHEAD-END"
  echo "@@MVC-RESP-BODY-BEGIN"
  base64 < "$D/body"
  echo "@@MVC-RESP-BODY-END"
fi
rm -rf "$D"
else
  echo "@@MVC-RESP-HEAD $(printf '{"e":"NO_HTTP_CLIENT"}' | base64 | tr -d '\\n')"
fi
`;
};

const b64Lines = (lines) => Buffer.from(lines.join("").replace(/[^A-Za-z0-9+/=]/g, ""), "base64");

/** Raw HTTP header block(s) from curl -D: the last block wins (skips 100 Continue). */
export const parseRawHeaders = (raw) => {
  const blocks = String(raw).replace(/\r\n/g, "\n").split(/\n\n+/).filter((b) => /^HTTP\/\S+\s+\d{3}/.test(b.trim()));
  const block = blocks[blocks.length - 1];
  if (!block) return null;
  const [statusLine, ...rest] = block.trim().split("\n");
  const status = Number(statusLine.split(/\s+/)[1]);
  const headers = [];
  for (const line of rest) {
    const i = line.indexOf(":");
    if (i > 0) headers.push([line.slice(0, i).trim(), line.slice(i + 1).trim()]);
  }
  return { status, headers };
};

/** Parse the tunnel script's output into { status, headers: [[k, v]], body: Buffer } or { error }. */
export const parseTunnelOutput = (output) => {
  const lines = String(output || "").replace(/\r/g, "").split("\n");
  let head = null;
  let section = null;
  const rawHead = [];
  const body = [];
  for (const line of lines) {
    if (line.startsWith("@@MVC-RESP-HEAD ")) {
      try {
        head = JSON.parse(Buffer.from(line.slice(16).trim(), "base64").toString("utf8"));
      } catch {
        head = { e: "UNREADABLE_RESPONSE" };
      }
      continue;
    }
    if (line === "@@MVC-RESP-RAWHEAD-BEGIN") { section = "raw"; continue; }
    if (line === "@@MVC-RESP-RAWHEAD-END") { section = null; continue; }
    if (line === "@@MVC-RESP-BODY-BEGIN") { section = "body"; continue; }
    if (line === "@@MVC-RESP-BODY-END") { section = null; continue; }
    if (section === "raw") rawHead.push(line);
    else if (section === "body") body.push(line);
  }
  if (!head && rawHead.length) {
    const parsed = parseRawHeaders(b64Lines(rawHead).toString("latin1"));
    head = parsed ? { s: parsed.status, h: parsed.headers } : { e: "UNREADABLE_RESPONSE" };
  }
  if (!head) return { error: "NO_RESPONSE" };
  if (head.e) return { error: head.e };
  return { status: Number(head.s), headers: Array.isArray(head.h) ? head.h : [], body: b64Lines(body) };
};

/** [[k, v]] -> Node-style headers object (set-cookie as an array, other repeats joined). */
export const headersToObject = (pairs) => {
  const out = {};
  for (const [k, v] of pairs) {
    const key = String(k).toLowerCase();
    if (key === "set-cookie") (out[key] ||= []).push(v);
    else if (out[key] !== undefined) out[key] = `${out[key]}, ${v}`;
    else out[key] = v;
  }
  return out;
};

const STATIC_RE = /\.(css|js|mjs|map|png|jpe?g|gif|svg|ico|webp|avif|bmp|woff2?|ttf|otf|eot|mp4|webm|mp3|wav|json|txt)$/i;
export const isCacheableStatic = (method, path) => method === "GET" && STATIC_RE.test(String(path).split("?")[0]);

/**
 * Per-session cache of static asset responses (cleared whenever the application is (re)started or
 * stopped). Also de-duplicates concurrent identical requests.
 */
export const createTunnelCache = ({ maxBytesPerSession = 32 * 1024 * 1024 } = {}) => {
  const sessions = new Map(); // sessionId -> { bytes, entries: Map<key, resp>, inflight: Map<key, Promise> }
  const bucket = (sessionId) => {
    let b = sessions.get(sessionId);
    if (!b) sessions.set(sessionId, (b = { bytes: 0, entries: new Map(), inflight: new Map() }));
    return b;
  };
  return {
    async get(sessionId, key, load) {
      const b = bucket(sessionId);
      if (b.entries.has(key)) return b.entries.get(key);
      if (b.inflight.has(key)) return b.inflight.get(key);
      const p = (async () => {
        const resp = await load();
        if (resp.status === 200 && resp.body.length < 4 * 1024 * 1024 && b.bytes + resp.body.length <= maxBytesPerSession && sessions.get(sessionId) === b) {
          b.entries.set(key, resp);
          b.bytes += resp.body.length;
        }
        return resp;
      })();
      b.inflight.set(key, p);
      try {
        return await p;
      } finally {
        b.inflight.delete(key);
      }
    },
    clear(sessionId) {
      sessions.delete(sessionId);
    },
  };
};
