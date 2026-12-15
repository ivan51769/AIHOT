import type { Db } from "@aihot/backend/db";
import { chatJson } from "@aihot/backend/providers/llm";
import { rejectReceivedResponse } from "@aihot/backend/providers/receipts";
import { verifyExtractionGrounding } from "./grounding.ts";
import { canonicalizeTopic } from "./topics.ts";
import {
  VOC_EXTRACT_PROMPT_VERSION,
  VOC_EXTRACT_SYSTEM_PROMPT,
  vocExtractionSchema,
  type VocExtraction,
} from "./schema.ts";

export interface FeedbackRowForExtract {
  id: string;
  platform: string;
  channel_category: string;
  country_code: string;
  original_lang: string;
  published_at: Date | string;
  title_original: string | null;
  body_original: string;
  brand: string | null;
  model_id: string | null;
}

export interface ExtractSingleResult {
  feedbackId: string;
  status: "saved" | "rejected_grounding";
  receiptId: number;
  model: string;
  groundingVerified: boolean;
  rejectedQuoteCount: number;
  savedTagCount: number;
}

function buildUserPrompt(row: FeedbackRowForExtract, groundingHint?: string): string {
  const parts = [
    `Brand: ${row.brand ?? "unknown"}`,
    `Model: ${row.model_id ?? "brand_only"}`,
    `Platform: ${row.platform} (${row.channel_category})`,
    `Country: ${row.country_code}, Lang: ${row.original_lang}`,
    row.title_original ? `Title: ${row.title_original}` : null,
    `Original Text:\n${row.body_original}`,
    groundingHint ? `\nCORRECTION REQUIRED: ${groundingHint}` : null,
  ].filter(Boolean);
  return parts.join("\n");
}

/**
 * 调用统一 LLM 网关（走 providers/receipts.ts 回执与预算熔断）执行强 Schema 抽取与原文 Grounding 校验。
 * 若首次存在非原文子串引文，自动触发最多 1 次轻量纠偏重试；最终仍不通过的幻觉引文严格拒收不落库。
 */
export async function extractAndPersistFeedback(
  db: Db,
  row: FeedbackRowForExtract,
  opts?: {
    modelPreset?: string;
    fallbackModel?: string;
    strictRejectOnAnyUnverified?: boolean;
  },
): Promise<ExtractSingleResult> {
  const modelPreset = opts?.modelPreset ?? process.env.VOC_EXTRACT_MODEL ?? "default";
  const sourceText = row.title_original ? `${row.title_original}\n${row.body_original}` : row.body_original;

  let callResult = await chatJson({
    model: modelPreset,
    fallbackModel: opts?.fallbackModel,
    purpose: "voc.extract",
    subject: row.id,
    promptVersion: VOC_EXTRACT_PROMPT_VERSION,
    system: VOC_EXTRACT_SYSTEM_PROMPT,
    user: buildUserPrompt(row),
    schema: vocExtractionSchema,
    temperature: 0.1,
    maxTokens: 1200,
  });

  let verified = verifyExtractionGrounding(sourceText, callResult.data);

  // 存在未通过原文子串校验的引文 -> 标记旧回执无效并最多重试 1 次
  if (!verified.allGrounded) {
    await rejectReceivedResponse(callResult.receiptId, `unverified evidence_quote (${verified.rejectedCount})`);
    callResult = await chatJson({
      model: modelPreset,
      fallbackModel: opts?.fallbackModel,
      purpose: "voc.extract",
      subject: row.id,
      promptVersion: VOC_EXTRACT_PROMPT_VERSION,
      system: VOC_EXTRACT_SYSTEM_PROMPT,
      user: buildUserPrompt(
        row,
        `Your previous evidence_quote values were not exact substrings of Original Text. Copy verbatim substrings only.`,
      ),
      schema: vocExtractionSchema,
      temperature: 0,
      maxTokens: 1200,
      attemptTag: "grounding-retry-1",
    });
    verified = verifyExtractionGrounding(sourceText, callResult.data);
  }

  // 若启用严格拒收模式且重试后依然有幻觉引用，拒收整条抽取
  if (opts?.strictRejectOnAnyUnverified && !verified.allGrounded) {
    return {
      feedbackId: row.id,
      status: "rejected_grounding",
      receiptId: callResult.receiptId,
      model: callResult.model,
      groundingVerified: false,
      rejectedQuoteCount: verified.rejectedCount,
      savedTagCount: 0,
    };
  }

  const savedTagCount = await persistExtraction(db, row, verified.sanitized, {
    modelPreset: callResult.model,
    groundingVerified: verified.allGrounded,
  });

  return {
    feedbackId: row.id,
    status: "saved",
    receiptId: callResult.receiptId,
    model: callResult.model,
    groundingVerified: verified.allGrounded,
    rejectedQuoteCount: verified.rejectedCount,
    savedTagCount,
  };
}

export async function persistExtraction(
  db: Db,
  row: FeedbackRowForExtract,
  extraction: VocExtraction,
  meta: { modelPreset: string; groundingVerified: boolean },
): Promise<number> {
  const publishedDate = new Date(row.published_at).toISOString().slice(0, 10);

  await db`
    INSERT INTO voc_feedback_analysis (
      feedback_id, model_preset, prompt_version, detected_lang,
      title_zh, summary_zh, sentiment, sentiment_score, journey_stage,
      aspects_json, next_gen_requests_json, brand_pillars_json, competitor_gap_json,
      grounding_verified, analyzed_at
    )
    VALUES (
      ${row.id},
      ${meta.modelPreset},
      ${VOC_EXTRACT_PROMPT_VERSION},
      ${extraction.detected_lang},
      ${extraction.title_zh},
      ${extraction.summary_zh},
      ${extraction.sentiment},
      ${extraction.sentiment_score},
      ${extraction.journey_stage},
      ${JSON.stringify(extraction.aspects)}::jsonb,
      ${JSON.stringify(extraction.next_gen_requests)}::jsonb,
      ${JSON.stringify(extraction.brand_pillar_tags)}::jsonb,
      ${JSON.stringify(extraction.competitor_gap_signal)}::jsonb,
      ${meta.groundingVerified},
      now()
    )
    ON CONFLICT (feedback_id) DO UPDATE SET
      model_preset = EXCLUDED.model_preset,
      prompt_version = EXCLUDED.prompt_version,
      detected_lang = EXCLUDED.detected_lang,
      title_zh = EXCLUDED.title_zh,
      summary_zh = EXCLUDED.summary_zh,
      sentiment = EXCLUDED.sentiment,
      sentiment_score = EXCLUDED.sentiment_score,
      journey_stage = EXCLUDED.journey_stage,
      aspects_json = EXCLUDED.aspects_json,
      next_gen_requests_json = EXCLUDED.next_gen_requests_json,
      brand_pillars_json = EXCLUDED.brand_pillars_json,
      competitor_gap_json = EXCLUDED.competitor_gap_json,
      grounding_verified = EXCLUDED.grounding_verified,
      analyzed_at = now()
  `;

  await db`DELETE FROM voc_feedback_tags WHERE feedback_id = ${row.id}`;

  let tagCount = 0;

  for (const asp of extraction.aspects) {
    const canon = canonicalizeTopic(asp.issue_key, asp.label_zh, asp.dimension);
    await db`
      INSERT INTO voc_feedback_tags (
        feedback_id, tag_type, dimension, action_or_pillar, issue_key, polarity,
        label_zh, evidence_quote, brand, model_id, country_code, channel_category, published_date
      )
      VALUES (
        ${row.id}, 'aspect', ${asp.dimension}, NULL, ${canon.topicKey}, ${asp.polarity},
        ${canon.topicLabelZh}, ${asp.evidence_quote}, ${row.brand}, ${row.model_id},
        ${row.country_code}, ${row.channel_category}, ${publishedDate}::date
      )
    `;
    tagCount++;
  }

  for (const req of extraction.next_gen_requests) {
    const canon = canonicalizeTopic(req.feature_key, req.feature_zh);
    await db`
      INSERT INTO voc_feedback_tags (
        feedback_id, tag_type, dimension, action_or_pillar, issue_key, polarity,
        label_zh, evidence_quote, brand, model_id, country_code, channel_category, published_date
      )
      VALUES (
        ${row.id}, 'next_gen', NULL, ${req.action}, ${canon.topicKey}, NULL,
        ${canon.topicLabelZh}, ${req.evidence_quote}, ${row.brand}, ${row.model_id},
        ${row.country_code}, ${row.channel_category}, ${publishedDate}::date
      )
    `;
    tagCount++;
  }

  for (const pil of extraction.brand_pillar_tags) {
    await db`
      INSERT INTO voc_feedback_tags (
        feedback_id, tag_type, dimension, action_or_pillar, issue_key, polarity,
        label_zh, evidence_quote, brand, model_id, country_code, channel_category, published_date
      )
      VALUES (
        ${row.id}, 'brand_pillar', NULL, ${pil.pillar}, ${pil.pillar}, ${pil.polarity},
        ${pil.pillar}, ${pil.evidence_quote}, ${row.brand}, ${row.model_id},
        ${row.country_code}, ${row.channel_category}, ${publishedDate}::date
      )
    `;
    tagCount++;
  }

  const gap = extraction.competitor_gap_signal;
  if (gap.is_unmet_need && gap.gap_topic_key && gap.gap_summary_zh && gap.evidence_quote) {
    const canon = canonicalizeTopic(gap.gap_topic_key, gap.gap_summary_zh);
    await db`
      INSERT INTO voc_feedback_tags (
        feedback_id, tag_type, dimension, action_or_pillar, issue_key, polarity,
        label_zh, evidence_quote, brand, model_id, country_code, channel_category, published_date
      )
      VALUES (
        ${row.id}, 'competitor_gap', NULL, 'gap', ${canon.topicKey}, 'negative',
        ${canon.topicLabelZh}, ${gap.evidence_quote}, ${row.brand}, ${row.model_id},
        ${row.country_code}, ${row.channel_category}, ${publishedDate}::date
      )
    `;
    tagCount++;
  }

  return tagCount;
}

/** 批量抽取未分析的已归属反馈（model_exact / brand_only），受安全阀与批次上限保护 */
export async function runPendingVocExtraction(
  db: Db,
  opts?: { limit?: number; modelPreset?: string },
): Promise<{ processed: number; succeeded: number; failed: number }> {
  const limit = Math.min(Math.max(opts?.limit ?? 20, 1), 200);
  const rows = await db<FeedbackRowForExtract[]>`
    SELECT r.id, r.platform, r.channel_category, r.country_code, r.original_lang,
           r.published_at, r.title_original, r.body_original, r.brand, r.model_id
    FROM voc_feedback_raw r
    LEFT JOIN voc_feedback_analysis a ON a.feedback_id = r.id
    WHERE a.feedback_id IS NULL
      AND r.attribution_level IN ('model_exact', 'brand_only')
      AND COALESCE(r.raw_meta_json->>'contentOrigin', 'ugc') = 'ugc'
    ORDER BY r.published_at DESC
    LIMIT ${limit}
  `;

  let succeeded = 0;
  let failed = 0;
  for (const row of rows) {
    try {
      const res = await extractAndPersistFeedback(db, row, { modelPreset: opts?.modelPreset });
      if (res.status === "saved") succeeded++;
      else failed++;
    } catch {
      failed++;
    }
  }
  return { processed: rows.length, succeeded, failed };
}
