import { channelColor, channelDisplayLabel, formatCompactNumber, type DrilldownFilter, type VocGranularity, type VocOverviewResponse } from "./types";

const GRANULARITY_LABELS: Array<{ key: VocGranularity; label: string; fullTitle: string }> = [
  { key: "day", label: "按日", fullTitle: "按日 (Days)" },
  { key: "week", label: "按周", fullTitle: "按周 (Weeks)" },
  { key: "month", label: "按月", fullTitle: "按月 (Months)" },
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
    <div role="group" aria-label={ariaLabel} className="inline-flex shrink-0 rounded-control border border-line bg-surface-2 p-0.5 text-ui-caption">
      {GRANULARITY_LABELS.map((item) => {
        const active = value === item.key;
        return (
          <button
            key={item.key}
            type="button"
            title={item.fullTitle}
            onClick={() => onChange(item.key)}
            className={
              "whitespace-nowrap rounded-mark px-2.5 py-1 font-medium transition-colors " +
              (active ? "bg-accent text-[var(--accent-contrast)]" : "text-ink-3 hover:text-ink")
            }
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
}

/** 1. Mentions & Reach（双轴，Days/Weeks/Months） */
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
  const totalMentions = data.reduce((s, d) => s + d.mentions, 0);
  const measuredPoints = data.filter((d) => d.reach !== null);
  const hasReach = measuredPoints.length > 0;
  const totalReach = hasReach ? measuredPoints.reduce((s, d) => s + (d.reach ?? 0), 0) : null;

  const W = 560;
  const H = 210;
  const padL = 40;
  const padR = 46;
  const padT = 16;
  const padB = 34;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const maxM = Math.max(1, ...data.map((d) => d.mentions));
  const maxR = Math.max(1, ...data.map((d) => d.reach ?? 0));
  const stepX = data.length > 1 ? plotW / (data.length - 1) : plotW / 2;
  const barW = Math.min(26, Math.max(8, plotW / Math.max(data.length * 1.8, 4)));

  const xOf = (i: number) => (data.length === 1 ? padL + plotW / 2 : padL + i * stepX);
  const yM = (v: number) => padT + plotH - (v / maxM) * plotH;
  const yR = (v: number) => padT + plotH - (v / maxR) * plotH;

  const reachPath = data
    .map((d, i) => (d.reach !== null ? `${i === 0 || data[i - 1]?.reach === null ? "M" : "L"}${xOf(i).toFixed(1)},${yR(d.reach).toFixed(1)}` : ""))
    .filter(Boolean)
    .join(" ");

  const labelStep = Math.max(1, Math.ceil(data.length / 6));

  return (
    <section data-voc-chart="mentions-reach" className="card flex flex-col p-4">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-ui-body font-semibold text-ink">
            1. 声量与触达趋势 <span className="text-ui-caption font-normal text-ink-3">(Mentions &amp; Reach)</span>
          </h2>
          <p className="mt-0.5 text-ui-caption text-ink-3">
            声量 n = {totalMentions} · 触达：{totalReach !== null ? formatCompactNumber(totalReach) : "不可得"}（点击时间点下钻原评）
          </p>
        </div>
        <GranularitySwitch value={granularity} onChange={onGranularityChange} ariaLabel="声量与触达趋势时间粒度" />
      </div>

      {data.length === 0 ? (
        <p className="py-10 text-center text-ui-body-sm text-ink-3">暂无符合筛选条件的时间序列样本。</p>
      ) : (
        <div className="w-full overflow-x-auto">
          <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full min-w-[300px]" role="img" aria-label="Mentions and Reach 双轴趋势图">
            {[0, 0.5, 1].map((ratio) => {
              const y = padT + plotH * (1 - ratio);
              return (
                <g key={ratio}>
                  <line x1={padL} y1={y} x2={W - padR} y2={y} stroke="var(--line-soft)" strokeDasharray="3 3" />
                  <text x={padL - 6} y={y + 3} textAnchor="end" className="text-ui-micro-7" fill="var(--ink-3)">
                    {Math.round(maxM * ratio)}
                  </text>
                  <text x={W - padR + 6} y={y + 3} textAnchor="start" className="text-ui-micro-7" fill="var(--ink-3)">
                    {hasReach ? formatCompactNumber(Math.round(maxR * ratio)) : "—"}
                  </text>
                </g>
              );
            })}

            {data.map((d, i) => {
              const cx = xOf(i);
              const bh = (d.mentions / maxM) * plotH;
              return (
                <g
                  key={d.bucketDate}
                  className="cursor-pointer"
                  onClick={() =>
                    onDrill({
                      title: `声量与触达 · ${d.bucketDate}`,
                      bucketDate: d.bucketDate,
                      granularity,
                    })
                  }
                >
                  <title>{`${d.bucketDate} | 声量 (Mentions): ${d.mentions} | 触达 (Reach): ${d.reach !== null ? formatCompactNumber(d.reach) : "不可得"}`}</title>
                  <rect
                    x={cx - barW / 2}
                    y={padT + plotH - bh}
                    width={barW}
                    height={Math.max(2, bh)}
                    rx="3"
                    fill="var(--voc-c1)"
                    opacity="0.82"
                  />
                  {d.reach !== null && (
                    <circle cx={cx} cy={yR(d.reach)} r="4" fill="var(--voc-c2)" stroke="var(--surface)" strokeWidth="1.5" />
                  )}
                  {(i % labelStep === 0 || i === data.length - 1) && (
                    <text x={cx} y={H - 10} textAnchor="middle" className="text-ui-micro-7" fill="var(--ink-3)">
                      {d.bucketDate.slice(5)}
                    </text>
                  )}
                </g>
              );
            })}

            {hasReach && reachPath && (
              <path d={reachPath} fill="none" stroke="var(--voc-c2)" strokeWidth="2.2" strokeLinejoin="round" pointerEvents="none" />
            )}
          </svg>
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

/** 2. Mentions by categories（渠道环形图） */
export function MentionsByCategoriesChart({
  data,
  onDrill,
}: {
  data: VocOverviewResponse["mentionsByCategories"];
  onDrill: (f: DrilldownFilter) => void;
}) {
  const total = data.reduce((s, d) => s + d.mentions, 0);
  const r = 62;
  const strokeW = 24;
  const C = 2 * Math.PI * r;
  let acc = 0;

  return (
    <section data-voc-chart="mentions-by-categories" className="card flex flex-col p-4">
      <div className="mb-3">
        <h2 className="text-ui-body font-semibold text-ink">
          2. 渠道声量分布 <span className="text-ui-caption font-normal text-ink-3">(Mentions by categories)</span>
        </h2>
        <p className="mt-0.5 text-ui-caption text-ink-3">按标准化渠道分布（样本 n = {total}，点击扇区或图例下钻）</p>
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
              return (
                <circle
                  key={d.channel}
                  cx="90"
                  cy="90"
                  r={r}
                  fill="none"
                  stroke={channelColor(idx)}
                  strokeWidth={strokeW}
                  strokeDasharray={`${segLen} ${C}`}
                  strokeDashoffset={offset}
                  transform="rotate(-90 90 90)"
                  className="cursor-pointer transition-opacity hover:opacity-80"
                  onClick={() => onDrill({ title: `渠道声量 · ${chLabel}`, channel: d.channel })}
                >
                  <title>{`${chLabel}: ${d.mentions} (${d.sharePct}%) | 触达 (Reach): ${d.reach !== null ? formatCompactNumber(d.reach) : "不可得"}`}</title>
                </circle>
              );
            })}
            <text x="90" y="86" textAnchor="middle" className="text-ui-heading-sm font-bold" fill="var(--ink)">
              {total} 声量
            </text>
            <text x="90" y="104" textAnchor="middle" className="text-ui-caption-sm" fill="var(--ink-3)">
              Mentions
            </text>
          </svg>

          <ul className="w-full min-w-0 flex-1 space-y-1.5 text-ui-caption">
            {data.map((d, idx) => {
              const chLabel = channelDisplayLabel(d.channel);
              return (
                <li key={d.channel}>
                  <button
                    type="button"
                    onClick={() => onDrill({ title: `渠道声量 · ${chLabel}`, channel: d.channel })}
                    className="flex w-full items-center justify-between gap-2 rounded-control px-2 py-1 text-left transition-colors hover:bg-surface-2"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="h-2.5 w-2.5 shrink-0 rounded-mark" style={{ backgroundColor: channelColor(idx) }} />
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

/** 3. Sentiment（正负双线，Days/Weeks/Months） */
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
  const totalAnalyzed = data.reduce((s, d) => s + d.total, 0);
  const W = 560;
  const H = 200;
  const padL = 38;
  const padR = 16;
  const padT = 16;
  const padB = 34;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const maxV = Math.max(1, ...data.map((d) => Math.max(d.positive, d.negative)));
  const stepX = data.length > 1 ? plotW / (data.length - 1) : plotW / 2;
  const xOf = (i: number) => (data.length === 1 ? padL + plotW / 2 : padL + i * stepX);
  const yOf = (v: number) => padT + plotH - (v / maxV) * plotH;

  const posPath = data.map((d, i) => `${i === 0 ? "M" : "L"}${xOf(i).toFixed(1)},${yOf(d.positive).toFixed(1)}`).join(" ");
  const negPath = data.map((d, i) => `${i === 0 ? "M" : "L"}${xOf(i).toFixed(1)},${yOf(d.negative).toFixed(1)}`).join(" ");
  const labelStep = Math.max(1, Math.ceil(data.length / 6));

  return (
    <section data-voc-chart="sentiment-trend" className="card flex flex-col p-4">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-ui-body font-semibold text-ink">
            3. 情感趋势 <span className="text-ui-caption font-normal text-ink-3">(Sentiment)</span>
          </h2>
          <p className="mt-0.5 text-ui-caption text-ink-3">正/负情感双线趋势（已抽取样本 n = {totalAnalyzed}，点击节点下钻）</p>
        </div>
        <GranularitySwitch value={granularity} onChange={onGranularityChange} ariaLabel="情感趋势时间粒度" />
      </div>

      {data.length === 0 ? (
        <p className="py-10 text-center text-ui-body-sm text-ink-3">暂无情感趋势样本。</p>
      ) : (
        <div className="w-full overflow-x-auto">
          <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full min-w-[300px]" role="img" aria-label="Sentiment 正负双线趋势图">
            {[0, 0.5, 1].map((ratio) => {
              const y = padT + plotH * (1 - ratio);
              return (
                <g key={ratio}>
                  <line x1={padL} y1={y} x2={W - padR} y2={y} stroke="var(--line-soft)" strokeDasharray="3 3" />
                  <text x={padL - 6} y={y + 3} textAnchor="end" className="text-ui-micro-7" fill="var(--ink-3)">
                    {Math.round(maxV * ratio)}
                  </text>
                </g>
              );
            })}
            <path d={posPath} fill="none" stroke="var(--voc-pos)" strokeWidth="2.2" strokeLinejoin="round" />
            <path d={negPath} fill="none" stroke="var(--voc-neg)" strokeWidth="2.2" strokeLinejoin="round" />

            {data.map((d, i) => {
              const cx = xOf(i);
              return (
                <g key={d.bucketDate}>
                  <circle
                    cx={cx}
                    cy={yOf(d.positive)}
                    r="4.5"
                    fill="var(--voc-pos)"
                    stroke="var(--surface)"
                    strokeWidth="1.5"
                    className="cursor-pointer"
                    onClick={() => onDrill({ title: `正面声量 · ${d.bucketDate}`, bucketDate: d.bucketDate, granularity, sentiment: "positive" })}
                  >
                    <title>{`${d.bucketDate} 正面 (Positive): ${d.positive}（总已抽取 ${d.total}）`}</title>
                  </circle>
                  <circle
                    cx={cx}
                    cy={yOf(d.negative)}
                    r="4.5"
                    fill="var(--voc-neg)"
                    stroke="var(--surface)"
                    strokeWidth="1.5"
                    className="cursor-pointer"
                    onClick={() => onDrill({ title: `负面声量 · ${d.bucketDate}`, bucketDate: d.bucketDate, granularity, sentiment: "negative" })}
                  >
                    <title>{`${d.bucketDate} 负面 (Negative): ${d.negative}（总已抽取 ${d.total}）`}</title>
                  </circle>
                  {(i % labelStep === 0 || i === data.length - 1) && (
                    <text x={cx} y={H - 10} textAnchor="middle" className="text-ui-micro-7" fill="var(--ink-3)">
                      {d.bucketDate.slice(5)}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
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

/** 4. Sentiment by categories（分渠道正中负堆叠柱） */
export function SentimentByCategoriesChart({
  data,
  onDrill,
}: {
  data: VocOverviewResponse["sentimentByCategories"];
  onDrill: (f: DrilldownFilter) => void;
}) {
  const total = data.reduce((s, d) => s + d.total, 0);
  const maxRow = Math.max(1, ...data.map((d) => d.total));

  return (
    <section data-voc-chart="sentiment-by-categories" className="card flex flex-col p-4">
      <div className="mb-3">
        <h2 className="text-ui-body font-semibold text-ink">
          4. 分渠道情感构成 <span className="text-ui-caption font-normal text-ink-3">(Sentiment by categories)</span>
        </h2>
        <p className="mt-0.5 text-ui-caption text-ink-3">分渠道正/中/负情感堆叠（已抽取 n = {total}，点击柱段下钻原评）</p>
      </div>

      {data.length === 0 ? (
        <p className="py-10 text-center text-ui-body-sm text-ink-3">暂无分渠道情感样本。</p>
      ) : (
        <div className="space-y-2.5">
          {data.map((row) => {
            const widthPct = Math.max(6, Math.round((row.total / maxRow) * 100));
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
                  <span className="truncate font-medium text-ink">{chLabel}</span>
                  <span className="shrink-0 tabular-nums text-ink-3">
                    n = {row.total}（正 {row.positive} / 中 {row.neutral} / 负 {row.negative}）
                  </span>
                </div>
                <div className="h-5 w-full rounded-mark bg-bg-sunk p-0.5">
                  <div className="flex h-full overflow-hidden rounded-mark" style={{ width: `${widthPct}%` }}>
                    {segs
                      .filter((s) => s.count > 0)
                      .map((s) => (
                        <button
                          key={s.key}
                          type="button"
                          title={`${chLabel} · ${s.label}: ${s.count}/${row.total}`}
                          style={{ width: `${(s.count / denom) * 100}%`, backgroundColor: s.color }}
                          className="h-full transition-opacity hover:opacity-80"
                          onClick={() =>
                            onDrill({
                              title: `${chLabel} · ${s.label}原评`,
                              channel: row.channel,
                              sentiment: s.key,
                            })
                          }
                        />
                      ))}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-3 text-ui-caption text-ink-3">
        <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-mark" style={{ backgroundColor: "var(--voc-pos)" }} />正面 (Positive)</span>
        <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-mark" style={{ backgroundColor: "var(--voc-neu)" }} />中性 (Neutral)</span>
        <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-mark" style={{ backgroundColor: "var(--voc-mix)" }} />混合 (Mixed)</span>
        <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-mark" style={{ backgroundColor: "var(--voc-neg)" }} />负面 (Negative)</span>
      </div>
    </section>
  );
}
