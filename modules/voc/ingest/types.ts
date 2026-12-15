import { createHash } from "node:crypto";
import { normalizeBrand, type VocBrand } from "../catalog.ts";

export type SourceTier = "L1" | "L2" | "L3";

/**
 * 内容来源口径：
 * - ugc：真实用户生成内容（社区帖子/评论、电商评论、社媒评论），可进入 7 图与 6 问/差距矩阵；
 * - third_party_media：第三方独立科技媒体/博客报道（如 GSMArena），可计入 7 图 News 渠道声量，不进入 6 问与差距矩阵；
 * - brand_official：五品牌自有官方渠道（官网/官方博客/官方账号），不进入 VoC 提及量、情感、7 图、6 问与差距矩阵。
 */
export type ContentOrigin = "ugc" | "third_party_media" | "brand_official";

export const BRAND_OFFICIAL_DOMAINS: readonly string[] = [
  "ulefone.com",
  "rugone.com",
  "blackview.hk",
  "blackview.cn",
  "oukitel.com",
  "doogee.cc",
  "doogee.com",
];

export function isBrandOfficialDomain(rawUrl: string): boolean {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    return BRAND_OFFICIAL_DOMAINS.some((d) => host === d || host.endsWith(`.${d}`));
  } catch {
    return false;
  }
}

export function classifyContentOrigin(input: {
  sourceUrl: string;
  platform: string;
  channelCategory: ChannelCategory;
  ownerEntityId?: string | null;
  isBrandOfficial?: boolean;
}): ContentOrigin {
  if (
    input.isBrandOfficial === true ||
    normalizeBrand(input.ownerEntityId) !== null ||
    isBrandOfficialDomain(input.sourceUrl) ||
    /\bofficial\b|官网/i.test(input.platform)
  ) {
    return "brand_official";
  }
  if (input.channelCategory === "News" || input.channelCategory === "Blogs" || input.channelCategory === "Web") {
    return "third_party_media";
  }
  return "ugc";
}

export const CHANNEL_CATEGORIES = [
  "X/Twitter",
  "Facebook",
  "Instagram",
  "YouTube",
  "TikTok",
  "News",
  "Blogs",
  "Reddit",
  "海外社区/论坛",
  "Amazon/电商评论",
  "Other Socials",
  "Web",
] as const;

export type ChannelCategory = (typeof CHANNEL_CATEGORIES)[number];

export type MediaGroup = "social" | "non_social";

export const SOCIAL_CHANNELS: ReadonlySet<ChannelCategory> = new Set([
  "X/Twitter",
  "Facebook",
  "Instagram",
  "YouTube",
  "TikTok",
  "Reddit",
  "海外社区/论坛",
  "Other Socials",
]);

const CHANNEL_ALIASES: Readonly<Record<string, ChannelCategory>> = {
  reddit: "Reddit",
  community: "海外社区/论坛",
  forum: "海外社区/论坛",
  "海外社区/论坛": "海外社区/论坛",
  news: "News",
  blogs: "Blogs",
  youtube: "YouTube",
  tiktok: "TikTok",
  facebook: "Facebook",
  instagram: "Instagram",
  x: "X/Twitter",
  twitter: "X/Twitter",
  "x/twitter": "X/Twitter",
  amazon: "Amazon/电商评论",
  "amazon/电商评论": "Amazon/电商评论",
  "other socials": "Other Socials",
  web: "Web",
};

/** 将 URL 简写或原始渠道名规范化为标准渠道标签（如 community -> 海外社区/论坛） */
export function normalizeChannelFilter(raw: string | null | undefined): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  return CHANNEL_ALIASES[trimmed.toLowerCase()] ?? trimmed;
}

export function mediaGroupForChannel(channel: ChannelCategory): MediaGroup {
  return SOCIAL_CHANNELS.has(channel) ? "social" : "non_social";
}

export type ReachBasis =
  | "actual_views"
  | "engagement_est"
  | "helpful_est"
  | "tier_baseline_est"
  | "csv_actual"
  | "unavailable";

export interface ReachMetricsInput {
  views?: number | null;
  likes?: number | null;
  replies?: number | null;
  retweets?: number | null;
  score?: number | null;
  numComments?: number | null;
  helpfulVotes?: number | null;
  videoViewsCap?: number | null;
  isMainPost?: boolean;
  siteTier?: "T1" | "T2" | "T3" | null;
  isCsv?: boolean;
}

export interface TransparentReach {
  reachValue: number | null;
  reachBasis: ReachBasis;
}

/**
 * 严格遵循方案 6.1 节透明 Reach 口径：
 * - 优先取实测播放/曝光量；
 * - 其次按平台公开互动指标透明推算；
 * - 拿不到任何公开指标时返回 reachValue = null, reachBasis = "unavailable"，不得估造。
 */
export function computeTransparentReach(
  channel: ChannelCategory,
  metrics?: ReachMetricsInput | null,
): TransparentReach {
  if (!metrics) return { reachValue: null, reachBasis: "unavailable" };
  const nonNeg = (v: number | null | undefined) =>
    typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.floor(v) : null;

  const views = nonNeg(metrics.views);
  const likes = nonNeg(metrics.likes);
  const replies = nonNeg(metrics.replies);
  const retweets = nonNeg(metrics.retweets);
  const score = nonNeg(metrics.score);
  const numComments = nonNeg(metrics.numComments);
  const helpfulVotes = nonNeg(metrics.helpfulVotes);
  const cap = nonNeg(metrics.videoViewsCap);

  if (channel === "YouTube") {
    if (views !== null && views > 0) return { reachValue: views, reachBasis: "actual_views" };
    if (likes !== null || replies !== null) {
      const est = Math.max(1, (likes ?? 0) * 15 + (replies ?? 0) * 20);
      return { reachValue: cap !== null && cap > 0 ? Math.min(est, cap) : est, reachBasis: "engagement_est" };
    }
    return { reachValue: null, reachBasis: "unavailable" };
  }

  if (channel === "X/Twitter") {
    if (views !== null && views > 0) return { reachValue: views, reachBasis: "actual_views" };
    if (likes !== null || retweets !== null || replies !== null) {
      const est = Math.max(1, ((likes ?? 0) + (retweets ?? 0) * 3 + (replies ?? 0) * 2) * 12);
      return { reachValue: est, reachBasis: "engagement_est" };
    }
    return { reachValue: null, reachBasis: "unavailable" };
  }

  if (channel === "Reddit" || channel === "海外社区/论坛") {
    if (metrics.isMainPost && (score !== null || numComments !== null)) {
      return { reachValue: Math.max(10, ((score ?? 0) + (numComments ?? 0) * 2) * 18), reachBasis: "engagement_est" };
    }
    if (score !== null) {
      return { reachValue: Math.max(1, score * 12), reachBasis: "engagement_est" };
    }
    return { reachValue: null, reachBasis: "unavailable" };
  }

  if (channel === "Amazon/电商评论") {
    if (helpfulVotes !== null) {
      return { reachValue: Math.max(1, 1 + helpfulVotes * 25), reachBasis: "helpful_est" };
    }
    return { reachValue: null, reachBasis: "unavailable" };
  }

  if (channel === "News" || channel === "Blogs") {
    if (views !== null && views > 0) return { reachValue: views, reachBasis: "actual_views" };
    if (metrics.siteTier === "T1") return { reachValue: 5000, reachBasis: "tier_baseline_est" };
    if (metrics.siteTier === "T2") return { reachValue: 1500, reachBasis: "tier_baseline_est" };
    if (metrics.siteTier === "T3") return { reachValue: 300, reachBasis: "tier_baseline_est" };
    return { reachValue: null, reachBasis: "unavailable" };
  }

  // Facebook / Instagram / TikTok / Other Socials / Web
  if (views !== null && views > 0) {
    return { reachValue: views, reachBasis: metrics.isCsv ? "csv_actual" : "actual_views" };
  }
  if (likes !== null || numComments !== null || replies !== null) {
    const est = Math.max(1, ((likes ?? 0) + (numComments ?? replies ?? 0) * 2) * 12);
    return { reachValue: est, reachBasis: "engagement_est" };
  }
  return { reachValue: null, reachBasis: "unavailable" };
}

export interface RawFeedbackInput {
  sourceTier: SourceTier;
  platform: string;
  channelCategory: ChannelCategory;
  mediaGroup?: MediaGroup;
  sourceUrl: string;
  sourceItemId?: string;
  countryCode?: string;
  originalLang?: string;
  authorName?: string;
  publishedAt: string | Date;
  rating?: number | null;
  titleOriginal?: string | null;
  bodyOriginal: string;
  reachMetrics?: ReachMetricsInput | null;
  brandHint?: VocBrand | string | null;
  modelHint?: string | null;
  asin?: string | null;
  parentAsin?: string | null;
  childAsin?: string | null;
  variantText?: string | null;
  productTitle?: string | null;
  mixedListingSuspected?: boolean;
  ownerEntityId?: string | null;
  isBrandOfficial?: boolean;
  contentOrigin?: ContentOrigin;
  rawMeta?: Record<string, unknown>;
}

const AUTHOR_SALT = process.env.VOC_AUTHOR_HASH_SALT || "rugged-intel-voc-author-v1";

export function hashAuthor(platform: string, authorName: string | null | undefined): string {
  const normalized = (authorName ?? "anonymous").trim().toLowerCase() || "anonymous";
  return createHash("sha256")
    .update(`${AUTHOR_SALT}:${platform.trim().toLowerCase()}:${normalized}`)
    .digest("hex")
    .slice(0, 32);
}

const TRACKING_PARAMS = new Set([
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  "fbclid",
  "gclid",
  "ref",
  "ref_",
  "si",
  "feature",
  "sp_csd",
  "psc",
  "th",
]);

/** 规范化原评链接，去除追踪参数与尾部斜杠 */
export function canonicalizeUrl(raw: string): string | null {
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    u.hash = "";
    const kept: Array<[string, string]> = [];
    for (const [k, v] of u.searchParams.entries()) {
      const lower = k.toLowerCase();
      if (lower.startsWith("utm_") || TRACKING_PARAMS.has(lower)) continue;
      kept.push([k, v]);
    }
    kept.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    u.search = "";
    for (const [k, v] of kept) u.searchParams.append(k, v);
    u.hostname = u.hostname.toLowerCase();
    if (u.pathname.length > 1 && u.pathname.endsWith("/")) {
      u.pathname = u.pathname.replace(/\/+$/, "");
    }
    return u.href;
  } catch {
    return null;
  }
}

export function normalizeTextForHash(text: string): string {
  return text.toLowerCase().replace(/\s+/g, " ").trim();
}

export function computeContentHash(params: {
  platform: string;
  sourceItemId?: string | null;
  authorHash: string;
  bodyOriginal: string;
}): string {
  const payload = [
    params.platform.trim().toLowerCase(),
    (params.sourceItemId ?? "").trim(),
    params.authorHash,
    normalizeTextForHash(params.bodyOriginal),
  ].join("|");
  return createHash("sha256").update(payload).digest("hex");
}
