import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import Fastify from "fastify";
import { closeDb, sql } from "@aihot/backend/db";
import { seedModelCatalog } from "../catalog.ts";
import { rebuildVocDailyMetrics } from "../aggregate/metrics.ts";
import type { VocOverviewResponse } from "../aggregate/query.ts";
import type { VocQuestionsResponse } from "../aggregate/questions.ts";
import { persistExtraction, type FeedbackRowForExtract } from "../extract/runner.ts";
import { ingestFeedbackBatch } from "../ingest/store.ts";
import type { RawFeedbackInput } from "../ingest/types.ts";
import { registerVocRoutes } from "../server.ts";

before(async () => {
  await seedModelCatalog(sql);
});

after(() => closeDb());

test("Day 6 Q1/Q2/Q3/Q4/Q6 metrics match underlying voc_feedback_tags SQL 100% and demo banner flag works", async () => {
  // 1) 先写入真实标记样本，验证 hasDemoData = false
  const items: RawFeedbackInput[] = [
    {
      sourceTier: "L2",
      platform: "Amazon DE",
      channelCategory: "Amazon/电商评论",
      sourceUrl: "https://www.amazon.de/gp/customer-reviews/Q_1",
      sourceItemId: "Q_1",
      countryCode: "DE",
      originalLang: "de",
      authorName: "u1",
      publishedAt: "2026-12-10T10:00:00Z",
      bodyOriginal: "Ulefone Armor 28 Ultra battery lasts 4 days but phone is too heavy.",
    },
    {
      sourceTier: "L1",
      platform: "Reddit",
      channelCategory: "Reddit",
      sourceUrl: "https://www.reddit.com/r/ruggedphones/comments/q2/armor28/",
      sourceItemId: "Q_2",
      countryCode: "US",
      originalLang: "en",
      authorName: "u2",
      publishedAt: "2026-12-11T10:00:00Z",
      bodyOriginal: "Ulefone Armor 28 Ultra is too heavy for one hand, please reduce weight.",
    },
    {
      sourceTier: "L1",
      platform: "YouTube",
      channelCategory: "YouTube",
      sourceUrl: "https://www.youtube.com/watch?v=q3&lc=c3",
      sourceItemId: "Q_3",
      countryCode: "UK",
      originalLang: "en",
      authorName: "u3",
      publishedAt: "2026-12-12T10:00:00Z",
      bodyOriginal: "Considering RugOne Xever 7, worried if weight is too heavy for daily carry.",
    },
    {
      sourceTier: "L1",
      platform: "Reddit",
      channelCategory: "Reddit",
      sourceUrl: "https://www.reddit.com/r/ulefone/comments/q4/updates/",
      sourceItemId: "Q_4",
      countryCode: "FR",
      originalLang: "fr",
      authorName: "u4",
      publishedAt: "2026-12-13T10:00:00Z",
      bodyOriginal: "Ulefone needs faster Android security updates across all models.", // brand_only
    },
  ];

  const batch = await ingestFeedbackBatch(sql, { ingestMode: "api", sourceId: "real-q-test", items });
  assert.equal(batch.insertedRows, 4);

  const rows = await sql<FeedbackRowForExtract[]>`
    SELECT id, platform, channel_category, country_code, original_lang, published_at,
           title_original, body_original, brand, model_id
    FROM voc_feedback_raw WHERE batch_id = ${batch.batchId}
    ORDER BY published_at ASC
  `;

  // Q_1: post_purchase, positive battery + negative weight
  await persistExtraction(sql, rows[0]!, {
    detected_lang: "de",
    title_zh: "续航强但偏重",
    summary_zh: "续航好但偏重",
    sentiment: "mixed",
    sentiment_score: 0.1,
    journey_stage: "post_purchase",
    aspects: [
      { dimension: "battery_charging", polarity: "positive", issue_key: "battery_long_life", label_zh: "续航出色", evidence_quote: "battery lasts 4 days" },
      { dimension: "weight_ergonomics", polarity: "negative", issue_key: "too_heavy", label_zh: "机身偏重", evidence_quote: "phone is too heavy" },
    ],
    next_gen_requests: [
      { action: "improve", feature_key: "reduce_weight", feature_zh: "减轻机身重量", evidence_quote: "phone is too heavy" },
    ],
    brand_pillar_tags: [
      { pillar: "product_quality", polarity: "positive", evidence_quote: "battery lasts 4 days" },
    ],
    competitor_gap_signal: { is_unmet_need: false, gap_topic_key: null, gap_summary_zh: null, evidence_quote: null },
  }, { modelPreset: "mock", groundingVerified: true });

  // Q_2: post_purchase, negative weight + improve weight
  await persistExtraction(sql, rows[1]!, {
    detected_lang: "en",
    title_zh: "单手偏重",
    summary_zh: "希望减重",
    sentiment: "negative",
    sentiment_score: -0.6,
    journey_stage: "post_purchase",
    aspects: [
      { dimension: "weight_ergonomics", polarity: "negative", issue_key: "too_heavy", label_zh: "机身偏重", evidence_quote: "too heavy for one hand" },
    ],
    next_gen_requests: [
      { action: "improve", feature_key: "reduce_weight", feature_zh: "减轻机身重量", evidence_quote: "please reduce weight" },
    ],
    brand_pillar_tags: [],
    competitor_gap_signal: { is_unmet_need: false, gap_topic_key: null, gap_summary_zh: null, evidence_quote: null },
  }, { modelPreset: "mock", groundingVerified: true });

  // Q_3: pre_purchase, worried about weight -> expectationGap 命中
  await persistExtraction(sql, rows[2]!, {
    detected_lang: "en",
    title_zh: "购前担心重量",
    summary_zh: "购前关注重量",
    sentiment: "neutral",
    sentiment_score: 0,
    journey_stage: "pre_purchase",
    aspects: [
      { dimension: "weight_ergonomics", polarity: "neutral", issue_key: "too_heavy", label_zh: "机身偏重", evidence_quote: "weight is too heavy" },
    ],
    next_gen_requests: [
      { action: "add", feature_key: "wireless_charging", feature_zh: "增加无线充电", evidence_quote: "RugOne Xever 7" },
    ],
    brand_pillar_tags: [],
    competitor_gap_signal: { is_unmet_need: false, gap_topic_key: null, gap_summary_zh: null, evidence_quote: null },
  }, { modelPreset: "mock", groundingVerified: true });

  // Q_4: brand_only, os_update negative -> 必须计入 Q6
  await persistExtraction(sql, rows[3]!, {
    detected_lang: "fr",
    title_zh: "系统更新慢",
    summary_zh: "希望加快系统更新",
    sentiment: "negative",
    sentiment_score: -0.7,
    journey_stage: "post_purchase",
    aspects: [],
    next_gen_requests: [],
    brand_pillar_tags: [
      { pillar: "os_update", polarity: "negative", evidence_quote: "faster Android security updates" },
    ],
    competitor_gap_signal: { is_unmet_need: false, gap_topic_key: null, gap_summary_zh: null, evidence_quote: null },
  }, { modelPreset: "mock", groundingVerified: true });

  await rebuildVocDailyMetrics(sql);

  const app = Fastify();
  registerVocRoutes(app);

  const ovRes = await app.inject({ method: "GET", url: "/api/voc/overview" });
  const ov = ovRes.json() as VocOverviewResponse;
  assert.equal(ov.meta.hasDemoData, false);
  assert.equal(ov.meta.demoMentionsCount, 0);

  const qRes = await app.inject({ method: "GET", url: "/api/voc/questions?minRecurrenceSamples=2" });
  assert.equal(qRes.statusCode, 200);
  const q = qRes.json() as VocQuestionsResponse;

  // SQL 一致性核验（受控主题键自动归并）
  assert.equal(q.q1ProsCons.denominator, 4);
  assert.equal(q.q1ProsCons.pros[0]?.issueKey, "battery_life");
  assert.equal(q.q1ProsCons.pros[0]?.count, 1);
  assert.equal(q.q1ProsCons.cons[0]?.issueKey, "weight_bulk");
  assert.equal(q.q1ProsCons.cons[0]?.count, 2);
  assert.equal(q.q1ProsCons.cons[0]?.lowSample, true);

  assert.equal(q.q2NextGen.improve[0]?.featureKey, "weight_bulk");
  assert.equal(q.q2NextGen.improve[0]?.count, 2);
  assert.equal(q.q2NextGen.improve[0]?.postPurchaseCount, 2);
  assert.equal(q.q2NextGen.add[0]?.featureKey, "battery_life");

  // Q3 购前关注（1/1=100%）与购后不满（2/2=100%）占比持平，差值 0pp < 5pp -> 不误标 expectationGap
  assert.equal(q.q3Journey.prePurchaseFocus[0]?.issueKey, "weight_bulk");
  assert.equal(q.q3Journey.prePurchaseFocus[0]?.expectationGap, false);
  assert.equal(q.q3Journey.postPurchasePain[0]?.issueKey, "weight_bulk");
  assert.equal(q.q3Journey.postPurchasePain[0]?.expectationGap, false);

  // Q4 跨国跨平台复发：weight_bulk 在 DE(Amazon) + US(Reddit) 出现 -> >=2国 && >=2平台
  assert.equal(q.q4Recurrence.items.length, 1);
  assert.equal(q.q4Recurrence.items[0]?.issueKey, "weight_bulk");
  assert.equal(q.q4Recurrence.items[0]?.countryCount, 2);
  assert.equal(q.q4Recurrence.items[0]?.platformCount, 2);

  // Q6 品牌五维：包含 brand_only 的 os_update 负面
  const osCard = q.q6BrandPillars.pillars.find((p) => p.pillar === "os_update");
  assert.equal(osCard?.negative, 1);
  assert.equal(osCard?.total, 1);
  assert.equal(osCard?.netSentiment, -100);
  assert.equal(osCard?.lowSample, true);

  // 2) 写入一条演示批次样本，验证 hasDemoData 立即变 true
  await ingestFeedbackBatch(sql, {
    ingestMode: "ecom_export",
    sourceId: "demo-check",
    items: [{ ...items[0]!, sourceUrl: "https://example.org/demo/1", sourceItemId: "DEMO_1", rawMeta: { isDemo: true } }],
  });
  await rebuildVocDailyMetrics(sql);
  const ov2 = (await app.inject({ method: "GET", url: "/api/voc/overview" })).json() as VocOverviewResponse;
  assert.equal(ov2.meta.hasDemoData, true);
  assert.equal(ov2.meta.demoMentionsCount, 1);

  await app.close();
});
