import type { Db } from "@aihot/backend/db";
import { VOC_BRAND_LABELS, type VocBrand } from "../catalog.ts";
import {
  aggregateActionDirections,
  aggregateModelBreakdown,
  type ActionDirectionItem,
  type DirectionEvidenceInput,
  type ModelBreakdownChip,
  type ModelEvidenceRow,
} from "../extract/directions.ts";
import { canonicalizeTopic } from "../extract/topics.ts";

export type { ActionDirectionItem, ModelBreakdownChip };

/** 无需重调模型，将历史已落库的 voc_feedback_tags 本地重归并到受控主题键与标准中文主题名 */
export async function recanonicalizeExistingTags(db: Db): Promise<{ scanned: number; updated: number }> {
  const rows = await db<{
    id: number;
    tag_type: string;
    dimension: string | null;
    issue_key: string;
    label_zh: string;
  }[]>`
    SELECT id, tag_type, dimension, issue_key, label_zh
    FROM voc_feedback_tags
    WHERE tag_type IN ('aspect', 'next_gen', 'competitor_gap')
  `;
  let updated = 0;
  for (const r of rows) {
    const canon = canonicalizeTopic(r.issue_key, r.label_zh, r.dimension);
    if (canon.topicKey !== r.issue_key || canon.topicLabelZh !== r.label_zh) {
      await db`
        UPDATE voc_feedback_tags
        SET issue_key = ${canon.topicKey}, label_zh = ${canon.topicLabelZh}
        WHERE id = ${r.id}
      `;
      updated++;
    }
  }
  return { scanned: rows.length, updated };
}

export interface VocQuestionsQuery {
  from?: string;
  to?: string;
  brand?: VocBrand;
  modelId?: string;
  country?: string;
  channel?: string;
  minRecurrenceSamples?: number;
}

export interface Q1AspectItem {
  issueKey: string;
  dimension: string;
  labelZh: string;
  polarity: "positive" | "negative";
  count: number;
  denominator: number;
  pct: number;
  lowSample: boolean;
  sampleQuote: string;
  sampleSummaryZh?: string | null;
  models: ModelBreakdownChip[];
  directions: ActionDirectionItem[];
}

export interface Q2NextGenItem {
  action: "add" | "remove" | "improve";
  featureKey: string;
  featureZh: string;
  count: number;
  denominator: number;
  pct: number;
  postPurchaseCount: number;
  prePurchaseCount: number;
  modelCount: number;
  lowSample: boolean;
  sampleQuote: string;
  sampleSummaryZh?: string | null;
  models: ModelBreakdownChip[];
  directions: ActionDirectionItem[];
}

export interface Q3JourneyItem {
  issueKey: string;
  dimension: string;
  labelZh: string;
  count: number;
  denominator: number;
  pct: number;
  lowSample: boolean;
  expectationGap: boolean;
  sampleSummaryZh?: string | null;
  models: ModelBreakdownChip[];
  directions: ActionDirectionItem[];
}

export interface Q4RecurrenceItem {
  issueKey: string;
  dimension: string;
  labelZh: string;
  count: number;
  denominator: number;
  pct: number;
  countryCount: number;
  platformCount: number;
  countries: string[];
  platforms: string[];
  recurrenceIndex: number;
  lowSample: boolean;
  sampleSummaryZh?: string | null;
  models: ModelBreakdownChip[];
  directions: ActionDirectionItem[];
}

export interface Q5GapRow {
  topicKey: string;
  labelZh: string;
  gapType: "competitor_unmet_need" | "competitor_praised_edge";
  priority: "P0" | "P1" | "P2";
  totalCompetitorMentions: number;
  denominator: number;
  pct: number;
  lowSample: boolean;
  byCompetitor: {
    blackview: number;
    oukitel: number;
    doogee: number;
  };
  ownPositiveCount: number;
  ownNegativeCount: number;
  sampleQuote: string;
  sampleSummaryZh?: string | null;
  models: ModelBreakdownChip[];
  directions: ActionDirectionItem[];
}

export interface Q6PillarCard {
  pillar: "brand_image" | "after_sales" | "os_update" | "price_value" | "product_quality";
  labelZh: string;
  positive: number;
  neutral: number;
  negative: number;
  total: number;
  posPct: number;
  negPct: number;
  netSentiment: number;
  lowSample: boolean;
}

export interface VocQuestionsResponse {
  meta: {
    analyzedOwnCount: number;
    analyzedAllCount: number;
    prePurchaseCount: number;
    postPurchaseCount: number;
    minRecurrenceSamples: number;
    lowSample: boolean;
  };
  q1ProsCons: {
    brandScope: string;
    denominator: number;
    pros: Q1AspectItem[];
    cons: Q1AspectItem[];
  };
  q2NextGen: {
    denominator: number;
    add: Q2NextGenItem[];
    remove: Q2NextGenItem[];
    improve: Q2NextGenItem[];
  };
  q3Journey: {
    preDenominator: number;
    postDenominator: number;
    prePurchaseFocus: Q3JourneyItem[];
    postPurchasePain: Q3JourneyItem[];
  };
  q4Recurrence: {
    denominator: number;
    minSamples: number;
    items: Q4RecurrenceItem[];
  };
  q5CompetitorGap: {
    competitorDenominator: number;
    items: Q5GapRow[];
  };
  q6BrandPillars: {
    denominator: number;
    pillars: Q6PillarCard[];
  };
}

const PILLAR_LABELS: Record<Q6PillarCard["pillar"], string> = {
  brand_image: "品牌认知",
  after_sales: "售后服务",
  os_update: "系统更新",
  price_value: "价格性价比",
  product_quality: "产品质量",
};

const ALL_PILLARS: readonly Q6PillarCard["pillar"][] = [
  "brand_image",
  "after_sales",
  "os_update",
  "price_value",
  "product_quality",
];

function pct(num: number, den: number): number {
  if (den <= 0) return 0;
  return Number(((num / den) * 100).toFixed(1));
}

const NOISE_QUOTE_RE =
  /^(?:i\s+somehow\s+skipped\s+over\s+the\s+title|skipped\s+over\s+the\s+title|i\s+adore\s+mine|enjoyed\s+every\s+one(?:\s+of\s+them)?|i\s+hope\s+i'?m\s+safe|removed\s+with\s+an\s+update|it'?s\s+rugged|also\s+rugged|bootloops?)[.!\s]*$/i;

const SUBSTANTIVE_ENTITY_RE =
  /\b(ulefone|rugone|blackview|oukitel|doogee|armor|xever|bv\d+|wp\d+|v\d+|battery|mah|charging|camera|flir|thermal|night\s*vision|firmware|rom|root|bootloader|screen|display|speaker|flashlight|led|weight|heavy|pocket|update|android|bloatware|chrome|ads|warranty|repair|parts|microsd|3\.5mm|headphone|5g|ram|swap|waterproof|ip68|ip69|rugged|drop|usb|nfc|gps|sim|price|cost|\$\d+)\b|电池|续航|充电|热成像|夜视|系统|更新|固件|刷机|预装|广告|售后|维修|屏幕|重量|厚重|防水|抗摔|接口|价格|性价比/i;

/**
 * 从同一主题的多条真实原文引文中挑选最具信息量的代表原声：
 * - 过滤/降权过短（< 24 字符）或仅感叹/谈论标题本身的噪声句；
 * - 优先保留 30–180 字符、包含品牌/机型/具体产品部件的真实原文句；
 * - 100% 保留原始引文子串语义，不改写。
 */
export function selectRepresentativeQuote(quotes: readonly (string | null | undefined)[]): string {
  const unique = [...new Set(quotes.map((q) => (q ?? "").replace(/\s+/g, " ").trim()).filter(Boolean))];
  if (unique.length === 0) return "";

  let best = unique[0]!;
  let bestScore = -Infinity;

  for (const q of unique) {
    let score = 0;
    const len = q.length;
    const isNoise = NOISE_QUOTE_RE.test(q);
    if (isNoise) score -= 120;
    if (len >= 30 && len <= 180) score += 60;
    else if (len >= 24 && len < 30) score += 25;
    else if (len > 180 && len <= 260) score += 35;
    else if (len > 260) score += 15;
    else score -= 60; // < 24 字符过短降权

    if (SUBSTANTIVE_ENTITY_RE.test(q)) score += 45;
    // 含多个词（非单词/双词碎片）
    if (q.split(/\s+/).length >= 5) score += 15;

    if (score > bestScore || (score === bestScore && q.length > best.length)) {
      bestScore = score;
      best = q;
    }
  }
  return best;
}

/**
 * Q3 预期落差收紧规则：
 * 仅当购后负面占比显著高于购前关注（差值 >= 5 个百分点），
 * 或购后负面 >= 2 条且购前关注为 0 时才标「预期落差」。
 */
export function isExpectationGap(input: {
  preCount: number;
  preDenom: number;
  postCount: number;
  postDenom: number;
}): boolean {
  if (input.postCount <= 0) return false;
  if (input.preCount === 0) return input.postCount >= 2;
  const prePct = pct(input.preCount, input.preDenom);
  const postPct = pct(input.postCount, input.postDenom);
  return postPct - prePct >= 5;
}

const PRIORITY_RANK: Record<Q5GapRow["priority"], number> = { P0: 0, P1: 1, P2: 2 };

/**
 * Q5 差距矩阵排序规则：
 * 1) other_general（其他综合反馈）沉底，不占 P0/P1 核心差距位；
 * 2) 其余严格按优先级 P0 -> P1 -> P2 排序；
 * 3) 同优先级按竞品合计条数降序，再按 topicKey 升序。
 */
export function sortQ5GapItems(items: readonly Q5GapRow[]): Q5GapRow[] {
  return [...items].sort((a, b) => {
    const aOther = a.topicKey === "other_general" ? 1 : 0;
    const bOther = b.topicKey === "other_general" ? 1 : 0;
    if (aOther !== bOther) return aOther - bOther;
    const pDiff = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
    if (pDiff !== 0) return pDiff;
    if (b.totalCompetitorMentions !== a.totalCompetitorMentions) {
      return b.totalCompetitorMentions - a.totalCompetitorMentions;
    }
    return a.topicKey < b.topicKey ? -1 : a.topicKey > b.topicKey ? 1 : 0;
  });
}

/**
 * 聚合 Q1 / Q2 / Q3 / Q4 / Q6 五大核心业务问题（直接基于 voc_feedback_raw + voc_feedback_analysis + voc_feedback_tags）。
 * 每个指标均输出分子/分母并在 n < 10 时设置 lowSample = true。
 */
export async function queryVocQuestions(db: Db, q: VocQuestionsQuery): Promise<VocQuestionsResponse> {
  const minRecurrence = Math.max(1, Math.min(q.minRecurrenceSamples ?? 5, 100));
  const ownBrands: VocBrand[] =
    q.brand === "ulefone" || q.brand === "rugone" ? [q.brand] : ["ulefone", "rugone"];

  const [[counts], q1Rows, q2Rows, q3PreRows, q3PostRows, q4Rows, q5CompRows, q5OwnRows, q6Rows, detailRows] = await Promise.all([
    db<{
      own_cnt: number;
      all_cnt: number;
      pre_cnt: number;
      post_cnt: number;
    }[]>`
      SELECT
        COUNT(DISTINCT r.id) FILTER (WHERE r.brand = ANY(${ownBrands}::text[]))::int AS own_cnt,
        COUNT(DISTINCT r.id)::int AS all_cnt,
        COUNT(DISTINCT r.id) FILTER (WHERE a.journey_stage = 'pre_purchase')::int AS pre_cnt,
        COUNT(DISTINCT r.id) FILTER (WHERE a.journey_stage = 'post_purchase')::int AS post_cnt
      FROM voc_feedback_raw r
      JOIN voc_feedback_analysis a ON a.feedback_id = r.id
      WHERE r.attribution_level IN ('model_exact', 'brand_only')
        AND COALESCE(r.raw_meta_json->>'contentOrigin', 'ugc') = 'ugc'
        AND (${q.from ?? null}::date IS NULL OR (r.published_at AT TIME ZONE 'UTC')::date >= ${q.from ?? null}::date)
        AND (${q.to ?? null}::date IS NULL OR (r.published_at AT TIME ZONE 'UTC')::date <= ${q.to ?? null}::date)
        AND (${q.modelId ?? null}::text IS NULL OR r.model_id = ${q.modelId ?? null}::text)
        AND (${q.country ?? null}::text IS NULL OR r.country_code = ${q.country ?? null}::text)
        AND (${q.channel ?? null}::text IS NULL OR r.channel_category = ${q.channel ?? null}::text)
    `,
    // Q1: Ulefone / RugOne 优缺点榜
    db<{
      issue_key: string;
      dimension: string;
      label_zh: string;
      polarity: "positive" | "negative";
      cnt: number;
      sample_quotes: string[] | null;
      sample_summaries_zh: string[] | null;
    }[]>`
      SELECT
        t.issue_key,
        COALESCE(MIN(t.dimension), 'other') AS dimension,
        MIN(t.label_zh) AS label_zh,
        t.polarity,
        COUNT(DISTINCT t.feedback_id)::int AS cnt,
        array_agg(DISTINCT t.evidence_quote) AS sample_quotes,
        array_agg(DISTINCT a.summary_zh) FILTER (WHERE a.summary_zh IS NOT NULL AND length(trim(a.summary_zh)) > 0) AS sample_summaries_zh
      FROM voc_feedback_tags t
      JOIN voc_feedback_raw r ON r.id = t.feedback_id
      LEFT JOIN voc_feedback_analysis a ON a.feedback_id = t.feedback_id
      WHERE t.tag_type = 'aspect'
        AND t.polarity IN ('positive', 'negative')
        AND r.attribution_level IN ('model_exact', 'brand_only')
        AND COALESCE(r.raw_meta_json->>'contentOrigin', 'ugc') = 'ugc'
        AND r.brand = ANY(${ownBrands}::text[])
        AND (${q.from ?? null}::date IS NULL OR t.published_date >= ${q.from ?? null}::date)
        AND (${q.to ?? null}::date IS NULL OR t.published_date <= ${q.to ?? null}::date)
        AND (${q.modelId ?? null}::text IS NULL OR r.model_id = ${q.modelId ?? null}::text)
        AND (${q.country ?? null}::text IS NULL OR r.country_code = ${q.country ?? null}::text)
        AND (${q.channel ?? null}::text IS NULL OR r.channel_category = ${q.channel ?? null}::text)
      GROUP BY t.issue_key, t.polarity
      ORDER BY cnt DESC, t.issue_key ASC
      LIMIT 30
    `,
    // Q2: 下代功能增删改需求榜
    db<{
      action: "add" | "remove" | "improve";
      feature_key: string;
      feature_zh: string;
      cnt: number;
      post_cnt: number;
      pre_cnt: number;
      model_cnt: number;
      sample_quotes: string[] | null;
    }[]>`
      SELECT
        t.action_or_pillar AS action,
        t.issue_key AS feature_key,
        MIN(t.label_zh) AS feature_zh,
        COUNT(DISTINCT t.feedback_id)::int AS cnt,
        COUNT(DISTINCT t.feedback_id) FILTER (WHERE a.journey_stage = 'post_purchase')::int AS post_cnt,
        COUNT(DISTINCT t.feedback_id) FILTER (WHERE a.journey_stage = 'pre_purchase')::int AS pre_cnt,
        COUNT(DISTINCT r.model_id) FILTER (WHERE r.model_id IS NOT NULL)::int AS model_cnt,
        array_agg(DISTINCT t.evidence_quote) AS sample_quotes
      FROM voc_feedback_tags t
      JOIN voc_feedback_raw r ON r.id = t.feedback_id
      JOIN voc_feedback_analysis a ON a.feedback_id = r.id
      WHERE t.tag_type = 'next_gen'
        AND t.action_or_pillar IN ('add', 'remove', 'improve')
        AND r.attribution_level IN ('model_exact', 'brand_only')
        AND COALESCE(r.raw_meta_json->>'contentOrigin', 'ugc') = 'ugc'
        AND (${q.brand ?? null}::text IS NULL OR r.brand = ${q.brand ?? null}::text)
        AND (${q.from ?? null}::date IS NULL OR t.published_date >= ${q.from ?? null}::date)
        AND (${q.to ?? null}::date IS NULL OR t.published_date <= ${q.to ?? null}::date)
        AND (${q.modelId ?? null}::text IS NULL OR r.model_id = ${q.modelId ?? null}::text)
        AND (${q.country ?? null}::text IS NULL OR r.country_code = ${q.country ?? null}::text)
        AND (${q.channel ?? null}::text IS NULL OR r.channel_category = ${q.channel ?? null}::text)
      GROUP BY t.action_or_pillar, t.issue_key
      ORDER BY cnt DESC, t.issue_key ASC
      LIMIT 45
    `,
    // Q3a: 购前关注 Top 10
    db<{ issue_key: string; dimension: string; label_zh: string; cnt: number }[]>`
      SELECT
        t.issue_key,
        COALESCE(MIN(t.dimension), 'other') AS dimension,
        MIN(t.label_zh) AS label_zh,
        COUNT(DISTINCT t.feedback_id)::int AS cnt
      FROM voc_feedback_tags t
      JOIN voc_feedback_raw r ON r.id = t.feedback_id
      JOIN voc_feedback_analysis a ON a.feedback_id = r.id
      WHERE t.tag_type = 'aspect'
        AND a.journey_stage = 'pre_purchase'
        AND r.attribution_level IN ('model_exact', 'brand_only')
        AND COALESCE(r.raw_meta_json->>'contentOrigin', 'ugc') = 'ugc'
        AND (${q.brand ?? null}::text IS NULL OR r.brand = ${q.brand ?? null}::text)
        AND (${q.from ?? null}::date IS NULL OR t.published_date >= ${q.from ?? null}::date)
        AND (${q.to ?? null}::date IS NULL OR t.published_date <= ${q.to ?? null}::date)
        AND (${q.modelId ?? null}::text IS NULL OR r.model_id = ${q.modelId ?? null}::text)
        AND (${q.country ?? null}::text IS NULL OR r.country_code = ${q.country ?? null}::text)
        AND (${q.channel ?? null}::text IS NULL OR r.channel_category = ${q.channel ?? null}::text)
      GROUP BY t.issue_key
      ORDER BY cnt DESC, t.issue_key ASC
      LIMIT 10
    `,
    // Q3b: 购后不满 Top 10
    db<{ issue_key: string; dimension: string; label_zh: string; cnt: number }[]>`
      SELECT
        t.issue_key,
        COALESCE(MIN(t.dimension), 'other') AS dimension,
        MIN(t.label_zh) AS label_zh,
        COUNT(DISTINCT t.feedback_id)::int AS cnt
      FROM voc_feedback_tags t
      JOIN voc_feedback_raw r ON r.id = t.feedback_id
      JOIN voc_feedback_analysis a ON a.feedback_id = r.id
      WHERE t.tag_type = 'aspect'
        AND t.polarity = 'negative'
        AND a.journey_stage = 'post_purchase'
        AND r.attribution_level IN ('model_exact', 'brand_only')
        AND COALESCE(r.raw_meta_json->>'contentOrigin', 'ugc') = 'ugc'
        AND (${q.brand ?? null}::text IS NULL OR r.brand = ${q.brand ?? null}::text)
        AND (${q.from ?? null}::date IS NULL OR t.published_date >= ${q.from ?? null}::date)
        AND (${q.to ?? null}::date IS NULL OR t.published_date <= ${q.to ?? null}::date)
        AND (${q.modelId ?? null}::text IS NULL OR r.model_id = ${q.modelId ?? null}::text)
        AND (${q.country ?? null}::text IS NULL OR r.country_code = ${q.country ?? null}::text)
        AND (${q.channel ?? null}::text IS NULL OR r.channel_category = ${q.channel ?? null}::text)
      GROUP BY t.issue_key
      ORDER BY cnt DESC, t.issue_key ASC
      LIMIT 10
    `,
    // Q4: 跨国跨平台复发（>=2 独立国家 && >=2 独立平台 && >= minRecurrence）
    db<{
      issue_key: string;
      dimension: string;
      label_zh: string;
      cnt: number;
      country_cnt: number;
      platform_cnt: number;
      countries: string[];
      platforms: string[];
    }[]>`
      SELECT
        t.issue_key,
        COALESCE(MIN(t.dimension), 'other') AS dimension,
        MIN(t.label_zh) AS label_zh,
        COUNT(DISTINCT t.feedback_id)::int AS cnt,
        COUNT(DISTINCT r.country_code) FILTER (WHERE r.country_code <> 'UNKNOWN')::int AS country_cnt,
        COUNT(DISTINCT r.channel_category)::int AS platform_cnt,
        array_agg(DISTINCT r.country_code) FILTER (WHERE r.country_code <> 'UNKNOWN') AS countries,
        array_agg(DISTINCT r.channel_category) AS platforms
      FROM voc_feedback_tags t
      JOIN voc_feedback_raw r ON r.id = t.feedback_id
      WHERE t.tag_type = 'aspect'
        AND t.polarity = 'negative'
        AND r.attribution_level IN ('model_exact', 'brand_only')
        AND COALESCE(r.raw_meta_json->>'contentOrigin', 'ugc') = 'ugc'
        AND (${q.brand ?? null}::text IS NULL OR r.brand = ${q.brand ?? null}::text)
        AND (${q.from ?? null}::date IS NULL OR t.published_date >= ${q.from ?? null}::date)
        AND (${q.to ?? null}::date IS NULL OR t.published_date <= ${q.to ?? null}::date)
        AND (${q.modelId ?? null}::text IS NULL OR r.model_id = ${q.modelId ?? null}::text)
      GROUP BY t.issue_key
      HAVING COUNT(DISTINCT r.country_code) FILTER (WHERE r.country_code <> 'UNKNOWN') >= 2
         AND COUNT(DISTINCT r.channel_category) >= 2
         AND COUNT(DISTINCT t.feedback_id) >= ${minRecurrence}
    `,
    // Q5a: 竞品（Blackview / Oukitel / Doogee）未满足需求与高频好评卖点
    db<{
      topic_key: string;
      label_zh: string;
      gap_type: "competitor_unmet_need" | "competitor_praised_edge";
      bv_cnt: number;
      ok_cnt: number;
      dg_cnt: number;
      total_cnt: number;
      sample_quotes: string[] | null;
    }[]>`
      SELECT
        t.issue_key AS topic_key,
        MIN(t.label_zh) AS label_zh,
        CASE
          WHEN bool_or(t.tag_type IN ('competitor_gap', 'next_gen')) THEN 'competitor_unmet_need'
          ELSE 'competitor_praised_edge'
        END AS gap_type,
        COUNT(DISTINCT t.feedback_id) FILTER (WHERE r.brand = 'blackview')::int AS bv_cnt,
        COUNT(DISTINCT t.feedback_id) FILTER (WHERE r.brand = 'oukitel')::int AS ok_cnt,
        COUNT(DISTINCT t.feedback_id) FILTER (WHERE r.brand = 'doogee')::int AS dg_cnt,
        COUNT(DISTINCT t.feedback_id)::int AS total_cnt,
        array_agg(DISTINCT t.evidence_quote) AS sample_quotes
      FROM voc_feedback_tags t
      JOIN voc_feedback_raw r ON r.id = t.feedback_id
      WHERE r.attribution_level IN ('model_exact', 'brand_only')
        AND COALESCE(r.raw_meta_json->>'contentOrigin', 'ugc') = 'ugc'
        AND r.brand IN ('blackview', 'oukitel', 'doogee')
        AND (
          t.tag_type IN ('competitor_gap', 'next_gen')
          OR (t.tag_type = 'aspect' AND t.polarity = 'positive')
        )
        AND (${q.from ?? null}::date IS NULL OR t.published_date >= ${q.from ?? null}::date)
        AND (${q.to ?? null}::date IS NULL OR t.published_date <= ${q.to ?? null}::date)
        AND (${q.country ?? null}::text IS NULL OR r.country_code = ${q.country ?? null}::text)
        AND (${q.channel ?? null}::text IS NULL OR r.channel_category = ${q.channel ?? null}::text)
      GROUP BY t.issue_key
      ORDER BY total_cnt DESC, t.issue_key ASC
      LIMIT 25
    `,
    // Q5b: 自有品牌（Ulefone / RugOne）在同一特性上的正/负口碑对照
    db<{ issue_key: string; pos_cnt: number; neg_cnt: number }[]>`
      SELECT
        t.issue_key,
        COUNT(DISTINCT t.feedback_id) FILTER (WHERE t.polarity = 'positive')::int AS pos_cnt,
        COUNT(DISTINCT t.feedback_id) FILTER (WHERE t.polarity = 'negative')::int AS neg_cnt
      FROM voc_feedback_tags t
      JOIN voc_feedback_raw r ON r.id = t.feedback_id
      WHERE r.attribution_level IN ('model_exact', 'brand_only')
        AND COALESCE(r.raw_meta_json->>'contentOrigin', 'ugc') = 'ugc'
        AND r.brand IN ('ulefone', 'rugone')
        AND t.tag_type IN ('aspect', 'next_gen')
      GROUP BY t.issue_key
    `,
    // Q6: 品牌/售后/系统更新/价格/质量五维评分卡（包含 brand_only 品牌级评论）
    db<{
      pillar: Q6PillarCard["pillar"];
      pos_cnt: number;
      neu_cnt: number;
      neg_cnt: number;
      total_cnt: number;
    }[]>`
      SELECT
        t.action_or_pillar AS pillar,
        COUNT(DISTINCT t.feedback_id) FILTER (WHERE t.polarity = 'positive')::int AS pos_cnt,
        COUNT(DISTINCT t.feedback_id) FILTER (WHERE t.polarity = 'neutral')::int AS neu_cnt,
        COUNT(DISTINCT t.feedback_id) FILTER (WHERE t.polarity = 'negative')::int AS neg_cnt,
        COUNT(DISTINCT t.feedback_id)::int AS total_cnt
      FROM voc_feedback_tags t
      JOIN voc_feedback_raw r ON r.id = t.feedback_id
      WHERE t.tag_type = 'brand_pillar'
        AND t.action_or_pillar IN ('brand_image', 'after_sales', 'os_update', 'price_value', 'product_quality')
        AND r.attribution_level IN ('model_exact', 'brand_only')
        AND COALESCE(r.raw_meta_json->>'contentOrigin', 'ugc') = 'ugc'
        AND r.brand = ANY(${ownBrands}::text[])
        AND (${q.from ?? null}::date IS NULL OR t.published_date >= ${q.from ?? null}::date)
        AND (${q.to ?? null}::date IS NULL OR t.published_date <= ${q.to ?? null}::date)
        AND (${q.country ?? null}::text IS NULL OR r.country_code = ${q.country ?? null}::text)
        AND (${q.channel ?? null}::text IS NULL OR r.channel_category = ${q.channel ?? null}::text)
      GROUP BY t.action_or_pillar
    `,
    // 明细证据查询：一次性为 Q1–Q5 主题卡片计算真实具体机型胶囊与明确调整方向（绝不编造）
    db<{
      feedback_id: string;
      tag_type: string;
      action_or_pillar: string | null;
      issue_key: string;
      polarity: "positive" | "negative" | "neutral" | null;
      evidence_quote: string | null;
      brand: VocBrand;
      model_id: string | null;
      model_name: string | null;
      journey_stage: string | null;
      summary_zh: string | null;
      country_code: string;
      channel_category: string;
    }[]>`
      SELECT
        t.feedback_id,
        t.tag_type,
        t.action_or_pillar,
        t.issue_key,
        t.polarity,
        t.evidence_quote,
        r.brand,
        r.model_id,
        c.model_name,
        a.journey_stage,
        a.summary_zh,
        r.country_code,
        r.channel_category
      FROM voc_feedback_tags t
      JOIN voc_feedback_raw r ON r.id = t.feedback_id
      LEFT JOIN voc_model_catalog c ON c.id = r.model_id
      LEFT JOIN voc_feedback_analysis a ON a.feedback_id = r.id
      WHERE t.tag_type IN ('aspect', 'next_gen', 'competitor_gap')
        AND r.attribution_level IN ('model_exact', 'brand_only')
        AND r.brand IS NOT NULL
        AND COALESCE(r.raw_meta_json->>'contentOrigin', 'ugc') = 'ugc'
        AND (${q.from ?? null}::date IS NULL OR t.published_date >= ${q.from ?? null}::date)
        AND (${q.to ?? null}::date IS NULL OR t.published_date <= ${q.to ?? null}::date)
        AND (${q.modelId ?? null}::text IS NULL OR r.model_id = ${q.modelId ?? null}::text)
        AND (${q.country ?? null}::text IS NULL OR r.country_code = ${q.country ?? null}::text)
        AND (${q.channel ?? null}::text IS NULL OR r.channel_category = ${q.channel ?? null}::text)
    `,
  ]);

  const ownBrandSet = new Set<VocBrand>(ownBrands);
  const compBrandSet = new Set<VocBrand>(["blackview", "oukitel", "doogee"]);

  const buildBreakdown = (
    filtered: readonly (typeof detailRows)[number][],
    topicKey: string,
  ): {
    models: ModelBreakdownChip[];
    directions: ActionDirectionItem[];
    sampleSummaryZh: string | null;
  } => {
    const modelInput: ModelEvidenceRow[] = filtered.map((d) => ({
      feedbackId: d.feedback_id,
      brand: d.brand,
      brandLabel: VOC_BRAND_LABELS[d.brand] ?? d.brand,
      modelId: d.model_id,
      modelName: d.model_name,
    }));
    const dirInput: DirectionEvidenceInput[] = filtered.map((d) => ({
      topicKey,
      polarity: d.polarity,
      action:
        d.action_or_pillar === "add" ||
        d.action_or_pillar === "remove" ||
        d.action_or_pillar === "improve" ||
        d.action_or_pillar === "gap"
          ? d.action_or_pillar
          : null,
      quote: d.evidence_quote,
      summaryZh: d.summary_zh,
    }));
    const firstSummary =
      filtered.find((d) => d.summary_zh && d.summary_zh.trim().length > 0)?.summary_zh?.trim() ?? null;
    return {
      models: aggregateModelBreakdown(modelInput),
      directions: aggregateActionDirections(dirInput),
      sampleSummaryZh: firstSummary,
    };
  };

  const ownDenom = counts?.own_cnt ?? 0;
  const allDenom = counts?.all_cnt ?? 0;
  const preDenom = counts?.pre_cnt ?? 0;
  const postDenom = counts?.post_cnt ?? 0;

  const pros: Q1AspectItem[] = q1Rows
    .filter((r) => r.polarity === "positive")
    .slice(0, 10)
    .map((r) => {
      const matched = detailRows.filter(
        (d) => d.tag_type === "aspect" && d.polarity === "positive" && d.issue_key === r.issue_key && ownBrandSet.has(d.brand),
      );
      const bd = buildBreakdown(matched, r.issue_key);
      return {
        issueKey: r.issue_key,
        dimension: r.dimension,
        labelZh: r.label_zh,
        polarity: "positive",
        count: r.cnt,
        denominator: ownDenom,
        pct: pct(r.cnt, ownDenom),
        lowSample: ownDenom < 10 || r.cnt < 10,
        sampleQuote: selectRepresentativeQuote(r.sample_quotes ?? []),
        sampleSummaryZh: (r.sample_summaries_zh ?? []).find((s) => s && s.trim().length > 0)?.trim() ?? bd.sampleSummaryZh,
        models: bd.models,
        directions: bd.directions,
      };
    });

  const cons: Q1AspectItem[] = q1Rows
    .filter((r) => r.polarity === "negative")
    .slice(0, 10)
    .map((r) => {
      const matched = detailRows.filter(
        (d) => d.tag_type === "aspect" && d.polarity === "negative" && d.issue_key === r.issue_key && ownBrandSet.has(d.brand),
      );
      const bd = buildBreakdown(matched, r.issue_key);
      return {
        issueKey: r.issue_key,
        dimension: r.dimension,
        labelZh: r.label_zh,
        polarity: "negative",
        count: r.cnt,
        denominator: ownDenom,
        pct: pct(r.cnt, ownDenom),
        lowSample: ownDenom < 10 || r.cnt < 10,
        sampleQuote: selectRepresentativeQuote(r.sample_quotes ?? []),
        sampleSummaryZh: (r.sample_summaries_zh ?? []).find((s) => s && s.trim().length > 0)?.trim() ?? bd.sampleSummaryZh,
        models: bd.models,
        directions: bd.directions,
      };
    });

  const mapQ2 = (action: "add" | "remove" | "improve"): Q2NextGenItem[] =>
    q2Rows
      .filter((r) => r.action === action)
      .slice(0, 10)
      .map((r) => {
        const matched = detailRows.filter(
          (d) =>
            d.tag_type === "next_gen" &&
            d.action_or_pillar === action &&
            d.issue_key === r.feature_key &&
            (!q.brand || d.brand === q.brand),
        );
        const bd = buildBreakdown(matched, r.feature_key);
        return {
          action,
          featureKey: r.feature_key,
          featureZh: r.feature_zh,
          count: r.cnt,
          denominator: allDenom,
          pct: pct(r.cnt, allDenom),
          postPurchaseCount: r.post_cnt,
          prePurchaseCount: r.pre_cnt,
          modelCount: r.model_cnt,
          lowSample: allDenom < 10 || r.cnt < 10,
          sampleQuote: selectRepresentativeQuote(r.sample_quotes ?? []),
          sampleSummaryZh: bd.sampleSummaryZh,
          models: bd.models,
          directions: bd.directions,
        };
      });

  const preCountByKey = new Map(q3PreRows.map((r) => [r.issue_key, r.cnt]));
  const postCountByKey = new Map(q3PostRows.map((r) => [r.issue_key, r.cnt]));

  const prePurchaseFocus: Q3JourneyItem[] = q3PreRows.map((r) => {
    const matched = detailRows.filter(
      (d) =>
        d.tag_type === "aspect" &&
        d.journey_stage === "pre_purchase" &&
        d.issue_key === r.issue_key &&
        (!q.brand || d.brand === q.brand),
    );
    const bd = buildBreakdown(matched, r.issue_key);
    return {
      issueKey: r.issue_key,
      dimension: r.dimension,
      labelZh: r.label_zh,
      count: r.cnt,
      denominator: preDenom,
      pct: pct(r.cnt, preDenom),
      lowSample: preDenom < 10 || r.cnt < 10,
      expectationGap: isExpectationGap({
        preCount: r.cnt,
        preDenom,
        postCount: postCountByKey.get(r.issue_key) ?? 0,
        postDenom,
      }),
      sampleSummaryZh: bd.sampleSummaryZh,
      models: bd.models,
      directions: bd.directions,
    };
  });

  const postPurchasePain: Q3JourneyItem[] = q3PostRows.map((r) => {
    const matched = detailRows.filter(
      (d) =>
        d.tag_type === "aspect" &&
        d.polarity === "negative" &&
        d.journey_stage === "post_purchase" &&
        d.issue_key === r.issue_key &&
        (!q.brand || d.brand === q.brand),
    );
    const bd = buildBreakdown(matched, r.issue_key);
    return {
      issueKey: r.issue_key,
      dimension: r.dimension,
      labelZh: r.label_zh,
      count: r.cnt,
      denominator: postDenom,
      pct: pct(r.cnt, postDenom),
      lowSample: postDenom < 10 || r.cnt < 10,
      expectationGap: isExpectationGap({
        preCount: preCountByKey.get(r.issue_key) ?? 0,
        preDenom,
        postCount: r.cnt,
        postDenom,
      }),
      sampleSummaryZh: bd.sampleSummaryZh,
      models: bd.models,
      directions: bd.directions,
    };
  });

  const q4Items: Q4RecurrenceItem[] = q4Rows
    .map((r) => {
      const matched = detailRows.filter(
        (d) =>
          d.tag_type === "aspect" &&
          d.polarity === "negative" &&
          d.issue_key === r.issue_key &&
          (!q.brand || d.brand === q.brand),
      );
      const bd = buildBreakdown(matched, r.issue_key);
      return {
        issueKey: r.issue_key,
        dimension: r.dimension,
        labelZh: r.label_zh,
        count: r.cnt,
        denominator: allDenom,
        pct: pct(r.cnt, allDenom),
        countryCount: r.country_cnt,
        platformCount: r.platform_cnt,
        countries: (r.countries ?? []).sort(),
        platforms: (r.platforms ?? []).sort(),
        recurrenceIndex: Number((r.country_cnt * r.platform_cnt * Math.log2(1 + r.cnt)).toFixed(2)),
        lowSample: r.cnt < 10,
        sampleSummaryZh: bd.sampleSummaryZh,
        models: bd.models,
        directions: bd.directions,
      };
    })
    .sort((a, b) => b.recurrenceIndex - a.recurrenceIndex);

  const compDenom = Math.max(0, allDenom - ownDenom);
  const ownSignalMap = new Map(q5OwnRows.map((r) => [r.issue_key, r]));
  const q5Items: Q5GapRow[] = sortQ5GapItems(
    q5CompRows
      .map((r) => {
        const own = ownSignalMap.get(r.topic_key);
        const ownPos = own?.pos_cnt ?? 0;
        const ownNeg = own?.neg_cnt ?? 0;
        const brandSpread = (r.bv_cnt > 0 ? 1 : 0) + (r.ok_cnt > 0 ? 1 : 0) + (r.dg_cnt > 0 ? 1 : 0);
        const isGeneral = r.topic_key === "other_general";
        const priority: "P0" | "P1" | "P2" = isGeneral
          ? "P2"
          : (r.total_cnt >= 5 && ownPos === 0) || (brandSpread >= 2 && ownNeg > ownPos)
            ? "P0"
            : r.total_cnt >= 3 || brandSpread >= 2
              ? "P1"
              : "P2";
        const matched = detailRows.filter(
          (d) =>
            compBrandSet.has(d.brand) &&
            d.issue_key === r.topic_key &&
            (d.tag_type === "competitor_gap" ||
              d.tag_type === "next_gen" ||
              (d.tag_type === "aspect" && d.polarity === "positive")),
        );
        const bd = buildBreakdown(matched, r.topic_key);
        return {
          topicKey: r.topic_key,
          labelZh: r.label_zh,
          gapType: r.gap_type,
          priority,
          totalCompetitorMentions: r.total_cnt,
          denominator: compDenom,
          pct: pct(r.total_cnt, compDenom),
          lowSample: r.total_cnt < 10 || compDenom < 10,
          byCompetitor: {
            blackview: r.bv_cnt,
            oukitel: r.ok_cnt,
            doogee: r.dg_cnt,
          },
          ownPositiveCount: ownPos,
          ownNegativeCount: ownNeg,
          sampleQuote: selectRepresentativeQuote(r.sample_quotes ?? []),
          sampleSummaryZh: bd.sampleSummaryZh,
          models: bd.models,
          directions: bd.directions,
        };
      })
      .filter((item) => item.ownPositiveCount <= item.totalCompetitorMentions),
  );

  const pillarMap = new Map(q6Rows.map((r) => [r.pillar, r]));
  const pillars: Q6PillarCard[] = ALL_PILLARS.map((pillar) => {
    const row = pillarMap.get(pillar);
    const total = row?.total_cnt ?? 0;
    const positive = row?.pos_cnt ?? 0;
    const neutral = row?.neu_cnt ?? 0;
    const negative = row?.neg_cnt ?? 0;
    const posPct = pct(positive, total);
    const negPct = pct(negative, total);
    return {
      pillar,
      labelZh: PILLAR_LABELS[pillar],
      positive,
      neutral,
      negative,
      total,
      posPct,
      negPct,
      netSentiment: Number((posPct - negPct).toFixed(1)),
      lowSample: total < 10,
    };
  });

  return {
    meta: {
      analyzedOwnCount: ownDenom,
      analyzedAllCount: allDenom,
      prePurchaseCount: preDenom,
      postPurchaseCount: postDenom,
      minRecurrenceSamples: minRecurrence,
      lowSample: allDenom < 10,
    },
    q1ProsCons: {
      brandScope: ownBrands.map((b) => VOC_BRAND_LABELS[b]).join(" / "),
      denominator: ownDenom,
      pros,
      cons,
    },
    q2NextGen: {
      denominator: allDenom,
      add: mapQ2("add"),
      remove: mapQ2("remove"),
      improve: mapQ2("improve"),
    },
    q3Journey: {
      preDenominator: preDenom,
      postDenominator: postDenom,
      prePurchaseFocus,
      postPurchasePain,
    },
    q4Recurrence: {
      denominator: allDenom,
      minSamples: minRecurrence,
      items: q4Items,
    },
    q5CompetitorGap: {
      competitorDenominator: compDenom,
      items: q5Items,
    },
    q6BrandPillars: {
      denominator: ownDenom,
      pillars,
    },
  };
}
