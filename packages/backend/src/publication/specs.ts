// The /specs table's machine-read rows: devices editorial/specs.ts read out of articles, each with the
// article it came from. Only articles a reader can open (listed publications) are shown; the newest
// article wins when several describe the same device, and its empty fields are filled from older ones.
import type { SpecRow, SpecsResponse } from "@aihot/contracts/site";
import { SPEC_FIELDS } from "@aihot/contracts/site";
import { sql } from "../db.ts";
import { cached, type Cached } from "../lib/cache.ts";
import { listedCondition } from "./scope.ts";
import { normDevice } from "../lib/spec-format.ts";

const key = (brand: string, model: string) => `${brand}|${model}`.toLowerCase().replace(/[\s\-_+]+/g, "");

async function readSpecs(): Promise<SpecsResponse> {
  const rows = await sql<{ article_id: string; devices: Array<Record<string, string | null>>; extracted_at: Date; title: string | null; published_at: Date | null }[]>`
    SELECT x.article_id, x.devices, x.extracted_at, p.title, p.published_at
    FROM spec_extractions x
    JOIN publications p ON p.article_id = x.article_id AND ${listedCondition(new Date())}
    WHERE jsonb_array_length(x.devices) > 0
    ORDER BY coalesce(p.published_at, x.extracted_at) DESC`;
  const byDevice = new Map<string, SpecRow>();
  let updatedAt: Date | null = null;
  for (const r of rows) {
    if (!updatedAt || r.extracted_at > updatedAt) updatedAt = r.extracted_at;
    for (const raw of r.devices) {
      // Rows read under older rules are shown in today's written form too.
      const d = normDevice(raw);
      if (!d) continue;
      const k = key(d.brand!, d.model!);
      const existing = byDevice.get(k);
      if (!existing) {
        const fields: SpecRow["fields"] = {};
        for (const f of SPEC_FIELDS) if (d[f] && f !== "status") fields[f] = d[f]!;
        byDevice.set(k, {
          brand: d.brand!, model: d.model!, kind: d.kind === "平板" ? "平板" : "手机", status: d.status ?? "—", fields,
          source: { articleId: r.article_id, title: r.title ?? `${d.brand} ${d.model}`, date: r.published_at?.toISOString().slice(0, 10) },
        });
      } else {
        // An older article only fills what the newer one left empty; its status is used when the newer had none.
        if (existing.status === "—" && d.status) existing.status = d.status;
        for (const f of SPEC_FIELDS) if (f !== "status" && d[f] && !existing.fields[f]) existing.fields[f] = d[f]!;
      }
    }
  }
  return { devices: [...byDevice.values()], updatedAt: updatedAt?.toISOString() ?? null };
}

const specsCache: Cached<SpecsResponse> = cached(readSpecs, { freshMs: 60_000, maxStaleMs: 600_000 });

export function loadSpecs(): Promise<SpecsResponse> {
  return specsCache.get();
}
