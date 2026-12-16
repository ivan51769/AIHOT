import type { Db } from "@aihot/backend/db";
import { guardedFetch } from "@aihot/backend/lib/http-fetch";
import { loadModelCatalog, normalizeBrand, type VocBrand } from "../catalog.ts";
import { rebuildVocDailyMetrics } from "../aggregate/metrics.ts";
import {
  parseYouTubeCommentThreads,
  type YouTubeCommentThreadResponse,
} from "./l1-adapters.ts";
import { ingestFeedbackBatch, type IngestBatchReceipt } from "./store.ts";
import type { RawFeedbackInput } from "./types.ts";

/** YouTube Data API v3 官方配额成本（units/次） */
export const YOUTUBE_QUOTA_COST = {
  search: 100,
  videos: 1,
  commentThreads: 1,
} as const;

export interface YouTubeBrandQuery {
  brand: VocBrand;
  query: string;
}

/** 五品牌默认有界搜索词（5 × 100 = 500 units，预留充足配额给 videos.list 与 commentThreads.list） */
export const DEFAULT_YOUTUBE_BRAND_QUERIES: readonly YouTubeBrandQuery[] = [
  { brand: "ulefone", query: "Ulefone Armor review" },
  { brand: "rugone", query: "RugOne Xever" },
  { brand: "blackview", query: "Blackview BV review" },
  { brand: "oukitel", query: "Oukitel WP review" },
  { brand: "doogee", query: "Doogee V40 review" },
];

const OFFICIAL_BRAND_PATTERN =
  /^(ulefone|rug\s?-?one|blackview|oukitel|doogee)(?:[\s._-]*(official|mobile|global|tech|technology|phone|phones|rugged|store|shop|channel|tv|usa|eu|uk|de|fr|es|jp|ru|espaa|deutschland|france))?$/i;

const OFFICIAL_WITH_KEYWORD_PATTERN =
  /\b(ulefone|rug\s?-?one|blackview|oukitel|doogee)\b[\s._-]*\bofficial\b|\bofficial\b[\s._-]*\b(ulefone|rug\s?-?one|blackview|oukitel|doogee)\b/i;

/**
 * 识别五品牌自有 YouTube 官方频道/官方账号。
 * 命中后必须归类为 brand_official，严格排除出 VoC 7 图与 6 问/Q5 差距矩阵，
 * 同时避免误伤第三方评测或普通用户账号（如 "Tech Reviews"、"Ulefone Fan Club"）。
 */
export function isBrandOfficialYouTubeChannel(name: string | null | undefined): VocBrand | null {
  if (!name) return null;
  const cleaned = name.trim().replace(/^@+/, "").replace(/\s+/g, " ");
  if (!cleaned) return null;

  const direct = OFFICIAL_BRAND_PATTERN.exec(cleaned);
  if (direct?.[1]) return normalizeBrand(direct[1]);

  const withKeyword = OFFICIAL_WITH_KEYWORD_PATTERN.exec(cleaned);
  const hit = withKeyword?.[1] ?? withKeyword?.[2];
  return hit ? normalizeBrand(hit) : null;
}

export interface YouTubeHttpResponse {
  status: number;
  text: string;
}

export type YouTubeHttpGet = (url: string) => Promise<YouTubeHttpResponse>;

/** 默认走项目统一 guardedFetch（自动走容器 EGRESS_PROXY_URL 出口代理） */
export async function defaultYouTubeHttpGet(url: string): Promise<YouTubeHttpResponse> {
  const res = await guardedFetch(url, {
    route: "egress",
    timeoutMs: 20_000,
    headers: { Accept: "application/json" },
  });
  return { status: res.status, text: res.text() };
}

interface YouTubeSearchResponse {
  items?: Array<{
    id?: { videoId?: string };
    snippet?: {
      title?: string;
      description?: string;
      channelId?: string;
      channelTitle?: string;
      publishedAt?: string;
    };
  }>;
}

interface YouTubeVideosResponse {
  items?: Array<{
    id?: string;
    snippet?: {
      title?: string;
      channelId?: string;
      channelTitle?: string;
      defaultAudioLanguage?: string;
      defaultLanguage?: string;
    };
    statistics?: {
      viewCount?: string;
      commentCount?: string;
    };
  }>;
}

function parseYouTubeErrorReason(rawText: string): string {
  try {
    const parsed = JSON.parse(rawText) as {
      error?: { errors?: Array<{ reason?: string }>; status?: string; message?: string };
    };
    return parsed.error?.errors?.[0]?.reason ?? parsed.error?.status ?? "";
  } catch {
    return "";
  }
}

function isQuotaError(status: number, reason: string): boolean {
  if (status !== 403 && status !== 429) return false;
  return /quotaExceeded|dailyLimitExceeded|rateLimitExceeded|userRateLimitExceeded/i.test(reason);
}

export interface SyncYouTubeVocOptions {
  apiKey?: string;
  queries?: readonly YouTubeBrandQuery[];
  /** 单次 search.list 拉取候选视频上限（默认 8，筛选出官方隔离 + 第三方评测） */
  searchResultsPerQuery?: number;
  /** 每个品牌最多拉取评论的第三方评测视频数（默认 3） */
  maxVideosPerBrand?: number;
  /** 每个视频最多拉取的顶层评论数（默认 15） */
  maxCommentsPerVideo?: number;
  /** 单轮同步最大配额 units 上限（默认 800，远低于 10,000/天免费额度） */
  maxQuotaUnits?: number;
  /** 是否在同步后重建 voc_daily_metrics（默认 true） */
  rebuildMetrics?: boolean;
  /** 可选只采集前 N 天内视频（ISO 字符串，不填按相关性+近期拉取） */
  publishedAfter?: string;
  httpGet?: YouTubeHttpGet;
}

export interface SyncYouTubeVocResult {
  status: "ok" | "missing_credential" | "quota_exceeded";
  envVar?: "YOUTUBE_API_KEY";
  quotaUsed: number;
  maxQuotaUnits: number;
  quotaExceeded: boolean;
  searchedQueries: number;
  officialVideosIsolated: number;
  officialCommentsIsolated: number;
  thirdPartyVideosScanned: number;
  commentsDisabledSkipped: number;
  collectedItems: number;
  receipt: IngestBatchReceipt | null;
  errors: string[];
}

/**
 * 有界同步 YouTube Data API v3 五品牌视频评论至 VoC：
 * 1. 自动走容器 EGRESS_PROXY_URL 代理访问 googleapis.com；
 * 2. 严格配额护栏（默认单轮 < 800 units），遇 403 quotaExceeded 优雅中止；
 * 3. 五品牌官方频道视频与官方账号评论一律标为 brand_official 隔离，不进入 VoC 统计与 6 问/Q5；
 * 4. 所有日志与错误信息绝不输出明文 API Key。
 */
export async function syncYouTubeVoc(
  db: Db,
  opts: SyncYouTubeVocOptions = {},
): Promise<SyncYouTubeVocResult> {
  const apiKey = (opts.apiKey ?? process.env.YOUTUBE_API_KEY ?? "").trim();
  const maxQuotaUnits = Math.max(100, Math.min(opts.maxQuotaUnits ?? 800, 2000));
  if (!apiKey) {
    return {
      status: "missing_credential",
      envVar: "YOUTUBE_API_KEY",
      quotaUsed: 0,
      maxQuotaUnits,
      quotaExceeded: false,
      searchedQueries: 0,
      officialVideosIsolated: 0,
      officialCommentsIsolated: 0,
      thirdPartyVideosScanned: 0,
      commentsDisabledSkipped: 0,
      collectedItems: 0,
      receipt: null,
      errors: [],
    };
  }

  const httpGet = opts.httpGet ?? defaultYouTubeHttpGet;
  const queries = opts.queries ?? DEFAULT_YOUTUBE_BRAND_QUERIES;
  const searchResultsPerQuery = Math.max(1, Math.min(opts.searchResultsPerQuery ?? 8, 15));
  const maxVideosPerBrand = Math.max(1, Math.min(opts.maxVideosPerBrand ?? 3, 6));
  const maxCommentsPerVideo = Math.max(1, Math.min(opts.maxCommentsPerVideo ?? 15, 50));

  let quotaUsed = 0;
  let quotaExceeded = false;
  let searchedQueries = 0;
  let officialVideosIsolated = 0;
  let officialCommentsIsolated = 0;
  let thirdPartyVideosScanned = 0;
  let commentsDisabledSkipped = 0;
  const errors: string[] = [];

  const collected: RawFeedbackInput[] = [];
  const seenVideoIds = new Set<string>();
  const thirdPartyCandidates: Array<{
    videoId: string;
    title: string;
    channelId: string;
    channelTitle: string;
    brandHint: VocBrand;
  }> = [];

  // 1. 按五品牌执行有界 search.list（每次 100 units）
  for (const q of queries) {
    if (quotaUsed + YOUTUBE_QUOTA_COST.search > maxQuotaUnits) break;
    const url = new URL("https://www.googleapis.com/youtube/v3/search");
    url.searchParams.set("part", "snippet");
    url.searchParams.set("type", "video");
    url.searchParams.set("q", q.query);
    url.searchParams.set("maxResults", String(searchResultsPerQuery));
    url.searchParams.set("order", "relevance");
    if (opts.publishedAfter) url.searchParams.set("publishedAfter", opts.publishedAfter);
    url.searchParams.set("key", apiKey);

    let res: YouTubeHttpResponse;
    try {
      res = await httpGet(url.toString());
    } catch (err) {
      errors.push(`search(${q.brand}): ${(err as Error).message}`);
      continue;
    }

    quotaUsed += YOUTUBE_QUOTA_COST.search;
    searchedQueries++;

    if (res.status !== 200) {
      const reason = parseYouTubeErrorReason(res.text);
      if (isQuotaError(res.status, reason)) {
        quotaExceeded = true;
        errors.push(`search(${q.brand}): HTTP ${res.status} ${reason || "quotaExceeded"}`);
        break;
      }
      errors.push(`search(${q.brand}): HTTP ${res.status} ${reason}`.trim());
      continue;
    }

    const payload = JSON.parse(res.text) as YouTubeSearchResponse;
    let pickedForBrand = 0;

    for (const item of payload.items ?? []) {
      const videoId = item.id?.videoId?.trim();
      const sn = item.snippet;
      if (!videoId || !sn || seenVideoIds.has(videoId)) continue;
      seenVideoIds.add(videoId);

      const channelTitle = (sn.channelTitle ?? "").trim();
      const title = (sn.title ?? "").trim();
      const officialBrand = isBrandOfficialYouTubeChannel(channelTitle);

      if (officialBrand) {
        // 官方频道视频：仅作为 brand_official 记录隔离，绝不进入 VoC 统计与 6 问/Q5
        officialVideosIsolated++;
        collected.push({
          sourceTier: "L1",
          platform: `${channelTitle} (YouTube Official)`,
          channelCategory: "YouTube",
          mediaGroup: "social",
          sourceUrl: `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`,
          sourceItemId: `yt_official_video:${videoId}`,
          countryCode: "GLOBAL",
          originalLang: "en",
          authorName: channelTitle,
          publishedAt: sn.publishedAt ? new Date(sn.publishedAt) : new Date(),
          titleOriginal: title || null,
          bodyOriginal: (sn.description?.trim() || title || channelTitle),
          brandHint: officialBrand,
          ownerEntityId: officialBrand,
          isBrandOfficial: true,
          contentOrigin: "brand_official",
          rawMeta: {
            videoId,
            channelId: sn.channelId ?? null,
            channelTitle,
            youtubeKind: "official_video",
          },
        });
        continue;
      }

      if (pickedForBrand < maxVideosPerBrand) {
        pickedForBrand++;
        thirdPartyCandidates.push({
          videoId,
          title,
          channelId: sn.channelId ?? "",
          channelTitle,
          brandHint: q.brand,
        });
      }
    }
  }

  // 2. 批量拉取第三方视频的精确播放量与完整标题（单次 videos.list 仅消耗 1 unit）
  const videoMetaMap = new Map<string, { title: string; viewCount: number | null; lang: string }>();
  if (!quotaExceeded && thirdPartyCandidates.length > 0 && quotaUsed + YOUTUBE_QUOTA_COST.videos <= maxQuotaUnits) {
    const ids = thirdPartyCandidates.slice(0, 50).map((v) => v.videoId);
    const url = new URL("https://www.googleapis.com/youtube/v3/videos");
    url.searchParams.set("part", "snippet,statistics");
    url.searchParams.set("id", ids.join(","));
    url.searchParams.set("key", apiKey);

    try {
      const res = await httpGet(url.toString());
      quotaUsed += YOUTUBE_QUOTA_COST.videos;
      if (res.status === 200) {
        const payload = JSON.parse(res.text) as YouTubeVideosResponse;
        for (const v of payload.items ?? []) {
          if (!v.id) continue;
          const views = v.statistics?.viewCount ? Number(v.statistics.viewCount) : null;
          const rawLang = (v.snippet?.defaultAudioLanguage ?? v.snippet?.defaultLanguage ?? "en").split("-")[0]?.toLowerCase() || "en";
          videoMetaMap.set(v.id, {
            title: (v.snippet?.title ?? "").trim(),
            viewCount: typeof views === "number" && Number.isFinite(views) ? views : null,
            lang: rawLang,
          });
        }
      } else {
        const reason = parseYouTubeErrorReason(res.text);
        if (isQuotaError(res.status, reason)) {
          quotaExceeded = true;
          errors.push(`videos.list: HTTP ${res.status} ${reason || "quotaExceeded"}`);
        } else {
          errors.push(`videos.list: HTTP ${res.status} ${reason}`.trim());
        }
      }
    } catch (err) {
      errors.push(`videos.list: ${(err as Error).message}`);
    }
  }

  // 3. 逐个拉取第三方评测视频下的真实用户评论（每个视频 1 unit）
  for (const cand of thirdPartyCandidates) {
    if (quotaExceeded) break;
    if (quotaUsed + YOUTUBE_QUOTA_COST.commentThreads > maxQuotaUnits) break;

    const url = new URL("https://www.googleapis.com/youtube/v3/commentThreads");
    url.searchParams.set("part", "snippet");
    url.searchParams.set("videoId", cand.videoId);
    url.searchParams.set("maxResults", String(maxCommentsPerVideo));
    url.searchParams.set("order", "relevance");
    url.searchParams.set("textFormat", "plainText");
    url.searchParams.set("key", apiKey);

    let res: YouTubeHttpResponse;
    try {
      res = await httpGet(url.toString());
    } catch (err) {
      errors.push(`commentThreads(${cand.videoId}): ${(err as Error).message}`);
      continue;
    }

    quotaUsed += YOUTUBE_QUOTA_COST.commentThreads;

    if (res.status !== 200) {
      const reason = parseYouTubeErrorReason(res.text);
      if (isQuotaError(res.status, reason)) {
        quotaExceeded = true;
        errors.push(`commentThreads(${cand.videoId}): HTTP ${res.status} ${reason || "quotaExceeded"}`);
        break;
      }
      if (res.status === 403 && /commentsDisabled/i.test(reason)) {
        commentsDisabledSkipped++;
        continue;
      }
      errors.push(`commentThreads(${cand.videoId}): HTTP ${res.status} ${reason}`.trim());
      continue;
    }

    thirdPartyVideosScanned++;
    const payload = JSON.parse(res.text) as YouTubeCommentThreadResponse;
    const meta = videoMetaMap.get(cand.videoId);
    const parsed = parseYouTubeCommentThreads(payload, {
      videoId: cand.videoId,
      videoTitle: meta?.title || cand.title,
      videoViewCount: meta?.viewCount ?? null,
      originalLang: meta?.lang ?? "en",
      brandHint: cand.brandHint,
      videoChannelTitle: cand.channelTitle,
    });

    for (const item of parsed) {
      const authorOfficialBrand = isBrandOfficialYouTubeChannel(item.authorName);
      if (authorOfficialBrand) {
        officialCommentsIsolated++;
        item.isBrandOfficial = true;
        item.ownerEntityId = authorOfficialBrand;
        item.contentOrigin = "brand_official";
      }
      collected.push(item);
    }
  }

  let receipt: IngestBatchReceipt | null = null;
  if (collected.length > 0) {
    const catalog = await loadModelCatalog(db);
    receipt = await ingestFeedbackBatch(db, {
      ingestMode: "api",
      sourceId: "voc-youtube-rugged-reviews",
      operator: "worker:voc.youtube_sync",
      items: collected,
      catalog: catalog.length > 0 ? catalog : undefined,
    });
    if (opts.rebuildMetrics !== false) {
      await rebuildVocDailyMetrics(db);
    }
  }

  return {
    status: quotaExceeded ? "quota_exceeded" : "ok",
    quotaUsed,
    maxQuotaUnits,
    quotaExceeded,
    searchedQueries,
    officialVideosIsolated,
    officialCommentsIsolated,
    thirdPartyVideosScanned,
    commentsDisabledSkipped,
    collectedItems: collected.length,
    receipt,
    errors,
  };
}
