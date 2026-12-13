import assert from "node:assert/strict";
import { test } from "node:test";
import { mergeSpecs } from "../app/features/specs/review.ts";
import type { SpecRow } from "@aihot/contracts/site";

const newSource = { articleId: "december", title: "展会新稿", date: "2026-12-13" };
const oldSource = { articleId: "november", title: "展会旧稿", date: "2026-11-11" };
const sample: SpecRow = { brand: "DOOGEE", kind: "手机", model: "Note 80 Max", fields: { display: "7.2 英寸", battery: "8,000 mAh" },
  source: newSource, status: "展会展示", sources: { battery: oldSource } };

test("the editor and newer excerpt remain individually attributable, a differing screen is marked", () => {
  const row = mergeSpecs([sample]).find(d => d.model === "Note80 Max")!;
  assert.ok(row);
  assert.equal(row.proof.display?.source.articleId, "december");
  assert.match(row.proof.display!.other!.value, /7\.14/);
  assert.equal(row.proof.battery?.source.date, "2026-11-11");
  assert.equal(row.proof.battery?.other, undefined);
  assert.equal(row.review, true);
});

test("separate plus model and sparse evidence are discoverable without leaking into primary rows", () => {
  const extra = { ...sample, model: "Note80 Max+", fields: { battery: "7,100 mAh" }, sources: undefined };
  const row = mergeSpecs([extra]).find(d => d.model === extra.model)!;
  assert.ok(row.sparse);
  assert.equal(row.battery, "7,100 mAh");
  assert.equal(row.display, undefined);
  assert.equal(row.proof.battery?.source.articleId, "december");
});

test("official CPU and physical vs extended memory remain separate", () => {
  const all = mergeSpecs([]);
  const agm = all.find(d => d.model === "G2 Guardian")!;
  assert.equal(agm.chip, "Qualcomm QCM6490");
  assert.ok(agm.proof.chip?.official?.startsWith("https://www.agmmobile.com/"));
  assert.equal(agm.proof.display?.official, undefined);
  const f = all.find(d => d.model === "F115 Ultra")!;
  assert.match(f.chip!, /7100/);
  assert.equal(f.ram, "12 GB");
  assert.match(f.virtualRam!, /24 GB/);
});

test("a device with no useful measurements stays out, no unresolved source is promoted", () => {
  const only = mergeSpecs([{ ...sample, model: "Missing", fields: { chip:"5G", price:"优惠码 88" }, status: "—" }]);
  assert.equal(only.some(d => d.model === "Missing"), false);
  for (const row of only) for (const p of Object.values(row.proof)) assert.ok(p?.source.articleId || p?.official);
});

test("an older field keeps its date, newer claims cannot override a newer manual field by association", () => {
  const update = { ...sample, sources: { battery: { ...oldSource, date: "2026-01-01" } },
    fields: { battery: "7,000mAh", display: "7.14 inch", storage: "128 GB" } };
  const row = mergeSpecs([update]).find(d => d.model === "Note80 Max")!;
  assert.equal(row.battery, "8,000 mAh");
  assert.equal(row.proof.battery?.other?.value, "7,000mAh");
  assert.equal(row.proof.display?.other, undefined);
  assert.equal(row.proof.storage?.source.articleId, "december");
});

test("controller source conflicts and variants are not lost when a manual row exists", () => {
  const other = { value: "7.14 英寸", source: oldSource };
  const source = { ...sample, conflicts: { display: other } };
  const tablet: SpecRow = { ...sample, kind: "平板", model: "Note80 Max" };
  const matches = mergeSpecs([source, tablet]).filter(d => d.model === "Note80 Max");
  assert.equal(matches.length, 2);
  assert.equal(matches.find(d => d.kind === "手机")?.proof.display?.other?.value.includes("7.14"), true);
  assert.equal(matches.find(d => d.kind === "平板")?.sparse, true);
});
