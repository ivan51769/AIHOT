import { useEffect, useRef, useState } from "react";
import { copyText } from "../../../apps/web/app/lib/clipboard";
import { sourceUrl } from "../analysis";
import {
  attributionLevelLabel,
  pendingReasonLabel,
  type PendingEvidence,
  channelDisplayLabel,
  contentOriginLabel,
  formatCompactNumber,
  formatShanghaiDateTime,
  reachBasisLabel,
  sentimentLabel,
  type DrilldownFilter,
  type VocEvidenceResponse,
} from "./types";

interface EvidenceDrawerProps {
  open: boolean;
  pending: PendingEvidence[];
  filter: DrilldownFilter | null;
  loading: boolean;
  error: string | null;
  data: VocEvidenceResponse | null;
  onClose: () => void;
}

function CopyOriginal({ text }: { text: string }) {
  const [label, setLabel] = useState("复制原文");
  return (
    <button type="button" className="voc-copy" aria-live="polite" onClick={async () => {
      try {
        await copyText(text);
        setLabel("已复制");
      } catch {
        setLabel("复制失败，请手动选择原文");
      }
    }}>{label}</button>
  );
}

function Original({ text, quotes }: { text: string; quotes: string[] }) {
  const matches = quotes.filter(q => q.trim() && text.includes(q)).sort((a, b) => b.length - a.length);
  const parts = matches.length
    ? text.split(new RegExp(`(${matches.map(q => q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "g"))
    : [text];
  return <blockquote className="voc-original">{parts.map((part, i) => i % 2 ? <mark key={i}>{part}</mark> : part)}</blockquote>;
}

export function EvidenceDrawer({ open, filter, loading, error, data, pending, onClose }: EvidenceDrawerProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!open) return;
    const el = dialog.current!;
    el.showModal();
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
      el.close();
    };
  }, [open]);

  if (!open || !filter) return null;

  return (
    <dialog
      ref={dialog}
      onCancel={onClose}
      aria-modal="true"
      aria-label="原评证据抽屉"
      data-voc-evidence-drawer
      className="voc-lg-drawer-backdrop"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="voc-lg-drawer flex h-full w-full flex-col text-ink">
        <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
          <div className="min-w-0">
            <h2 className="text-ui-body-lg font-semibold leading-snug text-ink">{filter.title}</h2>
            <p className="mt-0.5 text-ui-caption text-ink-3 tabular-nums">
              {loading ? "正在加载原评证据…" : error ? "证据加载失败" : data
                ? `共 ${data.total} 条原评，显示 ${data.items.length} 条`
                : `最近 ${pending.length} 条待核记录，不计入榜单`}
              {data?.lowSample && data.total > 0 ? " · 样本量 < 10，仅供参考，不出趋势结论" : ""}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="voc-lg-chip min-h-9 shrink-0 !px-3.5 !text-ui-label font-medium text-ink"
          >
            关闭 (Esc)
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          {loading && <p className="py-8 text-center text-ui-body-sm text-ink-3">正在拉取原评证据...</p>}
          {error && <p className="rounded-control border border-[var(--voc-neg)]/40 bg-surface-2 p-3 text-ui-body-sm text-[var(--voc-neg)]">{error}</p>}
          {!loading && !error && filter.scope === "pending" && (
            <ul className="space-y-3">
              {pending.map(item => {
                const link = sourceUrl(item.sourceUrl);
                return (
                  <li key={item.id} className="voc-lg-topic-card p-3 text-ui-caption">
                    <strong>{pendingReasonLabel(item.reason)}</strong>
                    <p>{channelDisplayLabel(item.platform)} · {item.countryCode} · {formatShanghaiDateTime(item.publishedAt)}</p>
                    <Original text={item.bodyOriginal} quotes={[]} />
                    <CopyOriginal text={item.bodyOriginal} />
                    {link && <a className="ml-3 text-accent-ink underline" href={link} target="_blank" rel="noreferrer">查看原链接 ↗</a>}
                  </li>
                );
              })}
            </ul>
          )}
          {!loading && !error && data && data.items.length === 0 && (
            <p className="py-8 text-center text-ui-body-sm text-ink-3">当前维度下暂无可核验的已归属原评。</p>
          )}
          {!loading && !error && data && data.items.length > 0 && (
            <ul className="space-y-3">
              {data.items.map((item) => {
                const safeLink = sourceUrl(item.sourceUrl);
                const original = [item.titleOriginal, item.bodyOriginal].filter(Boolean).join("\n");
                return (
                  <li key={item.id} className="voc-lg-topic-card p-3.5 text-ui-body-sm">
                    <div className="flex flex-wrap items-center gap-1.5 text-ui-caption">
                      <span className="rounded-full bg-accent-soft px-2.5 py-0.5 font-semibold text-accent-ink">{item.brandLabel}</span>
                      {item.modelName ? (
                        <span className="rounded-full border border-line bg-surface px-2.5 py-0.5 font-medium text-ink">
                          {item.modelName}
                        </span>
                      ) : (
                        <span className="rounded-full border border-line bg-surface px-2.5 py-0.5 text-ink-3">
                          品牌泛指 ({item.brandLabel})
                        </span>
                      )}
                      <span className="rounded-full border border-line bg-surface px-2 py-0.5 text-ink-3">
                        {attributionLevelLabel(item.attributionLevel)}
                      </span>
                      <span className="rounded-full border border-line bg-surface px-2 py-0.5 text-ink-3">
                        {contentOriginLabel(item.contentOrigin)}
                      </span>
                      <span className="rounded-full border border-line bg-surface px-2 py-0.5 text-ink-3">
                        {channelDisplayLabel(item.platform)}
                      </span>
                      <span className="rounded-full border border-line bg-surface px-2 py-0.5 text-ink-3">{item.countryCode} / {item.originalLang}</span>
                      <span
                        className="rounded-full px-2.5 py-0.5 font-medium"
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
                      <span className="ml-auto tabular-nums text-ink-4">{formatShanghaiDateTime(item.publishedAt)}</span>
                    </div>

                    {item.titleZh && <p className="mt-2 font-semibold text-ink">{item.titleZh}</p>}
                    {item.summaryZh && (
                      <p className="mt-1.5 rounded-control border border-line-soft bg-surface-2 px-3 py-2 leading-relaxed text-ink">
                        <strong className="text-ink-2">中文提炼/摘要：</strong>{item.summaryZh}
                      </p>
                    )}

                    <div className="mt-2">
                      <p className="text-ui-caption text-ink-4">对应原文</p>
                      <Original text={original} quotes={item.evidenceQuotes} />
                    </div>

                    {item.evidenceQuotes.some(q => !original.includes(q)) && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {item.evidenceQuotes.filter(q => !original.includes(q)).slice(0, 4).map((q, idx) => (
                          <span key={idx} className="rounded-full bg-accent-softer px-2.5 py-0.5 text-ui-caption text-ink-3">
                            证据片段：“{q}”
                          </span>
                        ))}
                      </div>
                    )}

                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-line-soft pt-2 text-ui-caption text-ink-3">
                      <span>
                        触达 (Reach)：{item.reachValue !== null ? `${formatCompactNumber(item.reachValue)}（${reachBasisLabel(item.reachBasis)}）` : "不可得"}
                      </span>
                      <CopyOriginal text={original} />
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
    </dialog>
  );
}
