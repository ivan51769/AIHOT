import { bucketRangeUtc } from "../period.ts";
import type { VocBrand } from "../catalog.ts";
import type { VocEvidenceResponse, VocGranularity, VocOverviewResponse } from "../aggregate/query.ts";
import type { ActionDirectionItem, ModelBreakdownChip, VocQuestionsResponse } from "../aggregate/questions.ts";

export type {
  ActionDirectionItem,
  ModelBreakdownChip,
  VocBrand,
  VocEvidenceResponse,
  VocGranularity,
  VocOverviewResponse,
  VocQuestionsResponse,
};

export interface DrilldownFilter {
  scope?: "analyzed" | "pending";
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

/**
 * 格式化趋势图 X 轴标签，确保始终显式带上年份，彻底消除跨年歧义：
 * - year:  "2026" -> "2026年"
 * - month: "2025-01" -> "2025-01"
 * - week/day: "2025-12-20" -> 跨年时 "25-12-20"，单点或少量点时 "2025-12-20"
 */
export function formatBucketAxisLabel(
  bucketDate: string,
  granularity: VocGranularity,
  opts?: { compactYear?: boolean },
): string {
  const s = bucketDate.trim();
  if (granularity === "year" || /^\d{4}$/.test(s)) {
    return `${s.slice(0, 4)}年`;
  }
  if (granularity === "month" || /^\d{4}-\d{2}$/.test(s)) {
    return s.slice(0, 7);
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    return opts?.compactYear ? s.slice(2) : s;
  }
  return s;
}

/**
 * 格式化悬浮 Tooltip 与下钻标题的完整东八区日期说明（含 4 位年份）：
 * - year:  "2026年"
 * - month: "2026年12月"
 * - week:  "2026年12月14日 所在周"
 * - day:   "2026年12月16日"
 */
export function formatBucketFullDateZh(bucketDate: string, granularity: VocGranularity): string {
  const s = bucketDate.trim();
  if (granularity === "year" || /^\d{4}$/.test(s)) {
    return `${s.slice(0, 4)}年`;
  }
  if (granularity === "month" || /^\d{4}-\d{2}$/.test(s)) {
    const [y, m] = s.split("-");
    return `${y}年${Number(m)}月`;
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const [y, m, d] = s.split("-");
    const base = `${y}年${Number(m)}月${Number(d)}日`;
    return granularity === "week" ? `${base} 所在周` : base;
  }
  return s;
}

/** 按东八区（Asia/Shanghai, UTC+8）格式化原评发布时间 */
export function formatShanghaiDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  try {
    const parts = new Intl.DateTimeFormat("zh-CN", {
      timeZone: "Asia/Shanghai",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).formatToParts(d);
    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
    return `${get("year")}-${get("month")}-${get("day")} ${get("hour")}:${get("minute")} (UTC+8)`;
  } catch {
    return iso.slice(0, 10);
  }
}

export interface PendingEvidence {
  id: string;
  platform: string;
  countryCode: string;
  reason: string;
  bodyOriginal: string;
  sourceUrl: string;
  publishedAt: string;
}

export function modelChipView(models: readonly ModelBreakdownChip[], expanded: boolean) {
  const limit = 5;
  return { visible: expanded ? models : models.slice(0, limit), more: Math.max(0, models.length - limit) };
}

export function directionTone(arrow: ActionDirectionItem["arrow"]) {
  return ({ "↓": "reduce", "↑": "increase", "⚡": "alert", "•": "neutral" } as const)[arrow];
}

// 与证据查询共用分桶边界，显示东八区时刻，结束时刻不计入本期。
export function shanghaiPeriod(bucket: string, granularity: VocGranularity, last = bucket) {
  const start = bucketRangeUtc(bucket, granularity)?.start;
  const end = bucketRangeUtc(last, granularity)?.end;
  if (!start || !end) return "";
  return [start, end].map(iso => formatShanghaiDateTime(iso).replace(" (UTC+8)", "")).join(" 至 ");
}
