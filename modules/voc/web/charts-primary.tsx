import { useId } from "react";
import { ChartTooltip, useChartHover } from "./chart-tooltip";
import {
  shanghaiPeriod,
  channelColor,
  channelDisplayLabel,
  formatBucketAxisLabel,
  formatBucketFullDateZh,
  formatCompactNumber,
  type DrilldownFilter,
  type VocGranularity,
  type VocOverviewResponse,
} from "./types";

const GRANULARITY_LABELS: Array<{ key: VocGranularity; label: string; fullTitle: string }> = [
  { key: "day", label: "按日", fullTitle: "按日 (Days)" },
  { key: "week", label: "按周", fullTitle: "按周 (Weeks)" },
  { key: "month", label: "按月", fullTitle: "按月 (Months)" },
  { key: "year", label: "按年", fullTitle: "按年 (Years)" },
];

function GranularitySwitch({
  value,
  onChange,
  ariaLabel,
}: {
  value: VocGranularity;
  onChange: (g: VocGranularity) => void;
  ariaLabel: string;
}) {
  return (
    <div role="group" aria-label={ariaLabel} className="voc-lg-segmented voc-period-switch shrink-0">
      <i aria-hidden="true" style={{ transform: `translateX(${100 * GRANULARITY_LABELS.findIndex(item => value === item.key)}%)` }} />
      {GRANULARITY_LABELS.map((item) => {
        const active = value === item.key;
        return (
          <button
            key={item.key}
            type="button"
            title={item.fullTitle}
            data-active={active ? "true" : "false"}
            aria-pressed={active}
            onClick={() => onChange(item.key)}
            className="voc-lg-seg-btn"
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
}

function calcDeltaText(curr: number, prev: number | undefined): string | null {
  if (prev === undefined) return null;
  const diff = curr - prev;
  if (prev === 0) return diff > 0 ? `+${diff}` : "持平";
  const pct = Math.round((diff / prev) * 100);
  return `${diff >= 0 ? "+" : ""}${diff} (${pct >= 0 ? "+" : ""}${pct}%)`;
}

function Area({ path, baseline, color }: { path: string; baseline: number; color: string }) {
  const id = useId();
  // 各连续区间独立闭合，缺失触达值不插值。
  return (
    <g pointerEvents="none">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop stopColor={color} stopOpacity=".24" />
          <stop offset="1" stopColor={color} stopOpacity=".015" />
        </linearGradient>
      </defs>
      {path.split("M").filter(Boolean).map((segment, i) => {
        const points = segment.trim().split(" L");
        const start = points[0]!.split(",")[0];
        const end = points.at(-1)!.split(",")[0];
        return <path key={i} fill={`url(#${id})`} d={`M${segment} L${end},${baseline} H${start} Z`} />;
      })}
    </g>
  );
}

/** 1. 声量与触达趋势（双轴，按日/按周/按月/按年，X 轴带年份 + 动态准星与玻璃 Tooltip） */
export function MentionsReachChart({
  data,
  granularity,
  onGranularityChange,
  onDrill,
}: {
  data: VocOverviewResponse["mentionsAndReach"];
  granularity: VocGranularity;
  onGranularityChange: (g: VocGranularity) => void;
  onDrill: (f: DrilldownFilter) => void;
}) {
  const { hover, bind } = useChartHover<number>();
  const hoverIdx = hover?.value ?? null;
  const totalMentions = data.reduce((s, d) => s + d.mentions, 0);
  const measuredPoints = data.filter((d) => d.reach !== null);
  const hasReach = measuredPoints.length > 0;
  const totalReach = hasReach ? measuredPoints.reduce((s, d) => s + (d.reach ?? 0), 0) : null;

  const W = 560;
  const H = 224;
  const padL = 40;
  const padR = 46;
  const padT = 18;
  const padB = 38;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const maxM = Math.max(1, ...data.map((d) => d.mentions));
  const maxR = Math.max(1, ...data.map((d) => d.reach ?? 0));
  const stepX = data.length > 1 ? plotW / (data.length - 1) : plotW / 2;
  const barW = Math.min(28, plotW / Math.max(data.length * 1.5, 4));

  const xOf = (i: number) => (data.length === 1 ? padL + plotW / 2 : padL + i * stepX);
  const yR = (v: number) => padT + plotH - (v / maxR) * plotH;

  const reachPath = data
    .map((d, i) => (d.reach !== null ? `${i === 0 || data[i - 1]?.reach === null ? "M" : "L"}${xOf(i).toFixed(1)},${yR(d.reach).toFixed(1)}` : ""))
    .filter(Boolean)
    .join(" ");

  const maxTicks = granularity === "year" ? 8 : 5;
  const labelStep = Math.max(1, Math.ceil(data.length / maxTicks));
  const compactYear = data.length > 4 && (granularity === "day" || granularity === "week");

  const hovered = hoverIdx !== null ? data[hoverIdx] ?? null : null;
  const hoveredPrev = hoverIdx !== null && hoverIdx > 0 ? data[hoverIdx - 1] : undefined;

  return (
    <section data-voc-chart="mentions-reach" className="voc-lg-card flex flex-col p-4">
      <div className="voc-trend-head">
        <div className="min-w-0">
          <h2 className="text-ui-body font-semibold text-ink">
            1. 声量与触达趋势 <span className="text-ui-caption font-normal text-ink-3">(Mentions &amp; Reach)</span>
          </h2>
          <p className="mt-0.5 text-ui-caption text-ink-3 tabular-nums">
            声量 n = {totalMentions} · 触达：{totalReach !== null ? formatCompactNumber(totalReach) : "不可得"}
          </p>
        </div>
        <GranularitySwitch value={granularity} onChange={onGranularityChange} ariaLabel="声量与触达趋势时间粒度" />
      </div>

      {data.length === 0 ? (
        <p className="py-10 text-center text-ui-body-sm text-ink-3">暂无符合筛选条件的时间序列样本。</p>
      ) : (
        <div className="relative w-full">
          {hovered && hover && (
            <ChartTooltip anchor={hover} period={shanghaiPeriod(hovered.bucketDate, granularity)}>
              <p className="font-semibold text-ink">{formatBucketFullDateZh(hovered.bucketDate, granularity)}</p>
              <div className="mt-1 space-y-0.5 tabular-nums text-ink-2">
                <p className="flex items-center justify-between gap-2">
                  <span>声量 (Mentions)</span>
                  <strong className="text-ink">{hovered.mentions} 条 · {(100 * hovered.mentions / totalMentions).toFixed(1)}%</strong>
                </p>
                {calcDeltaText(hovered.mentions, hoveredPrev?.mentions) && (
                  <p className="flex items-center justify-between gap-2 text-ui-caption-sm text-ink-3">
                    <span>环比上期</span>
                    <span>{calcDeltaText(hovered.mentions, hoveredPrev?.mentions)}</span>
                  </p>
                )}
                <p className="flex items-center justify-between gap-2">
                  <span>触达 (Reach)</span>
                  <strong className="text-ink">{hovered.reach !== null ? hovered.reach.toLocaleString("zh-CN") : "不可得"}</strong>
                </p>
              </div>
            </ChartTooltip>
          )}

          <div className="w-full">
            <svg viewBox={`0 0 ${W} ${H}`} className="voc-plot h-auto w-full" role="img" aria-label="声量与触达双轴趋势图">
              {[0, 0.5, 1].map((ratio) => {
                const y = padT + plotH * (1 - ratio);
                return (
                  <g key={ratio}>
                    <line x1={padL} y1={y} x2={W - padR} y2={y} stroke="var(--line-strong)" strokeDasharray="4 5" />
                    <text x={padL - 6} y={y + 3} textAnchor="end" className="text-ui-micro-7 tabular-nums" fill="var(--ink-3)">
                      {Math.round(maxM * ratio)}
                    </text>
                    <text x={W - padR + 6} y={y + 3} textAnchor="start" className="text-ui-micro-7 tabular-nums" fill="var(--ink-3)">
                      {hasReach ? formatCompactNumber(Math.round(maxR * ratio)) : "—"}
                    </text>
                  </g>
                );
              })}

              <Area path={reachPath} baseline={padT + plotH} color="var(--voc-c2)" />
              {hoverIdx !== null && data[hoverIdx] && (
                <line
                  data-voc-crosshair="mentions-reach"
                  x1={xOf(hoverIdx)}
                  y1={padT}
                  x2={xOf(hoverIdx)}
                  y2={padT + plotH}
                  stroke="var(--accent)"
                  strokeWidth="1.6"
                  strokeDasharray="4 3"
                  opacity="0.9"
                  pointerEvents="none"
                />
              )}

              {data.map((d, i) => {
                const cx = xOf(i);
                const bh = (d.mentions / maxM) * plotH;
                const isHover = hoverIdx === i;
                const hitW = data.length > 1 ? stepX : plotW;
                const showTick =
                  data.length <= maxTicks ||
                  i === 0 ||
                  i === data.length - 1 ||
                  (i % labelStep === 0 && data.length - 1 - i >= Math.ceil(labelStep * 0.6));
                const axisLabel = formatBucketAxisLabel(d.bucketDate, granularity, { compactYear });
                const fullDate = formatBucketFullDateZh(d.bucketDate, granularity);

                return (
                  <g
                    key={d.bucketDate}
                    className="cursor-pointer"
                    {...bind(i)}
                    onClick={() =>
                      onDrill({
                        title: `声量与触达 · ${fullDate}`,
                        bucketDate: d.bucketDate,
                        granularity,
                      })
                    }
                  >

                    {/* 隐形热区，便于平滑悬浮定位 */}
                    <rect x={cx - hitW / 2} y={padT} width={hitW} height={plotH} fill="transparent" />
                    <rect
                      x={cx - barW / 2}
                      y={padT + plotH - bh}
                      width={barW}
                      height={Math.max(2, bh)}
                      rx="4"
                      fill="var(--voc-c1)"
                      opacity={hoverIdx === null ? 0.84 : isHover ? 1 : 0.48}
                      style={{ transition: "opacity 160ms ease, transform 160ms ease" }}
                    />
                    {d.reach !== null && (
                      <circle
                        data-highlighted={isHover}
                        cx={cx}
                        cy={yR(d.reach)}
                        r={isHover ? 6 : 4}
                        fill="var(--voc-c2)"
                        stroke="var(--surface)"
                        strokeWidth={isHover ? 2 : 1.5}
                        style={{ transition: "r 160ms ease" }}
                      />
                    )}
                    {showTick && (
                      <text
                        x={cx}
                        y={H - 12}
                        textAnchor={i === 0 && data.length > 3 ? "start" : i === data.length - 1 && data.length > 3 ? "end" : "middle"}
                        className="text-ui-micro-7 tabular-nums"
                        fill={isHover ? "var(--ink)" : "var(--ink-3)"}
                        fontWeight={isHover ? 600 : 400}
                      >
                        {axisLabel}
                      </text>
                    )}
                  </g>
                );
              })}

              {hasReach && reachPath && (
                <path d={reachPath} fill="none" stroke="var(--voc-c2)" strokeWidth="2.3" strokeLinejoin="round" pointerEvents="none" />
              )}
            </svg>
          </div>
        </div>
      )}

      <div className="mt-2 flex flex-wrap items-center gap-4 text-ui-caption text-ink-3">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-mark" style={{ backgroundColor: "var(--voc-c1)" }} />
          声量 (Mentions · 左轴)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ backgroundColor: "var(--voc-c2)" }} />
          触达 (Reach · 右轴{hasReach ? "，透明实测/互动推算" : "，不可得"})
        </span>
      </div>
    </section>
  );
}

/** 2. 渠道声量分布（环形图 + 悬浮外扩高亮与玻璃 Tooltip） */
export function MentionsByCategoriesChart({
  data,
  onDrill,
}: {
  data: VocOverviewResponse["mentionsByCategories"];
  onDrill: (f: DrilldownFilter) => void;
}) {
  const { hover, bind } = useChartHover<number>();
  const hoverIdx = hover?.value ?? null;
  const total = data.reduce((s, d) => s + d.mentions, 0);
  const r = 62;
  const strokeW = 24;
  const C = 2 * Math.PI * r;
  let acc = 0;

  const hovered = hoverIdx !== null ? data[hoverIdx] ?? null : null;

  return (
    <section data-voc-chart="mentions-by-categories" className="voc-lg-card flex flex-col p-4">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-ui-body font-semibold text-ink">
            2. 渠道声量分布 <span className="text-ui-caption font-normal text-ink-3">(Mentions by categories)</span>
          </h2>
          <p className="mt-0.5 text-ui-caption text-ink-3 tabular-nums">全部样本 n = {total} · 选择渠道查看原评</p>
        </div>
        {hovered && hover && (
          <ChartTooltip anchor={hover}>
            <strong>{channelDisplayLabel(hovered.channel)}</strong>
            <p>声量 {hovered.mentions} 条 · {hovered.sharePct}%</p>
            <p>触达 {hovered.reach?.toLocaleString("zh-CN") ?? "不可得"}</p>
          </ChartTooltip>
        )}
      </div>

      {total === 0 ? (
        <p className="py-10 text-center text-ui-body-sm text-ink-3">暂无渠道声量样本。</p>
      ) : (
        <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-center">
          <svg viewBox="0 0 180 180" className="h-44 w-44 shrink-0" role="img" aria-label="渠道声量分布环形图">
            <circle cx="90" cy="90" r={r} fill="none" stroke="var(--bg-muted)" strokeWidth={strokeW} />
            {data.map((d, idx) => {
              const frac = d.mentions / total;
              const segLen = frac * C;
              const offset = -acc * C;
              acc += frac;
              const chLabel = channelDisplayLabel(d.channel);
              const isHover = hoverIdx === idx;
              return (
                <circle
                  key={d.channel}
                  cx="90"
                  cy="90"
                  r={r}
                  fill="none"
                  stroke={channelColor(idx)}
                  strokeWidth={isHover ? strokeW + 4 : strokeW}
                  strokeDasharray={`${segLen} ${C}`}
                  strokeDashoffset={offset}
                  transform="rotate(-90 90 90)"
                  opacity={hoverIdx === null || isHover ? 1 : 0.45}
                  className="cursor-pointer"
                  style={{ transition: "stroke-width 180ms ease, opacity 180ms ease" }}
                  {...bind(idx)}
                  data-highlighted={isHover}
                  onClick={() => onDrill({ title: `渠道声量 · ${chLabel}`, channel: d.channel })}
                 />
              );
            })}
            <text x="90" y="86" textAnchor="middle" className="text-ui-heading-sm font-bold tabular-nums" fill="var(--ink)">
              {hovered ? `${hovered.mentions} 条` : `${total} 声量`}
            </text>
            <text x="90" y="104" textAnchor="middle" className="text-ui-caption-sm tabular-nums" fill="var(--ink-3)">
              {hovered ? `${hovered.sharePct}%` : "Mentions"}
            </text>
          </svg>

          <ul className="w-full min-w-0 flex-1 space-y-1.5 text-ui-caption">
            {data.map((d, idx) => {
              const chLabel = channelDisplayLabel(d.channel);
              const isHover = hoverIdx === idx;
              return (
                <li key={d.channel}>
                  <button
                    type="button"
                    {...bind(idx)}
                    data-highlighted={isHover}
                    onClick={() => onDrill({ title: `渠道声量 · ${chLabel}`, channel: d.channel })}
                    className={
                      "flex w-full items-center justify-between gap-2 rounded-control px-2.5 py-1.5 text-left transition-colors " +
                      (isHover ? "bg-accent-soft text-accent-ink" : "hover:bg-surface-2")
                    }
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: channelColor(idx) }} />
                      <span className="truncate font-medium text-ink">{chLabel}</span>
                    </span>
                    <span className="shrink-0 tabular-nums text-ink-2">
                      {d.mentions} ({d.sharePct}%)
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}

/** 3. 情感趋势（正负双线，按日/按周/按月/按年，X 轴带年份 + 动态准星与玻璃 Tooltip） */
export function SentimentTrendChart({
  data,
  granularity,
  onGranularityChange,
  onDrill,
}: {
  data: VocOverviewResponse["sentimentTrend"];
  granularity: VocGranularity;
  onGranularityChange: (g: VocGranularity) => void;
  onDrill: (f: DrilldownFilter) => void;
}) {
  const { hover, bind } = useChartHover<number>();
  const hoverIdx = hover?.value ?? null;
  const totalAnalyzed = data.reduce((s, d) => s + d.total, 0);
  const W = 560;
  const H = 216;
  const padL = 38;
  const padR = 18;
  const padT = 18;
  const padB = 38;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const maxV = Math.max(1, ...data.map((d) => Math.max(d.positive, d.negative)));
  const stepX = data.length > 1 ? plotW / (data.length - 1) : plotW / 2;
  const xOf = (i: number) => (data.length === 1 ? padL + plotW / 2 : padL + i * stepX);
  const yOf = (v: number) => padT + plotH - (v / maxV) * plotH;

  const posPath = data.map((d, i) => `${i === 0 ? "M" : "L"}${xOf(i).toFixed(1)},${yOf(d.positive).toFixed(1)}`).join(" ");
  const negPath = data.map((d, i) => `${i === 0 ? "M" : "L"}${xOf(i).toFixed(1)},${yOf(d.negative).toFixed(1)}`).join(" ");

  const maxTicks = granularity === "year" ? 8 : 5;
  const labelStep = Math.max(1, Math.ceil(data.length / maxTicks));
  const compactYear = data.length > 4 && (granularity === "day" || granularity === "week");

  const hovered = hoverIdx !== null ? data[hoverIdx] ?? null : null;

  return (
    <section data-voc-chart="sentiment-trend" className="voc-lg-card flex flex-col p-4">
      <div className="voc-trend-head">
        <div className="min-w-0">
          <h2 className="text-ui-body font-semibold text-ink">
            3. 情感趋势 <span className="text-ui-caption font-normal text-ink-3">(Sentiment)</span>
          </h2>
          <p className="mt-0.5 text-ui-caption text-ink-3 tabular-nums">已抽取样本 n = {totalAnalyzed} · 点击正负节点看原评</p>
        </div>
        <GranularitySwitch value={granularity} onChange={onGranularityChange} ariaLabel="情感趋势时间粒度" />
      </div>

      {data.length === 0 ? (
        <p className="py-10 text-center text-ui-body-sm text-ink-3">暂无情感趋势样本。</p>
      ) : (
        <div className="relative w-full">
          {hovered && hover && (
            <ChartTooltip anchor={hover} period={shanghaiPeriod(hovered.bucketDate, granularity)}>
              <p className="font-semibold text-ink">{formatBucketFullDateZh(hovered.bucketDate, granularity)}</p>
              <div className="mt-1 space-y-0.5 tabular-nums">
                <p className="flex items-center justify-between gap-2">
                  <span style={{ color: "var(--voc-pos)" }}>● 正面 (Positive)</span>
                  <strong className="text-ink">{hovered.positive} · {hovered.total ? `${(hovered.positive / hovered.total * 100).toFixed(1)}%` : "—"}</strong>
                </p>
                <p className="flex items-center justify-between gap-2">
                  <span style={{ color: "var(--voc-neg)" }}>● 负面 (Negative)</span>
                  <strong className="text-ink">{hovered.negative} · {hovered.total ? `${(hovered.negative / hovered.total * 100).toFixed(1)}%` : "—"}</strong>
                </p>
                <p className="flex items-center justify-between gap-2 text-ui-caption-sm text-ink-3">
                  <span>中性 / 混合</span>
                  <span>{hovered.neutral} / {hovered.mixed}（总 {hovered.total}）</span>
                </p>
              </div>
            </ChartTooltip>
          )}

          <div className="w-full">
            <svg viewBox={`0 0 ${W} ${H}`} className="voc-plot h-auto w-full" role="img" aria-label="正负情感双线趋势图">
              {[0, 0.5, 1].map((ratio) => {
                const y = padT + plotH * (1 - ratio);
                return (
                  <g key={ratio}>
                    <line x1={padL} y1={y} x2={W - padR} y2={y} stroke="var(--line-strong)" strokeDasharray="4 5" />
                    <text x={padL - 6} y={y + 3} textAnchor="end" className="text-ui-micro-7 tabular-nums" fill="var(--ink-3)">
                      {Math.round(maxV * ratio)}
                    </text>
                  </g>
                );
              })}

              <Area path={posPath} baseline={padT + plotH} color="var(--voc-pos)" />
              <Area path={negPath} baseline={padT + plotH} color="var(--voc-neg)" />
              {hoverIdx !== null && data[hoverIdx] && (
                <line
                  data-voc-crosshair="sentiment-trend"
                  x1={xOf(hoverIdx)}
                  y1={padT}
                  x2={xOf(hoverIdx)}
                  y2={padT + plotH}
                  stroke="var(--accent)"
                  strokeWidth="1.6"
                  strokeDasharray="4 3"
                  opacity="0.9"
                  pointerEvents="none"
                />
              )}

              <path d={posPath} fill="none" stroke="var(--voc-pos)" strokeWidth="2.4" strokeLinejoin="round" />
              <path d={negPath} fill="none" stroke="var(--voc-neg)" strokeWidth="2.4" strokeLinejoin="round" />

              {data.map((d, i) => {
                const cx = xOf(i);
                const isHover = hoverIdx === i;
                const hitW = data.length > 1 ? stepX : plotW;
                const showTick =
                  data.length <= maxTicks ||
                  i === 0 ||
                  i === data.length - 1 ||
                  (i % labelStep === 0 && data.length - 1 - i >= Math.ceil(labelStep * 0.6));
                const axisLabel = formatBucketAxisLabel(d.bucketDate, granularity, { compactYear });
                const fullDate = formatBucketFullDateZh(d.bucketDate, granularity);

                return (
                  <g key={d.bucketDate} {...bind(i)}>
                    <rect x={cx - hitW / 2} y={padT} width={hitW} height={plotH} fill="transparent" />
                    <circle
                      data-highlighted={isHover}
                      cx={cx}
                      cy={yOf(d.positive)}
                      r={isHover ? 6.5 : 4.5}
                      fill="var(--voc-pos)"
                      stroke="var(--surface)"
                      strokeWidth={isHover ? 2 : 1.5}
                      className="cursor-pointer"
                      style={{ transition: "r 160ms ease" }}
                      onClick={() => onDrill({ title: `正面声量 · ${fullDate}`, bucketDate: d.bucketDate, granularity, sentiment: "positive" })}
                     />
                    <circle
                      data-highlighted={isHover}
                      cx={cx}
                      cy={yOf(d.negative)}
                      r={isHover ? 6.5 : 4.5}
                      fill="var(--voc-neg)"
                      stroke="var(--surface)"
                      strokeWidth={isHover ? 2 : 1.5}
                      className="cursor-pointer"
                      style={{ transition: "r 160ms ease" }}
                      onClick={() => onDrill({ title: `负面声量 · ${fullDate}`, bucketDate: d.bucketDate, granularity, sentiment: "negative" })}
                     />
                    {showTick && (
                      <text
                        x={cx}
                        y={H - 12}
                        textAnchor={i === 0 && data.length > 3 ? "start" : i === data.length - 1 && data.length > 3 ? "end" : "middle"}
                        className="text-ui-micro-7 tabular-nums"
                        fill={isHover ? "var(--ink)" : "var(--ink-3)"}
                        fontWeight={isHover ? 600 : 400}
                      >
                        {axisLabel}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>
        </div>
      )}

      <div className="mt-2 flex flex-wrap items-center gap-4 text-ui-caption text-ink-3">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ backgroundColor: "var(--voc-pos)" }} />
          正面 (Positive)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ backgroundColor: "var(--voc-neg)" }} />
          负面 (Negative)
        </span>
      </div>
    </section>
  );
}

/** 4. 分渠道情感构成（堆叠柱 + 悬浮动态提示胶囊） */
export function SentimentByCategoriesChart({
  data,
  onDrill,
}: {
  data: VocOverviewResponse["sentimentByCategories"];
  onDrill: (f: DrilldownFilter) => void;
}) {
  const { hover, bind } = useChartHover<string>();
  const total = data.reduce((s, d) => s + d.total, 0);
  const maxRow = Math.max(1, ...data.map((d) => d.total));

  return (
    <section data-voc-chart="sentiment-by-categories" className="voc-lg-card flex flex-col p-4">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-ui-body font-semibold text-ink">
            4. 分渠道情感构成 <span className="text-ui-caption font-normal text-ink-3">(Sentiment by categories)</span>
          </h2>
          <p className="mt-0.5 text-ui-caption text-ink-3 tabular-nums">已抽取 n = {total} · 点击色块查看原评</p>
        </div>
        {hover && <ChartTooltip anchor={hover}>{hover.value}</ChartTooltip>}
      </div>

      {data.length === 0 ? (
        <p className="py-10 text-center text-ui-body-sm text-ink-3">暂无分渠道情感样本。</p>
      ) : (
        <div className="space-y-2.5">
          {data.map((row) => {
            const widthPct = (row.total / maxRow) * 100;
            const denom = Math.max(1, row.total);
            const chLabel = channelDisplayLabel(row.channel);
            const segs: Array<{ key: "positive" | "neutral" | "negative" | "mixed"; label: string; count: number; color: string }> = [
              { key: "positive", label: "正面 (Positive)", count: row.positive, color: "var(--voc-pos)" },
              { key: "neutral", label: "中性 (Neutral)", count: row.neutral, color: "var(--voc-neu)" },
              { key: "mixed", label: "混合 (Mixed)", count: row.mixed, color: "var(--voc-mix)" },
              { key: "negative", label: "负面 (Negative)", count: row.negative, color: "var(--voc-neg)" },
            ];
            return (
              <div key={row.channel} className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-ui-caption">
                  <span className="font-medium text-ink">{chLabel}</span>
                  <span className="tabular-nums text-ink-3">
                    n = {row.total}（正 {row.positive} / 中 {row.neutral} / 混 {row.mixed} / 负 {row.negative}）
                  </span>
                </div>
                <div className="h-5 w-full rounded-full bg-bg-sunk p-0.5">
                  <div className="flex h-full overflow-hidden rounded-full" style={{ width: `${widthPct}%` }}>
                    {segs
                      .filter((s) => s.count > 0)
                      .map((s) => {
                        const pctVal = ((s.count / denom) * 100).toFixed(1);
                        return (
                          <button
                            key={s.key}
                            type="button"
                            aria-label={`${chLabel} · ${s.label}: ${s.count}/${row.total} (${pctVal}%)`}
                            style={{ width: `${(s.count / denom) * 100}%`, backgroundColor: s.color }}
                            className="h-full transition-opacity hover:opacity-85"
                            {...bind(`${chLabel} · ${s.label}：${s.count}/${row.total} (${pctVal}%)`)}
                            onClick={() =>
                              onDrill({
                                title: `${chLabel} · ${s.label}原评`,
                                channel: row.channel,
                                sentiment: s.key,
                              })
                            }
                          />
                        );
                      })}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-3 text-ui-caption text-ink-3">
        <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: "var(--voc-pos)" }} />正面 (Positive)</span>
        <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: "var(--voc-neu)" }} />中性 (Neutral)</span>
        <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: "var(--voc-mix)" }} />混合 (Mixed)</span>
        <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: "var(--voc-neg)" }} />负面 (Negative)</span>
      </div>
    </section>
  );
}
