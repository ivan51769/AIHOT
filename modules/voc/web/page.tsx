import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { data, Link, useLoaderData } from "react-router";
import { apiGet } from "../../../apps/web/app/lib/api.server";
import { stripBasePath, withBasePath } from "../../../apps/web/app/lib/base-path";
import { PhoneBar } from "../../../apps/web/app/components/shell/PhoneBar";
import type { Screen } from "../../../apps/web/app/components/shell/screens";
import { sourceUrl, summarizeReviews, type Match, type Review } from "../analysis";
import { redditSamples } from "../samples.server";
import { VOC_TITLE } from "../web";
import { buildVocUrlSearch, parseVocUrlFilters, type VocUrlFilters } from "./url-filters";
import { CategoriesShareChart, SentimentBreakdownChart, ShareOfVoiceChart } from "./charts-comparison";
import { MentionsByCategoriesChart, MentionsReachChart, SentimentByCategoriesChart, SentimentTrendChart } from "./charts-primary";
import { ChartPeriod } from "./chart-tooltip";
import { EvidenceDrawer } from "./evidence-drawer";
import { CompetitorGapMatrix } from "./gap-matrix";
import { VocQuestionsSection } from "./questions-view";
import { VocReportsSection } from "./reports-view";
import type { StoredVocReport } from "../report/generator";
import {
  channelDisplayLabel,
  shanghaiPeriod,
  type PendingEvidence,
  formatCompactNumber,
  type DrilldownFilter,
  type VocEvidenceResponse,
  type VocGranularity,
  type VocOverviewResponse,
  type VocQuestionsResponse,
} from "./types";

export const handle: Screen = { name: VOC_TITLE, tab: "me" };
export const meta = () => [{ title: VOC_TITLE + " · 三防竞品情报" }, { name: "robots", content: "noindex" }];
export const headers = () => ({ "Cache-Control": "no-store" });

const EMPTY_OVERVIEW: VocOverviewResponse = {
  meta: {
    totalMentions: 0,
    uniqueVoices: 0,
    analyzedCount: 0,
    pendingCount: 0,
    officialNewsCount: 0,
    youtubeConnected: false,
    redditConnected: false,
    lowSample: true,
    hasDemoData: false,
    demoMentionsCount: 0,
    reachTotal: null,
    reachMeasuredCount: 0,
    reachActualTotal: 0,
    firstMetricDate: null,
    lastMetricDate: null,
    granularity: "day",
    from: null,
    to: null,
  },
  filters: {
    brands: [
      { key: "ulefone", label: "Ulefone" },
      { key: "rugone", label: "RugOne" },
      { key: "blackview", label: "Blackview" },
      { key: "oukitel", label: "Oukitel" },
      { key: "doogee", label: "Doogee" },
    ],
    models: [],
    countries: [],
    channels: [],
  },
  mentionsAndReach: [],
  mentionsByCategories: [],
  sentimentTrend: [],
  sentimentByCategories: [],
  shareOfVoice: { total: [], social: [], non_social: [] },
  sentimentBreakdown: [],
  categoriesShare: [],
};

const EMPTY_QUESTIONS: VocQuestionsResponse = {
  meta: {
    analyzedOwnCount: 0,
    analyzedAllCount: 0,
    prePurchaseCount: 0,
    postPurchaseCount: 0,
    minRecurrenceSamples: 5,
    lowSample: true,
  },
  q1ProsCons: { brandScope: "Ulefone / RugOne", denominator: 0, pros: [], cons: [] },
  q2NextGen: { denominator: 0, add: [], remove: [], improve: [] },
  q3Journey: { preDenominator: 0, postDenominator: 0, prePurchaseFocus: [], postPurchasePain: [] },
  q4Recurrence: { denominator: 0, minSamples: 5, items: [] },
  q5CompetitorGap: { competitorDenominator: 0, items: [] },
  q6BrandPillars: { denominator: 0, pillars: [] },
};

export async function loader({ request }: { request: Request }) {
  const url = new URL(request.url);
  const isSample = url.searchParams.get("sample") === "reddit";
  const initialFilters: VocUrlFilters = parseVocUrlFilters(url.searchParams);
  if (isSample) {
    return data({
      isSample: true as const,
      initialFilters,
      overview: EMPTY_OVERVIEW,
      questions: EMPTY_QUESTIONS,
      reports: [] as StoredVocReport[],
      apiError: null as string | null,
      sampleSummary: summarizeReviews(redditSamples),
    });
  }

  const ovQuery = new URLSearchParams();
  const qQuery = new URLSearchParams();
  for (const key of ["from", "to"]) {
    const val = url.searchParams.get(key);
    if (val) {
      ovQuery.set(key, val);
      qQuery.set(key, val);
    }
  }
  ovQuery.set("granularity", initialFilters.granularity);
  if (initialFilters.brand) {
    ovQuery.set("brands", initialFilters.brand);
    qQuery.set("brand", initialFilters.brand);
  }
  if (initialFilters.modelId) {
    ovQuery.set("modelId", initialFilters.modelId);
    qQuery.set("modelId", initialFilters.modelId);
  }
  if (initialFilters.country) {
    ovQuery.set("country", initialFilters.country);
    qQuery.set("country", initialFilters.country);
  }
  if (initialFilters.channel) {
    ovQuery.set("channel", initialFilters.channel);
    qQuery.set("channel", initialFilters.channel);
  }
  const ovQs = ovQuery.toString();
  const qQs = qQuery.toString();
  try {
    const [overview, questions, reportList] = await Promise.all([
      apiGet<VocOverviewResponse>(`/api/voc/overview${ovQs ? `?${ovQs}` : ""}`, { signal: request.signal }),
      apiGet<VocQuestionsResponse>(`/api/voc/questions${qQs ? `?${qQs}` : ""}`, { signal: request.signal }),
      apiGet<{ reports: StoredVocReport[] }>("/api/voc/reports", { signal: request.signal }).catch(() => ({ reports: [] })),
    ]);
    return data({
      isSample: false as const,
      initialFilters,
      overview,
      questions,
      reports: reportList.reports,
      apiError: null as string | null,
      sampleSummary: null,
    });
  } catch {
    return data({
      isSample: false as const,
      initialFilters,
      overview: EMPTY_OVERVIEW,
      questions: EMPTY_QUESTIONS,
      reports: [] as StoredVocReport[],
      apiError: "暂时无法读取 VoC 聚合接口，请稍后刷新。",
      sampleSummary: null,
    });
  }
}

const selectStyle = "voc-lg-select";

const QUICK_ANCHORS = [
  { id: "voc-charts", label: "7 图概览" },
  { id: "voc-q1", label: "Q1 优缺点" },
  { id: "voc-q2", label: "Q2 下代诉求" },
  { id: "voc-q3", label: "Q3 预期落差" },
  { id: "voc-q4", label: "Q4 复发雷达" },
  { id: "voc-q5", label: "Q5 竞品差距" },
  { id: "voc-q6", label: "Q6 品牌五维" },
] as const;

const GRANULARITY_ZH: Record<VocGranularity, string> = {
  day: "按日",
  week: "按周",
  month: "按月",
  year: "按年",
};

function SampleEvidence({ review, match }: { review: Review; match?: Match }) {
  const original = sourceUrl(review.url);
  return (
    <div className="space-y-1.5 text-ui-body-sm">
      <blockquote className="whitespace-pre-line border-l-2 border-line-strong pl-3 text-ink-2">{review.original}</blockquote>
      {review.translation && <p className="text-ink-2"><strong>中文译文：</strong>{review.translation}</p>}
      {match && <p className="text-ink-3"><strong>型号依据：</strong>{match.excerpt}</p>}
      {original && <a href={original} target="_blank" rel="noreferrer" className="text-accent underline underline-offset-2">查看原评</a>}
    </div>
  );
}

export default function VocPage() {
  const loaderData = useLoaderData<typeof loader>();

  if (loaderData.isSample && loaderData.sampleSummary) {
    const { painPoints, models, pending } = loaderData.sampleSummary;
    return (
      <div className="pb-6">
        <PhoneBar back={{ to: "/more", label: "我的" }} title={VOC_TITLE} />
        <header className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h1 data-page-title className="text-ui-heading-plus font-semibold text-ink">{VOC_TITLE} · Reddit 验收样本</h1>
          <Link to="/voc" className="text-ui-label font-medium text-accent underline underline-offset-2">返回 7 图监测看板</Link>
        </header>
        <p className="mb-3 rounded-control bg-accent-soft px-3 py-2 text-ui-body-sm text-ink-2">
          公开 Reddit 验收样本（{models.length} 个已确认型号，{pending.length} 条待核），仅供核验防混评与归属规则。
        </p>
        <div className="space-y-3">
          {painPoints.map((p) => (
            <div key={p.key} className="card p-3">
              <p className="font-semibold text-ink">{p.model.brand} {p.model.model} · {p.issue.component}（n = {p.evidence.length}）</p>
              <p className="mt-1 text-ui-body-sm text-ink-2">{p.issue.description}</p>
              <div className="mt-2">{p.evidence.map((e) => <SampleEvidence key={e.review.id} review={e.review} match={e.match} />)}</div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return <Dashboard loaderData={loaderData} />;
}

function Dashboard({ loaderData }: { loaderData: ReturnType<typeof useLoaderData<typeof loader>> }) {
  const [overview, setOverview] = useState<VocOverviewResponse>(loaderData.overview);
  const [questions, setQuestions] = useState<VocQuestionsResponse>(loaderData.questions);
  const [granularity, setGranularity] = useState<VocGranularity>(loaderData.initialFilters.granularity);
  const [brandFilter, setBrandFilter] = useState(loaderData.initialFilters.brand);
  const [modelFilter, setModelFilter] = useState(loaderData.initialFilters.modelId);
  const [countryFilter, setCountryFilter] = useState(loaderData.initialFilters.country);
  const [channelFilter, setChannelFilter] = useState(loaderData.initialFilters.channel);
  const [loadingOverview, setLoadingOverview] = useState(false);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerFilter, setDrawerFilter] = useState<DrilldownFilter | null>(null);
  const [drawerLoading, setDrawerLoading] = useState(false);
  const [drawerError, setDrawerError] = useState<string | null>(null);
  const [drawerData, setDrawerData] = useState<VocEvidenceResponse | null>(null);

  const [pending, setPending] = useState<PendingEvidence[]>([]);
  const overviewRequest = useRef(0);
  const drawerRequest = useRef(0);
  const [syncError, setSyncError] = useState(false);

  const fetchOverview = useCallback(
    async (next: {
      granularity?: VocGranularity;
      brand?: string;
      modelId?: string;
      country?: string;
      channel?: string;
    }) => {
      const request = ++overviewRequest.current;
      const g = next.granularity ?? granularity;
      const b = next.brand ?? brandFilter;
      const m = next.modelId ?? modelFilter;
      const co = next.country ?? countryFilter;
      const ch = next.channel ?? channelFilter;

      const params = new URLSearchParams();
      params.set("granularity", g);
      if (b) params.set("brands", b);
      if (m) params.set("modelId", m);
      if (co) params.set("country", co);
      if (ch) params.set("channel", ch);

      if (typeof window !== "undefined") {
        const nextSearch = buildVocUrlSearch(
          { brand: b, modelId: m, country: co, channel: ch, granularity: g },
          window.location.search,
        );
        // 在子路径模式下显式保持 `/rugged-intel/voc` 前缀，避免筛选同步后丢失子路径。
        const currentPathname = withBasePath(stripBasePath(window.location.pathname));
        const nextUrl = `${currentPathname}${nextSearch}${window.location.hash}`;
        window.history.replaceState(null, "", nextUrl);
      }

      setSyncError(false);
      setLoadingOverview(true);
      try {
        const qParams = new URLSearchParams();
        for (const key of ["from", "to"]) {
          const date = new URLSearchParams(location.search).get(key);
          if (date) {
            params.set(key, date);
            qParams.set(key, date);
          }
        }
        if (b) qParams.set("brand", b);
        if (m) qParams.set("modelId", m);
        if (co) qParams.set("country", co);
        if (ch) qParams.set("channel", ch);
        const [ovRes, qRes] = await Promise.all([
          fetch(withBasePath(`/api/voc/overview?${params.toString()}`), { headers: { accept: "application/json" } }),
          fetch(withBasePath(`/api/voc/questions?${qParams.toString()}`), { headers: { accept: "application/json" } }),
        ]);
        if (!ovRes.ok || !qRes.ok) throw new Error("筛选请求失败");
        const [overview, questions] = await Promise.all([ovRes.json(), qRes.json()]);
        if (request !== overviewRequest.current) return;
        setOverview(overview);
        setQuestions(questions);
      } catch {
        if (request === overviewRequest.current) setSyncError(true);
      } finally {
        if (request === overviewRequest.current) setLoadingOverview(false);
      }
    },
    [granularity, brandFilter, modelFilter, countryFilter, channelFilter],
  );

  const openDrilldown = useCallback(
    async (filter: DrilldownFilter) => {
      const request = ++drawerRequest.current;
      setPending([]);
      setDrawerFilter(filter);
      setDrawerOpen(true);
      setDrawerLoading(true);
      setDrawerError(null);
      setDrawerData(null);

      const params = new URLSearchParams();
      const brand = filter.brand ?? (brandFilter || undefined);
      const modelId = filter.modelId ?? (modelFilter || undefined);
      const country = filter.country ?? (countryFilter || undefined);
      const channel = filter.channel ?? (channelFilter || undefined);

      if (filter.scope === "analyzed") params.set("analyzed", "true");
      if (overview.meta.from) params.set("from", overview.meta.from);
      if (overview.meta.to) params.set("to", overview.meta.to);
      if (brand) params.set("brand", brand);
      if (modelId) params.set("modelId", modelId);
      if (country) params.set("country", country);
      if (channel) params.set("channel", channel);
      if (filter.mediaGroup) params.set("mediaGroup", filter.mediaGroup);
      if (filter.sentiment) params.set("sentiment", filter.sentiment);
      if (filter.issueKey) params.set("issueKey", filter.issueKey);
      if (filter.tagType) params.set("tagType", filter.tagType);
      if (filter.journeyStage) params.set("journeyStage", filter.journeyStage);
      if (filter.bucketDate) {
        params.set("bucketDate", filter.bucketDate);
        params.set("granularity", filter.granularity ?? granularity);
      }

      try {
        const path = filter.scope === "pending" ? "/api/voc/pending?scope=dashboard" : `/api/voc/evidence?${params}`;
        const res = await fetch(withBasePath(path), { headers: { accept: "application/json" } });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        if (request !== drawerRequest.current) return;
        if (filter.scope === "pending") setPending(json.items);
        else setDrawerData(json);
      } catch (err) {
        if (request === drawerRequest.current) setDrawerError(`拉取原评证据失败：${(err as Error).message}`);
      } finally {
        if (request === drawerRequest.current) setDrawerLoading(false);
      }
    },
    [brandFilter, modelFilter, countryFilter, channelFilter, granularity, overview.meta.from, overview.meta.to],
  );

  const visibleModels = useMemo(
    () => (brandFilter ? overview.filters.models.filter((m) => m.brand === brandFilter) : overview.filters.models),
    [overview.filters.models, brandFilter],
  );

  const allChannels = useMemo(
    () => overview.mentionsByCategories.map((c) => c.channel),
    [overview.mentionsByCategories],
  );

  const { meta: m } = overview;

  const activeBrandLabel = useMemo(
    () => overview.filters.brands.find((b) => b.key === brandFilter)?.label ?? brandFilter,
    [overview.filters.brands, brandFilter],
  );
  const activeModelLabel = useMemo(
    () => overview.filters.models.find((mod) => mod.id === modelFilter)?.modelName ?? modelFilter,
    [overview.filters.models, modelFilter],
  );
  const hasActiveFilters = Boolean(brandFilter || modelFilter || countryFilter || channelFilter || granularity !== "day");

  const [active, setActive] = useState("voc-charts");
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = document.documentElement;
    const previous = root.dataset.surface;
    function syncSurface() {
      try {
        const mode = localStorage.getItem("hub_surface_mode");
        root.dataset.surface = mode === "solid" || mode === "glass-crystal" ? mode : "glass-balanced";
      } catch {
        // 禁用存储时保留页面原有质感。
      }
    }
    syncSurface();
    window.addEventListener("storage", syncSurface);
    return () => {
      window.removeEventListener("storage", syncSurface);
      if (previous) root.dataset.surface = previous;
      else delete root.dataset.surface;
    };
  }, []);
  useEffect(() => {
    const toolbar = bar.current!;
    const sections = QUICK_ANCHORS.map(({ id }) => document.getElementById(id)!);
    function update() {
      const line = toolbar.getBoundingClientRect().bottom + 68;
      const current = sections.filter(section => section.getBoundingClientRect().top <= line).at(-1);
      const atEnd = window.scrollY + innerHeight >= document.documentElement.scrollHeight - 2;
      setActive(atEnd ? "voc-q6" : current?.id ?? "voc-charts");
    }
    const resize = new ResizeObserver(() => {
      toolbar.parentElement!.style.setProperty("--voc-offset", `${toolbar.offsetHeight + 20}px`);
      update();
    });
    resize.observe(toolbar);
    resize.observe(toolbar.parentElement!);
    window.addEventListener("scroll", update, { passive: true });
    return () => {
      resize.disconnect();
      window.removeEventListener("scroll", update);
    };
  }, []);
  function scrollToSection(id: string) {
    const behavior = matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth";
    document.getElementById(id)?.scrollIntoView({ behavior, block: "start" });
  }

  const period = m.firstMetricDate && m.lastMetricDate
    ? shanghaiPeriod(m.firstMetricDate, "day", m.lastMetricDate)
    : "";
  const community = overview.filters.channels.includes("海外社区/论坛");

  return (
    <div className="voc-lg-canvas space-y-3 pb-8" data-voc-dashboard>
      <PhoneBar back={{ to: "/more", label: "我的" }} title={VOC_TITLE} />

      <header className="voc-hero">
        <div>
          <h1 data-page-title>全球用户声音监测 <span>(VoC)</span></h1>
          <p>Ulefone · RugOne · Blackview · Oukitel · Doogee</p>
          <Link to="/voc?sample=reddit">查看社区 (Reddit) 归属验收样本 ↗</Link>
        </div>
        <div className="voc-sources" aria-label="数据来源与统计口径">
          <span data-connected={m.youtubeConnected}>视频平台 (YouTube) · {m.youtubeConnected ? "已接入" : "待接入"}</span>
          <span data-connected={community}>海外社区 · {community ? "已接入" : "暂无数据"}</span>
          <span data-connected={m.redditConnected}>社区论坛 (Reddit) · {m.redditConnected ? "已接入" : "待接入"}</span>
          <span>已隔离官方动态 {m.officialNewsCount} 条</span>
          <p>六问与差距矩阵仅统计用户原声 (UGC)</p>
        </div>
      </header>

      {loaderData.apiError && (
        <div className="voc-lg-card border-[var(--voc-neg)]/40 p-3 text-ui-body-sm text-[var(--voc-neg)]">
          {loaderData.apiError}
        </div>
      )}

      {m.hasDemoData && (
        <div
          role="status"
          data-voc-demo-banner
          className="voc-lg-card border-2 border-[var(--voc-neg)] px-4 py-2.5 text-ui-body-sm font-medium text-ink"
        >
          <span className="mr-2 inline-block rounded-full bg-[var(--voc-neg)] px-2.5 py-0.5 text-ui-caption font-bold text-white">
            演示数据
          </span>
          当前页面包含 {m.demoMentionsCount} 条演示/合成验收样本，仅用于功能与交互核验，不代表真实市场统计。
        </div>
      )}

      {!m.hasDemoData && m.totalMentions === 0 && (
        <div
          data-voc-empty-state
          className="voc-lg-card space-y-2 p-4 text-ui-body-sm text-ink-2"
        >
          <p className="font-semibold text-ink">当前尚未接入真实可核验的用户声音数据</p>
          <p className="text-ui-caption text-ink-3">
            为避免误导业务判断，在真实信源或合规导出的反馈入库前，页面保持真实空态，不展示估算或示例统计数字。
          </p>
        </div>
      )}

      <div className="voc-kpis grid grid-cols-2 gap-3 sm:grid-cols-4">
        <button className="voc-lg-kpi" onClick={() => openDrilldown({ title: "已确认声量" })}>
          <span>已确认声量 <small>(Mentions)</small></span>
          <strong>{m.totalMentions}</strong>
          <small>独立声音 {m.uniqueVoices}</small>
        </button>
        <div className="voc-lg-kpi" title={m.reachTotal?.toLocaleString("zh-CN")}>
          <span>总触达 <small>(Reach)</small></span>
          <strong>{formatCompactNumber(m.reachTotal)}</strong>
          <small>{m.reachMeasuredCount ? `有口径样本 ${m.reachMeasuredCount}/${m.totalMentions}` : "暂无可验证触达口径"}</small>
        </div>
        <button className="voc-lg-kpi" onClick={() => openDrilldown({ title: "已完成 6 问抽取", scope: "analyzed" })}>
          <span>已完成 6 问抽取</span>
          <strong>{m.analyzedCount} {m.totalMentions > 0 && <em>{(100 * m.analyzedCount / m.totalMentions).toFixed(1)}%</em>}</strong>
          <small>原文证据子串强校验</small>
        </button>
        <button className="voc-lg-kpi" onClick={() => openDrilldown({ title: "待核拦截队列 · 全部渠道", scope: "pending" })}>
          <span>待核拦截队列 <small>(Pending)</small></span>
          <strong>{m.pendingCount} <em>未入榜</em></strong>
          <small>混评 / 多候选 / 缺型号</small>
        </button>
      </div>

      {m.lowSample && (
        <div className="voc-lg-card border-[var(--voc-mix)]/50 px-3.5 py-2 text-ui-caption text-ink-2">
          <strong>低样本提示（n = {m.totalMentions} &lt; 10）：</strong>当前筛选条件下样本量不足，图表仅作原始记录参考，不出趋势或竞品结论。
        </div>
      )}

      {/* L1 吸顶液态玻璃筛选条 + Q1–Q6 快捷锚点 + 激活筛选芯片 */}
      <div ref={bar} className="voc-lg-filterbar" data-voc-filterbar aria-busy={loadingOverview}>
        <div className="voc-filter-row">
          <label className="voc-select-wrap">
            <span>品牌 ﹀</span>
            <select
              aria-label="筛选品牌"
              value={brandFilter}
              onChange={(e) => {
                const val = e.target.value;
                setBrandFilter(val);
                setModelFilter("");
                void fetchOverview({ brand: val, modelId: "" });
              }}
              className={selectStyle}
            >
              <option value="">全部五品牌</option>
              {overview.filters.brands.map((b) => (
                <option key={b.key} value={b.key}>{b.label}</option>
              ))}
            </select>
          </label>

          <label className="voc-select-wrap">
            <span>机型 ﹀</span>
            <select
              aria-label="筛选机型"
              value={modelFilter}
              onChange={(e) => {
                const val = e.target.value;
                setModelFilter(val);
                void fetchOverview({ modelId: val });
              }}
              className={selectStyle}
            >
              <option value="">全部机型（{visibleModels.length}）</option>
              {visibleModels.map((mod) => (
                <option key={mod.id} value={mod.id}>{mod.modelName}</option>
              ))}
            </select>
          </label>

          <label className="voc-select-wrap">
            <span>国家 ﹀</span>
            <select
              aria-label="筛选国家"
              value={countryFilter}
              onChange={(e) => {
                const val = e.target.value;
                setCountryFilter(val);
                void fetchOverview({ country: val });
              }}
              className={selectStyle}
            >
              <option value="">全部国家</option>
              {overview.filters.countries.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </label>

          <label className="voc-select-wrap">
            <span>渠道 ﹀</span>
            <select
              aria-label="筛选渠道"
              value={channelFilter}
              onChange={(e) => {
                const val = e.target.value;
                setChannelFilter(val);
                void fetchOverview({ channel: val });
              }}
              className={selectStyle}
            >
              <option value="">全部渠道</option>
              {overview.filters.channels.map((c) => (
                <option key={c} value={c}>{channelDisplayLabel(c)}</option>
              ))}
            </select>
          </label>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setBrandFilter("");
                setModelFilter("");
                setCountryFilter("");
                setChannelFilter("");
                setGranularity("day");
                void fetchOverview({ brand: "", modelId: "", country: "", channel: "", granularity: "day" });
              }}
              className="voc-lg-chip min-h-9 !px-3 !text-ui-label font-medium text-ink"
            >
              一键重置
            </button>
          )}

          {/* 当前激活筛选芯片条 */}
          {hasActiveFilters && (
            <div className="flex items-center gap-1.5 text-ui-micro-8" data-voc-active-filters>
              {granularity !== "day" && (
                <button
                  type="button"
                  onClick={() => {
                    setGranularity("day");
                    void fetchOverview({ granularity: "day" });
                  }}
                  className="voc-lg-chip !border-accent/40 !bg-accent-soft !text-accent-ink"
                >
                  粒度：{GRANULARITY_ZH[granularity]} ×
                </button>
              )}
              {brandFilter && (
                <button
                  type="button"
                  onClick={() => {
                    setBrandFilter("");
                    setModelFilter("");
                    void fetchOverview({ brand: "", modelId: "" });
                  }}
                  className="voc-lg-chip !border-accent/40 !bg-accent-soft !text-accent-ink"
                >
                  品牌：{activeBrandLabel} ×
                </button>
              )}
              {modelFilter && (
                <button
                  type="button"
                  onClick={() => {
                    setModelFilter("");
                    void fetchOverview({ modelId: "" });
                  }}
                  className="voc-lg-chip !border-accent/40 !bg-accent-soft !text-accent-ink"
                >
                  机型：{activeModelLabel} ×
                </button>
              )}
              {countryFilter && (
                <button
                  type="button"
                  onClick={() => {
                    setCountryFilter("");
                    void fetchOverview({ country: "" });
                  }}
                  className="voc-lg-chip !border-accent/40 !bg-accent-soft !text-accent-ink"
                >
                  国家：{countryFilter} ×
                </button>
              )}
              {channelFilter && (
                <button
                  type="button"
                  onClick={() => {
                    setChannelFilter("");
                    void fetchOverview({ channel: "" });
                  }}
                  className="voc-lg-chip !border-accent/40 !bg-accent-soft !text-accent-ink"
                >
                  渠道：{channelDisplayLabel(channelFilter)} ×
                </button>
              )}
            </div>
          )}
          {syncError && <a role="alert" href={location.href}>同步失败，点此刷新</a>}
          {loadingOverview && <span className="ml-auto text-ui-caption text-accent-ink">同步数据中...</span>}
        </div>

        {/* 快捷锚点导航 */}
        <nav aria-label="VoC 分区快捷导航" className="voc-nav">
          {QUICK_ANCHORS.map((a) => (
            <button
              key={a.id}
              type="button"
              onClick={() => scrollToSection(a.id)}
              aria-current={active === a.id ? "location" : undefined}
              aria-label={a.label}
            >
              {a.id === "voc-charts" ? "7 图概览" : <>{a.label.split(" ")[0]}<span> {a.label.split(" ")[1]}</span></>}
            </button>
          ))}
        </nav>

      </div>

      {/* 7 张核心交互图表 */}
      <ChartPeriod.Provider value={period}>
        <div id="voc-charts" className="scroll-mt-24 grid grid-cols-1 gap-4 lg:grid-cols-2">
          <MentionsReachChart
            data={overview.mentionsAndReach}
            granularity={granularity}
            onGranularityChange={(g) => {
              setGranularity(g);
              void fetchOverview({ granularity: g });
            }}
            onDrill={openDrilldown}
          />
          <MentionsByCategoriesChart data={overview.mentionsByCategories} onDrill={openDrilldown} />
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <SentimentTrendChart
            data={overview.sentimentTrend}
            granularity={granularity}
            onGranularityChange={(g) => {
              setGranularity(g);
              void fetchOverview({ granularity: g });
            }}
            onDrill={openDrilldown}
          />
          <SentimentByCategoriesChart data={overview.sentimentByCategories} onDrill={openDrilldown} />
        </div>

        <ShareOfVoiceChart data={overview.shareOfVoice} onDrill={openDrilldown} />

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <SentimentBreakdownChart data={overview.sentimentBreakdown} onDrill={openDrilldown} />
          <CategoriesShareChart data={overview.categoriesShare} allChannels={allChannels} onDrill={openDrilldown} />
        </div>

      </ChartPeriod.Provider>

      <VocQuestionsSection data={questions} onDrill={openDrilldown}>
        <CompetitorGapMatrix data={questions.q5CompetitorGap} onDrill={openDrilldown} />
      </VocQuestionsSection>

      {/* 日/周/月自动 VoC 报告样张 */}
      <VocReportsSection reports={loaderData.reports} />

      <EvidenceDrawer
        open={drawerOpen}
        filter={drawerFilter}
        loading={drawerLoading}
        error={drawerError}
        data={drawerData}
        pending={pending}
        onClose={() => setDrawerOpen(false)}
      />
    </div>
  );
}
