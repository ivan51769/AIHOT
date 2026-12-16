import { useEffect } from "react";
import { sourceUrl } from "../analysis";
import {
  attributionLevelLabel,
  channelDisplayLabel,
  contentOriginLabel,
  formatCompactNumber,
  reachBasisLabel,
  sentimentLabel,
  type DrilldownFilter,
  type VocEvidenceResponse,
} from "./types";

interface EvidenceDrawerProps {
  open: boolean;
  filter: DrilldownFilter | null;
  loading: boolean;
  error: string | null;
  data: VocEvidenceResponse | null;
  onClose: () => void;
}

export function EvidenceDrawer({ open, filter, loading, error, data, onClose }: EvidenceDrawerProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open || !filter) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="原评证据抽屉"
      data-voc-evidence-drawer
      className="fixed inset-0 z-50 flex justify-end bg-black/45"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="flex h-full w-full max-w-2xl flex-col border-l border-line bg-surface text-ink shadow-xl">
        <div className="flex items-start justify-between gap-3 border-b border-line px-4 py-3">
          <div className="min-w-0">
            <h2 className="text-ui-body-lg font-semibold leading-snug text-ink">{filter.title}</h2>
            <p className="mt-0.5 text-ui-caption text-ink-3">
              {data ? `共 ${data.total} 条真实原评证据` : "正在加载原评证据..."}
              {data?.lowSample && data.total > 0 ? " · 样本量 < 10，仅供参考，不出趋势结论" : ""}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-9 shrink-0 items-center rounded-control border border-line bg-surface-2 px-3 text-ui-label text-ink-2 hover:border-line-strong hover:text-ink"
          >
            关闭
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-3">
          {loading && <p className="py-8 text-center text-ui-body-sm text-ink-3">正在拉取原评证据...</p>}
          {error && <p className="rounded-control border border-[var(--voc-neg)]/40 bg-surface-2 p-3 text-ui-body-sm text-[var(--voc-neg)]">{error}</p>}
          {!loading && !error && data && data.items.length === 0 && (
            <p className="py-8 text-center text-ui-body-sm text-ink-3">当前维度下暂无可核验的已归属原评。</p>
          )}
          {!loading && !error && data && data.items.length > 0 && (
            <ul className="space-y-3">
              {data.items.map((item) => {
                const safeLink = sourceUrl(item.sourceUrl);
                return (
                  <li key={item.id} className="rounded-card border border-line bg-surface-2 p-3 text-ui-body-sm">
                    <div className="flex flex-wrap items-center gap-1.5 text-ui-caption">
                      <span className="rounded-mark bg-accent-soft px-2 py-0.5 font-semibold text-accent-ink">{item.brandLabel}</span>
                      {item.modelName && (
                        <span className="rounded-mark border border-line bg-surface px-2 py-0.5 text-ink-2">
                          {item.modelName}
                        </span>
                      )}
                      <span className="rounded-mark border border-line bg-surface px-2 py-0.5 text-ink-3">
                        {attributionLevelLabel(item.attributionLevel)}
                      </span>
                      <span className="rounded-mark border border-line bg-surface px-2 py-0.5 text-ink-3">
                        {contentOriginLabel(item.contentOrigin)}
                      </span>
                      <span className="rounded-mark border border-line bg-surface px-2 py-0.5 text-ink-3">
                        {channelDisplayLabel(item.platform)}
                      </span>
                      <span className="rounded-mark border border-line bg-surface px-2 py-0.5 text-ink-3">{item.countryCode} / {item.originalLang}</span>
                      <span
                        className="rounded-mark px-2 py-0.5 font-medium"
                        style={{
                          backgroundColor: "var(--bg-muted)",
                          color:
                            item.sentiment === "positive"
                              ? "var(--voc-pos)"
                              : item.sentiment === "negative"
                                ? "var(--voc-neg)"
                                : "var(--ink-2)",
                        }}
                      >
                        {sentimentLabel(item.sentiment, true)}
                      </span>
                      <span className="ml-auto text-ink-4">{item.publishedAt.slice(0, 10)}</span>
                    </div>

                    {item.titleZh && <p className="mt-2 font-semibold text-ink">{item.titleZh}</p>}
                    {item.summaryZh && (
                      <p className="mt-1 rounded-control bg-surface px-2.5 py-2 leading-relaxed text-ink">
                        <strong className="text-ink-2">中文提炼/摘要：</strong>{item.summaryZh}
                      </p>
                    )}

                    <div className="mt-2">
                      <p className="text-ui-caption text-ink-4">对应原文</p>
                      <blockquote className="mt-1 whitespace-pre-line border-l-2 border-line pl-2.5 text-ui-caption leading-relaxed text-ink-3 [overflow-wrap:anywhere]">
                        {item.titleOriginal ? `${item.titleOriginal}\n` : ""}{item.bodyOriginal}
                      </blockquote>
                    </div>

                    {item.evidenceQuotes.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {item.evidenceQuotes.slice(0, 4).map((q, idx) => (
                          <span key={idx} className="rounded-mark bg-accent-softer px-2 py-0.5 text-ui-caption text-ink-3">
                            证据片段：“{q}”
                          </span>
                        ))}
                      </div>
                    )}

                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-line-soft pt-2 text-ui-caption text-ink-3">
                      <span>
                        触达 (Reach)：{item.reachValue !== null ? `${formatCompactNumber(item.reachValue)}（${reachBasisLabel(item.reachBasis)}）` : "不可得"}
                      </span>
                      {safeLink && (
                        <a
                          href={safeLink}
                          target="_blank"
                          rel="noreferrer"
                          className="font-medium text-accent underline underline-offset-2"
                        >
                          查看原链接
                        </a>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
