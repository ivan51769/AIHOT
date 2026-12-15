import { VOC_BRANDS } from "../catalog.ts";
import type { RawFeedbackInput } from "./types.ts";

const BRAND_RE = new RegExp(`\\b(${VOC_BRANDS.join("|")}|rug\\s?one|armor\\s?\\d+|xever\\s?\\d+)\\b`, "i");

export interface LemmySearchResponse {
  comments?: Array<{
    comment?: {
      id?: number;
      ap_id?: string;
      content?: string;
      published?: string;
    };
    creator?: { name?: string };
    post?: { name?: string };
    counts?: { score?: number; child_count?: number };
  }>;
  posts?: Array<{
    post?: {
      id?: number;
      ap_id?: string;
      name?: string;
      body?: string;
      published?: string;
    };
    creator?: { name?: string };
    counts?: { score?: number; comments?: number };
  }>;
}

/**
 * 解析免凭据开源社区 Lemmy（https://lemmy.world/api/v3/search）公开帖子与用户评论。
 * 100% 归入 contentOrigin = "ugc"，channelCategory = "Reddit/论坛"，mediaGroup = "social"。
 */
export function parseLemmySearch(payload: LemmySearchResponse): RawFeedbackInput[] {
  const items: RawFeedbackInput[] = [];

  for (const row of payload.comments ?? []) {
    const c = row.comment;
    const body = (c?.content ?? "").replace(/\s+/g, " ").trim();
    const title = (row.post?.name ?? "").trim();
    if (body.length < 20 || !BRAND_RE.test(`${title}\n${body}`)) continue;
    const url = c?.ap_id || (c?.id ? `https://lemmy.world/comment/${c.id}` : "");
    if (!url) continue;

    items.push({
      sourceTier: "L1",
      platform: "Lemmy",
      channelCategory: "Reddit/论坛",
      mediaGroup: "social",
      contentOrigin: "ugc",
      sourceUrl: url,
      sourceItemId: `lemmy_c_${c?.id ?? url.slice(-16)}`,
      countryCode: "GLOBAL",
      originalLang: "en",
      authorName: row.creator?.name,
      publishedAt: c?.published ? new Date(c.published) : new Date(),
      titleOriginal: title || null,
      bodyOriginal: body.slice(0, 1500),
      reachMetrics: {
        score: typeof row.counts?.score === "number" ? Math.max(0, row.counts.score) : 1,
        numComments: typeof row.counts?.child_count === "number" ? row.counts.child_count : 0,
        isMainPost: false,
      },
      rawMeta: { source: "lemmy" },
    });
  }

  for (const row of payload.posts ?? []) {
    const p = row.post;
    const title = (p?.name ?? "").trim();
    const body = (p?.body || title).replace(/\s+/g, " ").trim();
    if (body.length < 20 || !BRAND_RE.test(`${title}\n${body}`)) continue;
    const url = p?.ap_id || (p?.id ? `https://lemmy.world/post/${p.id}` : "");
    if (!url) continue;

    items.push({
      sourceTier: "L1",
      platform: "Lemmy",
      channelCategory: "Reddit/论坛",
      mediaGroup: "social",
      contentOrigin: "ugc",
      sourceUrl: url,
      sourceItemId: `lemmy_p_${p?.id ?? url.slice(-16)}`,
      countryCode: "GLOBAL",
      originalLang: "en",
      authorName: row.creator?.name,
      publishedAt: p?.published ? new Date(p.published) : new Date(),
      titleOriginal: title || null,
      bodyOriginal: body.slice(0, 1500),
      reachMetrics: {
        score: typeof row.counts?.score === "number" ? Math.max(0, row.counts.score) : 1,
        numComments: typeof row.counts?.comments === "number" ? row.counts.comments : 0,
        isMainPost: true,
      },
      rawMeta: { source: "lemmy" },
    });
  }

  return items;
}
