import { parseRedditListing, type RedditPostData } from "./l1-adapters.ts";
import type { RawFeedbackInput } from "./types.ts";

export interface RedditOAuthConfig {
  clientId: string;
  clientSecret: string;
  userAgent: string;
}

export function readRedditOAuthConfig(): RedditOAuthConfig | null {
  const clientId = (process.env.REDDIT_CLIENT_ID ?? "").trim();
  const clientSecret = (process.env.REDDIT_CLIENT_SECRET ?? "").trim();
  if (!clientId || !clientSecret) return null;
  const userAgent =
    (process.env.REDDIT_USER_AGENT ?? "").trim() ||
    "linux:rugged-intel-voc:v1.0 (by /u/rugged_intel_voc)";
  return { clientId, clientSecret, userAgent };
}

export function isRedditOAuthConfigured(): boolean {
  return readRedditOAuthConfig() !== null;
}

export type RedditOAuthResult =
  | { status: "ok"; items: RawFeedbackInput[] }
  | { status: "missing_credential"; missingVars: readonly string[] };

/**
 * 通过 Reddit OAuth 2.0 client_credentials 获取只读 access_token，
 * 并通过 https://oauth.reddit.com 抓取指定子版块或搜索词的公开帖子/评论。
 * 未配置凭据时返回 missing_credential，绝不抛错或阻断其他信源。
 */
export async function fetchRedditOAuthListing(opts: {
  path: string; // 如 "/r/ruggedphones/new?limit=50" 或 "/search?q=Ulefone&sort=new&t=year&limit=50"
  config?: RedditOAuthConfig | null;
  tokenUrl?: string;
  apiBaseUrl?: string;
  fetchImpl?: typeof fetch;
}): Promise<RedditOAuthResult> {
  const cfg = opts.config !== undefined ? opts.config : readRedditOAuthConfig();
  if (!cfg) {
    return {
      status: "missing_credential",
      missingVars: ["REDDIT_CLIENT_ID", "REDDIT_CLIENT_SECRET", "REDDIT_USER_AGENT"],
    };
  }

  const fetchImpl = opts.fetchImpl ?? fetch;
  const tokenUrl = opts.tokenUrl ?? "https://www.reddit.com/api/v1/access_token";
  const apiBase = (opts.apiBaseUrl ?? "https://oauth.reddit.com").replace(/\/+$/, "");
  const basic = Buffer.from(`${cfg.clientId}:${cfg.clientSecret}`).toString("base64");

  const tokenRes = await fetchImpl(tokenUrl, {
    method: "POST",
    headers: {
      Authorization: `Basic ${basic}`,
      "Content-Type": "application/x-www-form-urlencoded",
      "User-Agent": cfg.userAgent,
    },
    body: "grant_type=client_credentials",
  });
  if (!tokenRes.ok) {
    throw new Error(`Reddit OAuth token failed: HTTP ${tokenRes.status}`);
  }
  const tokenJson = (await tokenRes.json()) as { access_token?: string };
  if (!tokenJson.access_token) {
    throw new Error("Reddit OAuth token response missing access_token");
  }

  const target = `${apiBase}${opts.path.startsWith("/") ? opts.path : `/${opts.path}`}`;
  const dataRes = await fetchImpl(target, {
    headers: {
      Authorization: `Bearer ${tokenJson.access_token}`,
      "User-Agent": cfg.userAgent,
      Accept: "application/json",
    },
  });
  if (!dataRes.ok) {
    throw new Error(`Reddit OAuth listing failed: HTTP ${dataRes.status}`);
  }
  const payload = (await dataRes.json()) as {
    data?: { children?: Array<{ kind?: string; data?: RedditPostData }> };
  };
  return { status: "ok", items: parseRedditListing(payload) };
}
