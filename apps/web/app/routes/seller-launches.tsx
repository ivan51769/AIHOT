import { useDeferredValue, useEffect, useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { PhoneBar } from "../components/shell/PhoneBar";
import type { Screen } from "../components/shell/screens";
import { HUB_ORIGIN, hubTargetOrigin, useHubEmbed } from "../lib/local-state";
import { pageMeta } from "../lib/seo";
import {
  formatBeijingTimestamp,
  getCachedReport,
  normalizeBrandLabel,
  PAGE_SIZE_OPTIONS,
  setCachedReport,
  type Brand,
  type BrandMarket,
  type BrandStatus,
  type PageSizeOption,
  type Product,
  type Report,
} from "../lib/seller-launches";

export const handle: Screen = { tab: "seller-launches", name: "卖家上新" };
export const meta = () => pageMeta({ title: "卖家上新", path: "/seller-launches", noindex: true });

const control = "cursor-pointer rounded-control border border-line bg-surface px-3 py-1.5 font-medium hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-default disabled:opacity-45";
const numeric = "whitespace-nowrap text-right tabular-nums";

function Table({ caption, headers, numbers = [], compact = false, children }: {
  caption: string; headers: string[]; numbers?: number[]; compact?: boolean; children: ReactNode;
}) {
  return <div className={`card min-h-0 overflow-auto ${compact ? "max-h-[24dvh]" : "max-h-[calc(100dvh-16rem)] min-h-40 lg:max-h-none"}`}
    tabIndex={0} role="region" aria-label={caption}>
    <table className="w-full border-separate border-spacing-0 text-left text-ui-label leading-snug [&_td]:border-b [&_td]:border-line-soft [&_td]:px-3 [&_td]:py-2 [&_td]:align-top [&_tbody_tr:hover]:bg-surface-2 [&_tbody_tr:last-child_td]:border-b-0">
      <caption className="sr-only">{caption}</caption>
      <thead className="sticky top-0 z-10 bg-surface-2 text-ui-caption text-ink-2">
        <tr>{headers.map((label, index) => <th key={label} scope="col"
          className={`whitespace-nowrap border-b border-line px-3 py-2.5 font-semibold ${numbers.includes(index) ? "text-right" : ""}`}>{label}</th>)}</tr>
      </thead>
      <tbody>{children || <tr><td colSpan={headers.length} className="text-ink-3">没有匹配记录</td></tr>}</tbody>
    </table>
  </div>;
}

function OriginalLink({ url, children }: { url?: string | null; children: ReactNode }) {
  return url ? <a className="font-medium text-accent-ink underline decoration-current/50 underline-offset-2 hover:decoration-current focus-visible:outline-2 focus-visible:outline-accent"
    href={url} target="_blank" rel="noopener noreferrer">{children}</a> : children;
}

function storeDetailUrl(market: string, seller: string) {
  return HUB_ORIGIN + "/activation-overview/rugged-sellers/stores/?" +
    new URLSearchParams({ market, seller });
}

function StoreLink({ market, seller, children }: { market: string; seller: string; children: ReactNode }) {
  return <a className="font-medium text-accent-ink underline underline-offset-2"
    href={storeDetailUrl(market, seller)} target="_top">{children}</a>;
}

/** 折叠项惰性渲染：未展开时不创建内部 DOM 节点，显著降低表格首屏节点数量。 */
function LazyDetails({ summary, summaryClassName, className, children }: {
  summary: ReactNode; summaryClassName?: string; className?: string; children: () => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return <details className={className} onToggle={(e) => setOpen(e.currentTarget.open)}>
    <summary className={summaryClassName}>{summary}</summary>
    {open ? children() : null}
  </details>;
}

function ProductTable({ rows, caption }: { rows: Product[]; caption: string }) {
  return <Table caption={caption} headers={["站点", "ASIN／原链", "品牌", "已核验型号", "父 ASIN", "商品", "观察", "采集时间", "店铺"]}>
    {rows.length > 0 && rows.map(p => {
      const brandLabel = normalizeBrandLabel(p.brand);
      const uniqueSellerCount = new Set(p.sellers.map(s => s.id)).size;
      return <tr key={p.market + p.asin + p.status}>
        <td className="w-px whitespace-nowrap">{p.market}</td>
        <td className="w-px whitespace-nowrap font-mono"><OriginalLink url={p.sourceUrl || p.url}>{p.asin}</OriginalLink></td>
        <td className="w-px font-medium">{brandLabel || "—"}</td>
        <td className="w-px font-semibold">{p.model || "—"}</td>
        <td className="w-px whitespace-nowrap font-mono text-ink-3">{p.parentAsin || "—"}</td>
        <td className="min-w-56">
          {p.title ? <details className="group">
            <summary className="cursor-pointer list-none wrap-anywhere hover:text-accent-ink focus-visible:outline-2 focus-visible:outline-accent"
              title="点击展开或收起商品标题">
              <span className="line-clamp-2 group-open:block">{p.title}</span>
            </summary>
          </details> : "—"}
          {([["品牌", p.identityEvidence?.brand], ["型号", p.identityEvidence?.model]] as const)
            .map(([label, claim]) => claim?.status === "confirmed" && claim.text &&
              <div key={label} className="mt-1 text-ink-3">
                {label} · {claim.source === "title" ? "标题" : "描述"} · <OriginalLink url={claim.url}>{claim.text}</OriginalLink>
              </div>)}
        </td>
        <td className="w-px whitespace-nowrap">{p.status}</td>
        <td className="w-px whitespace-nowrap tabular-nums text-ink-3">{formatBeijingTimestamp(p.observedAt)}</td>
        <td className="w-px">
          <LazyDetails summary={`${uniqueSellerCount} 家`} summaryClassName="cursor-pointer whitespace-nowrap text-accent-ink">
            {() => p.sellers.map(s => <div className="whitespace-nowrap" key={s.id + s.status}><StoreLink market={p.market} seller={s.id}>{s.id}</StoreLink> · {s.status}</div>)}
          </LazyDetails>
        </td>
      </tr>;
    })}
  </Table>;
}

const brandStatuses = [
  ["active", "在售"], ["discontinued", "停售"], ["unknown", "不确定"],
] as const;
const countryNames: Record<string, string> = {
  "amazon.de": "德国", "amazon.fr": "法国", "amazon.it": "意大利", "amazon.es": "西班牙",
  "amazon.nl": "荷兰", "amazon.co.uk": "英国",
};
const country = (market: string) => countryNames[market] ?? market;
const selectedControl = control + " aria-pressed:border-accent aria-pressed:bg-accent-soft aria-pressed:text-accent-ink";

function BrandSummary({ brands }: { brands: Brand[] }) {
  const [query, setQuery] = useState("");
  const [productQuery, setProductQuery] = useState("");
  const [selection, setSelection] = useState<{ brand: string; market: BrandMarket }>();
  const [status, setStatus] = useState<BrandStatus | "all">("all");
  const deferredQuery = useDeferredValue(query);
  const deferredProductQuery = useDeferredValue(productQuery);
  const visible = useMemo(() => {
    const q = deferredQuery.trim().toLowerCase();
    if (!q) return brands;
    return brands.filter(b => normalizeBrandLabel(b.brand).toLowerCase().includes(q) ||
      b.markets.some(m => m.market.toLowerCase().includes(q) || country(m.market).toLowerCase().includes(q)));
  }, [brands, deferredQuery]);
  const counts = selection?.market.counts;
  const products = useMemo(() => {
    if (!selection) return [];
    const q = deferredProductQuery.trim().toLowerCase();
    return selection.market.products.filter(p => (status === "all" || p.status === status) &&
      (!q || [p.asin, p.model, p.title, ...p.sellers.flatMap(s => [s.name, s.id])]
        .some(value => value && value.toLowerCase().includes(q))));
  }, [selection, status, deferredProductQuery]);
  const select = (brand: string, market: BrandMarket) => {
    setSelection({ brand: normalizeBrandLabel(brand), market });
    setStatus("all");
    setProductQuery("");
  };
  return <>
    {selection && <div className="flex shrink-0 flex-wrap items-center gap-2 text-ui-label">
      <button type="button" className={control} onClick={() => setSelection(undefined)}>返回品牌汇总</button>
      <h2 className="font-semibold">{selection.brand} · {country(selection.market.market)}
        {selection.market.market !== country(selection.market.market) && " · " + selection.market.market}</h2>
    </div>}
    {counts && <div role="group" aria-label="商品状态" className="flex shrink-0 flex-wrap gap-1.5 text-ui-label">
      <button type="button" className={selectedControl} aria-pressed={status === "all"}
        onClick={() => setStatus("all")}>全部 {selection?.market.products.length}</button>
      {brandStatuses.map(([key, label]) => <button type="button" key={key} className={selectedControl}
        aria-pressed={status === key} onClick={() => setStatus(key)}>{label} {counts[key]}</button>)}
    </div>}
    <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 text-ui-label">
      <label className="flex w-full items-center gap-2 sm:w-auto">
        <span className="shrink-0 font-medium">筛选</span>
        <input type="search" value={selection ? productQuery : query}
          onChange={e => selection ? setProductQuery(e.target.value) : setQuery(e.target.value)}
          className="min-w-0 flex-1 rounded-control border border-line bg-surface px-3 py-1.5 placeholder:text-ink-3 focus-visible:outline-2 focus-visible:outline-accent sm:w-72"
          placeholder={selection ? "ASIN、型号、商品或店铺" : "品牌、国家或站点"} />
      </label>
      <span role="status" className="tabular-nums text-ink-2">{selection ? products.length + " 件" : visible.length + " 个品牌"}</span>
    </div>
    {selection ? <>
      {status === "discontinued" && !counts?.discontinued &&
        <p className="text-ui-label text-ink-2">该品牌在此站暂无明确的市场停售证据。</p>}
      <Table caption="品牌国家商品" headers={["ASIN／原链", "已核验型号", "状态", "依据与观察时间", "相关店铺"]}>
        {products.length > 0 && products.map(p => <tr key={p.asin}>
          <td className="whitespace-nowrap font-mono"><OriginalLink url={p.url}>{p.asin}</OriginalLink></td>
          <td className="whitespace-nowrap">{p.model || "—"}</td>
          <td className="whitespace-nowrap">{brandStatuses.find(([key]) => key === p.status)?.[1]}</td>
          <td className="min-w-48">
            <LazyDetails summary={`${p.evidence.type} · ${formatBeijingTimestamp(p.observedAt)}`} summaryClassName="cursor-pointer text-accent-ink">
              {() => <>
                {p.evidence.detail && <div>{p.evidence.detail}</div>}
                <div className="wrap-anywhere">{p.evidence.source} · 第 {p.evidence.row} 行／项</div>
                <div>观察卖家 {p.evidence.sellerId}</div>
                {p.title && <div>{p.title}</div>}
              </>}
            </LazyDetails>
          </td>
          <td>
            <LazyDetails summary={`${p.sellers.length} 家`} summaryClassName="cursor-pointer whitespace-nowrap text-accent-ink">
              {() => p.sellers.map(s => <div key={s.id} className="whitespace-nowrap">
                <StoreLink market={selection.market.market} seller={s.id}>{s.name === s.id ? s.id : s.name + " · " + s.id}</StoreLink>
              </div>)}
            </LazyDetails>
          </td>
        </tr>)}
      </Table>
    </> : <Table caption="品牌汇总" headers={["品牌", "有观测的国家／ASIN 数"]}>
      {visible.length > 0 && visible.map(b => {
        const label = normalizeBrandLabel(b.brand);
        return <tr key={b.brand}>
          <td className="w-px font-medium">{label}</td>
          <td><div className="flex flex-wrap gap-1.5">
            {b.markets.map(m => <button type="button" key={m.market}
              className={control + " whitespace-nowrap tabular-nums"} title={m.market}
              aria-label={label + " " + country(m.market) + " " + m.products.length + " 件"}
              onClick={() => select(label, m)}>{country(m.market)} {m.products.length}</button>)}
          </div></td>
        </tr>;
      })}
    </Table>}
    <p className="shrink-0 text-ui-caption text-ink-3">
      在售以运行日可购买或带卖家与价格的 Buy Box 观测为准。仅有目录或历史观测时归为不确定。停售须有整站的明确证据。时间为北京时间。
    </p>
  </>;
}

const tabs = ["店铺清单", "产品清单", "品牌汇总", "前天新增"] as const;

function ReportView({ report, selectDay, onRefresh, refreshing }: {
  report: Report; selectDay: (day: string) => void; onRefresh: () => void; refreshing: boolean;
}) {
  const [tab, setTab] = useState<typeof tabs[number]>(tabs[0]);
  const [filter, setFilter] = useState("");
  const deferredFilter = useDeferredValue(filter);
  const [pageIndex, setPageIndex] = useState(0);
  const [pageSize, setPageSize] = useState<PageSizeOption>(100);

  // 预构建搜索索引，避免每次按键或切换分页时重复遍历嵌套数组做大小写转换。
  const sellerSearchIndex = useMemo(
    () => report.sellers.map(s => [s.name, s.domain, s.sellerId, s.comparison, ...s.brands.map(normalizeBrandLabel)].join("\0").toLowerCase()),
    [report.sellers],
  );
  const productSearchIndex = useMemo(
    () => report.products.map(p => [p.market, p.asin, normalizeBrandLabel(p.brand), p.model ?? "", p.status, ...p.sellers.map(s => s.id)].join("\0").toLowerCase()),
    [report.products],
  );
  const changeSearchIndex = useMemo(
    () => report.changes.map(p => [p.market, p.asin, normalizeBrandLabel(p.brand), p.model ?? "", p.status, ...p.sellers.map(s => s.id)].join("\0").toLowerCase()),
    [report.changes],
  );

  const { complete, compared } = useMemo(() => {
    let comp = 0;
    let cmp = 0;
    for (const s of report.sellers) {
      if (s.total !== null) comp++;
      if (s.priorAt) cmp++;
    }
    return { complete: comp, compared: cmp };
  }, [report.sellers]);

  const query = deferredFilter.trim().toLowerCase();
  const visibleSellers = useMemo(() => {
    if (tab !== "店铺清单") return [];
    if (!query) return report.sellers;
    return report.sellers.filter((_, idx) => sellerSearchIndex[idx]!.includes(query));
  }, [tab, query, report.sellers, sellerSearchIndex]);

  const visibleProducts = useMemo(() => {
    if (tab !== "产品清单") return [];
    if (!query) return report.products;
    return report.products.filter((_, idx) => productSearchIndex[idx]!.includes(query));
  }, [tab, query, report.products, productSearchIndex]);

  const visibleChanges = useMemo(() => {
    if (tab !== "前天新增" || !compared) return [];
    if (!query) return report.changes;
    return report.changes.filter((_, idx) => changeSearchIndex[idx]!.includes(query));
  }, [tab, compared, query, report.changes, changeSearchIndex]);

  if (!report.sellers.length) return <p>暂无该日的正式采集。</p>;

  const rowCount = { 店铺清单: visibleSellers.length, 产品清单: visibleProducts.length,
    品牌汇总: 0, 前天新增: visibleChanges.length }[tab];
  const paginated = tab === "店铺清单" || tab === "产品清单";
  const pageCount = paginated ? Math.ceil(rowCount / pageSize) : 1;
  const page = Math.min(pageIndex, Math.max(0, pageCount - 1));
  const pagedSellers = tab === "店铺清单" ? visibleSellers.slice(page * pageSize, (page + 1) * pageSize) : [];
  const pagedProducts = tab === "产品清单" ? visibleProducts.slice(page * pageSize, (page + 1) * pageSize) : [];

  return <div className="flex min-h-0 flex-1 flex-col gap-2">
    <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1.5 text-ui-label tabular-nums">
      <label className="flex items-center gap-2">运行日 <select value={report.day} onChange={e => selectDay(e.target.value)} className={control}>
        {report.days.map(day => <option key={day}>{day}</option>)}
      </select></label>
      <span>目录验证 {complete}/{report.targets} 家</span>
      <span>前天 {report.baseline} · {compared ? "可比 " + compared + " 家" : "无可比店铺"}</span>
      <span className="text-ink-3">{formatBeijingTimestamp(report.observedAt)}（北京时间）</span>
      <button type="button" className={control} disabled={refreshing} onClick={onRefresh}>
        {refreshing ? "刷新中…" : "刷新"}
      </button>
    </div>
    <div className="flex shrink-0 flex-wrap gap-1.5 text-ui-label" role="group" aria-label="监控视图">
      {tabs.map(label => <button type="button" key={label} aria-pressed={tab === label}
        className={`${control} aria-pressed:border-accent aria-pressed:bg-accent-soft aria-pressed:text-accent-ink`}
        onClick={() => { setTab(label); setFilter(""); setPageIndex(0); }}>{label}</button>)}
    </div>
    {tab !== "品牌汇总" && (tab !== "前天新增" || compared > 0) && <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 text-ui-label">
      <label className="flex w-full items-center gap-2 sm:w-auto">
        <span className="shrink-0 font-medium">筛选</span>
        <input type="search" value={filter} onChange={e => { setFilter(e.target.value); setPageIndex(0); }}
          className="min-w-0 flex-1 rounded-control border border-line bg-surface px-3 py-1.5 placeholder:text-ink-3 focus-visible:outline-2 focus-visible:outline-accent sm:w-72"
          placeholder={tab === "店铺清单" ? "站点、店铺、卖家 ID 或品牌" : "站点、卖家 ID、品牌、型号或 ASIN"} />
      </label>
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="筛选结果与分页">
        <span className="mr-1 whitespace-nowrap tabular-nums text-ink-2" role="status">{rowCount.toLocaleString("zh-CN")} 条</span>
        {paginated && rowCount > PAGE_SIZE_OPTIONS[0] && (
          <label className="flex items-center gap-1.5 whitespace-nowrap text-ink-2">
            <span>每页</span>
            <select aria-label="每页条数" value={pageSize}
              onChange={e => { setPageSize(Number(e.target.value) as PageSizeOption); setPageIndex(0); }}
              className={control}>
              {PAGE_SIZE_OPTIONS.map(size => <option key={size} value={size}>{size} 条</option>)}
            </select>
          </label>
        )}
        {paginated && pageCount > 1 && <>
          <button type="button" className={control} disabled={!page} onClick={() => setPageIndex(page - 1)}>上一页</button>
          <span className="whitespace-nowrap tabular-nums">{page + 1} / {pageCount} 页</span>
          <button type="button" className={control} disabled={page + 1 === pageCount}
            onClick={() => setPageIndex(page + 1)}>下一页</button>
        </>}
      </div>
    </div>}
    {tab === "店铺清单" && <Table caption={tab} numbers={[5, 6]}
      headers={["店铺", "站点", "实测邮区", "对比状态", "采集时间", "目录 ASIN", "新增 ASIN", "详情"]}>
      {pagedSellers.length > 0 && pagedSellers.map(s => <tr key={s.domain + s.sellerId}>
        <td className="min-w-32"><StoreLink market={s.domain} seller={s.sellerId}>{s.name}</StoreLink><div className="text-ink-3">{s.sellerId}</div></td>
        <td>{s.domain}</td><td>{s.effectivePostcode || "待回读"}{s.location && <div>{s.location}</div>}</td>
        <td>{s.total == null ? "目录未核全" : "目录完整"} · {s.comparison}
          {s.error && <div className="max-w-64 wrap-anywhere text-ink-3">{s.error}</div>}</td>
        <td className="whitespace-nowrap tabular-nums text-ink-3">{formatBeijingTimestamp(s.observedAt)}</td>
        <td className={numeric}>{s.total ?? "—"}</td><td className={numeric}>{s.addedCount ?? "—"}</td>
        <td><StoreLink market={s.domain} seller={s.sellerId}>单店明细</StoreLink>
          <LazyDetails summary="采集记录" summaryClassName="cursor-pointer whitespace-nowrap text-accent-ink">
            {() => <>
              <div>名单品牌 {s.brands.map(normalizeBrandLabel).join("、") || "—"}</div><div>目标邮编 {s.targetPostcode || "—"}</div>
              <div>验证页数 {s.verifiedPages ?? "—"}</div>
              {s.priorAt && <div>对比快照 {formatBeijingTimestamp(s.priorAt)}</div>}
              {s.retainedSnapshotAt && <div>保留快照 {formatBeijingTimestamp(s.retainedSnapshotAt)}</div>}
              {s.error && <div className="max-w-64 break-all">{s.error}</div>}
            </>}
          </LazyDetails>
        </td>
      </tr>)}
    </Table>}
    {tab === "产品清单" &&
      <ProductTable key={`${page}-${pageSize}`} rows={pagedProducts} caption={tab} />}
    {tab === "品牌汇总" && <BrandSummary key={report.day} brands={report.brands} />}
    {tab === "前天新增" && (compared
      ? <ProductTable rows={visibleChanges} caption={tab} />
      : <p className="card px-3 py-4 text-ui-label text-ink-2" role="status">{report.baseline} 未取得同站同卖家、同实测邮区的完整可比快照，新增数未知。</p>)}
    <LazyDetails className="shrink-0 text-ui-label"
      summary="数据说明与卖家精灵导出覆盖"
      summaryClassName="cursor-pointer rounded-control px-2 py-1 text-ink-2 hover:bg-surface focus-visible:outline-2 focus-visible:outline-accent">
      {() => <>
        <p className="px-2 py-1 text-ink-3">产品清单每站每 ASIN 一行。导出观察为竞品样本，范围以各表为准。</p>
        <Table caption="卖家精灵导出覆盖" numbers={[2, 3]} compact headers={["站点", "导出时间", "有效 ASIN 行", "卖家可归因行"]}>
          {report.provenance.map(p => <tr key={p.market + p.observedAt}>
            <td>{p.market}</td><td className="whitespace-nowrap tabular-nums">{formatBeijingTimestamp(p.observedAt)}</td>
            <td className={numeric}>{p.rows}</td><td className={numeric}>{p.matched}</td>
          </tr>)}
        </Table>
      </>}
    </LazyDetails>
  </div>;
}

export default function SellerLaunches() {
  const embedded = useHubEmbed();
  const [day, setDay] = useState("");
  const [reloadTick, setReloadTick] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [result, setResult] = useState<{ report?: Report; error?: string }>();

  useEffect(() => {
    // 直接检测 embed 状态且不依赖 embedded state，Mount 时立即单次发起请求，避免二次触发或重复请求。
    if (window.parent === window || document.documentElement.dataset.embed !== "hub") return;

    if (reloadTick === 0) {
      const cached = getCachedReport(day);
      if (cached) {
        setResult({ report: cached });
        setRefreshing(false);
        return;
      }
    }

    setRefreshing(true);
    const requestId = crypto.randomUUID();
    const receive = (event: MessageEvent) => {
      if ((event.origin !== HUB_ORIGIN && event.origin !== window.location.origin) || event.source !== window.parent ||
          event.data?.type !== "rugged-sellers-report" || event.data.requestId !== requestId) return;
      if (event.data.report) setCachedReport(day, event.data.report);
      setResult({ report: event.data.report, error: event.data.error });
      setRefreshing(false);
      clearTimeout(timeout);
    };
    const timeout = window.setTimeout(() => {
      setResult((prev) => prev?.report ? prev : { error: "周报暂时无法读取，请稍后刷新。" });
      setRefreshing(false);
    }, 12000);
    window.addEventListener("message", receive);
    window.parent.postMessage({ type: "rugged-sellers-request", requestId, day }, hubTargetOrigin());
    return () => {
      clearTimeout(timeout);
      window.removeEventListener("message", receive);
    };
  }, [day, reloadTick]);

  return <section data-seller-launches-page="" className="min-w-0 lg:flex lg:max-h-[calc(100dvh-12px)] lg:flex-col">
    <PhoneBar back={{ to: "/topics", label: "主题" }} title="卖家上新" />
    <div className="mb-1.5 flex shrink-0 flex-wrap items-baseline gap-3">
      <h1 data-page-title="" className="text-ui-title-2 font-bold text-ink">卖家上新</h1>
      <Link className="hidden text-ui-label text-accent-ink hover:underline lg:inline" to="/topics">返回主题</Link>
      {embedded && <>
        <a className={control} target="_top" href={HUB_ORIGIN + "/activation-overview/rugged-sellers/stores/"}>竞对店铺汇总</a>
        <a className={control} target="_top" href={HUB_ORIGIN + "/activation-overview/rugged-sellers/dashboard/"}>店铺看板</a>
      </>}
    </div>
    {!embedded ? <p>请在 AI 企业中台的竞品情报中查看。</p>
      : result?.report ? <ReportView report={result.report} selectDay={(next) => { setDay(next); setReloadTick(0); }}
          onRefresh={() => setReloadTick((n) => n + 1)} refreshing={refreshing} />
      : <p role="status">{result?.error ?? "正在读取周报…"}</p>}
  </section>;
}
