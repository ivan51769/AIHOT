import type { VocBrand } from "../catalog.ts";
import type { VocEvidenceResponse, VocGranularity, VocOverviewResponse } from "../aggregate/query.ts";
import type { VocQuestionsResponse } from "../aggregate/questions.ts";

export type { VocBrand, VocEvidenceResponse, VocGranularity, VocOverviewResponse, VocQuestionsResponse };

export interface DrilldownFilter {
  title: string;
  brand?: VocBrand;
  modelId?: string;
  country?: string;
  channel?: string;
  mediaGroup?: "social" | "non_social";
  sentiment?: "positive" | "neutral" | "negative" | "mixed";
  issueKey?: string;
  tagType?: "aspect" | "next_gen" | "brand_pillar" | "competitor_gap";
  journeyStage?: "pre_purchase" | "post_purchase" | "general";
  bucketDate?: string;
  granularity?: VocGranularity;
}

export const BRAND_COLOR_VAR: Record<VocBrand, string> = {
  ulefone: "var(--voc-c1)",
  rugone: "var(--voc-c2)",
  blackview: "var(--voc-c3)",
  oukitel: "var(--voc-c4)",
  doogee: "var(--voc-c5)",
};

export const CHANNEL_COLOR_VARS = [
  "var(--voc-c1)",
  "var(--voc-c2)",
  "var(--voc-c3)",
  "var(--voc-c4)",
  "var(--voc-c5)",
  "var(--voc-pos)",
  "var(--voc-neu)",
  "var(--voc-neg)",
] as const;

export function channelColor(index: number): string {
  return CHANNEL_COLOR_VARS[index % CHANNEL_COLOR_VARS.length]!;
}

export function formatCompactNumber(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "不可得";
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 10_000) return `${(value / 1_000).toFixed(1)}k`;
  return value.toLocaleString("en-US");
}

export function reachBasisLabel(basis: string): string {
  switch (basis) {
    case "actual_views": return "平台实测曝光/播放";
    case "csv_actual": return "CSV 实填曝光";
    case "engagement_est": return "公开互动透明推算";
    case "helpful_est": return "电商有用票透明推算";
    case "tier_baseline_est": return "媒体层级透明基线";
    default: return "不可得";
  }
}

/** 标准化渠道名称中文化映射（中文为主、英文置右；不改动后端筛选键值） */
const CHANNEL_DISPLAY_MAP: Record<string, string> = {
  YouTube: "视频平台 (YouTube)",
  News: "科技媒体 (News)",
  Reddit: "社区论坛 (Reddit)",
  "Social media": "社交媒体 (Social)",
  Social: "社交媒体 (Social)",
  "Non-social media": "非社媒渠道 (Non-social)",
  Blogs: "科技博客 (Blogs)",
  Web: "公开网页 (Web)",
  Videos: "视频平台 (Videos)",
  "海外社区/论坛": "海外社区/论坛",
  "Amazon/电商评论": "电商评论 (Amazon)",
};

export function channelDisplayLabel(channel: string): string {
  const key = channel.trim();
  if (!key) return channel;
  const exact = CHANNEL_DISPLAY_MAP[key];
  if (exact) return exact;
  const lower = key.toLowerCase();
  for (const [k, v] of Object.entries(CHANNEL_DISPLAY_MAP)) {
    if (k.toLowerCase() === lower) return v;
  }
  return key;
}

export function sentimentLabel(sentiment: string | null, withEn = false): string {
  switch (sentiment) {
    case "positive": return withEn ? "正面 (Positive)" : "正面";
    case "negative": return withEn ? "负面 (Negative)" : "负面";
    case "neutral": return withEn ? "中性 (Neutral)" : "中性";
    case "mixed": return withEn ? "混合 (Mixed)" : "混合";
    default: return "待抽取";
  }
}

export function priorityLabel(priority: "P0" | "P1" | "P2" | string): string {
  switch (priority) {
    case "P0": return "P0 核心差距";
    case "P1": return "P1 重点优化";
    case "P2": return "P2 常规关注";
    default: return priority;
  }
}

export function attributionLevelLabel(level: string | null | undefined): string {
  switch (level) {
    case "model_exact": return "精确型号 (model_exact)";
    case "brand_only": return "品牌归属 (brand_only)";
    case "pending": return "待核 (pending)";
    default: return level ? String(level) : "品牌归属 (brand_only)";
  }
}

export function contentOriginLabel(origin: string | null | undefined): string {
  switch (origin) {
    case "ugc":
    case "user_voice":
      return "用户原声 (UGC)";
    case "media_review":
    case "third_party_media":
      return "第三方媒体";
    case "brand_official":
    case "official_brand":
      return "品牌官方";
    default:
      return "用户原声 (UGC)";
  }
}

export function ingestModeLabel(mode: string): string {
  switch (mode) {
    case "api": return "接口采集 (API)";
    case "csv":
    case "csv_upload": return "表格补录 (CSV)";
    case "historical_csv": return "历史手工表导入";
    case "rss": return "订阅源采集 (RSS)";
    default: return mode;
  }
}

export function pendingReasonLabel(reason: string): string {
  switch (reason) {
    case "mixed_listing": return "混评疑似 (mixed_listing)";
    case "multi_candidate": return "多候选型号 (multi_candidate)";
    case "missing_model": return "缺少型号 (missing_model)";
    case "no_brand": return "未识别品牌 (no_brand)";
    default: return reason;
  }
}
