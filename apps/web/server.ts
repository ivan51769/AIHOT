// Production web server: built client assets, the shared redirect table and SSR. Api-owned paths are
// proxied to the api process, so one port serves the whole site; a reverse proxy in front may also send
// them to the api directly.
import { createReadStream } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { createServer } from "node:http";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { brotliCompressSync, constants as zlibConstants, gzipSync } from "node:zlib";
import { createRequestListener } from "@react-router/node";
import type { ServerBuild } from "react-router";
import { isApiOwned, isPrivatePage, resolveRedirect } from "@aihot/contracts/http-policy";
import { BROWSER_MAX_SECONDS } from "./app/lib/api.server.ts";
import { proxyToApi } from "./app/lib/api-proxy.server.ts";
import { canonicalizeBasePath, hasBasePath, stripBasePath, withBasePath } from "./app/lib/base-path.ts";
import { logError } from "./app/lib/errors.server.ts";

const PORT = Number(process.env.WEB_PORT || 3000);
const HOST = process.env.WEB_HOST || "127.0.0.1";
/**
 * Whether a reverse proxy in front (Caddy, nginx) records the visitor in X-Forwarded-For. Without one
 * the header is never believed: a visitor could name any address and slip past the api's per-visitor
 * limits (sign-in attempts, feedback).
 */
const TRUST_PROXY = process.env.TRUST_PROXY === "true";
const CLIENT_DIR = path.resolve(import.meta.dirname, "build/client");

const TYPES: Record<string, string> = {
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
  ".json": "application/json",
  ".txt": "text/plain; charset=utf-8",
  ".ico": "image/x-icon",
  ".map": "application/json",
};

// A file URL, not a path: on Windows import() reads "C:\..." as a URL with the scheme "c:".
const build: ServerBuild = await import(pathToFileURL(path.resolve(import.meta.dirname, "build/server/index.js")).href);
// Keep an empty result for pages without a loader. A tab opened before a page lost its loader still asks
// for that result, and its router rejects a missing one before React's release recovery can run; an empty
// one reaches the component instead. The client manifest declares no loader, so current documents make no
// such request. A tab updates only when its reader reloads it, so no date says when the last old one is
// gone: remove this once such requests stop arriving.
const routes = Object.fromEntries(Object.entries(build.routes).map(([id, route]) => [id,
  route?.module.default && !route.module.loader ? { ...route, module: { ...route.module, loader: () => null } } : route,
]));
const ssr = createRequestListener({ build: { ...build, routes }, mode: "production" });

class BadRequest extends Error {}

const COMPRESSIBLE_EXTS = new Set([".js", ".css", ".svg", ".json", ".txt", ".webmanifest"]);
const COMPRESS_MIN_BYTES = 1024;
const COMPRESSED_CACHE_MAX = 64;
const compressedCache = new Map<string, Buffer>();

function pickStaticEncoding(acceptEncoding: string | undefined): "br" | "gzip" | null {
  if (!acceptEncoding) return null;
  if (/\bbr\b/i.test(acceptEncoding)) return "br";
  if (/\bgzip\b/i.test(acceptEncoding)) return "gzip";
  return null;
}

/** Hashed build assets are immutable; anything else from the client build gets a short cache. */
async function serveStatic(
  req: import("node:http").IncomingMessage,
  pathname: string,
  res: import("node:http").ServerResponse,
): Promise<boolean> {
  if (pathname.includes("..") || pathname.endsWith("/")) return false;
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    throw new BadRequest("malformed percent-encoding");
  }
  const file = path.join(CLIENT_DIR, decoded);
  if (!file.startsWith(CLIENT_DIR)) return false;
  const info = await stat(file).catch(() => null);
  if (!info?.isFile()) return false;
  const ext = path.extname(file);
  const immutable = pathname.startsWith("/assets/");
  const headers: import("node:http").OutgoingHttpHeaders = {
    "Content-Type": TYPES[ext] ?? "application/octet-stream",
    "Cache-Control": immutable ? "public, max-age=31536000, immutable" : "public, max-age=3600",
    "X-Content-Type-Options": "nosniff",
  };
  const encoding = COMPRESSIBLE_EXTS.has(ext) && info.size >= COMPRESS_MIN_BYTES
    ? pickStaticEncoding(typeof req.headers["accept-encoding"] === "string" ? req.headers["accept-encoding"] : undefined)
    : null;
  if (encoding) {
    const cacheKey = `${encoding}:${file}:${info.mtimeMs}`;
    let payload = compressedCache.get(cacheKey);
    if (!payload) {
      const raw = await readFile(file);
      payload = encoding === "br"
        ? brotliCompressSync(raw, { params: { [zlibConstants.BROTLI_PARAM_QUALITY]: 5 } })
        : gzipSync(raw, { level: 6 });
      if (compressedCache.size >= COMPRESSED_CACHE_MAX) compressedCache.delete(compressedCache.keys().next().value!);
      compressedCache.set(cacheKey, payload);
    }
    headers["Content-Encoding"] = encoding;
    headers["Vary"] = "Accept-Encoding";
    headers["Content-Length"] = payload.byteLength;
    res.writeHead(200, headers);
    res.end(req.method === "HEAD" ? undefined : payload);
    return true;
  }
  headers["Content-Length"] = info.size;
  res.writeHead(200, headers);
  if (req.method === "HEAD") {
    res.end();
    return true;
  }
  createReadStream(file).pipe(res);
  return true;
}

// One bad request must never take the process down: answer it and keep serving.
const server = createServer((req, res) => {
  handle(req, res).catch((error: unknown) => {
    const bad = error instanceof BadRequest || error instanceof URIError;
    if (!bad) logError(error, { msg: "web request failed", method: req.method, path: (req.url ?? "").split("?")[0]!.slice(0, 200) });
    if (res.headersSent) return res.destroy();
    res.writeHead(bad ? 400 : 500, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
    res.end(bad ? "Bad request" : "Internal error");
  });
});

/**
 * The one writer of page response headers: a route only says how long shared caches may keep it (cachedPage, edgeTtl).
 * Public navigation returns all matched loaders, so `_routes` never changes a cached answer.
 */
function pageResponse(req: import("node:http").IncomingMessage, res: import("node:http").ServerResponse) {
  const target = req.url ?? "/";
  // An origin-form target is a path even when it starts with //, not a new URL authority.
  const url = new URL(target.startsWith("/") ? `http://web.local${target}` : target, "http://web.local");
  const pathname = stripBasePath(decodeURIComponent(url.pathname).replace(/\.data$/, ""));
  const publicRead = (req.method === "GET" || req.method === "HEAD") && !isPrivatePage(pathname);
  if (publicRead && url.pathname.endsWith(".data")) {
    url.searchParams.delete("_routes");
    req.url = url.pathname + url.search;
  }

  // React Router uses the same route headers for HTML and single-fetch data. Apply the final
  // status here: a route's successful cache policy must never cache its error or action result.
  const writeHead = res.writeHead.bind(res);
  res.writeHead = ((status: number, messageOrHeaders?: string | import("node:http").OutgoingHttpHeaders, headers?: import("node:http").OutgoingHttpHeaders) => {
    const outgoing = typeof messageOrHeaders === "string" ? headers : messageOrHeaders;
    for (const [name, value] of Object.entries(outgoing ?? {})) if (value !== undefined) res.setHeader(name, value);
    // Download managers can treat prefetched .data with the unknown text/x-script type as a file.
    // Turbo-stream is text decoded from the response body; its client does not depend on the MIME.
    if (url.pathname.endsWith(".data") && res.getHeader("Content-Type") === "text/x-script") {
      res.setHeader("Content-Type", "text/plain; charset=utf-8");
    }
    const cc = String(res.getHeader("Cache-Control") ?? "");
    if (!publicRead || status !== 200 || res.hasHeader("Set-Cookie") || !cc || /(?:private|no-store)/i.test(cc)) {
      res.removeHeader("Expires");
      res.setHeader("Cache-Control", "private, no-store");
      res.setHeader("X-Accel-Expires", "0");
    } else {
      const now = new Date();
      const nowSeconds = Math.floor(now.getTime() / 1000);
      const sharedSeconds = Number(cc.match(/(?:^|,)\s*s-maxage=(\d+)/i)?.[1] ?? 0);
      const expires = String(res.getHeader("X-Accel-Expires") ?? `@${nowSeconds + sharedSeconds}`);
      // A sibling loader may have delayed this response after the selected loader set its TTL.
      const seconds = /(?:^|,)\s*no-cache(?:,|$)/i.test(cc) || expires === "0" ? 0
        : Math.max(0, Math.min(sharedSeconds, Number(expires.slice(1)) - nowSeconds));
      res.setHeader("Date", now.toUTCString());
      res.setHeader("X-Accel-Expires", seconds > 0 ? expires : "0");
      // Reuse intent-prefetched data in the browser within the same shared-cache deadline (capped).
      // Never serve it beyond that deadline, including while revalidating or on an error.
      res.setHeader("Cache-Control", seconds > 0
        ? `public, max-age=${Math.min(seconds, BROWSER_MAX_SECONDS)}, s-maxage=${seconds}, must-revalidate`
        : "no-cache");
    }
    return typeof messageOrHeaders === "string" ? writeHead(status, messageOrHeaders) : writeHead(status);
  }) as typeof res.writeHead;
}

function forwardedHeaders(req: import("node:http").IncomingMessage): import("node:http").OutgoingHttpHeaders {
  // The visitor's address, decided here: the one the trusted proxy saw (the last X-Forwarded-For
  // entry), or this connection's own. Both headers carry only that.
  const forwarded = String(req.headers["x-forwarded-for"] ?? "").split(",").map((v) => v.trim()).filter(Boolean);
  const client = TRUST_PROXY && forwarded.length ? forwarded[forwarded.length - 1]! : (req.socket.remoteAddress ?? "");
  return { "x-forwarded-for": client, "x-real-ip": client };
}

function sendRedirect(res: import("node:http").ServerResponse, status: number, location: string, extraHeaders: Record<string, string> = {}) {
  res.writeHead(status, { "Cache-Control": "private, no-store", ...extraHeaders, Location: location });
  res.end();
}

async function handle(req: import("node:http").IncomingMessage, res: import("node:http").ServerResponse) {
  const raw = req.url ?? "/";
  const qi = raw.indexOf("?");
  const pathname = qi >= 0 ? raw.slice(0, qi) : raw;
  const search = qi >= 0 ? raw.slice(qi) : "";
  const isRead = req.method === "GET" || req.method === "HEAD";

  // 规范化子路径：无尾斜杠 `/rugged-intel`、重复前缀 `/rugged-intel/rugged-intel/*` 与多余连续斜杠统一 302 跳转并保留 query string。
  if (isRead) {
    const canonical = canonicalizeBasePath(pathname);
    if (canonical) return sendRedirect(res, 302, `${canonical}${search}`);
  }

  if (hasBasePath(pathname)) {
    const stripped = stripBasePath(pathname);

    // `/rugged-intel/api/*` 等 API 归属路径：剥离前缀后转发至上游 API，并保持 3xx Location 留在子路径内。
    if (isApiOwned(stripped)) {
      return proxyToApi(req, res, forwardedHeaders(req), {
        targetPath: `${stripped}${search}`,
        rewriteLocationPrefix: true,
      });
    }

    const decision = resolveRedirect(stripped, search);
    if (decision) {
      for (const [k, v] of Object.entries(decision.headers)) res.setHeader(k, v);
      if (decision.location) res.setHeader("Location", withBasePath(decision.location));
      res.statusCode = decision.status;
      return res.end(decision.location ? undefined : decision.status === 410 ? "Gone" : "Not found");
    }

    // 优先响应 `/rugged-intel/assets/*` 等构建产物与静态文件（含 Brotli/Gzip 压缩与缓存头）。
    if (isRead && stripped.includes(".") && (await serveStatic(req, stripped, res))) return;

    pageResponse(req, res);
    return ssr(req, res);
  }

  // 向下兼容：原根路径 `/api/*`（含 `/api/health`、`/api/hub/status`、`/api/voc/*` 等）继续直转上游 API。
  if (isApiOwned(pathname)) {
    return proxyToApi(req, res, forwardedHeaders(req));
  }

  // 向下兼容：旧缓存页面可能仍请求 `/assets/*` 等根路径静态资源，继续兜底提供。
  if (isRead && pathname.includes(".") && (await serveStatic(req, pathname, res))) return;

  // 向下兼容：旧根路径页面入口（`/`、`/all`、`/voc`、`/specs`、`/admin` 等）302 跳转至 `/rugged-intel<path><query>`。
  if (isRead && !pathname.startsWith("/assets/") && !pathname.endsWith(".data")) {
    const decision = resolveRedirect(pathname, search);
    if (decision) {
      if (!decision.location) {
        for (const [k, v] of Object.entries(decision.headers)) res.setHeader(k, v);
        res.statusCode = decision.status;
        return res.end(decision.status === 410 ? "Gone" : "Not found");
      }
      return sendRedirect(res, decision.status, withBasePath(decision.location), decision.headers);
    }
    return sendRedirect(res, 302, `${withBasePath(pathname)}${search}`);
  }

  pageResponse(req, res);
  return ssr(req, res);
}

process.on("unhandledRejection", (reason) => {
  logError(reason, { msg: "unhandled rejection" });
});

server.keepAliveTimeout = 65_000;
server.listen(PORT, HOST, () => {
  const port = (server.address() as import("node:net").AddressInfo).port;
  // An ephemeral local site learns its canonical origin only after the listener owns the port.
  if (process.env.SITE_URL) {
    const site = new URL(process.env.SITE_URL);
    if (site.port === "0") { site.port = String(port); process.env.SITE_URL = site.origin; }
  }
  console.log(JSON.stringify({ level: "info", msg: "web started", port, pid: process.pid }));
});

const shutdown = () => server.close(() => process.exit(0));
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
