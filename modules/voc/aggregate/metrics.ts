import type { Db } from "@aihot/backend/db";

/**
 * 幂等重建/增量刷新 voc_daily_metrics 日级预聚合宽表。
 * 规则：
 * - 仅统计 attribution_level IN ('model_exact', 'brand_only') 且 brand IS NOT NULL 的已确认反馈；
 * - pending 待核反馈不计入任何榜单或图表统计；
 * - 同一作者在同一平台同一天同一机型折叠计入 unique_voices_cnt；
 * - Reach 严格区分有实测/透明估算值（reach_measured_cnt）与不可得（reach_value IS NULL），绝不估造。
 */
export async function rebuildVocDailyMetrics(
  db: Db,
  opts?: { fromDate?: string },
): Promise<{ upsertedRows: number }> {
  if (opts?.fromDate) {
    await db`DELETE FROM voc_daily_metrics WHERE metric_date >= ${opts.fromDate}::date`;
  } else {
    await db`DELETE FROM voc_daily_metrics`;
  }

  const rows = await db<{ cnt: number }[]>`
    WITH inserted AS (
      INSERT INTO voc_daily_metrics (
        metric_date, brand, model_id, country_code, channel_category, media_group,
        mentions_cnt, unique_voices_cnt, reach_sum, reach_measured_cnt, reach_actual_sum,
        pos_cnt, neu_cnt, neg_cnt, mixed_cnt, updated_at
      )
      SELECT
        (r.published_at AT TIME ZONE 'UTC')::date AS metric_date,
        r.brand,
        COALESCE(r.model_id, '') AS model_id,
        COALESCE(NULLIF(r.country_code, ''), 'UNKNOWN') AS country_code,
        r.channel_category,
        r.media_group,
        COUNT(*)::int AS mentions_cnt,
        COUNT(DISTINCT (r.platform || ':' || r.author_hash))::int AS unique_voices_cnt,
        COALESCE(SUM(r.reach_value), 0)::bigint AS reach_sum,
        COUNT(*) FILTER (WHERE r.reach_value IS NOT NULL)::int AS reach_measured_cnt,
        COALESCE(SUM(r.reach_value) FILTER (WHERE r.reach_basis IN ('actual_views', 'csv_actual')), 0)::bigint AS reach_actual_sum,
        COUNT(*) FILTER (WHERE a.sentiment = 'positive')::int AS pos_cnt,
        COUNT(*) FILTER (WHERE a.sentiment = 'neutral')::int AS neu_cnt,
        COUNT(*) FILTER (WHERE a.sentiment = 'negative')::int AS neg_cnt,
        COUNT(*) FILTER (WHERE a.sentiment = 'mixed')::int AS mixed_cnt,
        now()
      FROM voc_feedback_raw r
      LEFT JOIN voc_feedback_analysis a ON a.feedback_id = r.id
      WHERE r.attribution_level IN ('model_exact', 'brand_only')
        AND r.brand IS NOT NULL
        AND COALESCE(r.raw_meta_json->>'contentOrigin', 'ugc') <> 'brand_official'
        AND (${opts?.fromDate ?? null}::date IS NULL OR (r.published_at AT TIME ZONE 'UTC')::date >= ${opts?.fromDate ?? null}::date)
      GROUP BY 1, 2, 3, 4, 5, 6
      ON CONFLICT (metric_date, brand, model_id, country_code, channel_category, media_group)
      DO UPDATE SET
        mentions_cnt = EXCLUDED.mentions_cnt,
        unique_voices_cnt = EXCLUDED.unique_voices_cnt,
        reach_sum = EXCLUDED.reach_sum,
        reach_measured_cnt = EXCLUDED.reach_measured_cnt,
        reach_actual_sum = EXCLUDED.reach_actual_sum,
        pos_cnt = EXCLUDED.pos_cnt,
        neu_cnt = EXCLUDED.neu_cnt,
        neg_cnt = EXCLUDED.neg_cnt,
        mixed_cnt = EXCLUDED.mixed_cnt,
        updated_at = now()
      RETURNING 1
    )
    SELECT COUNT(*)::int AS cnt FROM inserted
  `;

  return { upsertedRows: rows[0]?.cnt ?? 0 };
}
