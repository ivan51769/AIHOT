import { useState } from "react";
import { sourceUrl } from "../analysis";
import type { StoredVocReport, VocReportPeriod } from "../report/generator";
import { channelDisplayLabel, priorityLabel } from "./types";

const PERIOD_TABS: Array<{ key: VocReportPeriod; label: string }> = [
  { key: "daily", label: "日报 (08:00)" },
  { key: "weekly", label: "周报 (周一 10:00)" },
  { key: "monthly", label: "月报 (每月 1 日 10:30)" },
];

/** 站内日/周/月 VoC 报告样张与证据回溯面板 */
export function VocReportsSection({ reports }: { reports: readonly StoredVocReport[] }) {
  const [period, setPeriod] = useState<VocReportPeriod>("daily");
  const current = reports.find((r) => r.periodType === period) ?? reports[0] ?? null;

  return (
    <section data-voc-reports className="card p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-ui-body font-semibold text-ink">
            用户声音自动日 / 周 / 月报 <span className="text-ui-caption font-normal text-ink-3">(VoC)</span>
          </h2>
          <p className="mt-0.5 text-ui-caption text-ink-3">
            包含 6 问核心结论、异常差评预警、五品牌竞品动态与可点击原评链接（低样本周期自动克制措辞；飞书推送默认关闭）
          </p>
        </div>
        <div role="tablist" aria-label="切换 VoC 报告周期" className="inline-flex rounded-control border border-line bg-surface-2 p-0.5 text-ui-caption">
          {PERIOD_TABS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={period === tab.key}
              onClick={() => setPeriod(tab.key)}
              className={
                "whitespace-nowrap rounded-mark px-2.5 py-1 font-medium transition-colors " +
                (period === tab.key ? "bg-accent text-[var(--accent-contrast)]" : "text-ink-3 hover:text-ink")
              }
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {!current ? (
        <p className="py-6 text-center text-ui-body-sm text-ink-3">暂无已生成的 VoC 周期报告。</p>
      ) : (
        <div className="space-y-3 rounded-card border border-line bg-surface-2 p-4 text-ui-body-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line-soft pb-2">
            <h3 className="text-ui-body font-semibold text-ink">{current.title}</h3>
            <span className="text-ui-caption text-ink-3">
              窗口：{current.dateFrom} ~ {current.dateTo} · 样本 n = {current.sampleCount}
              {current.lowSample ? "（低样本克制）" : ""}
            </span>
          </div>

          <div>
            <h4 className="mb-1 text-ui-label font-semibold text-ink">核心结论（6 问汇总）</h4>
            <ul className="list-disc space-y-1 pl-5 text-ui-caption text-ink-2">
              {current.payload.executiveSummary.map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ul>
          </div>

          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            <div className="rounded-control border border-line-soft bg-surface p-3">
              <h4 className="mb-1.5 text-ui-label font-semibold" style={{ color: "var(--voc-neg)" }}>
                异常差评观察与预警
              </h4>
              {current.payload.negativeAlerts.length === 0 ? (
                <p className="text-ui-caption text-ink-3">本周期未触发异常差评阈值。</p>
              ) : (
                <ul className="space-y-1 text-ui-caption text-ink-2">
                  {current.payload.negativeAlerts.map((a, i) => (
                    <li key={i}>• {a.note}</li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-control border border-line-soft bg-surface p-3">
              <h4 className="mb-1.5 text-ui-label font-semibold text-ink">竞品动态与差距（Blackview / Oukitel / Doogee）</h4>
              {current.payload.competitorHighlights.length === 0 ? (
                <p className="text-ui-caption text-ink-3">本周期暂无显著竞品差距条目。</p>
              ) : (
                <ul className="space-y-1 text-ui-caption text-ink-2">
                  {current.payload.competitorHighlights.map((c, i) => (
                    <li key={i}>
                      <strong>[{priorityLabel(c.priority)}]</strong> {c.topic}（提及 {c.competitorMentions} 次）
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {current.payload.evidenceLinks.length > 0 && (
            <div>
              <h4 className="mb-1.5 text-ui-label font-semibold text-ink">典型原评证据链接</h4>
              <ul className="space-y-1 text-ui-caption text-ink-2">
                {current.payload.evidenceLinks.map((ev, i) => {
                  const safe = sourceUrl(ev.sourceUrl);
                  return (
                    <li key={i} className="flex flex-wrap items-baseline gap-2">
                      <span className="font-medium text-ink">{ev.brand} {ev.model} ({channelDisplayLabel(ev.platform)})</span>
                      <span className="text-ink-3">{ev.summaryZh}</span>
                      {safe && (
                        <a href={safe} target="_blank" rel="noreferrer" className="text-accent underline underline-offset-2">
                          原评链接
                        </a>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
