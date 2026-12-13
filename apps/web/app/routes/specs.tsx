import { useEffect, useMemo, useRef, useState } from "react";
import { useLoaderData, useSearchParams } from "react-router";
import { SITE } from "@aihot/site";
import { specDeviceKey, type SpecSource, type SpecsResponse } from "@aihot/contracts/site";
import { apiGet, cachedPage } from "../lib/api.server";
import { breadcrumbLd, pageMeta } from "../lib/seo";
import { IntentLink } from "../components/ui/IntentLink";
import { PhoneBar } from "../components/shell/PhoneBar";
import type { Screen } from "../components/shell/screens";
import { DEVICE_SPECS, SPEC_COLUMNS, batteryMah, type DeviceSpec } from "../features/specs/data";
import { mergeSpecs, type Row } from "../features/specs/review";

export const handle: Screen = { home: "me", name: "参数表" };
export { pageHeaders as headers } from "../lib/api.server";

export async function loader({ request }: { request: Request }) {
  // The machine-read rows are an addition: without them the hand-checked table still shows.
  try {
    const auto = await apiGet<SpecsResponse>("/api/site/specs", { signal: request.signal });
    return cachedPage(60, { ...auto, limited: false });
  } catch {
    return cachedPage(0, { devices: [], updatedAt: null, limited: true });
  }
}

export function meta() {
  const brands = [...new Set(DEVICE_SPECS.map((d) => d.brand))];
  return pageMeta({
    title: `三防机型参数表：${brands.join("、")}`,
    description: "对照竞品手机和平板的处理器、屏幕、内存、存储和电池等参数，逐项查看出处和不同来源的差异。",
    path: "/specs",
    jsonLd: [breadcrumbLd([{ name: SITE.name, path: "/" }, { name: "参数表", path: "/specs" }])],
  });
}

type Sort = "brand" | "battery" | "date";
const SORTS: Array<{ key: Sort; label: string }> = [
  { key: "brand", label: "按品牌" },
  { key: "battery", label: "电池从大到小" },
  { key: "date", label: "来源从新到旧" },
];

function sorted(list: Row[], sort: Sort): Row[] {
  const out = [...list];
  if (sort === "battery") out.sort((a, b) => batteryMah(b) - batteryMah(a));
  else if (sort === "date") out.sort((a, b) => (b.source.date ?? "").localeCompare(a.source.date ?? ""));
  else out.sort((a, b) => a.brand.localeCompare(b.brand, undefined, { sensitivity: "base" }) || a.model.localeCompare(b.model));
  return out;
}

// Header cells stick to the top of the scrolling table box, so the column names stay in view.
const TH = "sticky top-0 bg-bg-sunk px-2.5 py-2 font-semibold whitespace-nowrap";
const TD = "px-2.5 py-2 align-top break-words";

/** Rough width in px at the table's text size: CJK and full-width characters are square, the rest about half. */
const textPx = (s: string) => [...s].reduce((n, ch) => n + (/[\u2e80-\uffff]/.test(ch) ? 13 : 8), 0);
/** Wide enough for a column's longest value to fit in about two lines, and never narrower than its header. */
const colWidth = (label: string, values: Array<string | undefined>, cap = 440) =>
  `${Math.round(Math.min(cap, Math.max(textPx(label), ...values.map((v) => (textPx(v ?? "—") / 2) * 1.3))) + 20)}px`;

/** Shows two lines; when the value runs longer, a click (or Enter) opens the rest and closes it again. */
function Clamp({ text }: { text: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [clipped, setClipped] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || open) return;
    const check = () => setClipped(el.scrollHeight > el.clientHeight + 1);
    check();
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => ro.disconnect();
  }, [text, open]);
  const toggles = clipped || open;
  const toggle = () => setOpen((o) => !o);
  return (
    <span
      ref={ref}
      className={`${open ? "" : "line-clamp-2"} ${toggles ? "cursor-pointer hover:text-ink" : ""}`}
      title={clipped && !open ? "点击展开全文" : undefined}
      role={toggles ? "button" : undefined}
      tabIndex={toggles ? 0 : undefined}
      aria-expanded={toggles ? open : undefined}
      onClick={toggles ? toggle : undefined}
      onKeyDown={toggles ? (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); } } : undefined}
    >
      {text}
    </span>
  );
}

function SourceLink({ source, official, number }: { source: SpecSource; official?: string; number: number }) {
  if (official) return <a className="text-accent underline" href={official} target="_blank" rel="noopener noreferrer">厂商产品页 ↗</a>;
  return (
    <IntentLink to={`/items/${source.articleId}`} title={source.title} className="text-accent hover:underline">
      文章 {number}{source.date && <span className="num ml-1.5">{source.date}</span>}
    </IntentLink>
  );
}

function ReviewDialog({ row, close }: { row: Row; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  const fields = [{ key: "status", label: "原文状态" } as const, ...SPEC_COLUMNS].filter(c => row.proof[c.key]);
  fields.sort((a, b) => Number(!!row.proof[b.key]?.other) - Number(!!row.proof[a.key]?.other));
  const sources = new Map<string, SpecSource>();
  for (const { key } of fields) {
    const p = row.proof[key]!;
    if (!p.official) sources.set(p.source.articleId, p.source);
    if (p.other) sources.set(p.other.source.articleId, p.other.source);
  }
  const sourceNo = (source: SpecSource) => [...sources.keys()].indexOf(source.articleId) + 1;
  return (
    <dialog ref={ref} aria-labelledby="spec-device" onClose={() => { if (!ref.current?.open) close(); }}
      onClick={e => { if (e.target === e.currentTarget) e.currentTarget.close(); }}
      className="spec-review m-auto w-[min(700px,94vw)] max-w-none rounded-card border border-line bg-surface text-ink shadow-xl backdrop:bg-black/40">
      <div>
        <header className="flex items-center justify-between gap-3 border-b border-line bg-bg-sunk px-4 py-3">
          <div className="min-w-0">
            <h2 id="spec-device" className="text-ui-heading-md font-semibold break-words">{row.brand} {row.model}</h2>
            <p className="text-ui-label text-ink-3">{row.review ? "来源有差异，优先核对高亮项" : "逐项核对出处"} · {fields.length} 项</p>
          </div>
          <button type="button" className="min-h-10 shrink-0 rounded-control border border-line bg-surface px-3 text-ui-label" onClick={() => ref.current?.close()}>关闭</button>
        </header>
        <div className="max-h-[min(70dvh,680px)] overflow-y-auto overscroll-contain text-ui-label">
        <dl className="divide-y divide-line">
          {fields.map(c => {
            const proof = row.proof[c.key]!;
            return <div key={c.key} className={`grid grid-cols-[5.2em_minmax(0,1fr)] gap-2 px-4 py-3 ${proof.other ? "bg-accent-softer" : ""}`}>
              <dt className="text-ink-3">{c.label}</dt>
              <dd className="min-w-0 [overflow-wrap:anywhere]">
                <p className="font-semibold">{row[c.key]}</p>
                <p className="mt-1 text-ui-caption-lg text-ink-3">{proof.auto && "自动提取 · "}<SourceLink {...proof} number={sourceNo(proof.source)} /></p>
                {proof.other && <div className="mt-2 border-l-2 border-accent pl-2">
                  <p className="font-semibold">另一来源 · {proof.other.value}</p>
                  <p className="mt-1 text-ui-caption-lg"><SourceLink source={proof.other.source} number={sourceNo(proof.other.source)} /></p>
                </div>}
              </dd>
            </div>;
          })}
        </dl>
        <ol className="space-y-2 border-t border-line bg-bg-sunk px-4 py-3 text-ui-caption-lg text-ink-2">
          {[...sources.values()].map((source, i) => (
            <li key={source.articleId} className="[overflow-wrap:anywhere]">
              <IntentLink to={`/items/${source.articleId}`} className="hover:underline">文章 {i + 1} · {source.title}</IntentLink>
            </li>
          ))}
        </ol>
        </div>
      </div>
    </dialog>
  );
}

export default function SpecsPage() {
  const auto = useLoaderData<typeof loader>();
  const all = useMemo(() => mergeSpecs(auto.devices), [auto.devices]);
  const [checking, setChecking] = useState<Row | null>(null);
  // Filters live in the address, so a reload or a shared link opens the same view.
  const [params, setParams] = useSearchParams();
  const mode = params.get("review");
  const review = !auto.limited && (mode === "sparse" || mode === "conflict") ? mode : "";
  const matchesView = (d: Row, value: string | null) => value === "conflict" ? d.review : value === "sparse" ? d.sparse : !d.sparse;
  const candidates = useMemo(() => all.filter(d => matchesView(d, review)), [all, review]);
  const brands = useMemo(() => [...new Set(candidates.map(d => d.brand))].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" })), [candidates]);
  const brandParam = params.get("brand");
  const brand = brandParam && brands.includes(brandParam) ? brandParam : null;
  const kindParam = params.get("kind");
  const kind: DeviceSpec["kind"] | null = kindParam === "手机" || kindParam === "平板" ? kindParam : null;
  const sortParam = params.get("sort");
  const sort: Sort = SORTS.some((x) => x.key === sortParam) ? (sortParam as Sort) : "brand";
  const setParam = (key: string, value: string | null) =>
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      if (key === "review" && !all.some(d => matchesView(d, value) && (!brand || d.brand === brand) && (!kind || d.kind === kind))) {
        next.delete("brand");
        next.delete("kind");
      }
      if (value === null) next.delete(key);
      else next.set(key, value);
      return next;
    }, { replace: true, preventScrollReset: true });
  const rows = useMemo(
    () => sorted(candidates.filter((d) => (!brand || d.brand === brand) && (!kind || d.kind === kind)), sort),
    [candidates, brand, kind, sort],
  );
  const conflicts = all.filter(d => d.review).length;
  const sparse = all.filter(d => d.sparse).length;
  // Widths come from every row, not the filtered ones, so switching brands does not reflow the columns.
  const widths = useMemo(() => {
    const out: Record<string, string> = {
      status: colWidth("状态", all.map((d) => d.status)),
      source: colWidth("来源", all.map((d) => `${d.source.title} ${d.source.date ?? ""} 自动`), 380),
    };
    for (const c of SPEC_COLUMNS) out[c.key] = colWidth(c.label, all.map((d) => d[c.key]));
    return out;
  }, [all]);
  const [max, setMax] = useState(false);
  useEffect(() => {
    if (!max) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.querySelector("dialog[open]")) setMax(false); };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [max]);

  // Size against the real toolbar and mobile navigation, including the safe area.
  const scrollRef = useRef<HTMLDivElement>(null);
  const toolbar = useRef<HTMLDivElement>(null);
  const [fill, setFill] = useState<number | null>(null);
  useEffect(() => {
    const box = scrollRef.current;
    if (max || !box || document.documentElement.dataset.embed !== "hub") { setFill(null); return; }
    const fit = () => {
      const main = document.getElementById("main");
      const below = main ? parseFloat(getComputedStyle(main).paddingBottom) || 0 : 0;
      setFill(Math.max(160, Math.floor(window.innerHeight - box.getBoundingClientRect().top - window.scrollY - below - 2)));
    };
    fit();
    const observer = new ResizeObserver(fit);
    if (toolbar.current) observer.observe(toolbar.current);
    const header = box.closest("[data-specs-page]")?.querySelector("header");
    if (header) observer.observe(header);
    window.addEventListener("resize", fit);
    return () => { observer.disconnect(); window.removeEventListener("resize", fit); };
  }, [max, rows.length]);

  return (
    <div className="pb-6" data-specs-page="">
      <PhoneBar back={{ to: "/more", label: "我的" }} title="参数表" />
      <header className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h1 data-page-title="" className="shrink-0 text-ui-heading-lg font-semibold leading-[1.3] text-ink">竞品机型参数表</h1>
        <span className="num text-ui-label text-ink-3">{rows.length} 款</span>
        {auto.limited ? <span role="status" className="text-ui-label text-accent">自动资料暂不可用，仅显示人工整理数据</span>
          : conflicts > 0 && <button type="button" aria-pressed={review === "conflict"} onClick={() => setParam("review", review === "conflict" ? null : "conflict")}
              className="rounded-control bg-accent-soft px-2 py-1 text-ui-label text-accent-ink hover:underline">{review === "conflict" ? "返回主表" : `待核对 ${conflicts}`}</button>}
        <span className="hidden text-ui-label text-ink-3 lg:inline">点型号查看出处，横向滚动查看更多参数。“—” 表示暂无资料。</span>
      </header>
      <div className={max ? "fixed inset-0 z-50 flex flex-col bg-bg p-2 lg:p-4" : ""}>
      <div ref={toolbar} className="spec-toolbar my-2 grid shrink-0 grid-cols-2 gap-1.5 text-ui-label lg:flex lg:flex-wrap lg:items-center">
        <select aria-label="品牌" value={brand ?? ""} onChange={e => setParam("brand", e.target.value || null)}>
          <option value="">全部品牌</option>
          {brands.map(b => <option key={b} value={b}>{b}</option>)}
        </select>
        <select aria-label="类型" value={kind ?? ""} onChange={e => setParam("kind", e.target.value || null)}>
          <option value="">全部类型</option><option>手机</option><option>平板</option>
        </select>
        <select aria-label="核验状态" value={review} onChange={e => setParam("review", e.target.value || null)}>
          <option value="">主要机型 ({all.length - sparse})</option>
          <option value="conflict">待核对 ({conflicts})</option>
          <option value="sparse">资料较少 ({sparse})</option>
        </select>
        <select aria-label="排序" value={sort} onChange={e => setParam("sort", e.target.value === "brand" ? null : e.target.value)} className="lg:ml-auto">
          {SORTS.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
        </select>
        <button type="button" onClick={() => setMax(m => !m)} title={max ? "退出最大化（Esc）" : "参数表铺满窗口"}>
          {max ? "退出最大化" : "最大化"}
        </button>
      </div>
      <div ref={scrollRef} style={!max && fill ? { height: fill } : undefined} className={`overflow-auto rounded-card border border-line bg-surface ${max ? "min-h-0 flex-1" : fill ? "" : "max-h-[calc(100dvh-11rem)]"}`} tabIndex={0} aria-label="机型参数，可横向滚动">
      <table className="w-full border-collapse text-left text-ui-label leading-[1.5]">
          <thead className="bg-bg-sunk text-ui-caption-lg text-ink-3">
            <tr>
              <th scope="col" className={`left-0 z-30 ${TH}`}>型号 · 核验</th>
              <th scope="col" className={`hidden lg:table-cell z-20 ${TH}`}>品牌</th>
              <th scope="col" className={`hidden lg:table-cell z-20 ${TH}`}>类型</th>
              <th scope="col" className={`z-20 ${TH}`} style={{ minWidth: widths.status }}>原文状态</th>
              {SPEC_COLUMNS.map((c) => (
                <th key={c.key} scope="col" className={`z-20 ${TH}`} style={{ minWidth: widths[c.key] }}>{c.label}</th>
              ))}
              <th scope="col" className={`z-20 ${TH}`} style={{ minWidth: widths.source }}>最近文章</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line-soft">
            {rows.map((d) => (
              <tr key={specDeviceKey(d.brand, d.model, d.kind)} className="hover:bg-bg-sunk/50">
                <th scope="row" className={`spec-model sticky left-0 z-10 bg-surface text-ink ${TD}`}>
                  <button type="button" className="block w-full text-left text-accent hover:underline" aria-label={`核验 ${d.brand} ${d.model}`} onClick={() => setChecking(d)}>
                    <span className="block font-semibold">{d.model}</span>
                    <span className="block text-ui-caption-md font-normal text-ink-3 lg:hidden">{d.brand} · {d.kind}</span>
                    {d.review && <span className="mt-1 inline-block rounded-mark bg-accent-soft px-1 text-ui-caption-md font-semibold text-accent-ink">待核对</span>}
                  </button>
                </th>
                <td className={`hidden lg:table-cell ${TD} whitespace-nowrap text-ink-2`}>{d.brand}</td>
                <td className={`hidden lg:table-cell ${TD} whitespace-nowrap text-ink-3`}>{d.kind}</td>
                <td className={`${TD} text-accent`}>{d.status}</td>
                {SPEC_COLUMNS.map((c) => {
                  const v = d[c.key];
                  return (
                    <td key={c.key} className={`${TD} ${v ? "text-ink-2" : "text-ink-4"} ${d.proof[c.key]?.other ? "bg-accent-softer" : ""}`}>
                      {v ? <Clamp text={v} /> : "—"}
                      {d.proof[c.key]?.other && <button type="button" className="mt-1 block font-semibold text-accent underline" onClick={() => setChecking(d)}>比对来源</button>}
                    </td>
                  );
                })}
                <td className={`${TD}`}>
                  <IntentLink to={`/items/${d.source.articleId}`} className="text-ink-3 hover:text-accent">
                    {d.source.title}
                  </IntentLink>
                  {d.source.date && <span className="num ml-1.5 whitespace-nowrap text-ui-caption-md text-ink-4">{d.source.date}</span>}
                  {d.auto && <span className="ml-1.5 whitespace-nowrap rounded-mark bg-bg-sunk px-1 text-ui-caption-md text-ink-4">含自动提取</span>}
                </td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={SPEC_COLUMNS.length + 5} className="px-3 py-5 text-ink-3">当前筛选下没有机型。</td></tr>}
          </tbody>
        </table>
      </div>
      {checking && <ReviewDialog row={checking} close={() => setChecking(null)} />}
      </div>
    </div>
  );
}
