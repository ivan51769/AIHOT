import { randomUUID } from "node:crypto";
import type { Db } from "@aihot/backend/db";
import { DEFAULT_MODEL_CATALOG, type ModelCatalogEntry } from "../catalog.ts";
import { attributeFeedback } from "./attribution.ts";
import {
  canonicalizeUrl,
  classifyContentOrigin,
  computeContentHash,
  computeTransparentReach,
  hashAuthor,
  mediaGroupForChannel,
  type RawFeedbackInput,
} from "./types.ts";

export type IngestMode = "api" | "rss" | "firecrawl" | "ecom_export" | "manual_csv";

export interface IngestBatchOptions {
  ingestMode: IngestMode;
  sourceId?: string | null;
  operator?: string | null;
  fileName?: string | null;
  items: readonly RawFeedbackInput[];
  catalog?: readonly ModelCatalogEntry[];
}

export interface IngestBatchReceipt {
  batchId: string;
  totalRows: number;
  insertedRows: number;
  dedupedRows: number;
  pendingRows: number;
  insertedIds: string[];
}

/**
 * 将标准化后的 RawFeedbackInput 批次幂等写入 voc_feedback_raw，
 * 同步执行 URL 规范化、内容哈希去重、透明 Reach 计算与防混评精确归属守门。
 */
export async function ingestFeedbackBatch(
  db: Db,
  opts: IngestBatchOptions,
): Promise<IngestBatchReceipt> {
  const batchId = `batch_${randomUUID().replace(/-/g, "").slice(0, 16)}`;
  const catalog = opts.catalog ?? DEFAULT_MODEL_CATALOG;

  await db`
    INSERT INTO voc_import_batches (id, ingest_mode, source_id, operator, file_name, total_rows)
    VALUES (
      ${batchId},
      ${opts.ingestMode},
      ${opts.sourceId ?? null},
      ${opts.operator ?? null},
      ${opts.fileName ?? null},
      ${opts.items.length}
    )
  `;

  let insertedRows = 0;
  let dedupedRows = 0;
  let pendingRows = 0;
  const insertedIds: string[] = [];

  for (const item of opts.items) {
    const authorHash = hashAuthor(item.platform, item.authorName);
    const contentHash = computeContentHash({
      platform: item.platform,
      sourceItemId: item.sourceItemId,
      authorHash,
      bodyOriginal: item.bodyOriginal,
    });
    const canonicalUrl = canonicalizeUrl(item.sourceUrl) ?? `invalid://${item.platform.toLowerCase()}/${contentHash.slice(0, 24)}`;
    const mediaGroup = item.mediaGroup ?? mediaGroupForChannel(item.channelCategory);
    const reach = computeTransparentReach(item.channelCategory, item.reachMetrics);
    const attribution = attributeFeedback(item, catalog);

    const publishedAt = item.publishedAt instanceof Date ? item.publishedAt : new Date(item.publishedAt);
    const safePublishedAt = Number.isNaN(publishedAt.getTime()) ? new Date() : publishedAt;
    const id = `voc_${contentHash.slice(0, 20)}`;
    const contentOrigin = item.contentOrigin ?? classifyContentOrigin(item);
    const rawMeta = {
      ...(item.rawMeta ?? {}),
      contentOrigin,
      ...(item.ownerEntityId ? { ownerEntityId: item.ownerEntityId } : {}),
    };

    const [inserted] = await db<{ id: string }[]>`
      INSERT INTO voc_feedback_raw (
        id, canonical_url, content_hash, batch_id, source_tier,
        platform, channel_category, media_group, country_code, original_lang,
        author_hash, published_at, rating, title_original, body_original,
        reach_value, reach_basis, brand, model_id, attribution_level,
        pending_reason, attribution_basis, attribution_excerpt, raw_meta_json
      )
      VALUES (
        ${id},
        ${canonicalUrl},
        ${contentHash},
        ${batchId},
        ${item.sourceTier},
        ${item.platform},
        ${item.channelCategory},
        ${mediaGroup},
        ${(item.countryCode || "UNKNOWN").toUpperCase()},
        ${(item.originalLang || "unknown").toLowerCase()},
        ${authorHash},
        ${safePublishedAt},
        ${item.rating ?? null},
        ${item.titleOriginal ?? null},
        ${item.bodyOriginal.trim()},
        ${reach.reachValue},
        ${reach.reachBasis},
        ${attribution.brand},
        ${attribution.modelId},
        ${attribution.attributionLevel},
        ${attribution.pendingReason},
        ${attribution.attributionBasis},
        ${attribution.attributionExcerpt},
        (${JSON.stringify(rawMeta)}::text)::jsonb
      )
      ON CONFLICT DO NOTHING
      RETURNING id
    `;

    if (inserted) {
      insertedRows++;
      insertedIds.push(inserted.id);
      if (attribution.attributionLevel === "pending") pendingRows++;
    } else {
      dedupedRows++;
    }
  }

  await db`
    UPDATE voc_import_batches
    SET inserted_rows = ${insertedRows},
        deduped_rows = ${dedupedRows},
        pending_rows = ${pendingRows}
    WHERE id = ${batchId}
  `;

  return {
    batchId,
    totalRows: opts.items.length,
    insertedRows,
    dedupedRows,
    pendingRows,
    insertedIds,
  };
}
