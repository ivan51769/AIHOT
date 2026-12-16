import type { VocGranularity } from "./aggregate/query.ts";

export function bucketRangeUtc(bucketDate: string, granularity: VocGranularity): { start: string; end: string } | null {
  if (granularity === "year" && /^\d{4}$/.test(bucketDate)) {
    const y = Number(bucketDate);
    const start = new Date(Date.UTC(y, 0, 1));
    const end = new Date(Date.UTC(y + 1, 0, 1));
    return { start: start.toISOString(), end: end.toISOString() };
  }
  if (granularity === "month" && /^\d{4}-\d{2}$/.test(bucketDate)) {
    const [y, m] = bucketDate.split("-").map(Number);
    const start = new Date(Date.UTC(y!, m! - 1, 1));
    const end = new Date(Date.UTC(y!, m!, 1));
    return { start: start.toISOString(), end: end.toISOString() };
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(bucketDate)) {
    const start = new Date(`${bucketDate}T00:00:00Z`);
    const end = new Date(start);
    end.setUTCDate(end.getUTCDate() + (granularity === "week" ? 7 : 1));
    return { start: start.toISOString(), end: end.toISOString() };
  }
  return null;
}
