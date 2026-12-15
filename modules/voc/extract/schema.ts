import { z } from "zod";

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
  evidence_quote: z.string().min(1).max(400),
});

export const vocNextGenRequestSchema = z.object({
  action: z.enum(["add", "remove", "improve"]),
  feature_key: z.string().min(2).max(80),
  feature_zh: z.string().min(1).max(160),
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

export const VOC_EXTRACT_PROMPT_VERSION = "voc-extract-v1.0";

export const VOC_EXTRACT_SYSTEM_PROMPT = `You are a multilingual rugged-smartphone Voice of Customer (VoC) analyst for Ulefone, RugOne, Blackview, Oukitel, and Doogee.
Extract structured JSON strictly matching the required schema.
Rules:
1. Translate title_zh and summary_zh into concise Simplified Chinese.
2. Every evidence_quote MUST be an exact verbatim substring copied from the user's original text (do NOT translate, paraphrase, or invent evidence_quote).
3. Use only the controlled dimension enum and brand pillar enum.
4. Return JSON only, without markdown prose.`;
