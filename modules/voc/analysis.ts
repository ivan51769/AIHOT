// Adapted from VoC Platform v1.3.12 (advisor.py, analyzer.py, database.py).
// Copyright (c) 2026 RugOne Team. MIT License, see LICENSE.
export interface Model {
  brand: string;
  model: string;
}

// These are reviewed subject matches, not candidate names extracted from arbitrary mentions.
// Context is admitted only after a reviewer verifies that the original feedback belongs to that model.
export interface Match {
  model: Model;
  basis: "original" | "verified-context";
  excerpt: string;
  url: string;
}

export type PendingReason = "缺少具体型号" | "多个候选型号" | "型号归属冲突" | "ASIN 混评";

export interface Review {
  id: string;
  platform: string;
  original: string;
  translation?: string;
  url: string;
  matches: readonly Match[];
  pending?: PendingReason;
  issue?: { key: string; component: string; description: string; verification: string };
}

export function sourceUrl(raw: string): string | null {
  try {
    const url = new URL(raw);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
  } catch {
    return null;
  }
}

function modelKey({ brand, model }: Model) {
  return JSON.stringify([brand.trim().toLowerCase(), model.trim().toLowerCase()]);
}

interface PainPoint {
  key: string;
  model: Model;
  platform: string;
  issue: NonNullable<Review["issue"]>;
  evidence: Array<{ review: Review; match: Match }>;
}

export function summarizeReviews(reviews: readonly Review[]) {
  const painPoints = new Map<string, PainPoint>();
  const models = new Map<string, { model: Model; samples: number }>();
  const pending: Array<{ review: Review; reason: PendingReason }> = [];
  const bySource = new Map<string, Review[]>();
  for (const review of reviews) {
    const source = sourceUrl(review.url) ?? JSON.stringify([review.platform, review.id]);
    const records = bySource.get(source) ?? [];
    records.push(review);
    bySource.set(source, records);
  }
  for (const [review, ...duplicates] of bySource.values()) {
    if (!review) continue;
    const records = [review, ...duplicates];
    const explicitHold = records.find((record) => record.pending)?.pending;
    const matches = records.flatMap((record) => record.matches);
    const keys = new Set(matches.map((match) => modelKey(match.model)));
    const evidenced = review.matches.filter((match) =>
      match.model.brand.trim() && match.model.model.trim() && match.excerpt.trim() &&
      sourceUrl(match.url) &&
      (match.basis === "verified-context" || review.original.includes(match.excerpt)),
    );
    const match = evidenced.find((candidate) => candidate.basis === "original") ?? evidenced[0];
    if (explicitHold || keys.size !== 1 || !match || !sourceUrl(review.url) || !review.original.trim()) {
      pending.push({ review, reason: explicitHold ?? (keys.size > 1 ? "多个候选型号" : "缺少具体型号") });
      continue;
    }
    const key = modelKey(match.model);
    const tally = models.get(key) ?? { model: match.model, samples: 0 };
    tally.samples++;
    models.set(key, tally);
    if (!review.issue) continue;
    const groupKey = JSON.stringify([key, review.platform, review.issue.key]);
    const group = painPoints.get(groupKey) ?? {
      key: groupKey, model: match.model, platform: review.platform, issue: review.issue, evidence: [],
    };
    group.evidence.push({ review, match });
    painPoints.set(groupKey, group);
  }
  return {
    painPoints: [...painPoints.values()].sort((a, b) => b.evidence.length - a.evidence.length),
    models: [...models.values()].sort((a, b) => b.samples - a.samples),
    pending,
  };
}
