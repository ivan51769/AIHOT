// The /specs table's machine-read rows: devices editorial/specs.ts read out of articles, each with the
// article it came from. Only articles a reader can open (listed publications) are shown; the newest
// article wins when several describe the same device, and its empty fields are filled from older ones.
import type { SpecRow, SpecsResponse } from "@aihot/contracts/site";
import { SPEC_FIELDS, specDeviceKey, specDisagrees } from "@aihot/contracts/site";
import { sql } from "../db.ts";
import { cached, type Cached } from "../lib/cache.ts";
import { listedCondition } from "./scope.ts";
import { normDevice } from "../lib/spec-format.ts";

type Article = {
  article_id: string; devices: Array<Record<string, string | null>>;
  extracted_at: Date; title: string | null; published_at: Date | null;
};

async function readSpecs(): Promise<SpecsResponse> {
  const rows = await sql<Article[]>`
    SELECT x.article_id, x.devices, x.extracted_at, p.title, p.published_at
    FROM spec_extractions x
    JOIN publications p ON p.article_id = x.article_id AND ${listedCondition(new Date())}
    WHERE jsonb_array_length(x.devices) > 0
    ORDER BY coalesce(p.published_at, x.extracted_at) DESC, x.article_id`;
  return projectSpecs(rows);
}

export function projectSpecs(rows: Article[]): SpecsResponse {
  const byDevice = new Map<string, SpecRow>();
  let updatedAt: Date | null = null;
  for (const r of rows) {
    if (!updatedAt || r.extracted_at > updatedAt) updatedAt = r.extracted_at;
    for (const raw of r.devices) {
      // Rows read under older rules are shown in today's written form too.
      const d = normDevice(raw);
      if (!d) continue;
      const kind = d.kind === "平板" ? "平板" : "手机";
      const k = specDeviceKey(d.brand!, d.model!, kind);
      const source = { articleId: r.article_id, title: r.title ?? (d.brand + " " + d.model), date: r.published_at?.toISOString().slice(0, 10) };
      const existing = byDevice.get(k);
      const row: SpecRow = existing ?? {
        brand: d.brand!, model: d.model!, kind, status: "—", fields: {}, source,
      };
      if (!existing) byDevice.set(k, row);
      for (const f of SPEC_FIELDS) {
        const value = d[f];
        if (!value) continue;
        const prior = f === "status" ? row.status : row.fields[f];
        if (!prior || prior === "—") {
          if (f === "status") row.status = value;
          else row.fields[f] = value;
          if (row.source.articleId !== source.articleId) (row.sources ??= {})[f] = source;
        } else if (specDisagrees(f, prior, value)) {
          (row.conflicts ??= {})[f] ??= { value, source };
        }
      }
    }
  }
  return { devices: [...byDevice.values()], updatedAt: updatedAt?.toISOString() ?? null };
}

const specsCache: Cached<SpecsResponse> = cached(readSpecs, { freshMs: 60_000, maxStaleMs: 600_000 });

export function loadSpecs(): Promise<SpecsResponse> {
  return specsCache.get();
}
