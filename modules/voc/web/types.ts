import type { VocBrand } from "../catalog";
import type { VocEvidenceResponse, VocGranularity, VocOverviewResponse } from "../aggregate/query";
import type { VocQuestionsResponse } from "../aggregate/questions";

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

export function sentimentLabel(sentiment: string | null): string {
  switch (sentiment) {
    case "positive": return "正面";
    case "negative": return "负面";
    case "neutral": return "中性";
    case "mixed": return "正负混合";
    default: return "待抽取";
  }
}
