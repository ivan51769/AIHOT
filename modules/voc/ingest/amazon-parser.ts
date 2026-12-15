import type { RawFeedbackInput } from "./types.ts";

/** 支持 Amazon 美/德/法/英/意/西 6 站合规导出（CSV / JSON） */
const MARKETPLACE_META: Record<string, { country: string; lang: string; domain: string }> = {
  US: { country: "US", lang: "en", domain: "www.amazon.com" },
  "AMAZON.COM": { country: "US", lang: "en", domain: "www.amazon.com" },
  DE: { country: "DE", lang: "de", domain: "www.amazon.de" },
  "AMAZON.DE": { country: "DE", lang: "de", domain: "www.amazon.de" },
  FR: { country: "FR", lang: "fr", domain: "www.amazon.fr" },
  "AMAZON.FR": { country: "FR", lang: "fr", domain: "www.amazon.fr" },
  UK: { country: "UK", lang: "en", domain: "www.amazon.co.uk" },
  GB: { country: "UK", lang: "en", domain: "www.amazon.co.uk" },
  "AMAZON.CO.UK": { country: "UK", lang: "en", domain: "www.amazon.co.uk" },
  IT: { country: "IT", lang: "it", domain: "www.amazon.it" },
  "AMAZON.IT": { country: "IT", lang: "it", domain: "www.amazon.it" },
  ES: { country: "ES", lang: "es", domain: "www.amazon.es" },
  "AMAZON.ES": { country: "ES", lang: "es", domain: "www.amazon.es" },
};

/** 轻量 RFC-4180 CSV 解析器（支持引号、转义双引号与单元格内换行） */
export function parseCsvRecords(csvText: string): Record<string, string>[] {
  const text = csvText.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      if (row.some((cell) => cell.trim() !== "")) rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    if (row.some((cell) => cell.trim() !== "")) rows.push(row);
  }
  if (rows.length < 2) return [];

  const headers = rows[0]!.map((h) => h.trim().toLowerCase());
  return rows.slice(1).map((cells) => {
    const rec: Record<string, string> = {};
    headers.forEach((h, idx) => {
      rec[h] = (cells[idx] ?? "").trim();
    });
    return rec;
  });
}

function pickField(record: Record<string, string>, keys: readonly string[]): string {
  for (const key of keys) {
    const v = record[key];
    if (v !== undefined && v !== "") return v;
  }
  return "";
}

function parseIntOrNull(raw: string): number | null {
  if (!raw) return null;
  const m = /(\d+)/.exec(raw.replace(/[.,\s]/g, ""));
  return m ? Number(m[1]) : null;
}

function parseRating(raw: string): number | null {
  if (!raw) return null;
  const m = /([1-5])(?:[.,]\d+)?/.exec(raw);
  return m ? Number(m[1]) : null;
}

function resolveMarketplace(rawMarketplace: string, reviewUrl: string): { country: string; lang: string; domain: string } {
  const key = rawMarketplace.trim().toUpperCase();
  if (MARKETPLACE_META[key]) return MARKETPLACE_META[key]!;
  for (const meta of Object.values(MARKETPLACE_META)) {
    if (reviewUrl.toLowerCase().includes(meta.domain)) return meta;
  }
  return MARKETPLACE_META.US!;
}

/**
 * 解析 Amazon 美/德/法/英/意/西 6 站合规导出的评论 CSV（兼容紫鸟/卖家精灵/SP-API 表头）。
 * 自动提取 parent_asin / child_asin / style_name 变体字段供防混评守门校验。
 */
export function parseAmazonExportCsv(csvText: string): RawFeedbackInput[] {
  const records = parseCsvRecords(csvText);
  return parseAmazonExportRows(records);
}

export function parseAmazonExportRows(records: readonly Record<string, string>[]): RawFeedbackInput[] {
  const items: RawFeedbackInput[] = [];

  for (const rawRec of records) {
    // 统一小写键名
    const rec: Record<string, string> = {};
    for (const [k, v] of Object.entries(rawRec)) {
      rec[k.trim().toLowerCase()] = String(v ?? "").trim();
    }

    const body = pickField(rec, [
      "review_body", "review text", "body", "content", "comment",
      "rezension", "commentaire", "recensione", "reseña", "original_text",
    ]);
    if (!body) continue;

    const title = pickField(rec, ["review_title", "title", "headline", "titel", "titre", "titolo", "título"]);
    const reviewId = pickField(rec, ["review_id", "id", "review id"]);
    const parentAsin = pickField(rec, ["parent_asin", "parent asin"]);
    const childAsin = pickField(rec, ["child_asin", "child asin", "asin"]);
    const rawUrl = pickField(rec, ["review_url", "source_url", "url", "link"]);
    const marketplaceRaw = pickField(rec, ["marketplace", "country", "country_code", "site", "marktplatz", "pays"]);
    const market = resolveMarketplace(marketplaceRaw, rawUrl);

    const url = rawUrl || (reviewId
      ? `https://${market.domain}/gp/customer-reviews/${encodeURIComponent(reviewId)}`
      : (childAsin ? `https://${market.domain}/dp/${encodeURIComponent(childAsin)}` : ""));

    const variantText = pickField(rec, ["variant", "style_name", "style", "stil", "variante", "size_name", "configuration"]);
    const productTitle = pickField(rec, ["product_title", "product name", "product_name", "listing_title"]);
    const brandHint = pickField(rec, ["brand", "brand_hint"]);
    const modelHint = pickField(rec, ["model", "model_hint"]);
    const authorName = pickField(rec, ["author", "author_name", "reviewer", "reviewer_name"]);
    const dateRaw = pickField(rec, ["review_date", "published_at", "date", "datum", "fecha"]);
    const helpfulRaw = pickField(rec, ["helpful_votes", "helpful", "hilfreich", "utile", "útil"]);
    const ratingRaw = pickField(rec, ["rating", "stars", "bewertung", "note", "valutazione", "calificación"]);
    const mixedFlag = pickField(rec, ["mixed_listing", "is_mixed_asin"]).toLowerCase();

    const parsedDate = dateRaw ? new Date(dateRaw) : new Date();
    const publishedAt = Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate;
    const helpfulVotes = parseIntOrNull(helpfulRaw);

    items.push({
      sourceTier: "L2",
      platform: `Amazon ${market.country}`,
      channelCategory: "Amazon/电商评论",
      mediaGroup: "non_social",
      sourceUrl: url,
      sourceItemId: reviewId || `${childAsin || parentAsin}:${body.slice(0, 24)}`,
      countryCode: market.country,
      originalLang: pickField(rec, ["lang", "language", "original_lang"]) || market.lang,
      authorName: authorName || undefined,
      publishedAt,
      rating: parseRating(ratingRaw),
      titleOriginal: title || null,
      bodyOriginal: body,
      reachMetrics: helpfulVotes !== null ? { helpfulVotes } : null,
      brandHint: brandHint || null,
      modelHint: modelHint || null,
      asin: childAsin || null,
      parentAsin: parentAsin || null,
      childAsin: childAsin || null,
      variantText: variantText || null,
      productTitle: productTitle || null,
      mixedListingSuspected: mixedFlag === "true" || mixedFlag === "1" || mixedFlag === "yes",
      rawMeta: {
        marketplace: market.country,
        parentAsin: parentAsin || null,
        childAsin: childAsin || null,
        variantText: variantText || null,
      },
    });
  }

  return items;
}
