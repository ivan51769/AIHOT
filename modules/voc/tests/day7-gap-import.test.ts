import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import Fastify from "fastify";
import { closeDb, sql } from "@aihot/backend/db";
import { seedModelCatalog } from "../catalog.ts";
import { rebuildVocDailyMetrics } from "../aggregate/metrics.ts";
import type { VocOverviewResponse } from "../aggregate/query.ts";
import type { VocQuestionsResponse } from "../aggregate/questions.ts";
import { persistExtraction, type FeedbackRowForExtract } from "../extract/runner.ts";
import { parseSocialCsv, SOCIAL_CSV_TEMPLATE } from "../ingest/social-csv.ts";
import { ingestFeedbackBatch } from "../ingest/store.ts";
import { registerVocRoutes } from "../server.ts";

before(async () => {
  await seedModelCatalog(sql);
});

after(() => closeDb());

test("Day 7 50 mixed Facebook/Instagram/TikTok rows validate & dedupe in <30s and route 100% to Social media", async () => {
  const platforms = ["Facebook", "Instagram", "TikTok"] as const;
  const brands = [
    { brand: "Ulefone", model: "Armor 28 Ultra" },
    { brand: "RugOne", model: "Xever 7" },
    { brand: "Blackview", model: "BV9300 Pro" },
    { brand: "Oukitel", model: "WP35" },
    { brand: "Doogee", model: "V40 Pro" },
  ] as const;

  const lines: string[] = [
    "platform,source_url,published_date,brand,country_or_lang,original_text,model_hint,author_name,views,likes,comments",
  ];
  for (let i = 0; i < 50; i++) {
    const plat = platforms[i % platforms.length]!;
    const bm = brands[i % brands.length]!;
    const day = String(1 + (i % 14)).padStart(2, "0");
    lines.push(
      `${plat},https://social.example.org/${plat.toLowerCase()}/post_${i},2026-12-${day},${bm.brand},DE,"${bm.brand} ${bm.model} social comment #${i} with strong battery.",${bm.model},user_${i},${1000 + i * 20},${15 + i},${2 + (i % 5)}`,
    );
  }

  const t0 = performance.now();
  const parsed = parseSocialCsv(lines.join("\n"), { isSample: true });
  assert.equal(parsed.totalRows, 50);
  assert.equal(parsed.errors.length, 0);
  assert.equal(parsed.items.length, 50);

  const receipt = await ingestFeedbackBatch(sql, {
    ingestMode: "manual_csv",
    sourceId: "sample-social-50",
    fileName: "social-50.csv",
    items: parsed.items,
  });
  await rebuildVocDailyMetrics(sql);
  const elapsedMs = performance.now() - t0;

  assert.equal(receipt.insertedRows, 50);
  assert.equal(receipt.dedupedRows, 0);
  assert.ok(elapsedMs < 30_000, `50-row import took ${elapsedMs.toFixed(0)}ms, expected < 30000ms`);

  // 重放同 50 条 -> 去重 50 条、新增 0 条
  const replay = await ingestFeedbackBatch(sql, {
    ingestMode: "manual_csv",
    sourceId: "sample-social-50",
    items: parsed.items,
  });
  assert.equal(replay.insertedRows, 0);
  assert.equal(replay.dedupedRows, 50);

  // 验证 7 图 Share of Voice 将 50 条 100% 归入 Social media（non_social = 0）
  const app = Fastify();
  registerVocRoutes(app);
  const ov = (await app.inject({ method: "GET", url: "/api/voc/overview" })).json() as VocOverviewResponse;
  const socialSum = ov.shareOfVoice.social.reduce((s, r) => s + r.mentions, 0);
  const nonSocialSum = ov.shareOfVoice.non_social.reduce((s, r) => s + r.mentions, 0);
  assert.equal(socialSum, 50);
  assert.equal(nonSocialSum, 0);
  assert.equal(ov.meta.hasDemoData, true);

  // 验证模板下载接口可用
  const tplRes = await app.inject({ method: "GET", url: "/api/voc/import/template" });
  assert.equal(tplRes.statusCode, 200);
  assert.equal(tplRes.body, SOCIAL_CSV_TEMPLATE);

  // 验证历史中文表头 TSV 解析
  const histTsv = [
    "平台\t原帖链接\t发布日期\t品牌\t国家/语种\t原始评论\t型号",
    "Facebook\thttps://fb.example.org/h1\t2026-11-10\tDoogee\t德国\tDoogee V40 Pro 电池很耐用\tV40 Pro",
  ].join("\n");
  const histParsed = parseSocialCsv(histTsv, { isHistorical: true, isSample: true });
  assert.equal(histParsed.errors.length, 0);
  assert.equal(histParsed.items.length, 1);
  assert.equal(histParsed.items[0]!.countryCode, "DE");

  await app.close();
});

test("Day 7 Q5 competitor gap matrix aggregates Blackview/Oukitel/Doogee gaps against Ulefone baseline", async () => {
  const rows = await sql<FeedbackRowForExtract[]>`
    SELECT id, platform, channel_category, country_code, original_lang, published_at,
           title_original, body_original, brand, model_id
    FROM voc_feedback_raw
    WHERE brand IN ('blackview', 'oukitel', 'doogee')
    ORDER BY published_at DESC
    LIMIT 6
  `;
  assert.ok(rows.length >= 3);

  for (const r of rows) {
    await persistExtraction(
      sql,
      r,
      {
        detected_lang: "de",
        title_zh: "竞品激光测距卖点",
        summary_zh: "竞品用户称赞内置激光测距功能",
        sentiment: "positive",
        sentiment_score: 0.85,
        journey_stage: "post_purchase",
        aspects: [
          {
            dimension: "accessories_ecosystem",
            polarity: "positive",
            issue_key: "laser_rangefinder",
            label_zh: "内置激光测距仪",
            evidence_quote: r.body_original.slice(0, 18),
          },
        ],
        next_gen_requests: [],
        brand_pillar_tags: [],
        competitor_gap_signal: {
          is_unmet_need: true,
          gap_topic_key: "laser_rangefinder",
          gap_summary_zh: "内置激光测距仪",
          evidence_quote: r.body_original.slice(0, 18),
        },
      },
      { modelPreset: "mock", groundingVerified: true },
    );
  }

  const app = Fastify();
  registerVocRoutes(app);
  const qRes = await app.inject({ method: "GET", url: "/api/voc/questions" });
  const q = qRes.json() as VocQuestionsResponse;
  const laser = q.q5CompetitorGap.items.find((i) => i.topicKey === "ports_hardware_io");
  assert.ok(laser, "expected ports_hardware_io (canonicalized from laser_rangefinder) in Q5 competitor gap matrix");
  assert.ok(laser.totalCompetitorMentions >= 3);
  assert.equal(laser.ownPositiveCount, 0);
  await app.close();
});
