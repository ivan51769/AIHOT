import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import { closeDb, sql } from "@aihot/backend/db";
import { BudgetExceededError } from "@aihot/backend/providers/receipts";
import { seedModelCatalog } from "../catalog.ts";
import { isGroundedQuote, verifyExtractionGrounding } from "../extract/grounding.ts";
import { extractAndPersistFeedback, type FeedbackRowForExtract } from "../extract/runner.ts";
import type { VocExtraction } from "../extract/schema.ts";
import { ingestFeedbackBatch } from "../ingest/store.ts";
import type { RawFeedbackInput } from "../ingest/types.ts";

let server: Server;
let baseUrl = "";
let serverMode: "normal" | "hallucinate_once" | "hallucinate_always" = "normal";
let callCount = 0;

function extractOriginalTextFromPrompt(userMsg: string): string {
  const marker = "Original Text:\n";
  const idx = userMsg.indexOf(marker);
  if (idx < 0) return userMsg;
  const rest = userMsg.slice(idx + marker.length);
  const corrIdx = rest.indexOf("\n\nCORRECTION REQUIRED:");
  return (corrIdx >= 0 ? rest.slice(0, corrIdx) : rest).trim();
}

function buildMockExtraction(originalText: string, lang: string, hallucinate: boolean): VocExtraction {
  const words = originalText.split(/\s+/).filter(Boolean);
  const verbatimQuote = words.slice(0, Math.min(6, words.length)).join(" ");
  const quote = hallucinate ? "FABRICATED QUOTE NOT IN ORIGINAL" : verbatimQuote;
  const isNeg = /heavy|schwer|lourd|pesante|pesado|broken|kaputt|cassé|rotto|roto/i.test(originalText);
  return {
    detected_lang: lang,
    title_zh: `${lang.toUpperCase()} 样本结构化标题`,
    summary_zh: `多语种样本摘要（${lang}）`,
    sentiment: isNeg ? "mixed" : "positive",
    sentiment_score: isNeg ? 0.15 : 0.78,
    journey_stage: "post_purchase",
    aspects: [
      {
        dimension: "battery_charging",
        polarity: "positive",
        issue_key: "battery_long_life",
        label_zh: "续航表现出色",
        evidence_quote: quote,
      },
    ],
    next_gen_requests: [
      {
        action: "improve",
        feature_key: "reduce_weight",
        feature_zh: "减轻机身重量",
        evidence_quote: quote,
      },
    ],
    brand_pillar_tags: [
      {
        pillar: "product_quality",
        polarity: "positive",
        evidence_quote: quote,
      },
    ],
    competitor_gap_signal: {
      is_unmet_need: false,
      gap_topic_key: null,
      gap_summary_zh: null,
      evidence_quote: null,
    },
  };
}

before(async () => {
  await seedModelCatalog(sql);
  server = createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    const body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as {
      messages?: Array<{ role: string; content: string }>;
    };
    const userMsg = body.messages?.find((m) => m.role === "user")?.content ?? "";
    const originalText = extractOriginalTextFromPrompt(userMsg);
    const langMatch = /Lang:\s*([a-z]+)/i.exec(userMsg);
    const lang = langMatch?.[1] ?? "en";
    callCount++;

    const isRetry = userMsg.includes("CORRECTION REQUIRED:");
    const hallucinate =
      serverMode === "hallucinate_always" ||
      (serverMode === "hallucinate_once" && !isRetry);

    const payload = buildMockExtraction(originalText, lang, hallucinate);
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify({
        id: `mock_${callCount}`,
        model: "mock-flash",
        choices: [{ message: { role: "assistant", content: JSON.stringify(payload) } }],
        usage: { prompt_tokens: 420, completion_tokens: 180, total_tokens: 600 },
      }),
    );
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${addr.port}/v1`;
  process.env.MODEL_CALLS_ENABLED = "true";
  process.env.LLM_BASE_URL = baseUrl;
  process.env.LLM_API_KEY = "test-local-key";
  process.env.LLM_MODEL = "mock-flash";
});

after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await closeDb();
});

test("grounding verifier rejects hallucinated evidence_quote and retries once to recover", async () => {
  const sample: RawFeedbackInput = {
    sourceTier: "L2",
    platform: "Amazon DE",
    channelCategory: "Amazon/电商评论",
    sourceUrl: "https://www.amazon.de/gp/customer-reviews/GROUND_1",
    sourceItemId: "GROUND_1",
    countryCode: "DE",
    originalLang: "de",
    authorName: "hans",
    publishedAt: "2026-12-13T10:00:00Z",
    bodyOriginal: "Der Akku vom Ulefone Armor 28 Ultra hält locker 4 Tage durch, aber das Gerät ist schwer.",
  };
  const receipt = await ingestFeedbackBatch(sql, { ingestMode: "ecom_export", items: [sample] });
  const [row] = await sql<FeedbackRowForExtract[]>`
    SELECT id, platform, channel_category, country_code, original_lang, published_at,
           title_original, body_original, brand, model_id
    FROM voc_feedback_raw WHERE id = ${receipt.insertedIds[0]!}
  `;

  // 1) 纯单元测试：幻觉引文必须被 verifyExtractionGrounding 拒收
  const bad = verifyExtractionGrounding(row!.body_original, buildMockExtraction(row!.body_original, "de", true));
  assert.equal(bad.allGrounded, false);
  assert.equal(bad.rejectedCount, 3);
  assert.equal(bad.sanitized.aspects.length, 0);

  // 2) 首次返回幻觉 -> 自动重试 1 次后恢复并落库
  serverMode = "hallucinate_once";
  const recovered = await extractAndPersistFeedback(sql, row!);
  assert.equal(recovered.status, "saved");
  assert.equal(recovered.groundingVerified, true);
  assert.equal(recovered.savedTagCount, 3);

  // 3) 持续返回幻觉且开启 strictRejectOnAnyUnverified -> 拒收
  const sample2: RawFeedbackInput = {
    ...sample,
    sourceUrl: "https://www.amazon.de/gp/customer-reviews/GROUND_2",
    sourceItemId: "GROUND_2",
    bodyOriginal: "Ulefone Armor 28 Ultra hat eine tolle Nachtsichtkamera aber ist etwas schwer.",
  };
  const r2 = await ingestFeedbackBatch(sql, { ingestMode: "ecom_export", items: [sample2] });
  const [row2] = await sql<FeedbackRowForExtract[]>`
    SELECT id, platform, channel_category, country_code, original_lang, published_at,
           title_original, body_original, brand, model_id
    FROM voc_feedback_raw WHERE id = ${r2.insertedIds[0]!}
  `;
  serverMode = "hallucinate_always";
  const rejected = await extractAndPersistFeedback(sql, row2!, { strictRejectOnAnyUnverified: true });
  assert.equal(rejected.status, "rejected_grounding");
  assert.equal(rejected.savedTagCount, 0);
  serverMode = "normal";
});

test("100 multilingual samples (en/de/fr/es/it) achieve >=98% structured success, 100% grounded tags, and receipts recorded", async () => {
  serverMode = "normal";
  const templates: ReadonlyArray<{ lang: string; country: string; model: string; text: (i: number) => string }> = [
    { lang: "en", country: "US", model: "Ulefone Armor 28 Ultra", text: (i) => `Ulefone Armor 28 Ultra sample #${i} has great battery life for camping, though slightly heavy.` },
    { lang: "de", country: "DE", model: "RugOne Xever 7", text: (i) => `RugOne Xever 7 Test #${i}: Der Akku hält tagelang durch und das Gehäuse ist sehr robust.` },
    { lang: "fr", country: "FR", model: "Blackview BV9300 Pro", text: (i) => `Blackview BV9300 Pro avis #${i}: Autonomie excellente mais le téléphone est un peu lourd.` },
    { lang: "es", country: "ES", model: "Oukitel WP35", text: (i) => `Oukitel WP35 reseña #${i}: Batería increíble y diseño delgado para un móvil rugerizado.` },
    { lang: "it", country: "IT", model: "Doogee V40 Pro", text: (i) => `Doogee V40 Pro recensione #${i}: Ottima resistenza agli urti e buona fotocamera notturna.` },
  ];

  const items: RawFeedbackInput[] = [];
  for (let i = 0; i < 100; i++) {
    const tpl = templates[i % templates.length]!;
    items.push({
      sourceTier: "L2",
      platform: `Amazon ${tpl.country}`,
      channelCategory: "Amazon/电商评论",
      sourceUrl: `https://www.amazon.com/gp/customer-reviews/MULTI100_${i}`,
      sourceItemId: `MULTI100_${i}`,
      countryCode: tpl.country,
      originalLang: tpl.lang,
      authorName: `reviewer_${i}`,
      publishedAt: new Date(Date.UTC(2026, 11, 1 + (i % 14), 10, 0, 0)),
      bodyOriginal: tpl.text(i),
      reachMetrics: { helpfulVotes: i % 5 },
    });
  }

  const batch = await ingestFeedbackBatch(sql, { ingestMode: "ecom_export", sourceId: "stress-100", items });
  assert.equal(batch.insertedRows, 100);

  const rows = await sql<FeedbackRowForExtract[]>`
    SELECT id, platform, channel_category, country_code, original_lang, published_at,
           title_original, body_original, brand, model_id
    FROM voc_feedback_raw WHERE batch_id = ${batch.batchId}
  `;
  assert.equal(rows.length, 100);

  let succeeded = 0;
  for (const row of rows) {
    const res = await extractAndPersistFeedback(sql, row);
    if (res.status === "saved") succeeded++;
  }
  const successRate = succeeded / rows.length;
  assert.ok(successRate >= 0.98, `expected >= 98% success rate, got ${(successRate * 100).toFixed(1)}%`);

  // 验证 100% 落库标签均可回溯到原文子串
  const savedTags = await sql<{ evidence_quote: string; body_original: string; title_original: string | null }[]>`
    SELECT t.evidence_quote, r.body_original, r.title_original
    FROM voc_feedback_tags t
    JOIN voc_feedback_raw r ON r.id = t.feedback_id
    WHERE r.batch_id = ${batch.batchId}
  `;
  assert.ok(savedTags.length >= 300);
  for (const tag of savedTags) {
    const full = tag.title_original ? `${tag.title_original}\n${tag.body_original}` : tag.body_original;
    assert.ok(isGroundedQuote(full, tag.evidence_quote), `ungrounded tag persisted: ${tag.evidence_quote}`);
  }

  // 验证 providers/receipts.ts 完整记账
  const [receiptStats] = await sql<{ cnt: number; with_usage: number }[]>`
    SELECT count(*)::int AS cnt,
           count(*) FILTER (WHERE usage IS NOT NULL)::int AS with_usage
    FROM receipts
    WHERE purpose = 'voc.extract' AND status = 'received'
  `;
  assert.ok((receiptStats?.cnt ?? 0) >= 100);
  assert.ok((receiptStats?.with_usage ?? 0) >= 100);
});

test("budget circuit breaker stops voc.extract when service budget limit is 0", async () => {
  await sql`
    INSERT INTO budgets (service, per_minute, per_hour, per_day)
    VALUES ('llm', 0, 0, 0)
    ON CONFLICT (service) DO UPDATE SET per_minute = 0, per_hour = 0, per_day = 0
  `;
  const row: FeedbackRowForExtract = {
    id: "voc_budget_probe",
    platform: "Reddit",
    channel_category: "Reddit/论坛",
    country_code: "US",
    original_lang: "en",
    published_at: "2026-12-14T10:00:00Z",
    title_original: null,
    body_original: "Ulefone Armor 28 Ultra budget circuit test.",
    brand: "ulefone",
    model_id: "ulefone:armor-28-ultra",
  };
  await assert.rejects(() => extractAndPersistFeedback(sql, row), BudgetExceededError);
});
