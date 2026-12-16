import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import Fastify from "fastify";
import { closeDb, sql } from "@aihot/backend/db";
import { seedModelCatalog, VOC_BRANDS } from "../catalog.ts";
import { rebuildVocDailyMetrics } from "../aggregate/metrics.ts";
import type { VocEvidenceResponse, VocOverviewResponse } from "../aggregate/query.ts";
import { persistExtraction, type FeedbackRowForExtract } from "../extract/runner.ts";
import { ingestFeedbackBatch } from "../ingest/store.ts";
import type { RawFeedbackInput } from "../ingest/types.ts";
import { registerVocRoutes } from "../server.ts";

before(async () => {
  await seedModelCatalog(sql);
});

after(() => closeDb());

test("voc_daily_metrics aggregation and /api/voc/* endpoints serve all 7 charts in <500ms with drilldown", async () => {
  const items: RawFeedbackInput[] = [
    {
      sourceTier: "L2",
      platform: "Amazon DE",
      channelCategory: "Amazon/电商评论",
      sourceUrl: "https://www.amazon.de/gp/customer-reviews/API_1",
      sourceItemId: "API_1",
      countryCode: "DE",
      originalLang: "de",
      authorName: "u1",
      publishedAt: "2026-12-10T09:00:00Z",
      bodyOriginal: "Ulefone Armor 28 Ultra hat super Akku aber ist schwer.",
      reachMetrics: { helpfulVotes: 4 },
    },
    {
      sourceTier: "L1",
      platform: "Reddit",
      channelCategory: "Reddit",
      sourceUrl: "https://www.reddit.com/r/ruggedphones/comments/api2/rugone/",
      sourceItemId: "API_2",
      countryCode: "US",
      originalLang: "en",
      authorName: "u2",
      publishedAt: "2026-12-11T10:00:00Z",
      bodyOriginal: "RugOne Xever 7 survived a concrete drop without a scratch.",
      reachMetrics: { score: 25, numComments: 8, isMainPost: true },
    },
    {
      sourceTier: "L1",
      platform: "YouTube",
      channelCategory: "YouTube",
      sourceUrl: "https://www.youtube.com/watch?v=bv9300&lc=API_3",
      sourceItemId: "API_3",
      countryCode: "UK",
      originalLang: "en",
      authorName: "u3",
      publishedAt: "2026-12-12T12:00:00Z",
      bodyOriginal: "Blackview BV9300 Pro camera lags in low light.",
      reachMetrics: { likes: 12, replies: 2 },
    },
    {
      sourceTier: "L2",
      platform: "Amazon ES",
      channelCategory: "Amazon/电商评论",
      sourceUrl: "https://www.amazon.es/gp/customer-reviews/API_4",
      sourceItemId: "API_4",
      countryCode: "ES",
      originalLang: "es",
      authorName: "u4",
      publishedAt: "2026-12-13T14:00:00Z",
      bodyOriginal: "Oukitel WP35 es delgado y cómodo para llevar.",
      reachMetrics: null, // 刻意无 Reach 指标，验证不估造
    },
    {
      sourceTier: "L1",
      platform: "GSMArena",
      channelCategory: "News",
      sourceUrl: "https://www.gsmarena.com/doogee_v40_pro_api5.php",
      sourceItemId: "API_5",
      countryCode: "GLOBAL",
      originalLang: "en",
      authorName: "editor",
      publishedAt: "2026-12-14T15:00:00Z",
      bodyOriginal: "Doogee V40 Pro offers strong thermal imaging value.",
      reachMetrics: null, // 刻意无 siteTier，验证不可得
    },
    {
      // 待核样本：不得计入 voc_daily_metrics
      sourceTier: "L2",
      platform: "Amazon US",
      channelCategory: "Amazon/电商评论",
      sourceUrl: "https://www.amazon.com/gp/customer-reviews/API_PENDING",
      sourceItemId: "API_PENDING",
      countryCode: "US",
      originalLang: "en",
      authorName: "u6",
      publishedAt: "2026-12-14T16:00:00Z",
      bodyOriginal: "Great rugged phone!",
      mixedListingSuspected: true,
    },
  ];

  const batch = await ingestFeedbackBatch(sql, { ingestMode: "ecom_export", sourceId: "api-test", items });
  assert.equal(batch.insertedRows, 6);
  assert.equal(batch.pendingRows, 1);

  // 为 5 条已确认样本写入抽取结果
  const rows = await sql<FeedbackRowForExtract[]>`
    SELECT id, platform, channel_category, country_code, original_lang, published_at,
           title_original, body_original, brand, model_id
    FROM voc_feedback_raw
    WHERE batch_id = ${batch.batchId} AND attribution_level <> 'pending'
    ORDER BY published_at ASC
  `;
  const sentiments = ["positive", "positive", "negative", "neutral", "positive"] as const;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i]!;
    const s = sentiments[i]!;
    await persistExtraction(
      sql,
      r,
      {
        detected_lang: r.original_lang,
        title_zh: `${r.brand} 摘要标题`,
        summary_zh: `${r.brand} 中文摘要`,
        sentiment: s,
        sentiment_score: s === "positive" ? 0.8 : s === "negative" ? -0.7 : 0,
        journey_stage: "post_purchase",
        aspects: [
          {
            dimension: "battery_charging",
            polarity: s === "negative" ? "negative" : "positive",
            issue_key: "test_issue",
            label_zh: "测试维度",
            evidence_quote: r.body_original.slice(0, 18),
          },
        ],
        next_gen_requests: [],
        brand_pillar_tags: [],
        competitor_gap_signal: { is_unmet_need: false, gap_topic_key: null, gap_summary_zh: null, evidence_quote: null },
      },
      { modelPreset: "mock-flash", groundingVerified: true },
    );
  }

  const agg = await rebuildVocDailyMetrics(sql);
  assert.equal(agg.upsertedRows, 5);

  const app = Fastify();
  registerVocRoutes(app);

  // 1) 首屏 /api/voc/overview 耗时 < 500ms 且五品牌齐全
  const t0 = performance.now();
  const res = await app.inject({ method: "GET", url: "/api/voc/overview?granularity=day" });
  const elapsedMs = performance.now() - t0;
  assert.equal(res.statusCode, 200);
  assert.ok(elapsedMs < 500, `overview API took ${elapsedMs.toFixed(1)}ms, expected < 500ms`);

  const overview = res.json() as VocOverviewResponse;
  assert.equal(overview.meta.totalMentions, 5);
  assert.equal(overview.meta.pendingCount, 1);
  assert.equal(overview.meta.lowSample, true);
  assert.equal(overview.mentionsAndReach.length, 5);
  assert.equal(overview.sentimentTrend.length, 5);
  assert.equal(overview.shareOfVoice.total.length, VOC_BRANDS.length);
  assert.equal(overview.sentimentBreakdown.length, VOC_BRANDS.length);
  assert.equal(overview.categoriesShare.length, VOC_BRANDS.length);

  // 验证无 Reach 指标的渠道（News）与品牌（oukitel/doogee）返回 null（不可得），不估造
  const newsCat = overview.mentionsByCategories.find((c) => c.channel === "News");
  assert.equal(newsCat?.reach, null);
  const doogeeSov = overview.shareOfVoice.total.find((s) => s.brand === "doogee");
  assert.equal(doogeeSov?.reach, null);

  // 2) Weeks / Months 粒度切换
  const weekRes = await app.inject({ method: "GET", url: "/api/voc/overview?granularity=week" });
  assert.equal(weekRes.statusCode, 200);
  const weekData = weekRes.json() as VocOverviewResponse;
  assert.equal(weekData.meta.granularity, "week");
  assert.equal(weekData.meta.firstMetricDate, overview.mentionsAndReach[0]!.bucketDate);
  assert.equal(weekData.meta.lastMetricDate, overview.mentionsAndReach.at(-1)!.bucketDate);
  assert.ok(weekData.mentionsAndReach.length >= 1 && weekData.mentionsAndReach.length <= 2);

  // 3) 证据抽屉下钻（按品牌 + 情感）
  const evRes = await app.inject({ method: "GET", url: "/api/voc/evidence?brand=blackview&sentiment=negative" });
  assert.equal(evRes.statusCode, 200);
  const ev = evRes.json() as VocEvidenceResponse;
  assert.equal(ev.total, 1);
  assert.equal(ev.items[0]!.brand, "blackview");
  assert.equal(ev.items[0]!.countryCode, "UK");
  assert.equal(ev.items[0]!.titleZh, "blackview 摘要标题");
  assert.ok(ev.items[0]!.evidenceQuotes.length >= 1);

  const queue = await app.inject({ method: "GET", url: "/api/voc/pending?scope=dashboard" });
  assert.equal(queue.json().items.length, overview.meta.pendingCount);
  const windowed = await app.inject({ method: "GET", url: "/api/voc/evidence?granularity=year&bucketDate=2026&from=2026-12-12&to=2026-12-12" });
  assert.equal(windowed.json().total, 1);
  assert.equal(windowed.json().items[0].brand, "blackview");
  await sql`DELETE FROM voc_feedback_analysis WHERE feedback_id = ${rows[0]!.id}`;
  const analyzed = await app.inject({ method: "GET", url: "/api/voc/evidence?analyzed=true" });
  assert.equal(analyzed.json().total, 4);
  assert.equal(analyzed.json().items.length, 4);
  assert.equal((await app.inject({ method: "GET", url: "/api/voc/evidence" })).json().total, 5);

  await app.close();
});
