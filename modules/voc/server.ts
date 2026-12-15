import type { FastifyInstance } from "fastify";
import { sql } from "@aihot/backend/db";
import type { ServerModule } from "@aihot/backend/modules";
import { normalizeBrand, type VocBrand } from "./catalog.ts";
import { rebuildVocDailyMetrics } from "./aggregate/metrics.ts";
import {
  queryVocEvidence,
  queryVocOverview,
  type VocGranularity,
} from "./aggregate/query.ts";
import { queryVocQuestions } from "./aggregate/questions.ts";

function parseDateParam(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : undefined;
}

function parseGranularity(raw: unknown): VocGranularity {
  if (raw === "week" || raw === "month") return raw;
  return "day";
}

function parseBrands(raw: unknown): VocBrand[] | undefined {
  if (typeof raw !== "string" || !raw.trim()) return undefined;
  const parsed = raw
    .split(",")
    .map((s) => normalizeBrand(s))
    .filter((b): b is VocBrand => b !== null);
  return parsed.length > 0 ? [...new Set(parsed)] : undefined;
}

export function registerVocRoutes(app: FastifyInstance): void {
  // 只读总览接口：驱动 /voc 页面的 7 张交互图表
  app.get("/api/voc/overview", async (req, reply) => {
    const q = (req.query ?? {}) as Record<string, unknown>;
    const data = await queryVocOverview(sql, {
      from: parseDateParam(q.from),
      to: parseDateParam(q.to),
      granularity: parseGranularity(q.granularity),
      brands: parseBrands(q.brands),
      modelId: typeof q.modelId === "string" && q.modelId.trim() ? q.modelId.trim() : undefined,
      country: typeof q.country === "string" && q.country.trim() ? q.country.trim().toUpperCase() : undefined,
      channel: typeof q.channel === "string" && q.channel.trim() ? q.channel.trim() : undefined,
    });
    return reply.header("Cache-Control", "no-store").send(data);
  });

  // 只读证据下钻接口：点击任意扇区、柱体、时间点打开真实原评抽屉
  app.get("/api/voc/evidence", async (req, reply) => {
    const q = (req.query ?? {}) as Record<string, unknown>;
    const brand = typeof q.brand === "string" ? (normalizeBrand(q.brand) ?? undefined) : undefined;
    const sentiment =
      q.sentiment === "positive" || q.sentiment === "neutral" || q.sentiment === "negative" || q.sentiment === "mixed"
        ? q.sentiment
        : undefined;
    const mediaGroup =
      q.mediaGroup === "social" || q.mediaGroup === "non_social" ? q.mediaGroup : undefined;
    const bucketDate =
      typeof q.bucketDate === "string" && /^\d{4}-\d{2}(?:-\d{2})?$/.test(q.bucketDate.trim())
        ? q.bucketDate.trim()
        : undefined;

    const tagType =
      q.tagType === "aspect" || q.tagType === "next_gen" || q.tagType === "brand_pillar" || q.tagType === "competitor_gap"
        ? q.tagType
        : undefined;
    const journeyStage =
      q.journeyStage === "pre_purchase" || q.journeyStage === "post_purchase" || q.journeyStage === "general"
        ? q.journeyStage
        : undefined;

    const data = await queryVocEvidence(sql, {
      brand,
      modelId: typeof q.modelId === "string" && q.modelId.trim() ? q.modelId.trim() : undefined,
      country: typeof q.country === "string" && q.country.trim() ? q.country.trim().toUpperCase() : undefined,
      channel: typeof q.channel === "string" && q.channel.trim() ? q.channel.trim() : undefined,
      mediaGroup,
      sentiment,
      issueKey: typeof q.issueKey === "string" && q.issueKey.trim() ? q.issueKey.trim() : undefined,
      tagType,
      journeyStage,
      bucketDate,
      granularity: parseGranularity(q.granularity),
      from: parseDateParam(q.from),
      to: parseDateParam(q.to),
      limit: typeof q.limit === "string" && /^\d+$/.test(q.limit) ? Number(q.limit) : 30,
      offset: typeof q.offset === "string" && /^\d+$/.test(q.offset) ? Number(q.offset) : 0,
    });
    return reply.header("Cache-Control", "no-store").send(data);
  });

  // 6 问专题聚合只读接口（Q1/Q2/Q3/Q4/Q6）
  app.get("/api/voc/questions", async (req, reply) => {
    const q = (req.query ?? {}) as Record<string, unknown>;
    const brand = typeof q.brand === "string" ? (normalizeBrand(q.brand) ?? undefined) : undefined;
    const minRec =
      typeof q.minRecurrenceSamples === "string" && /^\d+$/.test(q.minRecurrenceSamples)
        ? Number(q.minRecurrenceSamples)
        : undefined;
    const data = await queryVocQuestions(sql, {
      from: parseDateParam(q.from),
      to: parseDateParam(q.to),
      brand,
      modelId: typeof q.modelId === "string" && q.modelId.trim() ? q.modelId.trim() : undefined,
      country: typeof q.country === "string" && q.country.trim() ? q.country.trim().toUpperCase() : undefined,
      channel: typeof q.channel === "string" && q.channel.trim() ? q.channel.trim() : undefined,
      minRecurrenceSamples: minRec,
    });
    return reply.header("Cache-Control", "no-store").send(data);
  });

  // 只读待核队列摘要
  app.get("/api/voc/pending", async (_req, reply) => {
    const rows = await sql<{
      id: string;
      platform: string;
      country_code: string;
      pending_reason: string | null;
      body_original: string;
      canonical_url: string;
      published_at: Date;
    }[]>`
      SELECT id, platform, country_code, pending_reason, body_original, canonical_url, published_at
      FROM voc_feedback_raw
      WHERE attribution_level = 'pending'
      ORDER BY published_at DESC
      LIMIT 50
    `;
    return reply.header("Cache-Control", "no-store").send({
      total: rows.length,
      items: rows.map((r) => ({
        id: r.id,
        platform: r.platform,
        countryCode: r.country_code,
        reason: r.pending_reason ?? "缺少具体型号",
        bodyOriginal: r.body_original,
        sourceUrl: r.canonical_url,
        publishedAt: new Date(r.published_at).toISOString(),
      })),
    });
  });
}

export const vocServer: ServerModule = {
  name: "voc",
  http: registerVocRoutes,
  sourceUses: {
    voc: { label: "用户声音 (VoC)", minutes: 180 },
  },
  models: {
    vocExtract: {
      label: "VoC 6 问结构化抽取",
      env: "VOC_EXTRACT_MODEL",
      purposes: ["voc.extract"],
    },
  },
  schedules: [
    {
      name: "voc.rebuild_daily_metrics",
      cron: "*/30 * * * *",
      run: () => rebuildVocDailyMetrics(sql),
      missed: "skip",
    },
  ],
};
