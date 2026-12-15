import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { closeDb, sql } from "@aihot/backend/db";
import { loadHubStatus } from "@aihot/backend/site/hub-status";
import { seedModelCatalog } from "../catalog.ts";
import { rebuildVocDailyMetrics } from "../aggregate/metrics.ts";
import { ingestFeedbackBatch } from "../ingest/store.ts";
import { buildVocFeishuCard, pushVocReportToFeishu } from "../report/feishu.ts";
import { generateVocReport, listVocReports } from "../report/generator.ts";

before(async () => {
  await seedModelCatalog(sql);
});

after(() => closeDb());

test("Day 8 daily/weekly/monthly reports generate with restrained low-sample wording, Feishu disabled by default, and hub status includes voc", async () => {
  await ingestFeedbackBatch(sql, {
    ingestMode: "api",
    sourceId: "day8-test",
    items: [
      {
        sourceTier: "L1",
        platform: "Reddit",
        channelCategory: "Reddit/论坛",
        sourceUrl: "https://www.reddit.com/r/ruggedphones/comments/d8_1/armor28/",
        sourceItemId: "d8_1",
        countryCode: "US",
        originalLang: "en",
        authorName: "d8_user",
        publishedAt: "2026-12-14T09:00:00Z",
        bodyOriginal: "Ulefone Armor 28 Ultra battery is impressive for 4-day hiking.",
      },
      {
        sourceTier: "L2",
        platform: "Amazon DE",
        channelCategory: "Amazon/电商评论",
        sourceUrl: "https://www.amazon.de/gp/customer-reviews/d8_pending",
        sourceItemId: "d8_pending",
        countryCode: "DE",
        originalLang: "de",
        authorName: "d8_p",
        publishedAt: "2026-12-14T10:00:00Z",
        bodyOriginal: "Gutes Handy.",
        mixedListingSuspected: true,
      },
    ],
  });
  await rebuildVocDailyMetrics(sql);

  const now = new Date("2026-12-15T00:00:00Z");
  const daily = await generateVocReport(sql, "daily", { now });
  const weekly = await generateVocReport(sql, "weekly", { now });
  const monthly = await generateVocReport(sql, "monthly", { now });

  assert.equal(daily.periodType, "daily");
  assert.equal(weekly.periodType, "weekly");
  assert.equal(monthly.periodType, "monthly");
  assert.equal(daily.lowSample, true);
  assert.match(daily.summaryMd, /低样本/);
  assert.match(daily.summaryMd, /https:\/\/www\.reddit\.com\/r\/ruggedphones\/comments\/d8_1\/armor28/);

  const listed = await listVocReports(sql, 10);
  assert.equal(listed.length, 3);

  // 飞书推送默认关闭（未设 VOC_FEISHU_PUSH_ENABLED=true）
  delete process.env.VOC_FEISHU_PUSH_ENABLED;
  const pushRes = await pushVocReportToFeishu(sql, daily);
  assert.deepEqual(pushRes, { pushed: false, reason: "disabled" });
  const card = buildVocFeishuCard(weekly, "https://intel.example.com");
  assert.equal(card.msg_type, "interactive");
  assert.match(card.card.header.title.content, /周报/);

  // /api/hub/status 接入 voc 健康状态
  process.env.HUB_STATUS_KEY = "test-hub-status-key-1234567890";
  const status = await loadHubStatus(process.env.HUB_STATUS_KEY);
  assert.ok(status && "voc" in status && status.voc);
  assert.equal(status.voc.totalConfirmed, 1);
  assert.equal(status.voc.pendingCount, 1);
  assert.equal(status.voc.healthy, true);
  assert.ok(status.voc.lastReportAt !== null);
});
