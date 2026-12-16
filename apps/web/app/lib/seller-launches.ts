import { beijingDate, beijingTime } from "@aihot/contracts/time";

export type Claim = { status: string; value?: string; text?: string; source?: string; url?: string };
export type Product = {
  market: string; asin: string; title: string | null; brand: string | null;
  model: string | null; url: string | null; sourceUrl?: string | null; parentAsin: string | null;
  identityEvidence?: { brand?: Claim; model?: Claim };
  observedAt: string; status: string; sellers: { id: string; status: string }[];
};
export type Seller = {
  domain: string; sellerId: string; name: string; brands: string[]; sellerUrl?: string;
  comparison: string; observedAt: string; retainedSnapshotAt?: string; priorAt?: string;
  total: number | null; addedCount: number | null; verifiedPages: number | null;
  targetPostcode?: string; effectivePostcode?: string; location?: string; error?: string;
};
export type BrandStatus = "active" | "discontinued" | "unknown";
export type BrandProduct = {
  asin: string; model: string | null; title: string | null; url: string | null;
  observedAt: string; status: BrandStatus;
  sellers: { id: string; name: string }[];
  evidence: { type: string; detail: string; source: string; row: number; sellerId: string };
};
export type BrandMarket = { market: string; counts: Record<BrandStatus, number>; products: BrandProduct[] };
export type Brand = { brand: string; markets: BrandMarket[] };
export type Report = {
  day: string; days: string[]; baseline: string; targets: number; observedAt: string;
  sellers: Seller[]; products: Product[]; changes: Product[];
  brands: Brand[];
  provenance: { market: string; observedAt: string; rows: number; matched: number }[];
};

/** 每页条数选项：保留 100/200/300/500，默认 100 以控制首屏 DOM 节点规模。 */
export const PAGE_SIZE_OPTIONS = [100, 200, 300, 500] as const;
export type PageSizeOption = (typeof PAGE_SIZE_OPTIONS)[number];

/** 客户端短时报告缓存（5 分钟 TTL，最多保留 4 个运行日），切回页面或切回已查看日期时零等待。 */
export const REPORT_CACHE_TTL_MS = 5 * 60 * 1000;
const REPORT_CACHE_MAX_ENTRIES = 4;
const reportCache = new Map<string, { report: Report; fetchedAt: number }>();

export function getCachedReport(day: string, now = Date.now()): Report | null {
  const key = day || "__latest__";
  const hit = reportCache.get(key);
  if (!hit) return null;
  if (now - hit.fetchedAt > REPORT_CACHE_TTL_MS) {
    reportCache.delete(key);
    return null;
  }
  return hit.report;
}

export function setCachedReport(day: string, report: Report, now = Date.now()): void {
  const key = day || "__latest__";
  if (reportCache.has(key)) reportCache.delete(key);
  reportCache.set(key, { report, fetchedAt: now });
  if (report.day && key === "__latest__") {
    if (reportCache.has(report.day)) reportCache.delete(report.day);
    reportCache.set(report.day, { report, fetchedAt: now });
  }
  while (reportCache.size > REPORT_CACHE_MAX_ENTRIES) {
    const oldest = reportCache.keys().next().value;
    if (oldest !== undefined) reportCache.delete(oldest);
  }
}

export function clearReportCache(): void {
  reportCache.clear();
}

/** 统一按东八区（Asia/Shanghai, UTC+8）格式化时间。 */
export function formatBeijingTimestamp(value?: string): string {
  const instant = value ? Date.parse(value) : NaN;
  return Number.isFinite(instant) ? `${beijingDate(instant).replaceAll("-", "/")} ${beijingTime(instant)}` : "—";
}

/** 规范化展示品牌名：CUBOT/Cubot 统一为 CUBOT，FOSSiBOT 保持 FOSSiBOT。 */
export function normalizeBrandLabel(brand?: string | null): string {
  const trimmed = brand?.trim();
  if (!trimmed) return "";
  if (trimmed.toLowerCase() === "cubot") return "CUBOT";
  if (trimmed.toLowerCase() === "fossibot") return "FOSSiBOT";
  return trimmed;
}
