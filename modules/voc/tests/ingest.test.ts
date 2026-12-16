import assert from "node:assert/strict";
import { after, test } from "node:test";
import { closeDb, sql } from "@aihot/backend/db";
import { seedModelCatalog } from "../catalog.ts";
import { parseAmazonExportCsv } from "../ingest/amazon-parser.ts";
import { attributeFeedback } from "../ingest/attribution.ts";
import {
  VOC_DEFAULT_SOURCES,
  fetchYouTubeComments,
  parseRedditListing,
  parseRssFeed,
  parseYouTubeCommentThreads,
} from "../ingest/l1-adapters.ts";
import { ingestFeedbackBatch } from "../ingest/store.ts";
import { computeTransparentReach, type RawFeedbackInput } from "../ingest/types.ts";
import { isBrandOfficialYouTubeChannel, syncYouTubeVoc } from "../ingest/youtube-sync.ts";

after(() => closeDb());

test("L1 VoC default sources are isolated with uses=['voc'] and YouTube reports missing credential cleanly", async () => {
  assert.ok(VOC_DEFAULT_SOURCES.length >= 5);
  for (const s of VOC_DEFAULT_SOURCES) {
    assert.deepEqual([...s.uses], ["voc"]);
    assert.equal(s.participation_mode, "isolated");
  }
  const res = await fetchYouTubeComments({ videoId: "dQw4w9WgXcQ", apiKey: "" });
  assert.deepEqual(res, { status: "missing_credential", envVar: "YOUTUBE_API_KEY" });
});

test("L1 Reddit, RSS, YouTube parsers and transparent Reach work without fabricating missing reach", () => {
  const reddit = parseRedditListing({
    data: {
      children: [
        {
          kind: "t3",
          data: {
            id: "r1",
            title: "Ulefone Armor 28 Ultra battery review",
            selftext: "Four days battery life on Armor 28 Ultra, heavy though.",
            permalink: "/r/ruggedphones/comments/r1/armor_28_ultra/",
            author: "hiker_de",
            created_utc: 1765700000,
            score: 42,
            num_comments: 15,
            subreddit: "ruggedphones",
          },
        },
        {
          kind: "t3",
          data: {
            id: "r_noise",
            title: "Best hiking boots 2026",
            selftext: "Looking for waterproof boots.",
            permalink: "/r/hiking/comments/r_noise/boots/",
          },
        },
      ],
    },
  });
  assert.equal(reddit.length, 1);
  assert.equal(reddit[0]!.channelCategory, "Reddit");
  const rReach = computeTransparentReach("Reddit", reddit[0]!.reachMetrics);
  assert.equal(rReach.reachBasis, "engagement_est");
  assert.equal(rReach.reachValue, (42 + 15 * 2) * 18);

  const rssXml = `<?xml version="1.0" encoding="UTF-8"?>
    <rss version="2.0"><channel>
      <item>
        <title>Doogee V40 Pro hands-on review</title>
        <link>https://www.gsmarena.com/doogee_v40_pro_review-news-12345.php</link>
        <description><![CDATA[Doogee V40 Pro packs 5G and durable build.]]></description>
        <pubDate>Mon, 14 Dec 2026 10:00:00 GMT</pubDate>
      </item>
      <item>
        <title>Unrelated laptop deal</title>
        <link>https://www.gsmarena.com/laptop-999.php</link>
        <description>No rugged phone mentioned here.</description>
      </item>
    </channel></rss>`;
  const rss = parseRssFeed(rssXml, { platform: "GSMArena", channelCategory: "News", siteTier: "T1" });
  assert.equal(rss.length, 1);
  assert.equal(rss[0]!.platform, "GSMArena");
  assert.equal(computeTransparentReach("News", rss[0]!.reachMetrics).reachValue, 5000);
  assert.deepEqual(computeTransparentReach("News", null), { reachValue: null, reachBasis: "unavailable" });

  const yt = parseYouTubeCommentThreads(
    {
      items: [
        {
          id: "c1",
          snippet: {
            videoId: "vid123",
            totalReplyCount: 3,
            topLevelComment: {
              id: "c1",
              snippet: {
                authorDisplayName: "TechDE",
                textOriginal: "RugOne Xever 7 looks awesome for outdoor camping!",
                likeCount: 10,
                publishedAt: "2026-12-14T12:00:00Z",
              },
            },
          },
        },
      ],
    },
    { videoId: "vid123", videoTitle: "RugOne Xever 7 Unboxing", videoViewCount: 50000 },
  );
  assert.equal(yt.length, 1);
  assert.equal(computeTransparentReach("YouTube", yt[0]!.reachMetrics).reachValue, 10 * 15 + 3 * 20);
  assert.deepEqual(computeTransparentReach("YouTube", {}), { reachValue: null, reachBasis: "unavailable" });
});

test("L2 Amazon 6-country multilingual CSV parser and idempotent ingestion yield 0 duplicates on replay", async () => {
  await seedModelCatalog(sql);
  const csv = [
    "marketplace,review_id,parent_asin,child_asin,variant,product_title,rating,helpful_votes,review_date,author,review_title,review_body",
    'US,R_US_1,P1,B0DT5A28U1,Armor 28 Ultra Black,Ulefone Armor 28 Ultra 5G,5,4,2026-12-10,alice,"Beast battery","My Ulefone Armor 28 Ultra lasts 4 days easily."',
    'DE,R_DE_1,P1,B0DT5A28DE,Armor 28 Ultra Schwarz,Ulefone Armor 28 Ultra 5G,4,2,2026-12-11,klaus,"Sehr robust","Der Akku vom Armor 28 Ultra hält locker 4 Tage durch."',
    'FR,R_FR_1,P2,C_BV9300,Blackview BV9300 Pro,Blackview BV9300 Pro,4,1,2026-12-11,pierre,"Bon autonomie","Le Blackview BV9300 Pro est solide mais lourd."',
    'UK,R_UK_1,P3,C_WP35,Oukitel WP35,Oukitel WP35 5G,5,0,2026-12-12,emma,"Slim rugged","Oukitel WP35 fits in my pocket well."',
    'IT,R_IT_1,P4,C_V40,Doogee V40 Pro,Doogee V40 Pro 5G,3,3,2026-12-12,marco,"Pesante","Doogee V40 Pro ha buona fotocamera ma pesa troppo."',
    'ES,R_ES_1,P5,C_X7,RugOne Xever 7,RugOne Xever 7,5,,2026-12-13,sofia,"Excelente","RugOne Xever 7 aguanta caídas sin problema."',
  ].join("\n");

  const parsed = parseAmazonExportCsv(csv);
  assert.equal(parsed.length, 6);
  assert.deepEqual(parsed.map((i) => i.countryCode), ["US", "DE", "FR", "UK", "IT", "ES"]);
  assert.deepEqual(parsed.map((i) => i.originalLang), ["en", "de", "fr", "en", "it", "es"]);

  const first = await ingestFeedbackBatch(sql, {
    ingestMode: "ecom_export",
    sourceId: "amazon-6-sites",
    fileName: "amz-export-20261215.csv",
    items: parsed,
  });
  assert.equal(first.totalRows, 6);
  assert.equal(first.insertedRows, 6);
  assert.equal(first.dedupedRows, 0);
  assert.equal(first.pendingRows, 0);

  // 重复导入（附带追踪参数 utm_source 变体）-> 新增必须为 0 条
  const replayed = parsed.map((item) => ({ ...item, sourceUrl: `${item.sourceUrl}?utm_source=export&ref=abc` }));
  const second = await ingestFeedbackBatch(sql, {
    ingestMode: "ecom_export",
    sourceId: "amazon-6-sites",
    fileName: "amz-export-20261215.csv",
    items: replayed,
  });
  assert.equal(second.insertedRows, 0);
  assert.equal(second.dedupedRows, 6);
});

test("20 regression cases (mixed ASIN, multi-candidate, conflict, missing model) 100% route to pending", async () => {
  await seedModelCatalog(sql);

  const mk = (id: number, overrides: Partial<RawFeedbackInput>): RawFeedbackInput => ({
    sourceTier: "L2",
    platform: "Amazon US",
    channelCategory: "Amazon/电商评论",
    sourceUrl: `https://www.amazon.com/gp/customer-reviews/REG_${id}`,
    sourceItemId: `REG_${id}`,
    countryCode: "US",
    originalLang: "en",
    authorName: `user_${id}`,
    publishedAt: "2026-12-14T08:00:00Z",
    bodyOriginal: "Default review text",
    ...overrides,
  });

  const regressionCases: Array<{ name: string; input: RawFeedbackInput; expectedReason: string }> = [
    // 1-5: ASIN 混评
    { name: "explicit mixed listing flag", input: mk(1, { mixedListingSuspected: true, bodyOriginal: "Battery is great", productTitle: "Ulefone Armor 28 Ultra" }), expectedReason: "ASIN 混评" },
    { name: "multi-model listing title slash", input: mk(2, { productTitle: "Ulefone Armor 28 / 29 Rugged Phone", variantText: "Black 256GB", bodyOriginal: "Good screen and loud speaker." }), expectedReason: "ASIN 混评" },
    { name: "multi-model listing title two catalog hits", input: mk(3, { productTitle: "Blackview BV9300 Pro & BL9000 Pro", variantText: "Orange", bodyOriginal: "Stopped charging after a month." }), expectedReason: "ASIN 混评" },
    { name: "variant mentions two models", input: mk(4, { variantText: "Armor 28 Pro / Armor 28 Ultra", bodyOriginal: "Heavy but solid." }), expectedReason: "ASIN 混评" },
    { name: "accessory listing for brand", input: mk(5, { productTitle: "Case for Ulefone rugged series", variantText: "Black", bodyOriginal: "Fits nicely and protects corners." }), expectedReason: "ASIN 混评" },

    // 6-10: 多个候选型号
    { name: "body compares Armor 28 Ultra and BV9300 Pro", input: mk(6, { bodyOriginal: "Switched from Blackview BV9300 Pro to Ulefone Armor 28 Ultra, both have quirks." }), expectedReason: "多个候选型号" },
    { name: "body mentions WP35 and V40 Pro", input: mk(7, { sourceTier: "L1", platform: "Reddit", channelCategory: "Reddit", bodyOriginal: "Should I buy Oukitel WP35 or Doogee V40 Pro?" }), expectedReason: "多个候选型号" },
    { name: "body mentions RugOne Xever 7 and Xever 7 Pro", input: mk(8, { sourceTier: "L1", platform: "YouTube", channelCategory: "YouTube", bodyOriginal: "Comparing RugOne Xever 7 vs RugOne Xever 7 Pro thermal camera." }), expectedReason: "多个候选型号" },
    { name: "body mentions two brands without single model", input: mk(9, { sourceTier: "L1", platform: "Reddit", channelCategory: "Reddit", bodyOriginal: "Ulefone and Doogee both need faster Android security patches." }), expectedReason: "多个候选型号" },
    { name: "body names one model plus second brand", input: mk(10, { sourceTier: "L1", platform: "Reddit", channelCategory: "Reddit", bodyOriginal: "My Armor 28 Ultra is heavier than my old Blackview phone." }), expectedReason: "多个候选型号" },

    // 11-15: 型号归属冲突
    { name: "body Armor 24 conflicts with variant Armor 28 Ultra", input: mk(11, { variantText: "Armor 28 Ultra", bodyOriginal: "My Armor 24 flashlight stopped working." }), expectedReason: "型号归属冲突" },
    { name: "body V40 Pro conflicts with productTitle WP35", input: mk(12, { productTitle: "Oukitel WP35 5G", bodyOriginal: "This Doogee V40 Pro review is for the wrong listing." }), expectedReason: "型号归属冲突" },
    { name: "body BV9300 Pro conflicts with brandHint ulefone", input: mk(13, { brandHint: "ulefone", bodyOriginal: "Blackview BV9300 Pro has a bright camping light." }), expectedReason: "型号归属冲突" },
    { name: "context Armor 28 Ultra conflicts with body brand doogee", input: mk(14, { variantText: "Armor 28 Ultra", bodyOriginal: "I ordered Doogee and received a bulky phone." }), expectedReason: "型号归属冲突" },
    { name: "context Xever 7 conflicts with brandHint oukitel", input: mk(15, { modelHint: "RugOne Xever 7", brandHint: "oukitel", bodyOriginal: "Good grip in rain." }), expectedReason: "型号归属冲突" },

    // 16-20: 缺少具体型号
    { name: "ecommerce review brand only no model", input: mk(16, { brandHint: "ulefone", bodyOriginal: "Ulefone makes tough phones, battery lasts long." }), expectedReason: "缺少具体型号" },
    { name: "ecommerce review series only no exact model", input: mk(17, { bodyOriginal: "My Ulefone Armor phone USB port broke." }), expectedReason: "缺少具体型号" },
    { name: "reddit review no brand and no model", input: mk(18, { sourceTier: "L1", platform: "Reddit", channelCategory: "Reddit", bodyOriginal: "This 10500mAh phone drained overnight." }), expectedReason: "缺少具体型号" },
    { name: "invalid javascript URL rejected to pending", input: mk(19, { sourceUrl: "javascript:alert(1)", bodyOriginal: "Ulefone Armor 28 Ultra is great" }), expectedReason: "缺少具体型号" },
    { name: "empty body rejected to pending", input: mk(20, { bodyOriginal: "   ", modelHint: "Ulefone Armor 28 Ultra" }), expectedReason: "缺少具体型号" },
  ];

  assert.equal(regressionCases.length, 20);
  for (const tc of regressionCases) {
    const res = attributeFeedback(tc.input);
    assert.equal(res.attributionLevel, "pending", `case "${tc.name}" must be pending`);
    assert.equal(res.modelId, null, `case "${tc.name}" must not attach to any model`);
    assert.equal(res.pendingReason, tc.expectedReason, `case "${tc.name}" reason mismatch`);
  }

  // 写入数据库核验 20 条 100% 进 pending 且无一错归主推机型
  const receipt = await ingestFeedbackBatch(sql, {
    ingestMode: "ecom_export",
    sourceId: "regression-20",
    items: regressionCases.map((c) => c.input),
  });
  assert.equal(receipt.totalRows, 20);
  assert.equal(receipt.insertedRows, 20);
  assert.equal(receipt.pendingRows, 20);

  const misattributed = await sql<{ cnt: number }[]>`
    SELECT count(*)::int AS cnt FROM voc_feedback_raw
    WHERE batch_id = ${receipt.batchId} AND (attribution_level <> 'pending' OR model_id IS NOT NULL)
  `;
  assert.equal(misattributed[0]?.cnt, 0);
});

test("YouTube official channel detector isolates brand accounts without false positives", () => {
  assert.equal(isBrandOfficialYouTubeChannel("Ulefone Official"), "ulefone");
  assert.equal(isBrandOfficialYouTubeChannel("@UlefoneMobile"), "ulefone");
  assert.equal(isBrandOfficialYouTubeChannel("Blackview"), "blackview");
  assert.equal(isBrandOfficialYouTubeChannel("Oukitel Official"), "oukitel");
  assert.equal(isBrandOfficialYouTubeChannel("Doogee Global"), "doogee");
  assert.equal(isBrandOfficialYouTubeChannel("RugOne Official"), "rugone");

  assert.equal(isBrandOfficialYouTubeChannel("OSReviews"), null);
  assert.equal(isBrandOfficialYouTubeChannel("Tech Reviews Rugged"), null);
  assert.equal(isBrandOfficialYouTubeChannel("Ulefone Fan Club"), null);
  assert.equal(isBrandOfficialYouTubeChannel("RuggedPhoneTester"), null);
});

test("syncYouTubeVoc isolates official channels, enforces quota guardrails, and handles 403 quotaExceeded cleanly", async () => {
  await seedModelCatalog(sql);
  const fakeKey = "FAKE_YT_KEY_DO_NOT_ECHO";

  // 1) 正常离线闭环：1 个官方频道视频被隔离 + 1 个第三方评测视频下有 1 条真实评论 + 1 条官方账号回复
  const calls: string[] = [];
  const okRes = await syncYouTubeVoc(sql, {
    apiKey: fakeKey,
    queries: [{ brand: "ulefone", query: "Ulefone Armor review" }],
    maxQuotaUnits: 500,
    rebuildMetrics: false,
    httpGet: async (rawUrl) => {
      const u = new URL(rawUrl);
      calls.push(u.pathname);
      if (u.pathname.endsWith("/search")) {
        return {
          status: 200,
          text: JSON.stringify({
            items: [
              {
                id: { videoId: "vid_official_1" },
                snippet: {
                  title: "Ulefone Armor 28 Ultra Official Launch",
                  description: "Official promo video",
                  channelId: "ch_off",
                  channelTitle: "Ulefone Official",
                  publishedAt: "2026-12-15T10:00:00Z",
                },
              },
              {
                id: { videoId: "vid_ugc_1" },
                snippet: {
                  title: "Ulefone Armor 28 Ultra Honest Review",
                  description: "Independent review",
                  channelId: "ch_rev",
                  channelTitle: "OSReviews",
                  publishedAt: "2026-12-15T12:00:00Z",
                },
              },
            ],
          }),
        };
      }
      if (u.pathname.endsWith("/videos")) {
        return {
          status: 200,
          text: JSON.stringify({
            items: [
              {
                id: "vid_ugc_1",
                snippet: { title: "Ulefone Armor 28 Ultra Honest Review", defaultAudioLanguage: "en-US" },
                statistics: { viewCount: "42000" },
              },
            ],
          }),
        };
      }
      if (u.pathname.endsWith("/commentThreads")) {
        return {
          status: 200,
          text: JSON.stringify({
            items: [
              {
                id: "yt_c_real_1",
                snippet: {
                  videoId: "vid_ugc_1",
                  totalReplyCount: 2,
                  topLevelComment: {
                    id: "yt_c_real_1",
                    snippet: {
                      authorDisplayName: "OutdoorHiker99",
                      textOriginal: "Ulefone Armor 28 Ultra thermal camera works great on my hike, but it is quite heavy.",
                      likeCount: 12,
                      publishedAt: "2026-12-15T15:00:00Z",
                    },
                  },
                },
              },
              {
                id: "yt_c_off_1",
                snippet: {
                  videoId: "vid_ugc_1",
                  totalReplyCount: 0,
                  topLevelComment: {
                    id: "yt_c_off_1",
                    snippet: {
                      authorDisplayName: "@UlefoneOfficial",
                      textOriginal: "Thanks for reviewing Ulefone Armor 28 Ultra!",
                      likeCount: 5,
                      publishedAt: "2026-12-15T16:00:00Z",
                    },
                  },
                },
              },
            ],
          }),
        };
      }
      throw new Error(`Unexpected endpoint: ${u.pathname}`);
    },
  });

  assert.equal(okRes.status, "ok");
  assert.equal(okRes.quotaUsed, 102); // 100 search + 1 videos + 1 commentThreads
  assert.equal(okRes.officialVideosIsolated, 1);
  assert.equal(okRes.officialCommentsIsolated, 1);
  assert.equal(okRes.thirdPartyVideosScanned, 1);
  assert.equal(okRes.collectedItems, 3);
  assert.ok(okRes.receipt && okRes.receipt.insertedRows === 3);

  const stored = await sql<{ content_origin: string; cnt: number }[]>`
    SELECT COALESCE(raw_meta_json->>'contentOrigin', 'ugc') AS content_origin, count(*)::int AS cnt
    FROM voc_feedback_raw
    WHERE batch_id = ${okRes.receipt!.batchId}
    GROUP BY 1
  `;
  const byOrigin = Object.fromEntries(stored.map((r) => [r.content_origin, r.cnt]));
  assert.equal(byOrigin.brand_official, 2);
  assert.equal(byOrigin.ugc, 1);

  // 2) 遇 HTTP 403 quotaExceeded 优雅中止且错误信息绝不泄露明文 API Key
  const quotaRes = await syncYouTubeVoc(sql, {
    apiKey: fakeKey,
    queries: [
      { brand: "ulefone", query: "Ulefone Armor review" },
      { brand: "doogee", query: "Doogee V40 review" },
    ],
    rebuildMetrics: false,
    httpGet: async () => ({
      status: 403,
      text: JSON.stringify({ error: { errors: [{ reason: "quotaExceeded" }] } }),
    }),
  });
  assert.equal(quotaRes.status, "quota_exceeded");
  assert.equal(quotaRes.quotaExceeded, true);
  assert.equal(quotaRes.searchedQueries, 1);
  assert.ok(quotaRes.errors.every((e) => !e.includes(fakeKey)));
});
