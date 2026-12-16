import { normalizeBrand } from "../catalog.ts";
import type { VocGranularity } from "../aggregate/query.ts";

export interface VocUrlFilters {
  brand: string;
  modelId: string;
  country: string;
  channel: string;
  granularity: VocGranularity;
}

const URL_CHANNEL_ALIASES: Readonly<Record<string, string>> = {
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

export function normalizeUrlChannelParam(raw: string | null | undefined): string {
  if (!raw) return "";
  const trimmed = raw.trim();
  if (!trimmed) return "";
  return URL_CHANNEL_ALIASES[trimmed.toLowerCase()] ?? trimmed;
}

export function parseGranularityParam(raw: string | null | undefined): VocGranularity {
  const v = (raw ?? "").trim().toLowerCase();
  if (v === "week" || v === "weeks") return "week";
  if (v === "month" || v === "months") return "month";
  if (v === "year" || v === "years") return "year";
  return "day";
}

function serializeGranularityParam(g: VocGranularity): string {
  if (g === "week") return "weeks";
  if (g === "month") return "months";
  if (g === "year") return "years";
  return "days";
}

function serializeChannelParam(channel: string): string {
  if (channel === "海外社区/论坛") return "community";
  if (channel === "Reddit") return "reddit";
  return channel;
}

/** 从 URL query 解析 /voc 顶部筛选状态（兼容 brand/brands、大小写、weeks/months 与 community 简写） */
export function parseVocUrlFilters(input: string | URLSearchParams): VocUrlFilters {
  const sp = typeof input === "string" ? new URLSearchParams(input.startsWith("?") ? input.slice(1) : input) : input;
  const rawBrand = sp.get("brand") ?? sp.get("brands")?.split(",")[0] ?? "";
  const brand = normalizeBrand(rawBrand) ?? "";
  const modelId = (sp.get("modelId") ?? "").trim();
  const country = (sp.get("country") ?? "").trim().toUpperCase();
  const channel = normalizeUrlChannelParam(sp.get("channel"));
  const granularity = parseGranularityParam(sp.get("granularity"));
  return { brand, modelId, country, channel, granularity };
}

/** 将 /voc 顶部筛选状态序列化回 URL query（保留非筛选参数，如 sample 等） */
export function buildVocUrlSearch(filters: VocUrlFilters, existingSearch?: string): string {
  const sp = new URLSearchParams(existingSearch ? (existingSearch.startsWith("?") ? existingSearch.slice(1) : existingSearch) : "");
  for (const k of ["brand", "brands", "modelId", "country", "channel", "granularity"]) {
    sp.delete(k);
  }
  if (filters.brand) sp.set("brand", filters.brand);
  if (filters.modelId) sp.set("modelId", filters.modelId);
  if (filters.country) sp.set("country", filters.country);
  if (filters.channel) sp.set("channel", serializeChannelParam(filters.channel));
  if (filters.granularity !== "day") sp.set("granularity", serializeGranularityParam(filters.granularity));
  const qs = sp.toString();
  return qs ? `?${qs}` : "";
}
