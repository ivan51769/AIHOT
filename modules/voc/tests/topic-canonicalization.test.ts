import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { closeDb, sql } from "@aihot/backend/db";
import { seedModelCatalog } from "../catalog.ts";
import { queryVocQuestions, recanonicalizeExistingTags } from "../aggregate/questions.ts";
import { persistExtraction, type FeedbackRowForExtract } from "../extract/runner.ts";
import { canonicalizeTopic } from "../extract/topics.ts";
import { ingestFeedbackBatch } from "../ingest/store.ts";

before(async () => {
  await seedModelCatalog(sql);
});

after(() => closeDb());

test("synonymous expressions canonicalize to the same controlled topic key and sum counts", async () => {
  // 1) 同义词纯单测：耐用/抗摔/水泥地/背板/bombproof 全部归并到 durability_rugged
  for (const [key, label] of [
    ["bombproof_durability", "坚固耐用"],
    ["drop_resistant", "抗摔耐用"],
    ["extreme_waterproof", "极限耐摔耐水"],
    ["concrete_drop_safe", "跌落水泥地无碍"],
    ["back_material_durability", "背板耐用"],
  ]) {
    const c = canonicalizeTopic(key, label);
    assert.equal(c.topicKey, "durability_rugged", `expected durability_rugged for ${key}/${label}, got ${c.topicKey}`);
    assert.equal(c.topicLabelZh, "耐用与抗摔防水");
  }

  // 2) GrapheneOS / Lineage OS 归并到 open_os_flashing
  for (const [key, label] of [
    ["graphene_os_option", "提供 GrapheneOS 等开放系统选项"],
    ["support_gos", "支持 GrapheneOS（GOS）"],
    ["custom_rom_support", "支持 Lineage OS 等自定义系统"],
  ]) {
    const c = canonicalizeTopic(key, label);
    assert.equal(c.topicKey, "open_os_flashing");
  }

  // 3) 端到端入库：3 条不同同义表述入库后在 Q1/Q2/Q5 必须合并计数 = 3（不再各占 1 条）
  const batch = await ingestFeedbackBatch(sql, {
    ingestMode: "api",
    sourceId: "canon-test",
    items: [
      {
        sourceTier: "L1", platform: "Hacker News", channelCategory: "Reddit/论坛",
        sourceUrl: "https://news.ycombinator.com/item?id=c1", sourceItemId: "c1",
        countryCode: "US", originalLang: "en", authorName: "a1", publishedAt: "2026-12-12T10:00:00Z",
        bodyOriginal: "Ulefone Armor 28 Ultra back rubber held up well after concrete drops.",
      },
      {
        sourceTier: "L1", platform: "Hacker News", channelCategory: "Reddit/论坛",
        sourceUrl: "https://news.ycombinator.com/item?id=c2", sourceItemId: "c2",
        countryCode: "DE", originalLang: "en", authorName: "a2", publishedAt: "2026-12-13T10:00:00Z",
        bodyOriginal: "Ulefone Armor 28 Ultra is bombproof and withstands drops easily, wish it supported GrapheneOS.",
      },
      {
        sourceTier: "L1", platform: "Hacker News", channelCategory: "Reddit/论坛",
        sourceUrl: "https://news.ycombinator.com/item?id=c3", sourceItemId: "c3",
        countryCode: "UK", originalLang: "en", authorName: "a3", publishedAt: "2026-12-14T10:00:00Z",
        bodyOriginal: "Blackview BV9300 Pro survived falling on concrete, please support Lineage OS or GOS.",
      },
    ],
  });

  const rows = await sql<FeedbackRowForExtract[]>`
    SELECT id, platform, channel_category, country_code, original_lang, published_at,
           title_original, body_original, brand, model_id
    FROM voc_feedback_raw WHERE batch_id = ${batch.batchId}
    ORDER BY published_at ASC
  `;

  await persistExtraction(sql, rows[0]!, {
    detected_lang: "en", title_zh: "背板耐用", summary_zh: "背板耐用", sentiment: "positive", sentiment_score: 0.8, journey_stage: "post_purchase",
    aspects: [{ dimension: "ruggedness_drop_water", polarity: "positive", issue_key: "back_material_durability", label_zh: "背板耐用", evidence_quote: "back rubber held up well" }],
    next_gen_requests: [], brand_pillar_tags: [], competitor_gap_signal: { is_unmet_need: false, gap_topic_key: null, gap_summary_zh: null, evidence_quote: null },
  }, { modelPreset: "mock", groundingVerified: true });

  await persistExtraction(sql, rows[1]!, {
    detected_lang: "en", title_zh: "抗摔", summary_zh: "抗摔且想要 GOS", sentiment: "positive", sentiment_score: 0.7, journey_stage: "post_purchase",
    aspects: [{ dimension: "ruggedness_drop_water", polarity: "positive", issue_key: "bombproof_durability", label_zh: "坚固耐用", evidence_quote: "bombproof and withstands drops" }],
    next_gen_requests: [{ action: "add", feature_key: "support_gos", feature_zh: "支持 GrapheneOS（GOS）", evidence_quote: "supported GrapheneOS" }],
    brand_pillar_tags: [], competitor_gap_signal: { is_unmet_need: false, gap_topic_key: null, gap_summary_zh: null, evidence_quote: null },
  }, { modelPreset: "mock", groundingVerified: true });

  await persistExtraction(sql, rows[2]!, {
    detected_lang: "en", title_zh: "水泥地抗摔", summary_zh: "想要开放系统", sentiment: "positive", sentiment_score: 0.8, journey_stage: "post_purchase",
    aspects: [{ dimension: "ruggedness_drop_water", polarity: "positive", issue_key: "concrete_drop_safe", label_zh: "跌落水泥地无碍", evidence_quote: "survived falling on concrete" }],
    next_gen_requests: [{ action: "add", feature_key: "graphene_os_option", feature_zh: "提供 GrapheneOS 等开放系统选项", evidence_quote: "support Lineage OS or GOS" }],
    brand_pillar_tags: [], competitor_gap_signal: { is_unmet_need: true, gap_topic_key: "open_os_custom", gap_summary_zh: "开放系统支持", evidence_quote: "support Lineage OS or GOS" },
  }, { modelPreset: "mock", groundingVerified: true });

  const q = await queryVocQuestions(sql, {});
  const durPro = q.q1ProsCons.pros.find((p) => p.issueKey === "durability_rugged");
  assert.ok(durPro);
  assert.equal(durPro.count, 2); // 2 条 Ulefone 同义优点合并为 2

  const openOsAdd = q.q2NextGen.add.find((r) => r.featureKey === "open_os_flashing");
  assert.ok(openOsAdd);
  assert.equal(openOsAdd.count, 2); // 2 条 GrapheneOS/GOS 需求合并为 2

  // 4) 验证历史遗留自由键可通过 recanonicalizeExistingTags 本地归并（不重调模型）
  await sql`UPDATE voc_feedback_tags SET issue_key = 'legacy_bombproof', label_zh = '抗摔耐用' WHERE feedback_id = ${rows[0]!.id}`;
  const rec = await recanonicalizeExistingTags(sql);
  assert.ok(rec.updated >= 1);
  const qAfter = await queryVocQuestions(sql, {});
  assert.equal(qAfter.q1ProsCons.pros.find((p) => p.issueKey === "durability_rugged")?.count, 2);
});
