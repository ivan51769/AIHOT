import { ChartTooltip, useChartHover } from "./chart-tooltip";
import { useState } from "react";
import { BRAND_COLOR_VAR, channelColor, channelDisplayLabel, formatCompactNumber, type DrilldownFilter, type VocBrand, type VocOverviewResponse } from "./types";

type SovScope = "total" | "social" | "non_social";

const SOV_SCOPES: Array<{ key: SovScope; label: string; fullTitle: string }> = [
  { key: "total", label: "全部", fullTitle: "全部渠道 (Total)" },
  { key: "social", label: "社交媒体", fullTitle: "社交媒体 (Social media)" },
  { key: "non_social", label: "非社媒", fullTitle: "非社媒渠道 (Non-social media)" },
];

function sovScopeZh(scope: SovScope): string {
  return SOV_SCOPES.find((s) => s.key === scope)?.label ?? "全部";
}

function SovDonut({
  title,
  mode,
  scope,
  onScopeChange,
  items,
  onDrill,
}: {
  title: string;
  mode: "reach" | "mentions";
  scope: SovScope;
  onScopeChange: (s: SovScope) => void;
  items: Array<{ brand: VocBrand; label: string; value: number; measured: boolean }>;
  onDrill: (brand: VocBrand, label: string) => void;
}) {
  const { hover, bind } = useChartHover<VocBrand>();
  const hoverBrand = hover?.value ?? null;
  const validItems = items.filter((i) => i.measured && i.value > 0);
  const total = validItems.reduce((s, i) => s + i.value, 0);
  const r = 52;
  const strokeW = 20;
  const C = 2 * Math.PI * r;
  let acc = 0;

  const hoveredItem = hoverBrand ? items.find((i) => i.brand === hoverBrand) ?? null : null;

  return (
    <div className="voc-lg-subpanel p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-ui-label font-semibold text-ink">
          {title}{" "}
          <span className="text-ui-caption-sm font-normal text-ink-3">
            ({mode === "reach" ? "Reach Share" : "Mentions Share"})
          </span>
        </h3>
        <div className="voc-lg-segmented shrink-0">
          {SOV_SCOPES.map((s) => (
            <button
              key={s.key}
              type="button"
              title={s.fullTitle}
              data-active={scope === s.key ? "true" : "false"}
              onClick={() => onScopeChange(s.key)}
              className="voc-lg-seg-btn !px-2 !py-0.5 !text-ui-caption-sm"
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {hover && hoveredItem && (
        <ChartTooltip anchor={hover}>
          <strong>{hoveredItem.label} · {title}</strong>
          <p>{sovScopeZh(scope)} · {hoveredItem.measured && total
            ? `${hoveredItem.value.toLocaleString("zh-CN")} / ${total.toLocaleString("zh-CN")} (${(100 * hoveredItem.value / total).toFixed(1)}%)`
            : "不可得"}</p>
        </ChartTooltip>
      )}
      {total === 0 ? (
        <p className="py-8 text-center text-ui-caption text-ink-3">
          {mode === "reach" ? "触达 (Reach) 不可得（所选品牌/渠道无实测或透明互动数据）" : "暂无声量样本"}
        </p>
      ) : (
        <div className="flex flex-col items-center gap-3 sm:flex-row">
          <svg viewBox="0 0 150 150" className="h-36 w-36 shrink-0" role="img" aria-label={`${title} 环形图`}>
            <circle cx="75" cy="75" r={r} fill="none" stroke="var(--bg-muted)" strokeWidth={strokeW} />
            {validItems.map((d) => {
              const frac = d.value / total;
              const segLen = frac * C;
              const offset = -acc * C;
              acc += frac;
              const isHover = hoverBrand === d.brand;
              return (
                <circle
                  key={d.brand}
                  cx="75"
                  cy="75"
                  r={r}
                  fill="none"
                  stroke={BRAND_COLOR_VAR[d.brand]}
                  strokeWidth={isHover ? strokeW + 3.5 : strokeW}
                  strokeDasharray={`${segLen} ${C}`}
                  strokeDashoffset={offset}
                  transform="rotate(-90 75 75)"
                  opacity={hoverBrand === null || isHover ? 1 : 0.42}
                  className="cursor-pointer"
                  style={{ transition: "stroke-width 180ms ease, opacity 180ms ease" }}
                  {...bind(d.brand)}
                  data-highlighted={isHover}
                  onClick={() => onDrill(d.brand, d.label)}
                 />
              );
            })}
            <text x="75" y="72" textAnchor="middle" className="text-ui-body-sm font-bold tabular-nums" fill="var(--ink)">
              {hoveredItem ? (hoveredItem.measured ? formatCompactNumber(hoveredItem.value) : "不可得") : formatCompactNumber(total)}
            </text>
            <text x="75" y="88" textAnchor="middle" className="text-ui-micro-7 tabular-nums" fill="var(--ink-3)">
              {hoveredItem
                ? hoveredItem.measured ? `${((hoveredItem.value / total) * 100).toFixed(1)}%` : hoveredItem.label
                : mode === "reach"
                  ? "触达 (Reach)"
                  : "声量 (Mentions)"}
            </text>
          </svg>

          <ul className="w-full min-w-0 flex-1 space-y-1 text-ui-caption">
            {items.map((d) => {
              const pct = total > 0 && d.measured ? ((d.value / total) * 100).toFixed(1) : "0.0";
              const isHover = hoverBrand === d.brand;
              return (
                <li key={d.brand}>
                  <button
                    type="button"
                    {...bind(d.brand)}
                    data-highlighted={isHover}
                    onClick={() => onDrill(d.brand, d.label)}
                    className={
                      "flex w-full items-center justify-between gap-2 rounded-control px-2 py-1 text-left transition-colors " +
                      (isHover ? "bg-accent-soft text-accent-ink" : "hover:bg-surface")
                    }
                  >
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: BRAND_COLOR_VAR[d.brand] }} />
                      <span className="truncate font-medium text-ink">{d.label}</span>
                    </span>
                    <span className="shrink-0 tabular-nums text-ink-2">
                      {d.measured ? `${formatCompactNumber(d.value)} (${pct}%)` : "不可得"}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}

/** 5. 多品牌声量份额（双环，液态玻璃面板 + 悬浮外扩高亮） */
export function ShareOfVoiceChart({
  data,
  onDrill,
}: {
  data: VocOverviewResponse["shareOfVoice"];
  onDrill: (f: DrilldownFilter) => void;
}) {
  const [reachScope, setReachScope] = useState<SovScope>("total");
  const [mentionsScope, setMentionsScope] = useState<SovScope>("total");
  const [checkedBrands, setCheckedBrands] = useState<Set<VocBrand>>(
    () => new Set<VocBrand>(["ulefone", "rugone", "blackview", "oukitel", "doogee"]),
  );

  const toggleBrand = (brand: VocBrand) => {
    setCheckedBrands((prev) => {
      const next = new Set(prev);
      if (next.has(brand) && next.size > 1) next.delete(brand);
      else next.add(brand);
      return next;
    });
  };

  const reachItems = data[reachScope]
    .filter((i) => checkedBrands.has(i.brand))
    .map((i) => ({ brand: i.brand, label: i.label, value: i.reach ?? 0, measured: i.reach !== null }));

  const mentionItems = data[mentionsScope]
    .filter((i) => checkedBrands.has(i.brand))
    .map((i) => ({ brand: i.brand, label: i.label, value: i.mentions, measured: true }));

  return (
    <section data-voc-chart="share-of-voice" className="voc-lg-card p-4">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-ui-body font-semibold text-ink">
            5. 多品牌声量份额 <span className="text-ui-caption font-normal text-ink-3">(Share of Voice)</span>
          </h2>
          <p className="mt-0.5 text-ui-caption text-ink-3">左环触达份额 (Reach) / 右环声量份额 (Mentions) 独立切换分组；勾选对比品牌，点击扇区下钻</p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 text-ui-caption">
          {data.total.map((b) => {
            const on = checkedBrands.has(b.brand);
            return (
              <label
                key={b.brand}
                className="voc-lg-chip cursor-pointer select-none !px-2.5 !py-1 !text-ui-caption"
              >
                <input
                  type="checkbox"
                  checked={on}
                  onChange={() => toggleBrand(b.brand)}
                  className="accent-[var(--accent)]"
                />
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: BRAND_COLOR_VAR[b.brand] }} />
                <span>{b.label}</span>
              </label>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <SovDonut
          title="触达份额"
          mode="reach"
          scope={reachScope}
          onScopeChange={setReachScope}
          items={reachItems}
          onDrill={(brand, label) =>
            onDrill({
              title: `多品牌份额（触达 · ${sovScopeZh(reachScope)}）· ${label}`,
              brand,
              mediaGroup: reachScope === "total" ? undefined : reachScope,
            })
          }
        />
        <SovDonut
          title="声量份额"
          mode="mentions"
          scope={mentionsScope}
          onScopeChange={setMentionsScope}
          items={mentionItems}
          onDrill={(brand, label) =>
            onDrill({
              title: `多品牌份额（声量 · ${sovScopeZh(mentionsScope)}）· ${label}`,
              brand,
              mediaGroup: mentionsScope === "total" ? undefined : mentionsScope,
            })
          }
        />
      </div>
    </section>
  );
}

/** 6. 品牌情感构成（五品牌 100% 堆叠，带排除中性开关与悬浮详情） */
export function SentimentBreakdownChart({
  data,
  onDrill,
}: {
  data: VocOverviewResponse["sentimentBreakdown"];
  onDrill: (f: DrilldownFilter) => void;
}) {
  const [excludeNeutral, setExcludeNeutral] = useState(false);
  const { hover, bind } = useChartHover<string>();

  return (
    <section data-voc-chart="sentiment-breakdown" className="voc-lg-card flex flex-col p-4">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-ui-body font-semibold text-ink">
            6. 品牌情感构成 <span className="text-ui-caption font-normal text-ink-3">(Brand Sentiment)</span>
          </h2>
          <p className="mt-0.5 text-ui-caption text-ink-3">五品牌 100% 情感构成（悬浮看占比，点击柱段下钻原评）</p>
        </div>
        <label className="voc-lg-chip shrink-0 cursor-pointer whitespace-nowrap !px-2.5 !py-1 !text-ui-caption font-medium text-ink">
          <input
            type="checkbox"
            checked={excludeNeutral}
            onChange={(e) => setExcludeNeutral(e.target.checked)}
            className="accent-[var(--accent)]"
          />
          排除中性 <span className="font-normal text-ink-3">(Exclude neutral)</span>
        </label>
      </div>

      {hover && <ChartTooltip anchor={hover}>{hover.value}</ChartTooltip>}

      <div className="space-y-3">
        {data.map((row) => {
          const denom = excludeNeutral ? row.positive + row.negative + row.mixed : row.total;
          const posPct = denom > 0 ? Number(((row.positive / denom) * 100).toFixed(1)) : 0;
          const neuPct = !excludeNeutral && denom > 0 ? Number(((row.neutral / denom) * 100).toFixed(1)) : 0;
          const mixPct = denom > 0 ? Number(((row.mixed / denom) * 100).toFixed(1)) : 0;
          const negPct = denom > 0 ? Number(((row.negative / denom) * 100).toFixed(1)) : 0;

          const segs: Array<{ key: "positive" | "neutral" | "mixed" | "negative"; label: string; count: number; pct: number; color: string }> = [
            { key: "positive", label: "正面 (Positive)", count: row.positive, pct: posPct, color: "var(--voc-pos)" },
            ...(excludeNeutral ? [] : [{ key: "neutral" as const, label: "中性 (Neutral)", count: row.neutral, pct: neuPct, color: "var(--voc-neu)" }]),
            { key: "mixed", label: "混合 (Mixed)", count: row.mixed, pct: mixPct, color: "var(--voc-mix)" },
            { key: "negative", label: "负面 (Negative)", count: row.negative, pct: negPct, color: "var(--voc-neg)" },
          ];

          return (
            <div key={row.brand} className="space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2 text-ui-caption">
                <span className="font-semibold text-ink">{row.label}</span>
                <span className="tabular-nums text-ink-3">
                  n = {denom} · 正 {posPct}% / 负 {negPct}%
                  {denom > 0 && denom < 10 ? "（低样本）" : ""}
                </span>
              </div>
              <div className="flex h-5 w-full overflow-hidden rounded-full bg-bg-sunk">
                {denom === 0 ? (
                  <span className="px-2 text-ui-caption-sm leading-5 text-ink-4">暂无样本</span>
                ) : (
                  segs
                    .filter((s) => s.count > 0)
                    .map((s) => (
                      <button
                        key={s.key}
                        type="button"
                        aria-label={`${row.label} · ${s.label}: ${s.count}/${denom} (${s.pct}%)`}
                        style={{ width: `${(s.count / denom) * 100}%`, backgroundColor: s.color }}
                        className="h-full transition-opacity hover:opacity-85"
                        {...bind(`${row.label} · ${s.label}：${s.count}/${denom} (${s.pct}%)`)}
                        onClick={() =>
                          onDrill({
                            title: `${row.label} · ${s.label}原评`,
                            brand: row.brand,
                            sentiment: s.key,
                          })
                        }
                      />
                    ))
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-3 text-ui-caption text-ink-3">
        <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: "var(--voc-pos)" }} />正面 (Positive)</span>
        {!excludeNeutral && (
          <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: "var(--voc-neu)" }} />中性 (Neutral)</span>
        )}
        <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: "var(--voc-mix)" }} />混合 (Mixed)</span>
        <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: "var(--voc-neg)" }} />负面 (Negative)</span>
      </div>
    </section>
  );
}

/** 7. 品牌渠道占比（五品牌分渠道 100% 堆叠 + 悬浮详情） */
export function CategoriesShareChart({
  data,
  allChannels,
  onDrill,
}: {
  data: VocOverviewResponse["categoriesShare"];
  allChannels: readonly string[];
  onDrill: (f: DrilldownFilter) => void;
}) {
  const { hover, bind } = useChartHover<string>();
  const colorIdx = new Map<string, number>(allChannels.map((c, i) => [c, i]));

  return (
    <section data-voc-chart="categories-share" className="voc-lg-card flex flex-col p-4">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-ui-body font-semibold text-ink">
            7. 品牌渠道占比 <span className="text-ui-caption font-normal text-ink-3">(Share of Channel)</span>
          </h2>
          <p className="mt-0.5 text-ui-caption text-ink-3">五品牌分渠道 100% 构成（悬浮看占比，点击渠道段下钻原评）</p>
        </div>
        {hover && <ChartTooltip anchor={hover}>{hover.value}</ChartTooltip>}
      </div>

      <div className="space-y-3">
        {data.map((row) => (
          <div key={row.brand} className="space-y-1">
            <div className="flex items-center justify-between gap-2 text-ui-caption">
              <span className="font-semibold text-ink">{row.label}</span>
              <span className="tabular-nums text-ink-3">n = {row.total}</span>
            </div>
            <div className="flex h-5 w-full overflow-hidden rounded-full bg-bg-sunk">
              {row.total === 0 ? (
                <span className="px-2 text-ui-caption-sm leading-5 text-ink-4">暂无样本</span>
              ) : (
                row.channels.filter(ch => ch.mentions > 0).map((ch) => {
                  const chLabel = channelDisplayLabel(ch.channel);
                  return (
                    <button
                      key={ch.channel}
                      type="button"
                      aria-label={`${row.label} · ${chLabel}: ${ch.mentions}/${row.total} (${ch.sharePct}%)`}
                      style={{
                        width: `${(ch.mentions / row.total) * 100}%`,
                        backgroundColor: channelColor(colorIdx.get(ch.channel) ?? 0),
                      }}
                      className="h-full transition-opacity hover:opacity-85"
                      {...bind(`${row.label} · ${chLabel}：${ch.mentions}/${row.total} (${ch.sharePct}%)`)}
                      onClick={() =>
                        onDrill({
                          title: `${row.label} · ${chLabel}`,
                          brand: row.brand,
                          channel: ch.channel,
                        })
                      }
                    />
                  );
                })
              )}
            </div>
          </div>
        ))}
      </div>

      {allChannels.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-3 text-ui-caption text-ink-3">
          {allChannels.map((ch, idx) => (
            <span key={ch} className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: channelColor(idx) }} />
              {channelDisplayLabel(ch)}
            </span>
          ))}
        </div>
      )}
    </section>
  );
}
