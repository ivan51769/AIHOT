import assert from "node:assert/strict";
import { after, test } from "node:test";
import { closeDb, sql } from "@aihot/backend/db";
import { DEFAULT_MODEL_CATALOG, VOC_BRANDS, loadModelCatalog, seedModelCatalog } from "../catalog.ts";

after(() => closeDb());

test("voc six core tables and concurrent indexes exist after migration", async () => {
  const tables = await sql<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables
    WHERE schemaname = 'public' AND tablename LIKE 'voc_%'
    ORDER BY tablename
  `;
  assert.deepEqual(
    tables.map((row) => row.tablename),
    [
      "voc_daily_metrics",
      "voc_feedback_analysis",
      "voc_feedback_raw",
      "voc_feedback_tags",
      "voc_import_batches",
      "voc_model_catalog",
      "voc_reports",
    ],
  );

  const indexes = await sql<{ indexname: string }[]>`
    SELECT indexname FROM pg_indexes
    WHERE schemaname = 'public' AND indexname LIKE 'voc_%_idx'
    ORDER BY indexname
  `;
  assert.deepEqual(
    indexes.map((row) => row.indexname),
    [
      "voc_daily_metrics_date_brand_idx",
      "voc_feedback_raw_attribution_idx",
      "voc_feedback_raw_brand_published_idx",
      "voc_feedback_tags_brand_date_type_idx",
      "voc_feedback_tags_feedback_idx",
      "voc_model_catalog_brand_model_idx",
      "voc_reports_period_idx",
    ],
  );
});

test("five-brand model catalog seeds idempotently with equal brand coverage", async () => {
  const first = await seedModelCatalog(sql);
  assert.equal(first.total, DEFAULT_MODEL_CATALOG.length);
  assert.equal(first.inserted, DEFAULT_MODEL_CATALOG.length);
  assert.equal(first.updated, 0);

  const second = await seedModelCatalog(sql);
  assert.equal(second.inserted, 0);
  assert.equal(second.updated, DEFAULT_MODEL_CATALOG.length);

  const loaded = await loadModelCatalog(sql);
  assert.equal(loaded.length, DEFAULT_MODEL_CATALOG.length);
  for (const brand of VOC_BRANDS) {
    const count = loaded.filter((item) => item.brand === brand).length;
    assert.ok(count >= 5, `brand ${brand} should have at least 5 exact models, got ${count}`);
  }
});
