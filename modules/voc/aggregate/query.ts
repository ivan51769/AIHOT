import type { Db } from "@aihot/backend/db";
import { VOC_BRANDS, VOC_BRAND_LABELS, type VocBrand } from "../catalog.ts";

export type VocGranularity = "day" | "week" | "month" | "year";

export interface VocOverviewQuery {
  from?: string;
  to?: string;
  granularity?: VocGranularity;
  brands?: VocBrand[];
  modelId?: string;
  country?: string;
  channel?: string;
}

export interface VocOverviewResponse {
  meta: {
    totalMentions: number;
    uniqueVoices: number;
    analyzedCount: number;
    pendingCount: number;
    officialNewsCount: number;
    youtubeConnected: boolean;
    redditConnected: boolean;
    lowSample: boolean;
    hasDemoData: boolean;
    demoMentionsCount: number;
    reachTotal: number | null;
    reachMeasuredCount: number;
    reachActualTotal: number;
    granularity: VocGranularity;
    from: string | null;
    to: string | null;
  };
  filters: {
    brands: Array<{ key: VocBrand; label: string }>;
    models: Array<{ id: string; brand: VocBrand; modelName: string }>;
    countries: string[];
    channels: string[];
  };
  mentionsAndReach: Array<{
    bucketDate: string;
    mentions: number;
    reach: number | null;
    reachMeasuredCount: number;
    reachActual: number;
  }>;
  mentionsByCategories: Array<{
    channel: string;
    mediaGroup: "social" | "non_social";
    mentions: number;
    sharePct: number;
    reach: number | null;
    reachMeasuredCount: number;
  }>;
  sentimentTrend: Array<{
    bucketDate: string;
    positive: number;
    negative: number;
    neutral: number;
    mixed: number;
    total: number;
  }>;
  sentimentByCategories: Array<{
    channel: string;
    mediaGroup: "social" | "non_social";
    positive: number;
    neutral: number;
    negative: number;
    mixed: number;
    total: number;
  }>;
  shareOfVoice: {
    total: Array<{ brand: VocBrand; label: string; mentions: number; reach: number | null; reachMeasuredCount: number }>;
    social: Array<{ brand: VocBrand; label: string; mentions: number; reach: number | null; reachMeasuredCount: number }>;
    non_social: Array<{ brand: VocBrand; label: string; mentions: number; reach: number | null; reachMeasuredCount: number }>;
  };
  sentimentBreakdown: Array<{
    brand: VocBrand;
    label: string;
    positive: number;
    neutral: number;
    negative: number;
    mixed: number;
    total: number;
  }>;
  categoriesShare: Array<{
    brand: VocBrand;
    label: string;
    total: number;
    channels: Array<{ channel: string; mentions: number; sharePct: number }>;
  }>;
}

export interface VocEvidenceQuery {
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
  from?: string;
  to?: string;
  limit?: number;
  offset?: number;
}

export interface VocEvidenceItem {
  id: string;
  brand: VocBrand | null;
  brandLabel: string;
  modelId: string | null;
  modelName: string | null;
  platform: string;
  channelCategory: string;
  mediaGroup: "social" | "non_social";
  countryCode: string;
  originalLang: string;
  publishedAt: string;
  rating: number | null;
  titleOriginal: string | null;
  bodyOriginal: string;
  titleZh: string | null;
  summaryZh: string | null;
  sentiment: "positive" | "neutral" | "negative" | "mixed" | null;
  sentimentScore: number | null;
  journeyStage: string | null;
  reachValue: number | null;
  reachBasis: string;
  sourceUrl: string;
  attributionLevel: string;
  attributionBasis: string | null;
  attributionExcerpt: string | null;
  contentOrigin?: string;
  evidenceQuotes: string[];
}

export interface VocEvidenceResponse {
  total: number;
  lowSample: boolean;
  items: VocEvidenceItem[];
}

function isoDate(d: Date | string): string {
  if (typeof d === "string") return d.slice(0, 10);
  return d.toISOString().slice(0, 10);
}

export function bucketOf(dateStr: string, granularity: VocGranularity): string {
  if (granularity === "year") return dateStr.slice(0, 4);
  if (granularity === "month") return dateStr.slice(0, 7);
  if (granularity === "week") {
    const d = new Date(`${dateStr}T00:00:00Z`);
    const day = d.getUTCDay();
    const diff = day === 0 ? -6 : 1 - day; // 周一为一周起点
    d.setUTCDate(d.getUTCDate() + diff);
    return d.toISOString().slice(0, 10);
  }
  return dateStr;
}

export function bucketRangeUtc(bucketDate: string, granularity: VocGranularity): { start: string; end: string } | null {
  if (granularity === "year" && /^\d{4}$/.test(bucketDate)) {
    const y = Number(bucketDate);
    const start = new Date(Date.UTC(y, 0, 1));
    const end = new Date(Date.UTC(y + 1, 0, 1));
    return { start: start.toISOString(), end: end.toISOString() };
  }
  if (granularity === "month" && /^\d{4}-\d{2}$/.test(bucketDate)) {
    const [y, m] = bucketDate.split("-").map(Number);
    const start = new Date(Date.UTC(y!, m! - 1, 1));
    const end = new Date(Date.UTC(y!, m!, 1));
    return { start: start.toISOString(), end: end.toISOString() };
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(bucketDate)) {
    const start = new Date(`${bucketDate}T00:00:00Z`);
    const end = new Date(start);
    end.setUTCDate(end.getUTCDate() + (granularity === "week" ? 7 : 1));
    return { start: start.toISOString(), end: end.toISOString() };
  }
  return null;
}

interface DailyMetricRow {
  metric_date: Date | string;
  brand: VocBrand;
  model_id: string;
  country_code: string;
  channel_category: string;
  media_group: "social" | "non_social";
  mentions_cnt: number;
  unique_voices_cnt: number;
  reach_sum: number;
  reach_measured_cnt: number;
  reach_actual_sum: number;
  pos_cnt: number;
  neu_cnt: number;
  neg_cnt: number;
  mixed_cnt: number;
}

/**
 * 基于 voc_daily_metrics 预聚合宽表组装 7 张核心交互图表数据。
 * 所有聚合在单次宽表扫描内完成，首屏接口稳定在百毫秒内（< 500ms）。
 */
export async function queryVocOverview(db: Db, q: VocOverviewQuery): Promise<VocOverviewResponse> {
  const granularity: VocGranularity =
    q.granularity === "week" || q.granularity === "month" || q.granularity === "year" ? q.granularity : "day";
  const activeBrands = q.brands && q.brands.length > 0 ? q.brands : [...VOC_BRANDS];

  const [rows, pendingRow, demoRow, officialRow, modelRows, facetRows] = await Promise.all([
    db<DailyMetricRow[]>`
      SELECT metric_date, brand, model_id, country_code, channel_category, media_group,
             mentions_cnt, unique_voices_cnt, reach_sum, reach_measured_cnt, reach_actual_sum,
             pos_cnt, neu_cnt, neg_cnt, mixed_cnt
      FROM voc_daily_metrics
      WHERE (${q.from ?? null}::date IS NULL OR metric_date >= ${q.from ?? null}::date)
        AND (${q.to ?? null}::date IS NULL OR metric_date <= ${q.to ?? null}::date)
        AND brand = ANY(${activeBrands}::text[])
        AND (${q.modelId ?? null}::text IS NULL OR model_id = ${q.modelId ?? null}::text)
        AND (${q.country ?? null}::text IS NULL OR country_code = ${q.country ?? null}::text)
        AND (${q.channel ?? null}::text IS NULL OR channel_category = ${q.channel ?? null}::text)
      ORDER BY metric_date ASC
    `,
    db<{ cnt: number }[]>`
      SELECT count(*)::int AS cnt FROM voc_feedback_raw
      WHERE attribution_level = 'pending'
        AND COALESCE(raw_meta_json->>'contentOrigin', 'ugc') <> 'brand_official'
    `,
    db<{ cnt: number }[]>`
      SELECT count(*)::int AS cnt
      FROM voc_feedback_raw r
      LEFT JOIN voc_import_batches b ON b.id = r.batch_id
      WHERE r.attribution_level IN ('model_exact', 'brand_only')
        AND COALESCE(r.raw_meta_json->>'contentOrigin', 'ugc') <> 'brand_official'
        AND (
          r.raw_meta_json->>'isDemo' = 'true'
          OR b.source_id LIKE 'demo-%'
          OR b.source_id LIKE 'sample-%'
        )
    `,
    db<{ cnt: number }[]>`
      SELECT count(*)::int AS cnt FROM voc_feedback_raw
      WHERE raw_meta_json->>'contentOrigin' = 'brand_official'
    `,
    db<{ id: string; brand: VocBrand; model_name: string }[]>`
      SELECT id, brand, model_name FROM voc_model_catalog WHERE is_active = true ORDER BY brand, model_name
    `,
    db<{ country_code: string; channel_category: string }[]>`
      SELECT DISTINCT country_code, channel_category FROM voc_daily_metrics
    `,
  ]);

  let totalMentions = 0;
  let uniqueVoices = 0;
  let analyzedCount = 0;
  let reachSumAll = 0;
  let reachMeasuredAll = 0;
  let reachActualAll = 0;

  const byBucket = new Map<string, {
    mentions: number;
    reachSum: number;
    reachMeasured: number;
    reachActual: number;
    positive: number;
    negative: number;
    neutral: number;
    mixed: number;
  }>();

  const byChannel = new Map<string, {
    mediaGroup: "social" | "non_social";
    mentions: number;
    reachSum: number;
    reachMeasured: number;
    positive: number;
    neutral: number;
    negative: number;
    mixed: number;
  }>();

  const sovInit = () =>
    new Map<VocBrand, { mentions: number; reachSum: number; reachMeasured: number }>(
      VOC_BRANDS.map((b) => [b, { mentions: 0, reachSum: 0, reachMeasured: 0 }]),
    );
  const sovTotal = sovInit();
  const sovSocial = sovInit();
  const sovNonSocial = sovInit();

  const sentByBrand = new Map<VocBrand, { positive: number; neutral: number; negative: number; mixed: number }>(
    VOC_BRANDS.map((b) => [b, { positive: 0, neutral: 0, negative: 0, mixed: 0 }]),
  );

  const chanByBrand = new Map<VocBrand, Map<string, number>>(
    VOC_BRANDS.map((b) => [b, new Map()]),
  );

  for (const r of rows) {
    const m = Number(r.mentions_cnt);
    const uv = Number(r.unique_voices_cnt);
    const rSum = Number(r.reach_sum);
    const rMeas = Number(r.reach_measured_cnt);
    const rAct = Number(r.reach_actual_sum);
    const pos = Number(r.pos_cnt);
    const neu = Number(r.neu_cnt);
    const neg = Number(r.neg_cnt);
    const mix = Number(r.mixed_cnt);

    totalMentions += m;
    uniqueVoices += uv;
    analyzedCount += pos + neu + neg + mix;
    reachSumAll += rSum;
    reachMeasuredAll += rMeas;
    reachActualAll += rAct;

    // 1 & 3: 时间桶聚合
    const bKey = bucketOf(isoDate(r.metric_date), granularity);
    const b = byBucket.get(bKey) ?? {
      mentions: 0, reachSum: 0, reachMeasured: 0, reachActual: 0, positive: 0, negative: 0, neutral: 0, mixed: 0,
    };
    b.mentions += m;
    b.reachSum += rSum;
    b.reachMeasured += rMeas;
    b.reachActual += rAct;
    b.positive += pos;
    b.negative += neg;
    b.neutral += neu;
    b.mixed += mix;
    byBucket.set(bKey, b);

    // 2 & 4: 渠道聚合
    const ch = byChannel.get(r.channel_category) ?? {
      mediaGroup: r.media_group, mentions: 0, reachSum: 0, reachMeasured: 0, positive: 0, neutral: 0, negative: 0, mixed: 0,
    };
    ch.mentions += m;
    ch.reachSum += rSum;
    ch.reachMeasured += rMeas;
    ch.positive += pos;
    ch.neutral += neu;
    ch.negative += neg;
    ch.mixed += mix;
    byChannel.set(r.channel_category, ch);

    // 5: Share of Voice（Total / Social / Non-social）
    const addSov = (map: Map<VocBrand, { mentions: number; reachSum: number; reachMeasured: number }>) => {
      const slot = map.get(r.brand);
      if (!slot) return;
      slot.mentions += m;
      slot.reachSum += rSum;
      slot.reachMeasured += rMeas;
    };
    addSov(sovTotal);
    if (r.media_group === "social") addSov(sovSocial);
    else addSov(sovNonSocial);

    // 6: Sentiment breakdown（按品牌）
    const sb = sentByBrand.get(r.brand);
    if (sb) {
      sb.positive += pos;
      sb.neutral += neu;
      sb.negative += neg;
      sb.mixed += mix;
    }

    // 7: Categories share（按品牌分渠道）
    const cb = chanByBrand.get(r.brand);
    if (cb) {
      cb.set(r.channel_category, (cb.get(r.channel_category) ?? 0) + m);
    }
  }

  const sortedBuckets = [...byBucket.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));

  const mentionsAndReach = sortedBuckets.map(([bucketDate, v]) => ({
    bucketDate,
    mentions: v.mentions,
    reach: v.reachMeasured > 0 ? v.reachSum : null,
    reachMeasuredCount: v.reachMeasured,
    reachActual: v.reachActual,
  }));

  const sentimentTrend = sortedBuckets.map(([bucketDate, v]) => ({
    bucketDate,
    positive: v.positive,
    negative: v.negative,
    neutral: v.neutral,
    mixed: v.mixed,
    total: v.positive + v.negative + v.neutral + v.mixed,
  }));

  const mentionsByCategories = [...byChannel.entries()]
    .map(([channel, v]) => ({
      channel,
      mediaGroup: v.mediaGroup,
      mentions: v.mentions,
      sharePct: totalMentions > 0 ? Number(((v.mentions / totalMentions) * 100).toFixed(1)) : 0,
      reach: v.reachMeasured > 0 ? v.reachSum : null,
      reachMeasuredCount: v.reachMeasured,
    }))
    .sort((a, b) => b.mentions - a.mentions);

  const sentimentByCategories = [...byChannel.entries()]
    .map(([channel, v]) => ({
      channel,
      mediaGroup: v.mediaGroup,
      positive: v.positive,
      neutral: v.neutral,
      negative: v.negative,
      mixed: v.mixed,
      total: v.positive + v.neutral + v.negative + v.mixed,
    }))
    .sort((a, b) => b.total - a.total);

  const mapSov = (map: Map<VocBrand, { mentions: number; reachSum: number; reachMeasured: number }>) =>
    VOC_BRANDS.map((brand) => {
      const slot = map.get(brand)!;
      return {
        brand,
        label: VOC_BRAND_LABELS[brand],
        mentions: slot.mentions,
        reach: slot.reachMeasured > 0 ? slot.reachSum : null,
        reachMeasuredCount: slot.reachMeasured,
      };
    });

  const sentimentBreakdown = VOC_BRANDS.map((brand) => {
    const sb = sentByBrand.get(brand)!;
    return {
      brand,
      label: VOC_BRAND_LABELS[brand],
      ...sb,
      total: sb.positive + sb.neutral + sb.negative + sb.mixed,
    };
  });

  const categoriesShare = VOC_BRANDS.map((brand) => {
    const cb = chanByBrand.get(brand)!;
    const total = [...cb.values()].reduce((acc, n) => acc + n, 0);
    const channels = [...cb.entries()]
      .map(([channel, mentions]) => ({
        channel,
        mentions,
        sharePct: total > 0 ? Number(((mentions / total) * 100).toFixed(1)) : 0,
      }))
      .sort((a, b) => b.mentions - a.mentions);
    return {
      brand,
      label: VOC_BRAND_LABELS[brand],
      total,
      channels,
    };
  });

  const countries = [...new Set(facetRows.map((f) => f.country_code).filter(Boolean))].sort();
  const channels = [...new Set(facetRows.map((f) => f.channel_category).filter(Boolean))].sort();

  const demoMentionsCount = demoRow[0]?.cnt ?? 0;

  return {
    meta: {
      totalMentions,
      uniqueVoices,
      analyzedCount,
      pendingCount: pendingRow[0]?.cnt ?? 0,
      officialNewsCount: officialRow[0]?.cnt ?? 0,
      youtubeConnected: Boolean(process.env.YOUTUBE_API_KEY?.trim()),
      redditConnected: Boolean(process.env.REDDIT_CLIENT_ID?.trim() && process.env.REDDIT_CLIENT_SECRET?.trim()),
      lowSample: totalMentions < 10,
      hasDemoData: demoMentionsCount > 0,
      demoMentionsCount,
      reachTotal: reachMeasuredAll > 0 ? reachSumAll : null,
      reachMeasuredCount: reachMeasuredAll,
      reachActualTotal: reachActualAll,
      granularity,
      from: q.from ?? null,
      to: q.to ?? null,
    },
    filters: {
      brands: VOC_BRANDS.map((key) => ({ key, label: VOC_BRAND_LABELS[key] })),
      models: modelRows.map((m) => ({ id: m.id, brand: m.brand, modelName: m.model_name })),
      countries,
      channels,
    },
    mentionsAndReach,
    mentionsByCategories,
    sentimentTrend,
    sentimentByCategories,
    shareOfVoice: {
      total: mapSov(sovTotal),
      social: mapSov(sovSocial),
      non_social: mapSov(sovNonSocial),
    },
    sentimentBreakdown,
    categoriesShare,
  };
}

/** 点击任意扇区、柱体、时间点下钻原始证据抽屉 */
export async function queryVocEvidence(db: Db, q: VocEvidenceQuery): Promise<VocEvidenceResponse> {
  const limit = Math.min(Math.max(q.limit ?? 30, 1), 100);
  const offset = Math.max(q.offset ?? 0, 0);
  const range = q.bucketDate ? bucketRangeUtc(q.bucketDate, q.granularity ?? "day") : null;

  const fromTs = range?.start ?? (q.from ? `${q.from}T00:00:00Z` : null);
  const toTs = range?.end ?? (q.to ? `${q.to}T23:59:59.999Z` : null);
  const filterBrandOnly = q.modelId === "__brand_only__";
  const exactModelId = filterBrandOnly ? null : (q.modelId ?? null);

  const [countRows, rows] = await Promise.all([
    db<{ total: number }[]>`
      SELECT COUNT(*)::int AS total
      FROM voc_feedback_raw r
      LEFT JOIN voc_feedback_analysis a ON a.feedback_id = r.id
      WHERE r.attribution_level IN ('model_exact', 'brand_only')
        AND COALESCE(r.raw_meta_json->>'contentOrigin', 'ugc') <> 'brand_official'
        AND (${q.brand ?? null}::text IS NULL OR r.brand = ${q.brand ?? null}::text)
        AND (${filterBrandOnly}::boolean = FALSE OR r.model_id IS NULL)
        AND (${exactModelId}::text IS NULL OR r.model_id = ${exactModelId}::text)
        AND (${q.country ?? null}::text IS NULL OR r.country_code = ${q.country ?? null}::text)
        AND (${q.channel ?? null}::text IS NULL OR r.channel_category = ${q.channel ?? null}::text)
        AND (${q.mediaGroup ?? null}::text IS NULL OR r.media_group = ${q.mediaGroup ?? null}::text)
        AND (${q.sentiment ?? null}::text IS NULL OR a.sentiment = ${q.sentiment ?? null}::text)
        AND (${q.journeyStage ?? null}::text IS NULL OR a.journey_stage = ${q.journeyStage ?? null}::text)
        AND (${q.issueKey ?? null}::text IS NULL OR EXISTS (
          SELECT 1 FROM voc_feedback_tags t
          WHERE t.feedback_id = r.id
            AND t.issue_key = ${q.issueKey ?? null}::text
            AND (${q.tagType ?? null}::text IS NULL OR t.tag_type = ${q.tagType ?? null}::text)
        ))
        AND (${fromTs}::timestamptz IS NULL OR r.published_at >= ${fromTs}::timestamptz)
        AND (${toTs}::timestamptz IS NULL OR r.published_at < ${toTs}::timestamptz)
    `,
    db<{
      id: string;
      brand: VocBrand | null;
      model_id: string | null;
      model_name: string | null;
      platform: string;
      channel_category: string;
      media_group: "social" | "non_social";
      country_code: string;
      original_lang: string;
      published_at: Date | string;
      rating: number | null;
      title_original: string | null;
      body_original: string;
      title_zh: string | null;
      summary_zh: string | null;
      sentiment: "positive" | "neutral" | "negative" | "mixed" | null;
      sentiment_score: number | null;
      journey_stage: string | null;
      reach_value: number | null;
      reach_basis: string;
      canonical_url: string;
      attribution_level: string;
      attribution_basis: string | null;
      attribution_excerpt: string | null;
      content_origin: string;
      quotes: string[] | null;
    }[]>`
      SELECT
        r.id, r.brand, r.model_id, c.model_name, r.platform, r.channel_category, r.media_group,
        r.country_code, r.original_lang, r.published_at, r.rating, r.title_original, r.body_original,
        a.title_zh, a.summary_zh, a.sentiment, a.sentiment_score, a.journey_stage,
        r.reach_value, r.reach_basis, r.canonical_url, r.attribution_level,
        r.attribution_basis, r.attribution_excerpt,
        COALESCE(r.raw_meta_json->>'contentOrigin', 'ugc') AS content_origin,
        COALESCE(
          (SELECT array_agg(DISTINCT t.evidence_quote) FROM voc_feedback_tags t WHERE t.feedback_id = r.id),
          ARRAY[]::text[]
        ) AS quotes
      FROM voc_feedback_raw r
      LEFT JOIN voc_feedback_analysis a ON a.feedback_id = r.id
      LEFT JOIN voc_model_catalog c ON c.id = r.model_id
      WHERE r.attribution_level IN ('model_exact', 'brand_only')
        AND COALESCE(r.raw_meta_json->>'contentOrigin', 'ugc') <> 'brand_official'
        AND (${q.brand ?? null}::text IS NULL OR r.brand = ${q.brand ?? null}::text)
        AND (${filterBrandOnly}::boolean = FALSE OR r.model_id IS NULL)
        AND (${exactModelId}::text IS NULL OR r.model_id = ${exactModelId}::text)
        AND (${q.country ?? null}::text IS NULL OR r.country_code = ${q.country ?? null}::text)
        AND (${q.channel ?? null}::text IS NULL OR r.channel_category = ${q.channel ?? null}::text)
        AND (${q.mediaGroup ?? null}::text IS NULL OR r.media_group = ${q.mediaGroup ?? null}::text)
        AND (${q.sentiment ?? null}::text IS NULL OR a.sentiment = ${q.sentiment ?? null}::text)
        AND (${q.journeyStage ?? null}::text IS NULL OR a.journey_stage = ${q.journeyStage ?? null}::text)
        AND (${q.issueKey ?? null}::text IS NULL OR EXISTS (
          SELECT 1 FROM voc_feedback_tags t
          WHERE t.feedback_id = r.id
            AND t.issue_key = ${q.issueKey ?? null}::text
            AND (${q.tagType ?? null}::text IS NULL OR t.tag_type = ${q.tagType ?? null}::text)
        ))
        AND (${fromTs}::timestamptz IS NULL OR r.published_at >= ${fromTs}::timestamptz)
        AND (${toTs}::timestamptz IS NULL OR r.published_at < ${toTs}::timestamptz)
      ORDER BY r.published_at DESC, r.id DESC
      LIMIT ${limit} OFFSET ${offset}
    `,
  ]);

  const total = countRows[0]?.total ?? 0;

  return {
    total,
    lowSample: total < 10,
    items: rows.map((r) => ({
      id: r.id,
      brand: r.brand,
      brandLabel: r.brand ? VOC_BRAND_LABELS[r.brand] : "待确认",
      modelId: r.model_id,
      modelName: r.model_name,
      platform: r.platform,
      channelCategory: r.channel_category,
      mediaGroup: r.media_group,
      countryCode: r.country_code,
      originalLang: r.original_lang,
      publishedAt: new Date(r.published_at).toISOString(),
      rating: r.rating,
      titleOriginal: r.title_original,
      bodyOriginal: r.body_original,
      titleZh: r.title_zh,
      summaryZh: r.summary_zh,
      sentiment: r.sentiment,
      sentimentScore: r.sentiment_score,
      journeyStage: r.journey_stage,
      reachValue: r.reach_value === null ? null : Number(r.reach_value),
      reachBasis: r.reach_basis,
      sourceUrl: r.canonical_url,
      attributionLevel: r.attribution_level,
      attributionBasis: r.attribution_basis,
      attributionExcerpt: r.attribution_excerpt,
      contentOrigin: r.content_origin,
      evidenceQuotes: r.quotes ?? [],
    })),
  };
}
