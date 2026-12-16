// Passes an api-owned request to the api process and streams the answer back; the web server and the
// development server both use it. Only end-to-end headers cross: the hop-by-hop ones (RFC 9110 §7.6.1)
// describe one connection, and the hop to the api is a different, pooled one.
import { request as httpRequest, type IncomingHttpHeaders, type IncomingMessage, type OutgoingHttpHeaders, type ServerResponse } from "node:http";
import { API_BASE_URL } from "./api.server.ts";
import { withBasePath } from "./base-path.ts";
import { logError } from "./errors.server.ts";

const API = new URL(API_BASE_URL);
const HOP_BY_HOP = ["connection", "keep-alive", "proxy-connection", "te", "transfer-encoding", "upgrade"];

/** The headers minus the hop-by-hop ones, including any the Connection header names. */
function endToEnd(headers: IncomingHttpHeaders): IncomingHttpHeaders {
  const drop = new Set([...HOP_BY_HOP, ...String(headers.connection ?? "").toLowerCase().split(",").map((name) => name.trim())]);
  return Object.fromEntries(Object.entries(headers).filter(([name]) => !drop.has(name)));
}

export interface ProxyOptions {
  /** 覆盖转发至上游 API 的 path（含 query），用于剥离 `/rugged-intel` 子路径前缀。 */
  targetPath?: string;
  /** 当上游返回 3xx 且 Location 为站内相对路径时，自动补回 `/rugged-intel` 前缀。 */
  rewriteLocationPrefix?: boolean;
}

/** `set` replaces headers after the filter: the proxy's own facts, which a client cannot remove. */
export function proxyToApi(req: IncomingMessage, res: ServerResponse, set: OutgoingHttpHeaders = {}, options: ProxyOptions = {}): void {
  const headers: OutgoingHttpHeaders = { ...endToEnd(req.headers), ...set };
  const targetPath = options.targetPath ?? req.url;
  // A body without a length arrived chunked; it goes on chunked, since Node frames only some methods
  // that way by default (not DELETE, for one) and an unframed body would corrupt the pooled connection.
  if (req.headers["transfer-encoding"] && req.headers["content-length"] === undefined) headers["transfer-encoding"] = "chunked";
  const upstream = httpRequest({ hostname: API.hostname, port: API.port, path: targetPath, method: req.method, headers }, (up) => {
    const outHeaders: OutgoingHttpHeaders = endToEnd(up.headers);
    if (options.rewriteLocationPrefix && typeof outHeaders.location === "string" && outHeaders.location.startsWith("/") && !outHeaders.location.startsWith("//")) {
      outHeaders.location = withBasePath(outHeaders.location);
    }
    res.writeHead(up.statusCode ?? 502, outHeaders);
    up.pipe(res);
  });
  upstream.on("error", (error) => {
    logError(error, { msg: "api proxy request failed", method: req.method, path: targetPath });
    res.statusCode = 502;
    res.end("api unavailable");
  });
  req.pipe(upstream);
}
