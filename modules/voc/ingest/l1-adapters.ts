import { guardedFetch } from "@aihot/backend/lib/http-fetch";
import { VOC_BRANDS } from "../catalog.ts";
import type { RawFeedbackInput } from "./types.ts";

/** VoC L1 默认信源定义（与新闻管线隔离：uses: ["voc"], participation_mode: "isolated"） */
export const VOC_DEFAULT_SOURCES = [
  {
    id: "voc-reddit-ruggedphones",
    name: "Reddit r/ruggedphones (VoC)",
    kind: "json_list" as const,
    uses: ["voc"] as const,
    participation_mode: "isolated" as const,
    interval_minutes: 180,
    config: { subreddit: "ruggedphones", feedUrl: "https://www.reddit.com/r/ruggedphones/new.json?limit=50" },
  },
  {
    id: "voc-reddit-ulefone",
    name: "Reddit r/ulefone (VoC)",
    kind: "json_list" as const,
    uses: ["voc"] as const,
    participation_mode: "isolated" as const,
    interval_minutes: 180,
    config: { subreddit: "ulefone", feedUrl: "https://www.reddit.com/r/ulefone/new.json?limit=50" },
  },
  {
    id: "voc-rss-gsmarena",
    name: "GSMArena 评测与口碑 RSS (VoC)",
    kind: "rss" as const,
    uses: ["voc"] as const,
    participation_mode: "isolated" as const,
    interval_minutes: 360,
    config: { feedUrl: "https://www.gsmarena.com/rss-news-reviews.php3", siteTier: "T1" as const },
  },
  {
    id: "voc-rss-notebookcheck",
    name: "Notebookcheck 评测 RSS (VoC)",
    kind: "rss" as const,
    uses: ["voc"] as const,
    participation_mode: "isolated" as const,
    interval_minutes: 360,
    config: { feedUrl: "https://www.notebookcheck.net/RSS-Feed-Notebook-Reviews.8156.0.html", siteTier: "T1" as const },
  },
  {
    id: "voc-youtube-rugged-reviews",
    name: "YouTube Data API v3 三防机评论 (VoC)",
    kind: "external" as const,
    uses: ["voc"] as const,
    participation_mode: "isolated" as const,
    interval_minutes: 360,
    config: { apiKeyEnv: "YOUTUBE_API_KEY", queries: ["Ulefone Armor", "RugOne Xever", "Blackview BV", "Oukitel WP", "Doogee V40"] },
  },
  {
    id: "voc-x-rugged-mentions",
    name: "X 五品牌口碑搜索 (VoC)",
    kind: "x_search" as const,
    uses: ["voc"] as const,
    participation_mode: "isolated" as const,
    interval_minutes: 180,
    config: { query: "(Ulefone OR RugOne OR Blackview OR Oukitel OR Doogee) -is:retweet" },
  },
] as const;

const BRAND_FILTER_RE = new RegExp(`\\b(${VOC_BRANDS.join("|")}|rug\\s?one|armor\\s?\\d+|xever\\s?\\d+)\\b`, "i");

function stripHtml(html: string): string {
  return html
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

export interface RedditPostData {
  id?: string;
  title?: string;
  selftext?: string;
  body?: string;
  permalink?: string;
  url?: string;
  author?: string;
  created_utc?: number;
  score?: number;
  num_comments?: number;
  subreddit?: string;
}

/** 解析 Reddit 公开 JSON 列表（帖子或评论） */
export function parseRedditListing(
  payload: { data?: { children?: Array<{ kind?: string; data?: RedditPostData }> } },
  opts?: { requireBrandMatch?: boolean },
): RawFeedbackInput[] {
  const children = payload?.data?.children ?? [];
  const items: RawFeedbackInput[] = [];
  for (const child of children) {
    const d = child?.data;
    if (!d) continue;
    const isComment = child.kind === "t1" || Boolean(d.body && !d.title);
    const title = (d.title ?? "").trim();
    const body = (isComment ? (d.body ?? "") : (d.selftext || d.title || "")).trim();
    if (!body || body === "[deleted]" || body === "[removed]") continue;
    const combined = `${title}\n${body}`;
    if (opts?.requireBrandMatch !== false && !BRAND_FILTER_RE.test(combined)) continue;

    const permalink = d.permalink
      ? (d.permalink.startsWith("http") ? d.permalink : `https://www.reddit.com${d.permalink}`)
      : (d.url ?? "");
    if (!permalink) continue;

    items.push({
      sourceTier: "L1",
      platform: "Reddit",
      channelCategory: "Reddit",
      mediaGroup: "social",
      sourceUrl: permalink,
      sourceItemId: d.id,
      countryCode: "US",
      originalLang: "en",
      authorName: d.author,
      publishedAt: d.created_utc ? new Date(d.created_utc * 1000) : new Date(),
      titleOriginal: title || null,
      bodyOriginal: body,
      reachMetrics: {
        score: typeof d.score === "number" ? Math.max(0, d.score) : null,
        numComments: typeof d.num_comments === "number" ? d.num_comments : null,
        isMainPost: !isComment,
      },
      rawMeta: { subreddit: d.subreddit ?? null, kind: child.kind ?? null },
    });
  }
  return items;
}

export async function fetchRedditJson(
  url: string,
  fetchImpl: typeof fetch = fetch,
): Promise<RawFeedbackInput[]> {
  const res = await fetchImpl(url, {
    headers: { "User-Agent": "rugged-intel-voc/1.0 (+https://github.com/ivan51769/AIHOT)" },
  });
  if (!res.ok) throw new Error(`Reddit fetch failed: HTTP ${res.status}`);
  const json = (await res.json()) as { data?: { children?: Array<{ kind?: string; data?: RedditPostData }> } };
  return parseRedditListing(json);
}

function readTag(block: string, tag: string): string {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, "i");
  const m = re.exec(block);
  return m ? stripHtml(m[1] ?? "") : "";
}

function readAtomLink(block: string): string {
  const m = /<link\b[^>]*href=["']([^"']+)["'][^>]*\/?>/i.exec(block);
  return m?.[1]?.trim() ?? readTag(block, "link");
}

/** 解析科技媒体 RSS 2.0 / Atom 订阅，仅保留命中五品牌关键词的条目 */
export function parseRssFeed(
  xml: string,
  opts: {
    platform: string;
    channelCategory?: "News" | "Blogs";
    siteTier?: "T1" | "T2" | "T3" | null;
    countryCode?: string;
    originalLang?: string;
    requireBrandMatch?: boolean;
  },
): RawFeedbackInput[] {
  const items: RawFeedbackInput[] = [];
  const blocks = [...xml.matchAll(/<(item|entry)\b[\s\S]*?<\/\1>/gi)].map((m) => m[0]);

  for (const block of blocks) {
    const title = readTag(block, "title");
    const link = readAtomLink(block);
    const desc = readTag(block, "description") || readTag(block, "summary") || readTag(block, "content");
    const pubDate = readTag(block, "pubDate") || readTag(block, "published") || readTag(block, "updated");
    const guid = readTag(block, "guid") || readTag(block, "id") || link;
    const author = readTag(block, "author") || readTag(block, "dc:creator") || opts.platform;

    const body = desc || title;
    if (!link || !body) continue;
    const combined = `${title}\n${body}`;
    if (opts.requireBrandMatch !== false && !BRAND_FILTER_RE.test(combined)) continue;

    const parsedDate = pubDate ? new Date(pubDate) : new Date();
    const publishedAt = Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate;

    items.push({
      sourceTier: "L1",
      platform: opts.platform,
      channelCategory: opts.channelCategory ?? "News",
      mediaGroup: "non_social",
      sourceUrl: link,
      sourceItemId: guid,
      countryCode: opts.countryCode ?? "GLOBAL",
      originalLang: opts.originalLang ?? "en",
      authorName: author,
      publishedAt,
      titleOriginal: title || null,
      bodyOriginal: body,
      reachMetrics: opts.siteTier ? { siteTier: opts.siteTier } : null,
      rawMeta: { siteTier: opts.siteTier ?? null },
    });
  }
  return items;
}

export interface YouTubeCommentThreadResponse {
  items?: Array<{
    id?: string;
    snippet?: {
      videoId?: string;
      totalReplyCount?: number;
      topLevelComment?: {
        id?: string;
        snippet?: {
          authorDisplayName?: string;
          textOriginal?: string;
          textDisplay?: string;
          likeCount?: number;
          publishedAt?: string;
        };
      };
    };
  }>;
}

/** 解析 YouTube Data API v3 commentThreads.list 响应 */
export function parseYouTubeCommentThreads(
  payload: YouTubeCommentThreadResponse,
  videoMeta: {
    videoId: string;
    videoTitle?: string;
    videoViewCount?: number | null;
    videoChannelTitle?: string | null;
    countryCode?: string;
    originalLang?: string;
    modelHint?: string | null;
    brandHint?: string | null;
  },
): RawFeedbackInput[] {
  const items: RawFeedbackInput[] = [];
  for (const thread of payload.items ?? []) {
    const top = thread.snippet?.topLevelComment;
    const sn = top?.snippet;
    const body = (sn?.textOriginal ?? sn?.textDisplay ?? "").trim();
    if (!body) continue;
    const commentId = top?.id ?? thread.id ?? "";
    const videoId = thread.snippet?.videoId ?? videoMeta.videoId;
    const url = commentId
      ? `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}&lc=${encodeURIComponent(commentId)}`
      : `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;

    items.push({
      sourceTier: "L1",
      platform: "YouTube",
      channelCategory: "YouTube",
      mediaGroup: "social",
      sourceUrl: url,
      sourceItemId: commentId || `${videoId}:${body.slice(0, 24)}`,
      countryCode: videoMeta.countryCode ?? "GLOBAL",
      originalLang: videoMeta.originalLang ?? "en",
      authorName: sn?.authorDisplayName,
      publishedAt: sn?.publishedAt ? new Date(sn.publishedAt) : new Date(),
      titleOriginal: videoMeta.videoTitle ?? null,
      bodyOriginal: body,
      modelHint: videoMeta.modelHint ?? null,
      brandHint: videoMeta.brandHint ?? null,
      productTitle: videoMeta.videoTitle ?? null,
      reachMetrics: {
        likes: typeof sn?.likeCount === "number" ? sn.likeCount : 0,
        replies: typeof thread.snippet?.totalReplyCount === "number" ? thread.snippet.totalReplyCount : 0,
        videoViewsCap: videoMeta.videoViewCount ?? null,
      },
      rawMeta: {
        videoId,
        videoTitle: videoMeta.videoTitle ?? null,
        videoChannelTitle: videoMeta.videoChannelTitle ?? null,
      },
    });
  }
  return items;
}

export async function fetchYouTubeComments(opts: {
  videoId: string;
  apiKey?: string;
  videoTitle?: string;
  videoViewCount?: number | null;
  maxResults?: number;
  fetchImpl?: typeof fetch;
}): Promise<{ status: "ok"; items: RawFeedbackInput[] } | { status: "missing_credential"; envVar: "YOUTUBE_API_KEY" }> {
  const key = opts.apiKey ?? process.env.YOUTUBE_API_KEY;
  if (!key?.trim()) {
    return { status: "missing_credential", envVar: "YOUTUBE_API_KEY" };
  }
  const url = new URL("https://www.googleapis.com/youtube/v3/commentThreads");
  url.searchParams.set("part", "snippet");
  url.searchParams.set("videoId", opts.videoId);
  url.searchParams.set("maxResults", String(Math.min(Math.max(opts.maxResults ?? 50, 1), 100)));
  url.searchParams.set("textFormat", "plainText");
  url.searchParams.set("key", key.trim());

  let json: YouTubeCommentThreadResponse;
  if (opts.fetchImpl) {
    const res = await opts.fetchImpl(url.toString());
    if (!res.ok) throw new Error(`YouTube API failed: HTTP ${res.status}`);
    json = (await res.json()) as YouTubeCommentThreadResponse;
  } else {
    const res = await guardedFetch(url.toString(), {
      route: "egress",
      timeoutMs: 20_000,
      headers: { Accept: "application/json" },
    });
    if (res.status !== 200) throw new Error(`YouTube API failed: HTTP ${res.status}`);
    json = JSON.parse(res.text()) as YouTubeCommentThreadResponse;
  }
  return {
    status: "ok",
    items: parseYouTubeCommentThreads(json, {
      videoId: opts.videoId,
      videoTitle: opts.videoTitle,
      videoViewCount: opts.videoViewCount,
    }),
  };
}
