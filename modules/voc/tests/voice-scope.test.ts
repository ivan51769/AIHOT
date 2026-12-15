import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { closeDb, sql } from "@aihot/backend/db";
import { seedModelCatalog } from "../catalog.ts";
import { rebuildVocDailyMetrics } from "../aggregate/metrics.ts";
import { queryVocOverview } from "../aggregate/query.ts";
import { queryVocQuestions } from "../aggregate/questions.ts";
import { persistExtraction, type FeedbackRowForExtract } from "../extract/runner.ts";
import { ingestFeedbackBatch } from "../ingest/store.ts";
import { classifyContentOrigin, type RawFeedbackInput } from "../ingest/types.ts";

before(async () => {
  await seedModelCatalog(sql);
});

after(() => closeDb());

test("brand official channels are excluded from all VoC stats and third-party media is excluded from Q1-Q6", async () => {
  const officialDoogee: RawFeedbackInput = {
    sourceTier: "L1",
    platform: "Doogee Official",
    channelCategory: "News",
    sourceUrl: "https://www.doogee.cc/blogs/news/doogee-v40-pro-launch",
    sourceItemId: "off_dg_1",
    countryCode: "GLOBAL",
    originalLang: "en",
    publishedAt: "2026-12-14T08:00:00Z",
    bodyOriginal: "Doogee V40 Pro officially launches with 5G and great battery.",
    ownerEntityId: "doogee",
    reachMetrics: { siteTier: "T2" },
  };
  const officialOukitel: RawFeedbackInput = {
    sourceTier: "L1",
    platform: "RSS",
    channelCategory: "News",
    sourceUrl: "https://www.oukitel.com/blogs/news/oukitel-wp35-release",
    sourceItemId: "off_ok_1",
    countryCode: "GLOBAL",
    originalLang: "en",
    publishedAt: "2026-12-14T09:00:00Z",
    bodyOriginal: "Oukitel WP35 is now available worldwide.",
    reachMetrics: { siteTier: "T2" },
  };
  const thirdPartyMedia: RawFeedbackInput = {
    sourceTier: "L1",
    platform: "GSMArena",
    channelCategory: "News",
    sourceUrl: "https://www.gsmarena.com/ulefone_armor_28_ultra_review-news-99999.php",
    sourceItemId: "media_1",
    countryCode: "GLOBAL",
    originalLang: "en",
    publishedAt: "2026-12-14T10:00:00Z",
    bodyOriginal: "Ulefone Armor 28 Ultra hands-on review highlights thermal camera.",
    reachMetrics: { siteTier: "T1" },
  };
  const realUgc: RawFeedbackInput = {
    sourceTier: "L1",
    platform: "Reddit",
    channelCategory: "Reddit/论坛",
    sourceUrl: "https://www.reddit.com/r/ruggedphones/comments/ugc1/armor28/",
    sourceItemId: "ugc_1",
    countryCode: "US",
    originalLang: "en",
    authorName: "real_buyer",
    publishedAt: "2026-12-14T11:00:00Z",
    bodyOriginal: "My Ulefone Armor 28 Ultra battery lasts 4 days easily in the mountains.",
    reachMetrics: { score: 20, numComments: 5, isMainPost: true },
  };

  assert.equal(classifyContentOrigin(officialDoogee), "brand_official");
  assert.equal(classifyContentOrigin(officialOukitel), "brand_official");
  assert.equal(classifyContentOrigin(thirdPartyMedia), "third_party_media");
  assert.equal(classifyContentOrigin(realUgc), "ugc");

  const batch = await ingestFeedbackBatch(sql, {
    ingestMode: "rss",
    sourceId: "scope-verify",
    items: [officialDoogee, officialOukitel, thirdPartyMedia, realUgc],
  });
  assert.equal(batch.insertedRows, 4);

  // 即使强制给媒体和官方写了抽取结果，6 问与 7 图也必须按口径严格隔离
  const rows = await sql<FeedbackRowForExtract[]>`
    SELECT id, platform, channel_category, country_code, original_lang, published_at,
           title_original, body_original, brand, model_id
    FROM voc_feedback_raw WHERE batch_id = ${batch.batchId}
  `;
  for (const r of rows) {
    await persistExtraction(sql, r, {
      detected_lang: "en",
      title_zh: "测试标题",
      summary_zh: "测试摘要",
      sentiment: "positive",
      sentiment_score: 0.8,
      journey_stage: "post_purchase",
      aspects: [{ dimension: "battery_charging", polarity: "positive", issue_key: "battery_long", label_zh: "续航强", evidence_quote: r.body_original.slice(0, 16) }],
      next_gen_requests: [],
      brand_pillar_tags: [{ pillar: "product_quality", polarity: "positive", evidence_quote: r.body_original.slice(0, 16) }],
      competitor_gap_signal: { is_unmet_need: true, gap_topic_key: "gap_test", gap_summary_zh: "差距测试", evidence_quote: r.body_original.slice(0, 16) },
    }, { modelPreset: "mock", groundingVerified: true });
  }

  await rebuildVocDailyMetrics(sql);

  // 1) 7 图总览：只包含 1 条第三方媒体(News) + 1 条真实 UGC(Reddit) = 2 条；2 条品牌官方动态绝不计入！
  const overview = await queryVocOverview(sql, { granularity: "day" });
  assert.equal(overview.meta.totalMentions, 2);
  assert.equal(overview.meta.officialNewsCount, 2);
  const doogeeSov = overview.shareOfVoice.total.find((b) => b.brand === "doogee");
  const oukitelSov = overview.shareOfVoice.total.find((b) => b.brand === "oukitel");
  assert.equal(doogeeSov?.mentions, 0);
  assert.equal(oukitelSov?.mentions, 0);

  // 2) 6 问与 Q5 差距矩阵：严格限定 UGC，只包含 1 条 Reddit，排除 2 条官方 + 1 条第三方媒体！
  const questions = await queryVocQuestions(sql, {});
  assert.equal(questions.meta.analyzedAllCount, 1);
  assert.equal(questions.q1ProsCons.denominator, 1);
  assert.equal(questions.q5CompetitorGap.items.length, 0);
});
