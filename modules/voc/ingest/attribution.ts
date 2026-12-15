import { sourceUrl, type PendingReason } from "../analysis.ts";
import {
  DEFAULT_MODEL_CATALOG,
  VOC_BRANDS,
  normalizeBrand,
  type ModelCatalogEntry,
  type VocBrand,
} from "../catalog.ts";
import type { RawFeedbackInput } from "./types.ts";

export type AttributionLevel = "model_exact" | "brand_only" | "pending";

export interface AttributionResult {
  brand: VocBrand | null;
  modelId: string | null;
  attributionLevel: AttributionLevel;
  pendingReason: PendingReason | null;
  attributionBasis: "original" | "verified-context" | "brand_only" | null;
  attributionExcerpt: string | null;
}

interface AliasPattern {
  entry: ModelCatalogEntry;
  alias: string;
  regex: RegExp;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildPatterns(catalog: readonly ModelCatalogEntry[]): AliasPattern[] {
  const list: AliasPattern[] = [];
  for (const entry of catalog) {
    const terms = new Set<string>([entry.modelName, `${entry.brand} ${entry.modelName}`, ...entry.aliases]);
    for (const term of terms) {
      const cleaned = term.trim();
      if (!cleaned) continue;
      // 单词边界防子串误伤（如 V30 不误伤 V300）
      const regex = new RegExp(`(?<![a-z0-9])${escapeRegExp(cleaned)}(?![a-z0-9])`, "i");
      list.push({ entry, alias: cleaned, regex });
    }
  }
  // 优先最长别名匹配，避免 "Armor 28" 先抢占 "Armor 28 Ultra"
  list.sort((a, b) => b.alias.length - a.alias.length);
  return list;
}

function findModelMatches(text: string, patterns: readonly AliasPattern[]): Array<{ entry: ModelCatalogEntry; excerpt: string }> {
  if (!text.trim()) return [];
  const matched = new Map<string, { entry: ModelCatalogEntry; excerpt: string; start: number; end: number }>();
  const occupied: Array<[number, number]> = [];

  for (const p of patterns) {
    const m = p.regex.exec(text);
    if (!m) continue;
    const start = m.index;
    const end = start + m[0].length;
    // 如果当前命中区间已被更长别名覆盖，跳过（防止 "Armor 28" 重复匹配 "Armor 28 Ultra" 的前缀）
    if (occupied.some(([s, e]) => start >= s && end <= e)) continue;
    occupied.push([start, end]);
    if (!matched.has(p.entry.id)) {
      matched.set(p.entry.id, { entry: p.entry, excerpt: m[0], start, end });
    }
  }
  return [...matched.values()].map(({ entry, excerpt }) => ({ entry, excerpt }));
}

function findBrandsInText(text: string): VocBrand[] {
  const found: VocBrand[] = [];
  for (const brand of VOC_BRANDS) {
    const re = brand === "rugone"
      ? /(?<![a-z0-9])rug[\s-]?one(?![a-z0-9])/i
      : new RegExp(`(?<![a-z0-9])${brand}(?![a-z0-9])`, "i");
    if (re.test(text)) found.push(brand);
  }
  return found;
}

function findModelsByAsin(asin: string | null | undefined, catalog: readonly ModelCatalogEntry[]): ModelCatalogEntry[] {
  if (!asin?.trim()) return [];
  const target = asin.trim().toUpperCase();
  const hits: ModelCatalogEntry[] = [];
  for (const entry of catalog) {
    for (const asins of Object.values(entry.asinMap)) {
      if (asins.some((a) => a.trim().toUpperCase() === target)) {
        hits.push(entry);
        break;
      }
    }
  }
  return hits;
}

/** 识别父链接/商品标题里混挂多个型号的典型信号（如 "Armor 28 / 29" 或 "BV9300 & BL9000"） */
function looksLikeMultiModelListingTitle(title: string | null | undefined): boolean {
  if (!title) return false;
  return /\b(?:armor|bv|bl|wp|xever|v\s?max)\s*\d+\s*[/|&+]\s*(?:armor|bv|bl|wp|xever|v\s?max)?\s*\d+/i.test(title)
    || /\b(?:for|fits)\s+(?:ulefone|rugone|blackview|oukitel|doogee)\b/i.test(title);
}

/**
 * 确定性型号归属与防混评守门（0 Token，100% 可单测、可复现）。
 * 沿用 modules/voc/analysis.ts 的 PendingReason 契约：
 * - "ASIN 混评"
 * - "型号归属冲突"
 * - "多个候选型号"
 * - "缺少具体型号"
 */
export function attributeFeedback(
  input: RawFeedbackInput,
  catalog: readonly ModelCatalogEntry[] = DEFAULT_MODEL_CATALOG,
): AttributionResult {
  const validUrl = sourceUrl(input.sourceUrl);
  const body = input.bodyOriginal.trim();
  const title = (input.titleOriginal ?? "").trim();
  const fullText = title ? `${title}\n${body}` : body;

  if (!validUrl || !body) {
    return {
      brand: normalizeBrand(input.brandHint),
      modelId: null,
      attributionLevel: "pending",
      pendingReason: "缺少具体型号",
      attributionBasis: null,
      attributionExcerpt: null,
    };
  }

  const patterns = buildPatterns(catalog);
  const textMatches = findModelMatches(fullText, patterns);
  const textBrands = findBrandsInText(fullText);
  const hintBrand = normalizeBrand(input.brandHint);
  const isEcommerce = input.channelCategory === "Amazon/电商评论" || input.sourceTier === "L2";

  // 1. 显式混评标记直接拦截
  if (input.mixedListingSuspected) {
    return {
      brand: hintBrand ?? textMatches[0]?.entry.brand ?? textBrands[0] ?? null,
      modelId: null,
      attributionLevel: "pending",
      pendingReason: "ASIN 混评",
      attributionBasis: null,
      attributionExcerpt: null,
    };
  }

  // 2. 正文同时命中多个不同具体型号 -> 多个候选型号
  if (textMatches.length > 1) {
    const uniqueBrands = new Set(textMatches.map((m) => m.entry.brand));
    return {
      brand: uniqueBrands.size === 1 ? textMatches[0]!.entry.brand : (hintBrand ?? null),
      modelId: null,
      attributionLevel: "pending",
      pendingReason: "多个候选型号",
      attributionBasis: null,
      attributionExcerpt: null,
    };
  }

  // 3. 收集上下文候选（电商变体、childAsin、productTitle、modelHint）
  const variantMatches = findModelMatches(input.variantText ?? "", patterns);
  const productTitleMatches = findModelMatches(input.productTitle ?? "", patterns);
  const hintMatches = findModelMatches(input.modelHint ?? "", patterns);
  const childAsinMatches = findModelsByAsin(input.childAsin ?? input.asin, catalog);
  const parentAsinMatches = findModelsByAsin(input.parentAsin, catalog);

  // 3a. 电商防混评：商品标题/变体/父 ASIN 指向多款机型时拦截
  if (isEcommerce) {
    const contextMulti =
      variantMatches.length > 1 ||
      productTitleMatches.length > 1 ||
      parentAsinMatches.length > 1 ||
      (looksLikeMultiModelListingTitle(input.productTitle) && variantMatches.length !== 1);

    if (contextMulti && textMatches.length === 0) {
      return {
        brand: hintBrand ?? productTitleMatches[0]?.entry.brand ?? variantMatches[0]?.entry.brand ?? textBrands[0] ?? null,
        modelId: null,
        attributionLevel: "pending",
        pendingReason: "ASIN 混评",
        attributionBasis: null,
        attributionExcerpt: null,
      };
    }
  }

  // 确定上下文唯一型号（按可信度：childAsin -> variant -> modelHint -> productTitle）
  const contextModel =
    (childAsinMatches.length === 1 ? childAsinMatches[0] : null) ??
    (variantMatches.length === 1 ? variantMatches[0]!.entry : null) ??
    (hintMatches.length === 1 ? hintMatches[0]!.entry : null) ??
    (productTitleMatches.length === 1 ? productTitleMatches[0]!.entry : null);

  // 4. 型号归属冲突检测：正文命中型号与上下文型号或品牌提示冲突
  if (textMatches.length === 1) {
    const hit = textMatches[0]!;
    if (contextModel && contextModel.id !== hit.entry.id) {
      return {
        brand: hit.entry.brand,
        modelId: null,
        attributionLevel: "pending",
        pendingReason: "型号归属冲突",
        attributionBasis: null,
        attributionExcerpt: null,
      };
    }
    if (hintBrand && hintBrand !== hit.entry.brand) {
      return {
        brand: null,
        modelId: null,
        attributionLevel: "pending",
        pendingReason: "型号归属冲突",
        attributionBasis: null,
        attributionExcerpt: null,
      };
    }
    const mentionedBrands = new Set<VocBrand>([...textBrands, hit.entry.brand]);
    if (mentionedBrands.size > 1) {
      // 同一评论同时提及两个以上品牌（含型号所属品牌与另一品牌对比），归入待核防污染
      return {
        brand: null,
        modelId: null,
        attributionLevel: "pending",
        pendingReason: "多个候选型号",
        attributionBasis: null,
        attributionExcerpt: null,
      };
    }
    return {
      brand: hit.entry.brand,
      modelId: hit.entry.id,
      attributionLevel: "model_exact",
      pendingReason: null,
      attributionBasis: "original",
      attributionExcerpt: hit.excerpt,
    };
  }

  // 5. 正文未命中具体型号，但有唯一可核验上下文型号
  if (contextModel) {
    if (hintBrand && hintBrand !== contextModel.brand) {
      return {
        brand: null,
        modelId: null,
        attributionLevel: "pending",
        pendingReason: "型号归属冲突",
        attributionBasis: null,
        attributionExcerpt: null,
      };
    }
    if (textBrands.length === 1 && textBrands[0] !== contextModel.brand) {
      return {
        brand: null,
        modelId: null,
        attributionLevel: "pending",
        pendingReason: "型号归属冲突",
        attributionBasis: null,
        attributionExcerpt: null,
      };
    }
    if (textBrands.length > 1) {
      return {
        brand: null,
        modelId: null,
        attributionLevel: "pending",
        pendingReason: "多个候选型号",
        attributionBasis: null,
        attributionExcerpt: null,
      };
    }
    const contextExcerpt =
      input.variantText?.trim() ||
      input.childAsin?.trim() ||
      input.modelHint?.trim() ||
      input.productTitle?.trim() ||
      contextModel.modelName;
    return {
      brand: contextModel.brand,
      modelId: contextModel.id,
      attributionLevel: "model_exact",
      pendingReason: null,
      attributionBasis: "verified-context",
      attributionExcerpt: contextExcerpt,
    };
  }

  // 6. 无法确定具体型号：
  // 电商评论缺具体型号必须进 pending（防未知机型污染单品榜）
  if (isEcommerce) {
    return {
      brand: hintBrand ?? (textBrands.length === 1 ? textBrands[0]! : null),
      modelId: null,
      attributionLevel: "pending",
      pendingReason: "缺少具体型号",
      attributionBasis: null,
      attributionExcerpt: null,
    };
  }

  // 6a. 社媒/社区/新闻：若同时提及多个品牌且无具体型号，进 pending
  if (textBrands.length > 1) {
    return {
      brand: null,
      modelId: null,
      attributionLevel: "pending",
      pendingReason: "多个候选型号",
      attributionBasis: null,
      attributionExcerpt: null,
    };
  }

  // 6b. 明确归属单一受控品牌（含 hintBrand 与正文无冲突）-> brand_only
  const resolvedBrand = textBrands[0] ?? hintBrand;
  if (resolvedBrand) {
    if (hintBrand && textBrands.length === 1 && hintBrand !== textBrands[0]) {
      return {
        brand: null,
        modelId: null,
        attributionLevel: "pending",
        pendingReason: "型号归属冲突",
        attributionBasis: null,
        attributionExcerpt: null,
      };
    }
    return {
      brand: resolvedBrand,
      modelId: null,
      attributionLevel: "brand_only",
      pendingReason: null,
      attributionBasis: "brand_only",
      attributionExcerpt: resolvedBrand,
    };
  }

  return {
    brand: null,
    modelId: null,
    attributionLevel: "pending",
    pendingReason: "缺少具体型号",
    attributionBasis: null,
    attributionExcerpt: null,
  };
}
