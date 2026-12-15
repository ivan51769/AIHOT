// Aggregate status for the enterprise hub only. Refuse the request before reading any operational data.
import { timingSafeEqual } from "node:crypto";
import { sql } from "../db.ts";
import { capabilities, modelSources } from "../editorial/models.ts";

const STALE_HEARTBEAT_MS = 3 * 60_000;

function authorized(key: string): boolean {
  const expected = (process.env.HUB_STATUS_KEY ?? "").trim();
  if (expected.length < 16) return false;
  const given = key.trim();
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function loadHubStatus(key: string) {
  if (!authorized(key)) return null;
  const [heartbeats, states, [discovered], [analyzed], calls, [specs], [jobs], [sources], picks, [vocTable]] = await Promise.all([
    sql<{ key: string; updated_at: Date }[]>`SELECT key, updated_at FROM settings WHERE key LIKE 'heartbeat.%' ORDER BY key`,
    sql<{ state: string; n: number }[]>`SELECT processing_state AS state, count(*)::int AS n FROM articles GROUP BY 1 ORDER BY 2 DESC`,
    sql<{ n: number }[]>`SELECT count(*)::int AS n FROM articles WHERE discovered_at > now() - interval '24 hours'`,
    sql<{ n: number; selected: number }[]>`
      SELECT count(DISTINCT article_id)::int AS n, count(DISTINCT article_id) FILTER (WHERE selected)::int AS selected
      FROM analyses WHERE created_at > now() - interval '24 hours'`,
    sql<{ purpose: string; status: string; n: number; last: Date }[]>`
      SELECT purpose, status, count(*)::int AS n, max(created_at) AS last FROM receipts
      WHERE created_at > now() - interval '24 hours' GROUP BY 1, 2 ORDER BY 1, 2`,
    sql<{ articles: number; devices: number; last: Date | null }[]>`
      SELECT count(*)::int AS articles,
             coalesce(sum(CASE WHEN jsonb_typeof(devices::jsonb) = 'array' THEN jsonb_array_length(devices::jsonb) ELSE 0 END), 0)::int AS devices,
             max(extracted_at) AS last FROM spec_extractions`,
    sql<{ runs: number; failed: number }[]>`
      SELECT count(*)::int AS runs, count(*) FILTER (WHERE status = 'failed')::int AS failed FROM job_runs WHERE started_at > now() - interval '24 hours'`,
    sql<{ enabled: number; failing: number }[]>`
      SELECT count(*) FILTER (WHERE enabled)::int AS enabled, count(*) FILTER (WHERE enabled AND health = 'failing')::int AS failing FROM sources`,
    modelSources(),
    sql<{ raw_reg: string | null; rpt_reg: string | null }[]>`
      SELECT to_regclass('public.voc_feedback_raw')::text AS raw_reg, to_regclass('public.voc_reports')::text AS rpt_reg`,
  ]);
  let voc: {
    lastIngestAt: string | null;
    todayNewCount: number;
    totalConfirmed: number;
    pendingCount: number;
    lastReportAt: string | null;
    healthy: boolean;
  } | null = null;
  if (vocTable?.raw_reg) {
    const [[rawStat], rptStat] = await Promise.all([
      sql<{ last_ingest: Date | null; today_new: number; confirmed: number; pending: number }[]>`
        SELECT
          max(created_at) AS last_ingest,
          count(*) FILTER (WHERE created_at > now() - interval '24 hours')::int AS today_new,
          count(*) FILTER (WHERE attribution_level IN ('model_exact', 'brand_only'))::int AS confirmed,
          count(*) FILTER (WHERE attribution_level = 'pending')::int AS pending
        FROM voc_feedback_raw`,
      vocTable.rpt_reg
        ? sql<{ last_rpt: Date | null }[]>`SELECT max(created_at) AS last_rpt FROM voc_reports`
        : Promise.resolve([]),
    ]);
    const pendingCount = rawStat?.pending ?? 0;
    const totalConfirmed = rawStat?.confirmed ?? 0;
    voc = {
      lastIngestAt: rawStat?.last_ingest ? new Date(rawStat.last_ingest).toISOString() : null,
      todayNewCount: rawStat?.today_new ?? 0,
      totalConfirmed,
      pendingCount,
      lastReportAt: rptStat[0]?.last_rpt ? new Date(rptStat[0].last_rpt).toISOString() : null,
      healthy: pendingCount <= Math.max(200, totalConfirmed * 3),
    };
  }
  const now = Date.now();
  const caps = capabilities();
  return {
    checkedAt: new Date(now).toISOString(),
    processes: heartbeats.map((h) => ({ role: h.key.slice("heartbeat.".length), at: h.updated_at, alive: now - h.updated_at.getTime() < STALE_HEARTBEAT_MS })),
    articles: {
      states: Object.fromEntries(states.map((s) => [s.state, s.n])),
      discovered24h: discovered?.n ?? 0,
      analyzed24h: analyzed?.n ?? 0,
      selected24h: analyzed?.selected ?? 0,
    },
    models: Object.entries(picks).map(([key, p]) => ({ key, label: caps[key]?.label ?? key, model: p.model, source: p.source })),
    calls,
    specs: { articles: specs?.articles ?? 0, devices: specs?.devices ?? 0, last: specs?.last ?? null },
    jobs: { runs24h: jobs?.runs ?? 0, failed24h: jobs?.failed ?? 0 },
    sources: { enabled: sources?.enabled ?? 0, failing: sources?.failing ?? 0 },
    ...(voc ? { voc } : {}),
  };
}
