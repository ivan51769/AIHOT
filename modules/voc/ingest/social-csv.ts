import { normalizeBrand } from "../catalog.ts";
import { parseCsvRecords } from "./amazon-parser.ts";
import { canonicalizeUrl, type ChannelCategory, type RawFeedbackInput } from "./types.ts";

/** 方案 7.2 节：6 必填列 + 5 选填列标准人工补录模板（UTF-8 带 BOM 兼容 Excel） */
export const SOCIAL_CSV_HEADERS = [
  "platform",
  "source_url",
  "published_date",
  "brand",
  "country_or_lang",
  "original_text",
  "model_hint",
  "author_name",
  "views",
  "likes",
  "comments",
] as const;

export const SOCIAL_CSV_TEMPLATE =
  "\uFEFF" +
  [
    SOCIAL_CSV_HEADERS.join(","),
    'Facebook,https://www.facebook.com/groups/ruggedphones/posts/1001,2026-12-14,Ulefone,DE,"Der Akku vom Armor 28 Ultra hält 4 Tage, aber das Handy ist etwas schwer.",Armor 28 Ultra,klaus_fb,1200,35,8',
    'Instagram,https://www.instagram.com/p/C9rugone01/,2026-12-14,RugOne,US,"RugOne Xever 7 survived my hiking trip in heavy rain!",Xever 7,outdoor_ig,850,42,6',
    'TikTok,https://www.tiktok.com/@techreview/video/7400001,2026-12-14,Doogee,ES,"Doogee V40 Pro tiene buena pantalla pero pesa bastante.",V40 Pro,carlos_tt,5400,210,19',
  ].join("\n") +
  "\n";

export interface SocialCsvRowError {
  row: number;
  reason: string;
}

export interface SocialCsvParseResult {
  items: RawFeedbackInput[];
  errors: SocialCsvRowError[];
  totalRows: number;
}

function mapSocialPlatform(raw: string): { platform: string; channelCategory: ChannelCategory } | null {
  const s = raw.trim().toLowerCase();
  if (s === "facebook" || s === "fb" || s === "脸书") return { platform: "Facebook", channelCategory: "Facebook" };
  if (s === "instagram" || s === "ig" || s === "ins") return { platform: "Instagram", channelCategory: "Instagram" };
  if (s === "tiktok" || s === "tk" || s === "抖音海外") return { platform: "TikTok", channelCategory: "TikTok" };
  if (s === "other" || s === "other socials" || s === "vk" || s === "telegram" || s === "其他社媒") {
    return { platform: raw.trim() || "Other Socials", channelCategory: "Other Socials" };
  }
  return null;
}

function parseCountryAndLang(raw: string): { countryCode: string; originalLang: string } {
  const cleaned = raw.trim().toUpperCase();
  const map: Record<string, { countryCode: string; originalLang: string }> = {
    US: { countryCode: "US", originalLang: "en" },
    UK: { countryCode: "UK", originalLang: "en" },
    GB: { countryCode: "UK", originalLang: "en" },
    EN: { countryCode: "US", originalLang: "en" },
    DE: { countryCode: "DE", originalLang: "de" },
    FR: { countryCode: "FR", originalLang: "fr" },
    IT: { countryCode: "IT", originalLang: "it" },
    ES: { countryCode: "ES", originalLang: "es" },
    RU: { countryCode: "RU", originalLang: "ru" },
    JP: { countryCode: "JP", originalLang: "ja" },
    BR: { countryCode: "BR", originalLang: "pt" },
    PL: { countryCode: "PL", originalLang: "pl" },
    "美国": { countryCode: "US", originalLang: "en" },
    "英国": { countryCode: "UK", originalLang: "en" },
    "德国": { countryCode: "DE", originalLang: "de" },
    "法国": { countryCode: "FR", originalLang: "fr" },
    "意大利": { countryCode: "IT", originalLang: "it" },
    "西班牙": { countryCode: "ES", originalLang: "es" },
  };
  if (map[cleaned]) return map[cleaned]!;
  if (cleaned.includes("/")) {
    const [c, l] = cleaned.split("/");
    return { countryCode: (c || "UNKNOWN").trim(), originalLang: (l || "unknown").trim().toLowerCase() };
  }
  return { countryCode: cleaned.slice(0, 8) || "UNKNOWN", originalLang: "unknown" };
}

function parseOptionalInt(raw: string): number | null {
  if (!raw.trim()) return null;
  const cleaned = raw.replace(/[,\s]/g, "");
  if (!/^\d+$/.test(cleaned)) return null;
  return Number(cleaned);
}

function pick(rec: Record<string, string>, keys: readonly string[]): string {
  for (const k of keys) {
    const v = rec[k];
    if (v !== undefined && v.trim() !== "") return v.trim();
  }
  return "";
}

/** 若首行明显使用制表符（从 Excel 直接复制），先转换为标准 CSV 再解析 */
function normalizeTabularToCsv(rawText: string): string {
  const firstLine = rawText.replace(/^\uFEFF/, "").split(/\r?\n/, 1)[0] ?? "";
  if (firstLine.includes("\t") && !firstLine.includes(",")) {
    return rawText
      .replace(/^\uFEFF/, "")
      .split(/\r?\n/)
      .map((line) =>
        line
          .split("\t")
          .map((cell) => `"${cell.replace(/"/g, '""')}"`)
          .join(","),
      )
      .join("\n");
  }
  return rawText;
}

/**
 * 解析 L3 受限社媒（Facebook / Instagram / TikTok / Other）标准 CSV / 历史手工表。
 * 兼容英文标准表头与营销组常见中文历史表头，全部归入 mediaGroup = 'social'。
 */
export function parseSocialCsv(
  rawText: string,
  opts?: { isHistorical?: boolean; isSample?: boolean },
): SocialCsvParseResult {
  const records = parseCsvRecords(normalizeTabularToCsv(rawText));
  const items: RawFeedbackInput[] = [];
  const errors: SocialCsvRowError[] = [];

  records.forEach((rawRec, idx) => {
    const rowNum = idx + 2; // 第 1 行为表头
    const rec: Record<string, string> = {};
    for (const [k, v] of Object.entries(rawRec)) rec[k.trim().toLowerCase()] = String(v ?? "").trim();

    const platformRaw = pick(rec, ["platform", "平台", "渠道", "channel"]);
    const mappedPlatform = mapSocialPlatform(platformRaw);
    if (!mappedPlatform) {
      errors.push({ row: rowNum, reason: `不支持的社媒平台: "${platformRaw || "(空)"}"` });
      return;
    }

    const urlRaw = pick(rec, ["source_url", "url", "link", "原帖链接", "原评链接", "链接"]);
    const safeUrl = canonicalizeUrl(urlRaw);
    if (!safeUrl) {
      errors.push({ row: rowNum, reason: `无效的原帖链接: "${urlRaw || "(空)"}"` });
      return;
    }

    const dateRaw = pick(rec, ["published_date", "date", "published_at", "发布日期", "日期"]);
    const parsedDate = dateRaw ? new Date(dateRaw) : new Date(NaN);
    if (Number.isNaN(parsedDate.getTime())) {
      errors.push({ row: rowNum, reason: `无效的发布日期: "${dateRaw || "(空)"}"` });
      return;
    }

    const brandRaw = pick(rec, ["brand", "品牌"]);
    const brand = normalizeBrand(brandRaw);
    if (!brand) {
      errors.push({ row: rowNum, reason: `无法识别受控五品牌: "${brandRaw || "(空)"}"` });
      return;
    }

    const countryRaw = pick(rec, ["country_or_lang", "country", "country_code", "lang", "国家", "国家/语种", "语种"]);
    if (!countryRaw) {
      errors.push({ row: rowNum, reason: "缺少国家/语种 (country_or_lang)" });
      return;
    }
    const { countryCode, originalLang } = parseCountryAndLang(countryRaw);

    const body = pick(rec, ["original_text", "text", "body", "content", "原始评论", "评论内容", "原文"]);
    if (!body) {
      errors.push({ row: rowNum, reason: "缺少原始评论内容 (original_text)" });
      return;
    }

    const modelHint = pick(rec, ["model_hint", "model", "型号", "具体型号"]) || null;
    const authorName = pick(rec, ["author_name", "author", "作者", "用户"]) || undefined;
    const views = parseOptionalInt(pick(rec, ["views", "浏览量", "播放量"]));
    const likes = parseOptionalInt(pick(rec, ["likes", "点赞", "点赞数"]));
    const comments = parseOptionalInt(pick(rec, ["comments", "评论数", "回复数"]));

    items.push({
      sourceTier: "L3",
      platform: mappedPlatform.platform,
      channelCategory: mappedPlatform.channelCategory,
      mediaGroup: "social",
      sourceUrl: safeUrl,
      sourceItemId: `l3_${rowNum}_${safeUrl.slice(-24)}`,
      countryCode,
      originalLang,
      authorName,
      publishedAt: parsedDate,
      bodyOriginal: body,
      brandHint: brand,
      modelHint,
      reachMetrics:
        views !== null || likes !== null || comments !== null
          ? { views, likes, numComments: comments, isCsv: true }
          : null,
      rawMeta: {
        isHistorical: Boolean(opts?.isHistorical),
        ...(opts?.isSample ? { isDemo: true, isSample: true } : {}),
      },
    });
  });

  return {
    items,
    errors,
    totalRows: records.length,
  };
}
