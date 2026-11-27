import { useEffect, useMemo, useRef, useState } from "react";
import { useLoaderData, useSearchParams } from "react-router";
import { SITE } from "@aihot/site";
import type { SpecRow, SpecsResponse } from "@aihot/contracts/site";
import { apiGet, cachedPage } from "../lib/api.server";
import { breadcrumbLd, pageMeta } from "../lib/seo";
import { IntentLink } from "../components/ui/IntentLink";
import { PhoneBar } from "../components/shell/PhoneBar";
import type { Screen } from "../components/shell/screens";
import { DEVICE_SPECS, SPEC_COLUMNS, batteryMah, type DeviceSpec, type SpecKey } from "../features/specs/data";

export const handle: Screen = { home: "me", name: "参数表" };
export { pageHeaders as headers } from "../lib/api.server";

export async function loader({ request }: { request: Request }) {
  // The machine-read rows are an addition: without them the hand-checked table still shows.
  let auto: SpecsResponse = { devices: [], updatedAt: null };
  try {
    auto = await apiGet<SpecsResponse>("/api/site/specs", { signal: request.signal });
  } catch {}
  return cachedPage(60, auto);
}

type Row = DeviceSpec & { auto?: boolean };

const norm = (brand: string, model: string) => `${brand}|${model}`.toLowerCase().replace(/[\s\-_+]+/g, "");

/** Columns that hold a measurement: a machine-read value with no digit in it ("长续航电池", "轻量机身") says nothing and is dropped. */
const NEEDS_DIGIT = new Set<SpecKey>(["chip", "display", "ram", "virtualRam", "storage", "battery", "charging", "camera", "thermal", "body", "price"]);
/** A machine-read device with fewer values than this, once cleaned, stays out of the table unless a hand-checked row exists for it. */
const MIN_AUTO_FIELDS = 3;

function cleanFields(fields: Partial<Record<string, string>>): Partial<Record<SpecKey, string>> {
  const out: Partial<Record<SpecKey, string>> = {};
  for (const c of SPEC_COLUMNS) {
    const v = fields[c.key]?.trim();
    if (!v) continue;
    if (NEEDS_DIGIT.has(c.key) && !/\d/.test(v)) continue;
    if (c.key === "chip" && /^[45]G\b/i.test(v)) continue; // "5G 连接" is connectivity, not a processor
    if (c.key === "price" && /优惠码|可省/.test(v)) continue; // a coupon, not a price
    out[c.key] = v;
  }
  return out;
}

function fromAuto(r: SpecRow): Row {
  return { brand: r.brand.trim(), model: r.model.trim(), kind: r.kind, status: r.status, ...cleanFields(r.fields ?? {}), source: r.source, auto: true };
}

/** Hand-checked rows and machine-read ones: per device the newer source leads, the other fills its blanks. */
function merge(auto: SpecRow[]): Row[] {
  const rows = new Map<string, Row>(DEVICE_SPECS.map((d) => [norm(d.brand, d.model), { ...d }]));
  // One spelling per brand: the hand-checked one, else the first machine-read one ("Doogee" shows as "DOOGEE").
  const brandName = new Map<string, string>();
  for (const d of DEVICE_SPECS) if (!brandName.has(d.brand.toLowerCase())) brandName.set(d.brand.toLowerCase(), d.brand);
  for (const r of auto) {
    const a = fromAuto(r);
    const b = a.brand.toLowerCase();
    if (!brandName.has(b)) brandName.set(b, a.brand);
    a.brand = brandName.get(b)!;
    const k = norm(a.brand, a.model);
    const known = rows.get(k);
    if (!known) {
      if (SPEC_COLUMNS.filter((c) => a[c.key]).length >= MIN_AUTO_FIELDS) rows.set(k, a);
      continue;
    }
    const autoNewer = (a.source.date ?? "") > (known.source.date ?? "");
    const [lead, rest] = autoNewer ? [a, known] : [known, a];
    const out: Row = { ...lead, brand: known.brand, model: known.model };
    for (const c of SPEC_COLUMNS) if (!out[c.key] && rest[c.key]) out[c.key] = rest[c.key];
    if (!out.status || out.status === "—") out.status = rest.status;
    rows.set(k, out);
  }
  return [...rows.values()];
}

export function meta() {
  const brands = [...new Set(DEVICE_SPECS.map((d) => d.brand))];
  return pageMeta({
    title: `三防机型参数表：${brands.join("、")}`,
    description: "竞品三防手机和平板的处理器、屏幕、内存、存储、电池、热成像、防护等级和价格，每一项都标明来源文章。",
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

const chip = (on: boolean) =>
  `rounded-full px-2.5 py-0.5 text-ui-label transition-colors ${on ? "bg-surface font-semibold text-ink shadow-sm" : "text-ink-3 hover:text-ink"}`;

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

export default function SpecsPage() {
  const auto = useLoaderData<typeof loader>();
  const all = useMemo(() => merge(auto.devices), [auto]);
  const brands = useMemo(() => [...new Set(all.map((d) => d.brand))].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" })), [all]);
  // Filters live in the address, so a reload or a shared link opens the same view.
  const [params, setParams] = useSearchParams();
  const brandParam = params.get("brand");
  const brand = brandParam && brands.includes(brandParam) ? brandParam : null;
  const kindParam = params.get("kind");
  const kind: DeviceSpec["kind"] | null = kindParam === "手机" || kindParam === "平板" ? kindParam : null;
  const sortParam = params.get("sort");
  const sort: Sort = SORTS.some((x) => x.key === sortParam) ? (sortParam as Sort) : "brand";
  const setParam = (key: string, value: string | null) =>
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      if (value === null) next.delete(key);
      else next.set(key, value);
      return next;
    }, { replace: true, preventScrollReset: true });
  const rows = useMemo(
    () => sorted(all.filter((d) => (!brand || d.brand === brand) && (!kind || d.kind === kind)), sort),
    [all, brand, kind, sort],
  );
  const autoCount = all.filter((d) => d.auto).length;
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
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setMax(false); };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [max]);

  // Framed by the hub, the table reaches the bottom of the frame instead of stopping 11rem above the window edge.
  const scrollRef = useRef<HTMLDivElement>(null);
  const [fill, setFill] = useState<number | null>(null);
  useEffect(() => {
    const box = scrollRef.current;
    if (max || !box || document.documentElement.dataset.embed !== "hub") { setFill(null); return; }
    const fit = () => {
      const page = box.closest("[data-specs-page]"), main = document.getElementById("main");
      const below = (page ? page.getBoundingClientRect().bottom - box.getBoundingClientRect().bottom : 0)
        + (main ? parseFloat(getComputedStyle(main).paddingBottom) || 0 : 0);
      setFill(Math.max(240, Math.floor(window.innerHeight - box.getBoundingClientRect().top - window.scrollY - below)));
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [max, rows.length]);

  return (
    <div className="pb-6" data-specs-page="">
      <PhoneBar back={{ to: "/more", label: "我的" }} title="参数表" />
      <header className="flex flex-wrap items-baseline gap-x-3 gap-y-1 pt-2 lg:pt-0">
        <h1 data-page-title="" className="shrink-0 text-ui-heading-lg font-semibold leading-[1.3] text-ink">竞品机型参数表</h1>
        <p className="min-w-0 text-ui-label leading-relaxed text-ink-3">
          <span className="num">{all.length}</span> 款三防手机和平板，参数摘自站内文章原文，每行都能点到来源。“—”表示原文没写。
          {autoCount > 0 && <> 其中 <span className="num">{autoCount}</span> 款由模型从新文章自动抽取，标“自动”。</>}
        </p>
      </header>

      <div className={max ? "fixed inset-0 z-50 flex flex-col bg-bg p-4" : ""}>
      <div className="mt-2.5 flex shrink-0 flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-0.5 rounded-full bg-bg-sunk p-0.5">
          <button type="button" className={chip(brand === null)} onClick={() => setParam("brand", null)}>全部品牌</button>
          {brands.map((b) => (
            <button key={b} type="button" className={chip(brand === b)} onClick={() => setParam("brand", b)}>{b}</button>
          ))}
        </div>
        <div className="flex gap-0.5 rounded-full bg-bg-sunk p-0.5">
          {([null, "手机", "平板"] as const).map((k) => (
            <button key={k ?? "all"} type="button" className={chip(kind === k)} onClick={() => setParam("kind", k)}>{k ?? "全部类型"}</button>
          ))}
        </div>
        <label className="ml-auto flex items-center gap-2 text-ui-label text-ink-3">
          排序
          <select value={sort} onChange={(e) => setParam("sort", e.target.value === "brand" ? null : e.target.value)} className="rounded-md border border-line bg-surface px-2 py-0.5 text-ink">
            {SORTS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
          </select>
        </label>
        <button
          type="button"
          onClick={() => setMax((m) => !m)}
          title={max ? "退出最大化（Esc）" : "参数表铺满窗口"}
          className="rounded-md border border-line bg-surface px-2 py-0.5 text-ui-label text-ink-2 hover:text-ink"
        >
          {max ? "退出最大化" : "最大化"}
        </button>
      </div>

      <div ref={scrollRef} style={!max && fill ? { maxHeight: fill } : undefined} className={`mt-2.5 overflow-auto rounded-card border border-line bg-surface ${max ? "min-h-0 flex-1" : "max-h-[calc(100dvh-11rem)]"}`}>
        <table className="w-full border-collapse text-left text-ui-label leading-[1.5]">
          <thead className="bg-bg-sunk text-ui-caption-lg text-ink-3">
            <tr>
              <th scope="col" className={`z-20 ${TH}`}>品牌</th>
              <th scope="col" className={`z-20 ${TH}`}>类型</th>
              <th scope="col" className={`left-0 z-30 ${TH}`}>型号</th>
              <th scope="col" className={`z-20 ${TH}`} style={{ minWidth: widths.status }}>状态</th>
              {SPEC_COLUMNS.map((c) => (
                <th key={c.key} scope="col" className={`z-20 ${TH}`} style={{ minWidth: widths[c.key] }}>{c.label}</th>
              ))}
              <th scope="col" className={`z-20 ${TH}`} style={{ minWidth: widths.source }}>来源</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line-soft">
            {rows.map((d) => (
              <tr key={norm(d.brand, d.model)} className="hover:bg-bg-sunk/50">
                <td className={`${TD} whitespace-nowrap text-ink-2`}>{d.brand}</td>
                <td className={`${TD} whitespace-nowrap text-ink-3`}>{d.kind}</td>
                <th scope="row" className={`sticky left-0 z-10 bg-surface font-semibold text-ink whitespace-nowrap ${TD}`}>{d.model}</th>
                <td className={`${TD} text-accent`}>{d.status}</td>
                {SPEC_COLUMNS.map((c) => {
                  const v = d[c.key];
                  return (
                    <td key={c.key} className={`${TD} ${v ? "text-ink-2" : "text-ink-4"}`}>{v ? <Clamp text={v} /> : "—"}</td>
                  );
                })}
                <td className={`${TD}`}>
                  <IntentLink to={`/items/${d.source.articleId}`} className="text-ink-3 hover:text-accent">
                    {d.source.title}
                  </IntentLink>
                  {d.source.date && <span className="num ml-1.5 whitespace-nowrap text-ui-caption-md text-ink-4">{d.source.date}</span>}
                  {d.auto && <span className="ml-1.5 whitespace-nowrap rounded bg-bg-sunk px-1 text-ui-caption-md text-ink-4">自动</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length === 0 && <p className="mt-4 text-center text-ui-label text-ink-4">这个筛选下没有机型。</p>}
      </div>
    </div>
  );
}
