import type { VocExtraction } from "./schema.ts";

function normalizeForMatch(text: string): string {
  return text.toLowerCase().replace(/\s+/g, " ").trim();
}

/**
 * 原文证据强校验（Source Grounding）：
 * evidence_quote 必须是原文（标题+正文）的精确子串（仅忽略大小写与连续空白差异）。
 */
export function isGroundedQuote(originalText: string, quote: string | null | undefined): boolean {
  if (!quote) return false;
  const normQuote = normalizeForMatch(quote);
  if (normQuote.length < 3) return false;
  const normSource = normalizeForMatch(originalText);
  return normSource.includes(normQuote);
}

export interface GroundingVerification {
  sanitized: VocExtraction;
  rejectedCount: number;
  rejectedQuotes: string[];
  acceptedCount: number;
  allGrounded: boolean;
}

/**
 * 过滤并审计所有标签的 evidence_quote；任何非原文子串的幻觉引用均被拒收。
 */
export function verifyExtractionGrounding(
  originalText: string,
  extraction: VocExtraction,
): GroundingVerification {
  const rejectedQuotes: string[] = [];

  const aspects = extraction.aspects.filter((item) => {
    if (isGroundedQuote(originalText, item.evidence_quote)) return true;
    rejectedQuotes.push(`aspect:${item.issue_key}:${item.evidence_quote}`);
    return false;
  });

  const next_gen_requests = extraction.next_gen_requests.filter((item) => {
    if (isGroundedQuote(originalText, item.evidence_quote)) return true;
    rejectedQuotes.push(`next_gen:${item.feature_key}:${item.evidence_quote}`);
    return false;
  });

  const brand_pillar_tags = extraction.brand_pillar_tags.filter((item) => {
    if (isGroundedQuote(originalText, item.evidence_quote)) return true;
    rejectedQuotes.push(`brand_pillar:${item.pillar}:${item.evidence_quote}`);
    return false;
  });

  let competitor_gap_signal = extraction.competitor_gap_signal;
  if (competitor_gap_signal.is_unmet_need && competitor_gap_signal.evidence_quote) {
    if (!isGroundedQuote(originalText, competitor_gap_signal.evidence_quote)) {
      rejectedQuotes.push(`competitor_gap:${competitor_gap_signal.gap_topic_key ?? ""}:${competitor_gap_signal.evidence_quote}`);
      competitor_gap_signal = {
        is_unmet_need: false,
        gap_topic_key: null,
        gap_summary_zh: null,
        evidence_quote: null,
      };
    }
  }

  const acceptedCount =
    aspects.length +
    next_gen_requests.length +
    brand_pillar_tags.length +
    (competitor_gap_signal.is_unmet_need && competitor_gap_signal.evidence_quote ? 1 : 0);

  return {
    sanitized: {
      ...extraction,
      aspects,
      next_gen_requests,
      brand_pillar_tags,
      competitor_gap_signal,
    },
    rejectedCount: rejectedQuotes.length,
    rejectedQuotes,
    acceptedCount,
    allGrounded: rejectedQuotes.length === 0,
  };
}
