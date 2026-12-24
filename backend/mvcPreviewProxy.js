// Authenticated reverse proxy for the ASP.NET Core MVC preview:
//
//   <api>/lab-sessions/:sessionId/mvc-preview/:token/<app path>?<query>
//     -> http://<task private address>:<app port>/<app path>?<query>        ("direct" transport)
//     -> the same request run inside the container against 127.0.0.1:<port> ("tunnel" transport,
//        services/mvc/previewTunnel.js) when the API server cannot connect to the port: no port
//        has to be opened in the task's network rules.
//
// - :token is a signed, short-lived "mvc-preview" token (lib/jwt.js) naming ONE session, its owner
//   and tenant. It is issued only by GET /lab-sessions/:id/mvc/preview after the normal
//   ownership + tenant checks. An iframe cannot send the Bearer header, and a path token keeps
//   working when the browser blocks third-party cookies.
// - The target is resolved on the server from the session record; the browser never sees the
//   container address or port, and a token for session A can never reach session B's task.
// - Mounted BEFORE the body parsers / multer / cors in index.js so request bodies (form posts,
//   uploads) and preflights stream to the application untouched.
// - The application thinks it is served at "/", so root-relative URLs in HTML, CSS, redirects and
//   cookies are rewritten under the proxy prefix; a small script does the same for fetch/XHR.
// - Responses are served with `Content-Security-Policy: sandbox ...` (without allow-same-origin):
//   student pages run in an opaque origin and cannot read API-origin storage or call the API
//   with the visitor's credentials. Set MVC_PREVIEW_SANDBOX=false only when previews are served
//   from a dedicated domain.

import http from "node:http";
import net from "node:net";
import { verifyMvcPreviewToken } from "./lib/jwt.js";
import { MAX_TUNNEL_REQUEST_BYTES, headersToObject } from "./services/mvc/previewTunnel.js";

const SEGMENT = "mvc-preview";
const ROUTE_RE = new RegExp(`^(.*?/lab-sessions/([^/?#]+)/${SEGMENT}/([^/?#]+))(/[^?#]*)?(\\?[^#]*)?$`);
const MAX_REWRITE_BYTES = 8 * 1024 * 1024;
const UPSTREAM_TIMEOUT_MS = Number(process.env.MVC_PREVIEW_UPSTREAM_TIMEOUT_MS || 60000);
const AUTH_CACHE_MS = 5000;

const HOP_BY_HOP = ["connection", "keep-alive", "proxy-authenticate", "proxy-authorization", "te", "trailer", "transfer-encoding", "upgrade"];

export const parsePreviewUrl = (url) => {
  const m = String(url || "").match(ROUTE_RE);
  if (!m) return null;
  let sessionId;
  try {
    sessionId = decodeURIComponent(m[2]);
  } catch {
    return null;
  }
  return { basePath: m[1], sessionId, token: m[3], rest: m[4] || "", query: m[5] || "" };
};

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const prefixPath = (base, value) => {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//")) return value;
  if (value === base || value.startsWith(`${base}/`) || value.startsWith(`${base}?`)) return value;
  return `${base}${value}`;
};

export const rewriteCss = (css, base) =>
  String(css).replace(/url\(\s*(["']?)(\/(?!\/)[^"')]*)\1\s*\)/gi, (all, q, p) => `url(${q}${prefixPath(base, p)}${q})`);

export const previewClientScript = (base) => `<script data-vlab-preview>(function(){var B=${JSON.stringify(base)};
function fix(u){if(u&&typeof u==='object'&&typeof u.href==='string'){try{if(u.host===location.host&&u.pathname.indexOf(B)!==0){return new URL(B+u.pathname+u.search+u.hash,location.href);}}catch(e){}return u;}
if(typeof u!=='string'||u.charAt(0)!=='/'||u.charAt(1)==='/')return u;if(u===B||u.indexOf(B+'/')===0||u.indexOf(B+'?')===0)return u;return B+u;}
if(window.fetch){var f=window.fetch;window.fetch=function(i,o){return f.call(this,fix(i),o);};}
var xo=XMLHttpRequest.prototype.open;XMLHttpRequest.prototype.open=function(m,u){var a=Array.prototype.slice.call(arguments);a[1]=fix(u);return xo.apply(this,a);};
var ps=history.pushState,rs=history.replaceState;history.pushState=function(s,t,u){return ps.call(this,s,t,fix(u));};history.replaceState=function(s,t,u){return rs.call(this,s,t,fix(u));};
document.addEventListener('submit',function(e){var t=e.target;if(t&&t.getAttribute){var a=t.getAttribute('action');if(a)t.setAttribute('action',fix(a));}},true);
document.addEventListener('click',function(e){var n=e.target;while(n&&n.tagName!=='A')n=n.parentNode;if(n&&n.getAttribute){var h=n.getAttribute('href');var g=fix(h);if(h&&g!==h)n.setAttribute('href',g);}},true);
})();</script>`;

export const rewriteHtml = (html, base) => {
  let out = String(html)
    // href="/x" src='/x' action="/x" ... (not protocol-relative "//cdn...")
    .replace(/(\s(?:href|src|action|formaction|poster|data-src|data-href|data-url)\s*=\s*)(["'])(\/(?!\/)[^"']*)\2/gi, (all, attr, q, p) => `${attr}${q}${prefixPath(base, p)}${q}`)
    .replace(/(\ssrcset\s*=\s*)(["'])([^"']*)\2/gi, (all, attr, q, list) =>
      `${attr}${q}${list.split(",").map((part) => part.replace(/^(\s*)(\/(?!\/)\S*)/, (m, sp, p) => `${sp}${prefixPath(base, p)}`)).join(",")}${q}`)
    .replace(/(<style[^>]*>)([\s\S]*?)(<\/style>)/gi, (all, open, css, close) => `${open}${rewriteCss(css, base)}${close}`)
    .replace(/(\sstyle\s*=\s*)(["'])([^"']*)\2/gi, (all, attr, q, css) => `${attr}${q}${rewriteCss(css, base)}${q}`);
  const script = previewClientScript(base);
  if (/<head[^>]*>/i.test(out)) out = out.replace(/<head([^>]*)>/i, `<head$1>${script}`);
  else if (/<html[^>]*>/i.test(out)) out = out.replace(/<html([^>]*)>/i, `<html$1>${script}`);
  else out = script + out;
  return out;
};

export const rewriteLocation = (location, base, upstreamOrigins = []) => {
  if (!location) return location;
  if (location.startsWith("/") && !location.startsWith("//")) return prefixPath(base, location);
  try {
    const u = new URL(location);
    if (upstreamOrigins.includes(u.origin) || ["localhost", "127.0.0.1", "0.0.0.0"].includes(u.hostname)) {
      return prefixPath(base, `${u.pathname}${u.search}${u.hash}`);
    }
  } catch {
    /* relative without leading slash: the browser resolves it under the preview path */
  }
  return location;
};

export const rewriteSetCookie = (cookie, base, { secure }) => {
  const parts = String(cookie).split(";").map((p) => p.trim()).filter(Boolean);
  const [pair, ...attrs] = parts;
  const kept = [];
  let path = "/";
  for (const a of attrs) {
    const [k, ...v] = a.split("=");
    const key = k.trim().toLowerCase();
    if (key === "domain") continue;
    if (key === "path") { path = v.join("=").trim() || "/"; continue; }
    if (secure && (key === "samesite" || key === "secure")) continue;
    kept.push(a);
  }
  const scoped = path === "/" ? `${base}/` : prefixPath(base, path);
  // Sandboxed (opaque-origin) pages send cross-site requests: only SameSite=None cookies reach
  // the application again (antiforgery, session cookies).
  return [pair, `Path=${scoped}`, ...kept, ...(secure ? ["SameSite=None", "Secure"] : [])].join("; ");
};

// The platform's own cookies (Path=/ on the API origin, so the browser sends them with preview
// requests too) must never reach code running in a student's container.
const PLATFORM_COOKIE_RE = /^(refreshToken|jupyter_sess_.*)$/;
export const filterRequestCookies = (cookieHeader) => {
  if (!cookieHeader) return cookieHeader;
  const kept = String(cookieHeader)
    .split(";")
    .map((c) => c.trim())
    .filter((c) => c && !PLATFORM_COOKIE_RE.test(c.split("=")[0]));
  return kept.length ? kept.join("; ") : undefined;
};

const errorPage = (status, title, detail) => `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title>
<style>body{font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#fff;color:#0f172a;display:flex;align-items:center;justify-content:center;min-height:90vh;margin:0}
.c{max-width:520px;padding:28px;border:1px solid #e2e8f0;border-radius:16px;text-align:center}h1{font-size:18px;margin:0 0 8px;color:#dc2626}p{font-size:14px;color:#475569;margin:0}</style></head>
<body><div class="c"><h1>${escapeHtml(title)}</h1><p>${escapeHtml(detail)}</p><p style="margin-top:12px;font-size:12px;color:#94a3b8">HTTP ${status}</p></div></body></html>`;

/**
 * @param deps.getSession        (sessionId) => Promise<session|null>
 * @param deps.getHost           (session) => string|null   container private address
 * @param deps.getTarget         (session) => { port, transport } | null   (null = application not running)
 * @param deps.tunnelFetch       (session, { port, method, path, headers: [[k, v]], body: Buffer|null })
 *                                 => Promise<{ status, headers: [[k, v]], body: Buffer }>
 * @param deps.onUpstreamFailure (sessionId, err) => void   lets the runtime notice a crash
 * @param deps.sandbox           boolean (default true)
 * @param deps.frameAncestors    string[] origins allowed to embed the preview
 */
export const createMvcPreviewProxy = (deps) => {
  const sandbox = deps.sandbox !== false;
  const authCache = new Map(); // token -> { at, value }

  const authorize = async ({ sessionId, token }) => {
    const cached = authCache.get(token);
    if (cached && Date.now() - cached.at < AUTH_CACHE_MS && cached.value.sessionId === sessionId) return cached.value;

    let claims;
    try {
      claims = verifyMvcPreviewToken(token);
    } catch {
      throw Object.assign(new Error("This preview link is invalid or has expired. Click Open View again."), { status: 401 });
    }
    if (claims.sessionId !== sessionId) throw Object.assign(new Error("This preview link belongs to another lab session."), { status: 403 });
    const session = await deps.getSession(sessionId);
    if (!session) throw Object.assign(new Error("The lab session was not found."), { status: 404 });
    if (String(session.userId) !== String(claims.sub)) throw Object.assign(new Error("You do not have access to this lab session."), { status: 403 });
    const sessionTenant = String(session.tenantId || "").toLowerCase();
    const claimTenant = String(claims.tenantId || "").toLowerCase();
    if (sessionTenant && claimTenant && sessionTenant !== claimTenant) {
      throw Object.assign(new Error("This lab session belongs to another tenant."), { status: 403 });
    }
    if (String(session.status || "").toLowerCase() !== "running" || !session.taskArn) {
      throw Object.assign(new Error("The lab session is not running any more."), { status: 410 });
    }
    const target = deps.getTarget(session);
    if (!target?.port) throw Object.assign(new Error("Please build and run your MVC application before opening the final view."), { status: 409 });
    const tunnel = target.transport === "tunnel" && typeof deps.tunnelFetch === "function";
    const host = tunnel ? "127.0.0.1" : deps.getHost(session);
    if (!host) throw Object.assign(new Error("The lab container is not reachable right now."), { status: 503 });

    const value = { sessionId, host, port: target.port, tunnel, session };
    authCache.set(token, { at: Date.now(), value });
    if (authCache.size > 500) authCache.delete(authCache.keys().next().value);
    return value;
  };

  const securityHeaders = (isHttps) => {
    const ancestors = (deps.frameAncestors || []).join(" ") || "*";
    return {
      "content-security-policy": `${sandbox ? "sandbox allow-scripts allow-forms allow-popups allow-modals allow-downloads allow-popups-to-escape-sandbox; " : ""}frame-ancestors ${ancestors}`,
      "referrer-policy": "no-referrer",
      "x-robots-tag": "noindex, nofollow",
      "x-content-type-options": "nosniff",
    };
  };

  const middleware = async (req, res, next) => {
    const parsed = parsePreviewUrl(req.originalUrl || req.url);
    if (!parsed) return next();

    // The prefix the browser used (a reverse proxy in front may set it explicitly).
    const forwardedPrefix = typeof req.headers["x-forwarded-prefix"] === "string" ? req.headers["x-forwarded-prefix"].replace(/\/+$/, "") : "";
    const base = `${forwardedPrefix}${parsed.basePath}`;
    const isHttps = req.headers["x-forwarded-proto"] === "https" || req.socket?.encrypted === true;
    const secureCookies = isHttps || /^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(String(req.headers.host || ""));

    if (!parsed.rest) {
      // Without the trailing slash relative links would resolve outside the preview.
      res.writeHead(302, { Location: `${base}/${parsed.query}`, "cache-control": "no-store" });
      return res.end();
    }

    let target;
    try {
      target = await authorize(parsed);
    } catch (err) {
      const status = err.status || 500;
      if (status >= 500 && status !== 503) console.error("[mvcPreviewProxy] authorize:", err.message);
      res.writeHead(status, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", ...securityHeaders(isHttps) });
      return res.end(errorPage(status, status === 409 ? "Application not running" : "Preview unavailable", err.message));
    }

    const headers = { ...req.headers };
    for (const h of HOP_BY_HOP) delete headers[h];
    delete headers.authorization;
    delete headers["x-lms-token"];
    delete headers["x-session-id"];
    const cookie = filterRequestCookies(headers.cookie);
    if (cookie) headers.cookie = cookie;
    else delete headers.cookie;
    headers.host = `${target.host}:${target.port}`;
    headers["accept-encoding"] = "identity"; // HTML/CSS are rewritten; the hop to the task is internal
    headers["x-forwarded-for"] = [req.headers["x-forwarded-for"], req.socket?.remoteAddress].filter(Boolean).join(", ");
    headers["x-forwarded-proto"] = isHttps ? "https" : "http";
    headers["x-forwarded-host"] = req.headers["x-forwarded-host"] || req.headers.host || "";
    headers["x-forwarded-prefix"] = base;

    const upstreamOrigins = [`http://${target.host}:${target.port}`, `http://${req.headers.host}`, `https://${req.headers.host}`];

    const responseHeaders = (statusCode, upstreamHeaders) => {
      const out = { ...upstreamHeaders };
      for (const h of HOP_BY_HOP) delete out[h];
      delete out["x-frame-options"];
      delete out["content-security-policy"];
      delete out["content-security-policy-report-only"];
      delete out["strict-transport-security"];
      if (out.location) out.location = rewriteLocation(out.location, base, upstreamOrigins);
      if (out["set-cookie"]) out["set-cookie"] = [].concat(out["set-cookie"]).map((c) => rewriteSetCookie(c, base, { secure: secureCookies }));
      Object.assign(out, securityHeaders(isHttps));
      if (sandbox && req.headers.origin === "null") {
        // fetch/XHR from the sandboxed (opaque-origin) page to its own application.
        out["access-control-allow-origin"] = "null";
        out["access-control-allow-credentials"] = "true";
        out.vary = out.vary ? `${out.vary}, Origin` : "Origin";
      }
      return out;
    };
    const isRewritable = (statusCode, upstreamHeaders) => {
      const type = String(upstreamHeaders["content-type"] || "").toLowerCase();
      return req.method !== "HEAD" && ![204, 304].includes(statusCode) && (type.includes("text/html") || type.includes("text/css"));
    };
    const sendBuffered = (statusCode, upstreamHeaders, raw) => {
      const out = responseHeaders(statusCode, upstreamHeaders);
      let body = raw;
      if (isRewritable(statusCode, upstreamHeaders) && raw.length <= MAX_REWRITE_BYTES) {
        const type = String(upstreamHeaders["content-type"] || "").toLowerCase();
        const text = raw.toString("utf8");
        body = Buffer.from(type.includes("text/html") ? rewriteHtml(text, base) : rewriteCss(text, base), "utf8");
        delete out.etag; // the body changed
        if (type.includes("text/html")) out["cache-control"] = "no-store";
      }
      if (req.method === "HEAD" || [204, 304].includes(statusCode)) {
        res.writeHead(statusCode, out);
        return res.end();
      }
      out["content-length"] = String(body.length);
      res.writeHead(statusCode, out);
      res.end(body);
    };
    const sendUpstreamError = (err) => {
      deps.onUpstreamFailure?.(parsed.sessionId, err);
      if (res.headersSent) {
        res.destroy();
        return;
      }
      const timeout = err.code === "ETIMEDOUT";
      const tooLarge = err.code === "TOO_LARGE";
      const status = timeout ? 504 : 502;
      res.writeHead(status, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", ...securityHeaders(isHttps) });
      res.end(errorPage(status, timeout ? "The application did not respond in time" : tooLarge ? "Response too large" : "The application is not responding",
        timeout ? "Your MVC application took too long to answer this request."
          : tooLarge ? "This response is too large to show in the preview."
            : "The preview could not connect to your MVC application. It may have stopped: check the Application Logs, then click Run again."));
    };

    if (target.tunnel) {
      // Buffer the request body (form posts, small uploads), then run the request in the container.
      const chunks = [];
      let size = 0;
      let tooBig = false;
      req.on("data", (c) => {
        size += c.length;
        if (size > MAX_TUNNEL_REQUEST_BYTES) tooBig = true;
        else chunks.push(c);
      });
      req.on("error", () => res.destroy());
      req.on("end", async () => {
        if (tooBig) {
          res.writeHead(413, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", ...securityHeaders(isHttps) });
          return res.end(errorPage(413, "Request too large", `The preview accepts request bodies up to ${Math.round(MAX_TUNNEL_REQUEST_BYTES / 1024)} KB.`));
        }
        const pairs = Object.entries(headers).flatMap(([k, v]) => (k === "content-length" || v === undefined ? [] : [].concat(v).map((x) => [k, String(x)])));
        try {
          const r = await deps.tunnelFetch(target.session, {
            port: target.port,
            method: req.method,
            path: `${parsed.rest}${parsed.query}`,
            headers: pairs,
            body: chunks.length ? Buffer.concat(chunks) : null,
          });
          if (res.destroyed) return;
          sendBuffered(r.status, headersToObject(r.headers), r.body);
        } catch (err) {
          sendUpstreamError(err);
        }
      });
      return;
    }

    const upstream = http.request({
      host: target.host,
      port: target.port,
      method: req.method,
      path: `${parsed.rest}${parsed.query}`,
      headers,
      timeout: UPSTREAM_TIMEOUT_MS,
    });

    upstream.on("response", (pres) => {
      if (!isRewritable(pres.statusCode, pres.headers)) {
        res.writeHead(pres.statusCode, responseHeaders(pres.statusCode, pres.headers));
        pres.pipe(res);
        return;
      }
      const chunks = [];
      let size = 0;
      let overflow = false;
      pres.on("data", (c) => {
        if (overflow) return;
        size += c.length;
        if (size > MAX_REWRITE_BYTES) {
          overflow = true;
          // Too large to rewrite: send what we have unmodified and stream the rest.
          const out = responseHeaders(pres.statusCode, pres.headers);
          delete out["content-length"];
          res.writeHead(pres.statusCode, out);
          for (const prev of chunks) res.write(prev);
          res.write(c);
          pres.pipe(res);
          return;
        }
        chunks.push(c);
      });
      pres.on("end", () => {
        if (!overflow) sendBuffered(pres.statusCode, pres.headers, Buffer.concat(chunks));
      });
      pres.on("error", () => res.destroy());
    });

    upstream.on("timeout", () => upstream.destroy(Object.assign(new Error("The application did not answer in time."), { code: "ETIMEDOUT" })));
    upstream.on("error", sendUpstreamError);

    res.on("close", () => {
      if (!res.writableEnded) upstream.destroy();
    });
    req.pipe(upstream);
  };

  /** WebSocket upgrades (SignalR, live reload) on the preview path. Other upgrades are ignored. */
  const handleUpgrade = async (req, socket, head) => {
    const parsed = parsePreviewUrl(req.url);
    if (!parsed) return false;
    let target;
    try {
      target = await authorize(parsed);
      if (target.tunnel) throw Object.assign(new Error("WebSockets need a direct connection"), { status: 501 });
    } catch (err) {
      socket.end(`HTTP/1.1 ${err.status || 403} Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
      return true;
    }
    const upstream = net.connect(target.port, target.host);
    upstream.setTimeout(UPSTREAM_TIMEOUT_MS, () => upstream.destroy());
    upstream.on("connect", () => {
      upstream.setTimeout(0);
      const lines = [`${req.method} ${parsed.rest || "/"}${parsed.query} HTTP/1.1`];
      for (let i = 0; i < req.rawHeaders.length; i += 2) {
        const name = req.rawHeaders[i];
        const lower = name.toLowerCase();
        if (["host", "authorization", "cookie", "x-lms-token"].includes(lower)) continue;
        lines.push(`${name}: ${req.rawHeaders[i + 1]}`);
      }
      lines.push(`Host: ${target.host}:${target.port}`);
      const cookie = filterRequestCookies(req.headers.cookie);
      if (cookie) lines.push(`Cookie: ${cookie}`);
      upstream.write(`${lines.join("\r\n")}\r\n\r\n`);
      if (head?.length) upstream.write(head);
      upstream.pipe(socket);
      socket.pipe(upstream);
    });
    const close = () => {
      upstream.destroy();
      socket.destroy();
    };
    upstream.on("error", (err) => {
      deps.onUpstreamFailure?.(parsed.sessionId, err);
      close();
    });
    socket.on("error", close);
    socket.on("close", () => upstream.destroy());
    return true;
  };

  return { middleware, handleUpgrade, authorize };
};
