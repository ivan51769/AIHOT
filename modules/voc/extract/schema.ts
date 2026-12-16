import { z } from "zod";
import { CANONICAL_TOPIC_KEYS_PROMPT_LIST } from "./topics.ts";

export const VOC_DIMENSIONS = [
  "battery_charging",
  "ruggedness_drop_water",
  "thermal_night_vision",
  "camera_photo",
  "display_screen",
  "weight_ergonomics",
  "performance_soc",
  "network_5g_gps",
  "audio_speaker",
  "os_software_update",
  "after_sales_warranty",
  "price_value",
  "accessories_ecosystem",
  "delivery_packaging",
  "brand_trust",
  "other",
] as const;

export const VOC_BRAND_PILLARS = [
  "brand_image",
  "after_sales",
  "os_update",
  "price_value",
  "product_quality",
] as const;

export const vocAspectSchema = z.object({
  dimension: z.enum(VOC_DIMENSIONS),
  polarity: z.enum(["positive", "negative", "neutral"]),
  issue_key: z.string().min(2).max(80),
  label_zh: z.string().min(1).max(120),
  action_direction: z.string().min(2).max(60).optional(),
  evidence_quote: z.string().min(1).max(400),
});

export const vocNextGenRequestSchema = z.object({
  action: z.enum(["add", "remove", "improve"]),
  feature_key: z.string().min(2).max(80),
  feature_zh: z.string().min(1).max(160),
  action_direction: z.string().min(2).max(60).optional(),
  evidence_quote: z.string().min(1).max(400),
});

export const vocBrandPillarTagSchema = z.object({
  pillar: z.enum(VOC_BRAND_PILLARS),
  polarity: z.enum(["positive", "negative", "neutral"]),
  evidence_quote: z.string().min(1).max(400),
});

export const vocCompetitorGapSchema = z.object({
  is_unmet_need: z.boolean(),
  gap_topic_key: z.string().min(2).max(80).nullable(),
  gap_summary_zh: z.string().min(1).max(200).nullable(),
  evidence_quote: z.string().min(1).max(400).nullable().optional(),
});

/** 方案 5.1 节单条反馈 6 问结构化抽取强 Schema */
export const vocExtractionSchema = z.object({
  detected_lang: z.string().min(2).max(16),
  title_zh: z.string().min(1).max(160),
  summary_zh: z.string().min(1).max(600),
  sentiment: z.enum(["positive", "neutral", "negative", "mixed"]),
  sentiment_score: z.number().min(-1).max(1),
  journey_stage: z.enum(["pre_purchase", "post_purchase", "general"]),
  aspects: z.array(vocAspectSchema).max(12),
  next_gen_requests: z.array(vocNextGenRequestSchema).max(8),
  brand_pillar_tags: z.array(vocBrandPillarTagSchema).max(5),
  competitor_gap_signal: vocCompetitorGapSchema,
});

export type VocExtraction = z.infer<typeof vocExtractionSchema>;
export type VocAspect = z.infer<typeof vocAspectSchema>;
export type VocNextGenRequest = z.infer<typeof vocNextGenRequestSchema>;
export type VocBrandPillarTag = z.infer<typeof vocBrandPillarTagSchema>;

export const VOC_EXTRACT_PROMPT_VERSION = "voc-extract-v1.3";

export const VOC_EXTRACT_SYSTEM_PROMPT = `You are a multilingual rugged-smartphone Voice of Customer (VoC) analyst for Ulefone, RugOne, Blackview, Oukitel, and Doogee.
Return ONLY a single valid JSON object with EXACTLY these top-level keys (no markdown fences, no extra prose):
{
  "detected_lang": "en",
  "title_zh": "10-30字简体中文标题",
  "summary_zh": "40-120字简体中文摘要",
  "sentiment": "positive" | "neutral" | "negative" | "mixed",
  "sentiment_score": 0.5,
  "journey_stage": "pre_purchase" | "post_purchase" | "general",
  "aspects": [
    {
      "dimension": "battery_charging" | "ruggedness_drop_water" | "thermal_night_vision" | "camera_photo" | "display_screen" | "weight_ergonomics" | "performance_soc" | "network_5g_gps" | "audio_speaker" | "os_software_update" | "after_sales_warranty" | "price_value" | "accessories_ecosystem" | "delivery_packaging" | "brand_trust" | "other",
      "polarity": "positive" | "negative" | "neutral",
      "issue_key": "one of the controlled topic keys below",
      "label_zh": "简短中文说明",
      "action_direction": "明确调整方向短语（如 减轻机身重量/做薄、加快系统更新、精简预装应用；若原文未指明方向则留空）",
      "evidence_quote": "EXACT verbatim substring copied from Original Text"
    }
  ],
  "next_gen_requests": [
    {
      "action": "add" | "remove" | "improve",
      "feature_key": "one of the controlled topic keys below",
      "feature_zh": "简短中文需求说明",
      "action_direction": "明确调整方向短语（如 减轻机身重量/做薄、提升快充功率；若原文未指明则留空）",
      "evidence_quote": "EXACT verbatim substring copied from Original Text"
    }
  ],
  "brand_pillar_tags": [
    {
      "pillar": "brand_image" | "after_sales" | "os_update" | "price_value" | "product_quality",
      "polarity": "positive" | "negative" | "neutral",
      "evidence_quote": "EXACT verbatim substring copied from Original Text"
    }
  ],
  "competitor_gap_signal": {
    "is_unmet_need": false,
    "gap_topic_key": null,
    "gap_summary_zh": null,
    "evidence_quote": null
  }
}

Controlled topic keys (MUST use one of these for issue_key, feature_key, and gap_topic_key):
${CANONICAL_TOPIC_KEYS_PROMPT_LIST}, other_general (其他综合反馈)

Strict Rules:
1. Translate title_zh, summary_zh, label_zh, feature_zh, gap_summary_zh into Simplified Chinese.
2. Every evidence_quote MUST be an exact verbatim substring (at least 4 characters) copied directly from Original Text without translating or paraphrasing. If none applies, return an empty array [].
3. sentiment_score must be a number between -1.0 and 1.0.`;
