import type { FastifyInstance } from "fastify";
import { sessionPrincipal } from "@aihot/backend/admin/auth";
import { sql } from "@aihot/backend/db";
import type { ServerModule } from "@aihot/backend/modules";
import { loadModelCatalog, normalizeBrand, type VocBrand } from "./catalog.ts";
import { rebuildVocDailyMetrics } from "./aggregate/metrics.ts";
import {
  queryVocEvidence,
  queryVocOverview,
  type VocGranularity,
} from "./aggregate/query.ts";
import { queryVocQuestions } from "./aggregate/questions.ts";
import { parseSocialCsv, SOCIAL_CSV_TEMPLATE } from "./ingest/social-csv.ts";
import { ingestFeedbackBatch } from "./ingest/store.ts";
import { normalizeChannelFilter } from "./ingest/types.ts";
import { syncYouTubeVoc } from "./ingest/youtube-sync.ts";
import { pushVocReportToFeishu } from "./report/feishu.ts";
import { generateVocReport, listVocReports } from "./report/generator.ts";

function parseDateParam(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : undefined;
}

function parseGranularity(raw: unknown): VocGranularity {
  if (typeof raw !== "string") return "day";
  const v = raw.trim().toLowerCase();
  if (v === "week" || v === "weeks") return "week";
  if (v === "month" || v === "months") return "month";
  if (v === "year" || v === "years") return "year";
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
      brands: parseBrands(q.brands ?? q.brand),
      modelId: typeof q.modelId === "string" && q.modelId.trim() ? q.modelId.trim() : undefined,
      country: typeof q.country === "string" && q.country.trim() ? q.country.trim().toUpperCase() : undefined,
      channel: normalizeChannelFilter(typeof q.channel === "string" ? q.channel : undefined),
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
      typeof q.bucketDate === "string" && /^\d{4}(?:-\d{2}(?:-\d{2})?)?$/.test(q.bucketDate.trim())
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
      analyzed: q.analyzed === "true",
      brand,
      modelId: typeof q.modelId === "string" && q.modelId.trim() ? q.modelId.trim() : undefined,
      country: typeof q.country === "string" && q.country.trim() ? q.country.trim().toUpperCase() : undefined,
      channel: normalizeChannelFilter(typeof q.channel === "string" ? q.channel : undefined),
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
      channel: normalizeChannelFilter(typeof q.channel === "string" ? q.channel : undefined),
      minRecurrenceSamples: minRec,
    });
    return reply.header("Cache-Control", "no-store").send(data);
  });

  // 只读待核队列摘要
  app.get("/api/voc/pending", async (req, reply) => {
    const dashboard = (req.query as { scope?: string }).scope === "dashboard";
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
        AND (${dashboard}::boolean = FALSE OR COALESCE(raw_meta_json->>'contentOrigin', 'ugc') <> 'brand_official')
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

  // L3 社媒标准 CSV 模板下载（UTF-8 带 BOM 兼容 Excel）
  app.get("/api/voc/import/template", async (_req, reply) => {
    return reply
      .header("Content-Type", "text/csv; charset=utf-8")
      .header("Content-Disposition", 'attachment; filename="voc-social-import-template.csv"')
      .header("Cache-Control", "no-store")
      .send(SOCIAL_CSV_TEMPLATE);
  });

  // 只读 VoC 日/周/月报告列表
  app.get("/api/voc/reports", async (_req, reply) => {
    const reports = await listVocReports(sql, 12);
    return reply.header("Cache-Control", "no-store").send({ reports });
  });

  // 后台只读：最近导入批次与待核队列（仅管理员可读）
  app.get("/api/admin/voc/import-overview", async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    const admin = await sessionPrincipal(req.headers.cookie);
    if (!admin) return reply.code(401).send({ error: "unauthorized" });
    const [batches, pending] = await Promise.all([
      sql<{
        id: string;
        ingest_mode: string;
        source_id: string | null;
        operator: string | null;
        file_name: string | null;
        total_rows: number;
        inserted_rows: number;
        deduped_rows: number;
        pending_rows: number;
        created_at: Date;
      }[]>`
        SELECT id, ingest_mode, source_id, operator, file_name, total_rows, inserted_rows, deduped_rows, pending_rows, created_at
        FROM voc_import_batches
        ORDER BY created_at DESC
        LIMIT 20
      `,
      sql<{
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
        LIMIT 30
      `,
    ]);
    return {
      csrf: admin.csrf,
      operator: admin.name,
      batches: batches.map((b) => ({
        id: b.id,
        ingestMode: b.ingest_mode,
        sourceId: b.source_id,
        operator: b.operator,
        fileName: b.file_name,
        totalRows: b.total_rows,
        insertedRows: b.inserted_rows,
        dedupedRows: b.deduped_rows,
        pendingRows: b.pending_rows,
        createdAt: new Date(b.created_at).toISOString(),
      })),
      pending: pending.map((p) => ({
        id: p.id,
        platform: p.platform,
        countryCode: p.country_code,
        reason: p.pending_reason ?? "缺少具体型号",
        bodyOriginal: p.body_original,
        sourceUrl: p.canonical_url,
        publishedAt: new Date(p.published_at).toISOString(),
      })),
    };
  });

  // 后台写入：L3 社媒 CSV / 历史手工表一键导入与批次校验回执（仅管理员 + CSRF）
  app.post("/api/admin/voc/import-csv", async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    const admin = await sessionPrincipal(req.headers.cookie);
    if (!admin) return reply.code(401).send({ error: "unauthorized" });
    if (req.headers["x-csrf-token"] !== admin.csrf) return reply.code(403).send({ error: "invalid_csrf" });

    const body = (req.body ?? {}) as {
      csvText?: string;
      fileName?: string;
      isHistorical?: boolean;
      isSample?: boolean;
    };
    const csvText = typeof body.csvText === "string" ? body.csvText : "";
    if (!csvText.trim()) return reply.code(400).send({ error: "csvText is required" });

    const started = performance.now();
    const parsed = parseSocialCsv(csvText, {
      isHistorical: Boolean(body.isHistorical),
      isSample: Boolean(body.isSample),
    });
    const catalog = await loadModelCatalog(sql);
    const sourceId = body.isSample
      ? "sample-social-csv"
      : body.isHistorical
        ? "manual-historical-csv"
        : "manual-social-csv";

    const receipt = await ingestFeedbackBatch(sql, {
      ingestMode: "manual_csv",
      sourceId,
      operator: admin.name,
      fileName: body.fileName?.trim() || "upload.csv",
      items: parsed.items,
      catalog: catalog.length > 0 ? catalog : undefined,
    });
    await rebuildVocDailyMetrics(sql);

    return {
      ...receipt,
      parsedRows: parsed.totalRows,
      validRows: parsed.items.length,
      invalidRows: parsed.errors.length,
      errors: parsed.errors.slice(0, 30),
      elapsedMs: Math.round(performance.now() - started),
    };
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
      name: "voc.youtube_sync",
      cron: "15 */6 * * *",
      when: () => process.env.COLLECT_ENABLED === "true" && Boolean(process.env.YOUTUBE_API_KEY?.trim()),
      run: () => syncYouTubeVoc(sql),
      missed: "skip",
    },
    {
      name: "voc.rebuild_daily_metrics",
      cron: "*/30 * * * *",
      run: () => rebuildVocDailyMetrics(sql),
      missed: "skip",
    },
    {
      name: "voc.daily_report",
      cron: "0 8 * * *",
      run: async () => {
        const r = await generateVocReport(sql, "daily");
        return pushVocReportToFeishu(sql, r);
      },
      missed: "skip",
    },
    {
      name: "voc.weekly_report",
      cron: "0 10 * * 1",
      run: async () => {
        const r = await generateVocReport(sql, "weekly");
        return pushVocReportToFeishu(sql, r);
      },
      missed: "skip",
    },
    {
      name: "voc.monthly_report",
      cron: "30 10 1 * *",
      run: async () => {
        const r = await generateVocReport(sql, "monthly");
        return pushVocReportToFeishu(sql, r);
      },
      missed: "skip",
    },
  ],
};
