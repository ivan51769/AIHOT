import type { Db } from "@aihot/backend/db";
import { VOC_BRAND_LABELS, type VocBrand } from "../catalog.ts";
import { canonicalizeTopic } from "../extract/topics.ts";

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

/**
 * 聚合 Q1 / Q2 / Q3 / Q4 / Q6 五大核心业务问题（直接基于 voc_feedback_raw + voc_feedback_analysis + voc_feedback_tags）。
 * 每个指标均输出分子/分母并在 n < 10 时设置 lowSample = true。
 */
export async function queryVocQuestions(db: Db, q: VocQuestionsQuery): Promise<VocQuestionsResponse> {
  const minRecurrence = Math.max(1, Math.min(q.minRecurrenceSamples ?? 5, 100));
  const ownBrands: VocBrand[] =
    q.brand === "ulefone" || q.brand === "rugone" ? [q.brand] : ["ulefone", "rugone"];

  const [[counts], q1Rows, q2Rows, q3PreRows, q3PostRows, q4Rows, q5CompRows, q5OwnRows, q6Rows] = await Promise.all([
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
      sample_quote: string;
    }[]>`
      SELECT
        t.issue_key,
        COALESCE(MIN(t.dimension), 'other') AS dimension,
        MIN(t.label_zh) AS label_zh,
        t.polarity,
        COUNT(DISTINCT t.feedback_id)::int AS cnt,
        MIN(t.evidence_quote) AS sample_quote
      FROM voc_feedback_tags t
      JOIN voc_feedback_raw r ON r.id = t.feedback_id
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
      sample_quote: string;
    }[]>`
      SELECT
        t.action_or_pillar AS action,
        t.issue_key AS feature_key,
        MIN(t.label_zh) AS feature_zh,
        COUNT(DISTINCT t.feedback_id)::int AS cnt,
        COUNT(DISTINCT t.feedback_id) FILTER (WHERE a.journey_stage = 'post_purchase')::int AS post_cnt,
        COUNT(DISTINCT t.feedback_id) FILTER (WHERE a.journey_stage = 'pre_purchase')::int AS pre_cnt,
        COUNT(DISTINCT r.model_id) FILTER (WHERE r.model_id IS NOT NULL)::int AS model_cnt,
        MIN(t.evidence_quote) AS sample_quote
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
      sample_quote: string;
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
        MIN(t.evidence_quote) AS sample_quote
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
  ]);

  const ownDenom = counts?.own_cnt ?? 0;
  const allDenom = counts?.all_cnt ?? 0;
  const preDenom = counts?.pre_cnt ?? 0;
  const postDenom = counts?.post_cnt ?? 0;

  const pros: Q1AspectItem[] = q1Rows
    .filter((r) => r.polarity === "positive")
    .slice(0, 10)
    .map((r) => ({
      issueKey: r.issue_key,
      dimension: r.dimension,
      labelZh: r.label_zh,
      polarity: "positive",
      count: r.cnt,
      denominator: ownDenom,
      pct: pct(r.cnt, ownDenom),
      lowSample: ownDenom < 10 || r.cnt < 10,
      sampleQuote: r.sample_quote,
    }));

  const cons: Q1AspectItem[] = q1Rows
    .filter((r) => r.polarity === "negative")
    .slice(0, 10)
    .map((r) => ({
      issueKey: r.issue_key,
      dimension: r.dimension,
      labelZh: r.label_zh,
      polarity: "negative",
      count: r.cnt,
      denominator: ownDenom,
      pct: pct(r.cnt, ownDenom),
      lowSample: ownDenom < 10 || r.cnt < 10,
      sampleQuote: r.sample_quote,
    }));

  const mapQ2 = (action: "add" | "remove" | "improve"): Q2NextGenItem[] =>
    q2Rows
      .filter((r) => r.action === action)
      .slice(0, 10)
      .map((r) => ({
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
        sampleQuote: r.sample_quote,
      }));

  const preKeys = new Set(q3PreRows.map((r) => r.issue_key));
  const postKeys = new Set(q3PostRows.map((r) => r.issue_key));

  const prePurchaseFocus: Q3JourneyItem[] = q3PreRows.map((r) => ({
    issueKey: r.issue_key,
    dimension: r.dimension,
    labelZh: r.label_zh,
    count: r.cnt,
    denominator: preDenom,
    pct: pct(r.cnt, preDenom),
    lowSample: preDenom < 10 || r.cnt < 10,
    expectationGap: postKeys.has(r.issue_key),
  }));

  const postPurchasePain: Q3JourneyItem[] = q3PostRows.map((r) => ({
    issueKey: r.issue_key,
    dimension: r.dimension,
    labelZh: r.label_zh,
    count: r.cnt,
    denominator: postDenom,
    pct: pct(r.cnt, postDenom),
    lowSample: postDenom < 10 || r.cnt < 10,
    expectationGap: preKeys.has(r.issue_key),
  }));

  const q4Items: Q4RecurrenceItem[] = q4Rows
    .map((r) => ({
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
    }))
    .sort((a, b) => b.recurrenceIndex - a.recurrenceIndex);

  const compDenom = Math.max(0, allDenom - ownDenom);
  const ownSignalMap = new Map(q5OwnRows.map((r) => [r.issue_key, r]));
  const q5Items: Q5GapRow[] = q5CompRows
    .map((r) => {
      const own = ownSignalMap.get(r.topic_key);
      const ownPos = own?.pos_cnt ?? 0;
      const ownNeg = own?.neg_cnt ?? 0;
      const brandSpread = (r.bv_cnt > 0 ? 1 : 0) + (r.ok_cnt > 0 ? 1 : 0) + (r.dg_cnt > 0 ? 1 : 0);
      const priority: "P0" | "P1" | "P2" =
        (r.total_cnt >= 5 && ownPos === 0) || (brandSpread >= 2 && ownNeg > ownPos)
          ? "P0"
          : r.total_cnt >= 3 || brandSpread >= 2
            ? "P1"
            : "P2";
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
        sampleQuote: r.sample_quote,
      };
    })
    .filter((item) => item.ownPositiveCount <= item.totalCompetitorMentions);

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
