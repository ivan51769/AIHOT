import type { VocBrand } from "../catalog.ts";
import type { RawFeedbackInput } from "./types.ts";

/** 五品牌在 GSMArena 的公开品牌列表页（遵守 robots.txt，仅抓取非 Disallow 的公开机型与 *-reviews-*.php 页面） */
export const GSMARENA_BRAND_PAGES: Readonly<Record<Exclude<VocBrand, "rugone">, string>> = {
  ulefone: "https://www.gsmarena.com/ulefone-phones-124.php",
  blackview: "https://www.gsmarena.com/blackview-phones-116.php",
  oukitel: "https://www.gsmarena.com/oukitel-phones-132.php",
  doogee: "https://www.gsmarena.com/doogee-phones-129.php",
};

function decodeHtml(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** 从 GSMArena 品牌页 HTML 提取主力机型的「User opinions and reviews」公开链接 */
export function parseGsmArenaBrandModels(
  html: string,
  limit = 6,
): Array<{ slug: string; id: string; modelTitle: string; reviewUrl: string }> {
  const out: Array<{ slug: string; id: string; modelTitle: string; reviewUrl: string }> = [];
  const seen = new Set<string>();
  const re = /href="([a-z0-9_]+)-(\d+)\.php"[^>]*>[\s\S]{0,200}?<span>([^<]+)<\/span>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null && out.length < limit) {
    const slug = m[1]!;
    const id = m[2]!;
    if (slug.includes("phones") || seen.has(id)) continue;
    seen.add(id);
    const modelTitle = decodeHtml(m[3]!);
    out.push({
      slug,
      id,
      modelTitle,
      reviewUrl: `https://www.gsmarena.com/${slug}-reviews-${id}.php`,
    });
  }
  return out;
}

/**
 * 解析 GSMArena 机型页或 *-reviews-*.php 页的 `<div class="user-thread">` 用户评论区。
 * 所有评论严格归入 contentOrigin = "ugc"（用户生成内容），绝不混入媒体正文。
 */
export function parseGsmArenaUserOpinions(
  html: string,
  meta: {
    pageUrl: string;
    brand: VocBrand;
    modelTitle: string;
  },
): RawFeedbackInput[] {
  const items: RawFeedbackInput[] = [];
  const blocks = html.split(/<div\s+class="user-thread"/i).slice(1);

  blocks.forEach((rawBlock, idx) => {
    const block = rawBlock.slice(0, 4000);
    const idMatch = /^\s*id="([^"]+)"/i.exec(block);
    const commentId = idMatch?.[1] ?? `gsm_${idx}`;

    const authorMatch = /<li\s+class="uname2?"[^>]*>([\s\S]*?)<\/li>/i.exec(block);
    const authorName = authorMatch ? decodeHtml(authorMatch[1]!) : "Anonymous";

    const timeMatch = /<time[^>]*>([\s\S]*?)<\/time>/i.exec(block);
    const dateRaw = timeMatch ? decodeHtml(timeMatch[1]!) : "";
    const parsedDate = dateRaw ? new Date(dateRaw) : new Date();
    const publishedAt = Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate;

    const bodyMatch = /<p\s+class="uopin"[^>]*>([\s\S]*?)<\/p>/i.exec(block);
    if (!bodyMatch) return;
    // 剔除回复引用块 <span class="uinreply">...</span>
    const cleanedBody = decodeHtml(bodyMatch[1]!.replace(/<span\s+class="uinreply"[\s\S]*?<\/span>/gi, " "));
    if (cleanedBody.length < 15) return;

    const baseUrl = meta.pageUrl.split("#")[0]!;
    items.push({
      sourceTier: "L1",
      platform: "GSMArena User Opinions",
      channelCategory: "Reddit/论坛",
      mediaGroup: "social",
      contentOrigin: "ugc",
      sourceUrl: `${baseUrl}?comment=${encodeURIComponent(commentId)}`,
      sourceItemId: `${meta.brand}_${commentId}`,
      countryCode: "GLOBAL",
      originalLang: "en",
      authorName,
      publishedAt,
      titleOriginal: `${meta.modelTitle} User Opinion`,
      bodyOriginal: cleanedBody.slice(0, 1500),
      brandHint: meta.brand,
      modelHint: meta.modelTitle,
      productTitle: meta.modelTitle,
      reachMetrics: null, // GSMArena 评论区无公开曝光数，严格标「不可得」，不估造
      rawMeta: { gsmArenaPage: baseUrl, commentId },
    });
  });

  return items;
}
