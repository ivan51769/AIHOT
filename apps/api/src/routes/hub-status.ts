// /api/hub/status: read-only run status for the enterprise hub's admin panel. The hub's server calls it with
// HUB_STATUS_KEY in the X-Hub-Status-Key header; there is no session, and without a key of 16+ characters
// every request is refused.
import { timingSafeEqual } from "node:crypto";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { sql } from "@aihot/backend/db";
import { capabilities, modelSources } from "@aihot/backend/editorial/models";

const STALE_HEARTBEAT_MS = 3 * 60_000;

function authorized(req: FastifyRequest): boolean {
  const expected = (process.env.HUB_STATUS_KEY ?? "").trim();
  if (expected.length < 16) return false;
  const given = String(req.headers["x-hub-status-key"] ?? "").trim();
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function registerHubStatus(app: FastifyInstance) {
  app.get("/api/hub/status", async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    if (!authorized(req)) return reply.code(401).type("text/plain; charset=utf-8").send("Unauthorized");
    const [heartbeats, states, [discovered], [analyzed], calls, [specs], [jobs], [sources], picks] = await Promise.all([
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
    ]);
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
    };
  });
}
