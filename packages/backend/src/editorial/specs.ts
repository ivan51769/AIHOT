// Device specs read out of judged articles for the /specs table: a separate step after analysis, so a
// failed or slow extraction never holds an article back. One row per article in spec_extractions; a
// new revision of the article is read again. Runs on a schedule (apps/worker/src/schedules.ts).
import { z } from "zod";
import { specDeviceKey } from "@aihot/contracts/site";
import { sql } from "../db.ts";
import { chatJson } from "../providers/llm.ts";
import { logError } from "../lib/log-error.ts";
import { completeReceipt } from "../providers/receipts.ts";
import { modelFor } from "./models.ts";
import { buildMaterial, loadAnalyzeInput } from "./input.ts";
import { promptText, promptVersion } from "./prompts.ts";
import { normDevice } from "../lib/spec-format.ts";

export const SPEC_PURPOSE = "spec_extract";
const SPEC_SYSTEM = promptText("spec-extract");
const SPEC_PROMPT_VERSION = promptVersion("spec-extract");

const text = z.preprocess((v) => {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  return s === "" || /^(null|n\/a|未知|未提及|无数据|—|-)$/i.test(s) ? null : s.slice(0, 300);
}, z.string().nullable());
const field = text.optional().default(null);

const DeviceSchema = z.object({
  brand: text,
  model: text,
  kind: z.preprocess((v) => (v === "平板" || /tablet|pad/i.test(String(v ?? "")) ? "平板" : "手机"), z.enum(["手机", "平板"])),
  status: field,
  chip: field,
  display: field,
  ram: field,
  virtualRam: field,
  storage: field,
  battery: field,
  charging: field,
  camera: field,
  thermal: field,
  headphoneJack: field,
  protection: field,
  features: field,
  body: field,
  os: field,
  price: field,
});
export const SpecSchema = z.object({ devices: z.array(z.unknown()).max(12).default([]) });
export type ExtractedDevice = z.infer<typeof DeviceSchema>;

/**
 * Devices the model named with a brand and a model, in the table's written form (lib/spec-format.ts);
 * anything malformed is dropped, not guessed. The same device named twice in one article is kept once.
 */
export function cleanDevices(raw: unknown[]): ExtractedDevice[] {
  const out: ExtractedDevice[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    const parsed = DeviceSchema.safeParse(item);
    if (!parsed.success) continue;
    const d = normDevice(parsed.data);
    if (!d) continue;
    const k = specDeviceKey(d.brand!, d.model!, d.kind);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(d);
  }
  return out.slice(0, 8);
}

// Only articles whose text carries spec-like figures are worth a paid call.
const SPEC_HINT = String.raw`(mAh|IP6[89]|MIL-STD|[0-9] ?GB|英寸|inch|Dimensity|Helio|Snapdragon|UNISOC|Unisoc|[0-9] ?MP|热成像|thermal|Android 1[0-9])`;

async function extractOne(articleId: string): Promise<"done" | "skipped"> {
  const a = await loadAnalyzeInput(articleId);
  if (!a) return "skipped";
  const res = await chatJson({
    model: await modelFor("structure"),
    purpose: SPEC_PURPOSE,
    subject: `article:${a.id}@${a.revision}`,
    promptVersion: SPEC_PROMPT_VERSION,
    system: SPEC_SYSTEM,
    user: buildMaterial(a),
    schema: SpecSchema,
    temperature: 0.1,
    maxTokens: 2500,
  });
  const devices = cleanDevices(res.data.devices);
  // The paid response is marked used in the same transaction that stores it, as the other steps do.
  await sql.begin(async (tx) => {
    await tx`
    INSERT INTO spec_extractions (article_id, revision, devices, receipt_id, model, prompt_version, extracted_at)
    VALUES (${a.id}, ${a.revision}, ${sql.json(devices as never)}, ${res.receiptId}, ${res.model}, ${SPEC_PROMPT_VERSION}, now())
    ON CONFLICT (article_id) DO UPDATE SET revision = EXCLUDED.revision, devices = EXCLUDED.devices,
      receipt_id = EXCLUDED.receipt_id, model = EXCLUDED.model, prompt_version = EXCLUDED.prompt_version, extracted_at = now()`;
    if (res.receiptId) await completeReceipt(tx, res.receiptId);
  });
  return "done";
}

/**
 * Judged-relevant articles not read for specs at their current revision with the current rules (a change
 * to spec-extract.md changes SPEC_PROMPT_VERSION, so every article is read again), newest first. `limit` bounds
 * one run; the shim's concurrency bounds the calls in flight.
 */
export async function extractPendingSpecs({ limit = 40, concurrency = 8 } = {}): Promise<{ extracted: number; failed: number; candidates: number }> {
  if (process.env.MODEL_CALLS_ENABLED !== "true") return { extracted: 0, failed: 0, candidates: 0 };
  const rows = await sql<{ id: string }[]>`
    SELECT a.id FROM articles a
    JOIN analyses n ON n.article_id = a.id AND n.relevance = 'pass'
    LEFT JOIN spec_extractions x ON x.article_id = a.id
    WHERE (x.article_id IS NULL OR x.revision < a.revision OR x.prompt_version IS DISTINCT FROM ${SPEC_PROMPT_VERSION})
      AND (coalesce(a.title, '') || ' ' || coalesce(a.body_text, a.excerpt, '')) ~* ${SPEC_HINT}
    ORDER BY coalesce(a.published_at, a.discovered_at) DESC
    LIMIT ${limit}`;
  let extracted = 0;
  let failed = 0;
  let next = 0;
  const worker = async () => {
    while (next < rows.length) {
      const row = rows[next++]!;
      try {
        if ((await extractOne(row.id)) === "done") extracted += 1;
      } catch (error) {
        failed += 1;
        console.warn(JSON.stringify({ level: "warn", msg: "spec extraction failed", article: row.id, error: logError(error) }));
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, rows.length) }, worker));
  return { extracted, failed, candidates: rows.length };
}
