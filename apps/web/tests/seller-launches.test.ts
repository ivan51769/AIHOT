import assert from "node:assert/strict";
import { test } from "node:test";
import {
  clearReportCache,
  formatBeijingTimestamp,
  getCachedReport,
  normalizeBrandLabel,
  PAGE_SIZE_OPTIONS,
  REPORT_CACHE_TTL_MS,
  setCachedReport,
  type Report,
} from "../app/lib/seller-launches.ts";

function makeReport(day: string): Report {
  return {
    day,
    days: [day],
    baseline: "2026-12-01",
    targets: 1,
    observedAt: "2026-12-03T04:53:13.595941+00:00",
    sellers: [],
    products: [],
    changes: [],
    brands: [],
    provenance: [],
  };
}

test("normalizeBrandLabel keeps CUBOT uppercase and preserves FOSSiBOT casing", () => {
  assert.equal(normalizeBrandLabel("Cubot"), "CUBOT");
  assert.equal(normalizeBrandLabel("cubot "), "CUBOT");
  assert.equal(normalizeBrandLabel("CUBOT"), "CUBOT");
  assert.equal(normalizeBrandLabel("fossibot"), "FOSSiBOT");
  assert.equal(normalizeBrandLabel("FOSSiBOT"), "FOSSiBOT");
  assert.equal(normalizeBrandLabel("Ulefone"), "Ulefone");
  assert.equal(normalizeBrandLabel(null), "");
});

test("PAGE_SIZE_OPTIONS preserves 100/200/300/500 pagination choices", () => {
  assert.deepEqual([...PAGE_SIZE_OPTIONS], [100, 200, 300, 500]);
});

test("formatBeijingTimestamp always formats in Asia/Shanghai (UTC+8)", () => {
  assert.equal(formatBeijingTimestamp("2026-12-03T04:53:13.595941+00:00"), "2026/12/03 12:53");
  assert.equal(formatBeijingTimestamp("2026-12-03T18:05:00Z"), "2026/12/04 02:05");
  assert.equal(formatBeijingTimestamp(undefined), "—");
  assert.equal(formatBeijingTimestamp("invalid"), "—");
});

test("report cache serves fresh hits, expires after TTL, and evicts oldest entries", () => {
  clearReportCache();
  const t0 = 1_700_000_000_000;
  const r1 = makeReport("2026-12-03");
  setCachedReport("", r1, t0);
  // 同时可通过 "" 与具体运行日命中
  assert.equal(getCachedReport("", t0 + 1000)?.day, "2026-12-03");
  assert.equal(getCachedReport("2026-12-03", t0 + 1000)?.day, "2026-12-03");
  // 超过 TTL 后自动失效
  assert.equal(getCachedReport("", t0 + REPORT_CACHE_TTL_MS + 1), null);

  // 容量上限 4 条，写入 5 个不同运行日时淘汰最早的一条
  clearReportCache();
  for (const d of ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05"]) {
    setCachedReport(d, makeReport(d), t0);
  }
  assert.equal(getCachedReport("2026-12-01", t0 + 10), null);
  assert.equal(getCachedReport("2026-12-05", t0 + 10)?.day, "2026-12-05");
  clearReportCache();
});
