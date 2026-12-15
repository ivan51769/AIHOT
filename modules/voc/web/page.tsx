// Table, original-review disclosure, and suggestion evidence adapted from VoC Platform v1.3.12.
// Copyright (c) 2026 RugOne Team. MIT License, see LICENSE.
import { Fragment, useMemo, useState } from "react";
import { data, Link, useLoaderData } from "react-router";
import { PhoneBar } from "../../../apps/web/app/components/shell/PhoneBar";
import type { Screen } from "../../../apps/web/app/components/shell/screens";
import { sourceUrl, summarizeReviews, type Match, type Review } from "../analysis";
import { redditSamples } from "../samples.server";
import { VOC_TITLE } from "../web";

export const handle: Screen = { name: VOC_TITLE, tab: "me" };
export const meta = () => [{ title: VOC_TITLE + " · 三防竞品情报" }, { name: "robots", content: "noindex" }];
export const headers = () => ({ "Cache-Control": "no-store" });

export function loader({ request }: { request: Request }) {
  const isSample = new URL(request.url).searchParams.get("sample") === "reddit";
  return data({ isSample, ...summarizeReviews(isSample ? redditSamples : []) });
}

const linkStyle = "inline-flex min-h-11 items-center font-medium text-accent underline underline-offset-2 sm:min-h-8";
const cell = "min-w-0 [overflow-wrap:anywhere] sm:table-cell sm:p-2.5";
const selectStyle = "min-h-9 rounded-control border border-line bg-surface px-2.5 text-ui-label text-ink outline-none transition-colors focus:border-accent";

function Evidence({ review, match }: { review: Review; match?: Match }) {
  const original = sourceUrl(review.url);
  const basis = match && sourceUrl(match.url);
  return (
    <div className="space-y-2 text-ui-body-sm [overflow-wrap:anywhere]">
      <p className="text-ui-label font-semibold text-ink-3">原评节选</p>
      <blockquote className="whitespace-pre-line border-l-2 border-line-strong pl-3 leading-relaxed text-ink-2">{review.original}</blockquote>
      {review.translation && <p className="leading-relaxed text-ink-2"><strong>中文译文</strong> · {review.translation}</p>}
      {match && <p className="leading-relaxed text-ink-3"><strong>型号依据</strong> · {match.basis === "original" ? "原评明确指名" : "已核验上下文"} · {match.excerpt}</p>}
      <div className="flex flex-wrap gap-x-4">
        {original && <a href={original} target="_blank" rel="noreferrer" className={linkStyle}>定位原评</a>}
        {basis && basis !== original && <a href={basis} target="_blank" rel="noreferrer" className={linkStyle}>查看型号依据</a>}
      </div>
    </div>
  );
}

export default function VocPage() {
  const { isSample, painPoints, models, pending } = useLoaderData<typeof loader>();
  const [opened, setOpened] = useState<Set<string>>(new Set());
  const [brandFilter, setBrandFilter] = useState("");
  const [componentFilter, setComponentFilter] = useState("");
  const columns = ["品牌", "准确型号", "平台", "部件", "具体问题", "样本数"];
  const confirmed = models.reduce((total, model) => total + model.samples, 0);

  const brands = useMemo(() => [...new Set(painPoints.map((p) => p.model.brand))].sort(), [painPoints]);
  const components = useMemo(() => [...new Set(painPoints.map((p) => p.issue.component))].sort(), [painPoints]);
  const filteredPoints = useMemo(
    () => painPoints.filter((p) => (!brandFilter || p.model.brand === brandFilter) && (!componentFilter || p.issue.component === componentFilter)),
    [painPoints, brandFilter, componentFilter],
  );
  const hasFilter = Boolean(brandFilter || componentFilter);
  const allExpanded = filteredPoints.length > 0 && filteredPoints.every((p) => opened.has(p.key));

  return (
    <div className="pb-6">
      <PhoneBar back={{ to: "/more", label: "我的" }} title={VOC_TITLE} />
      <header className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h1 data-page-title className="text-ui-heading-plus font-semibold leading-tight">{VOC_TITLE}</h1>
        <Link to={isSample ? "/voc" : "/voc?sample=reddit"} className={linkStyle}>{isSample ? "返回站点数据" : "查看 Reddit 验收样本"}</Link>
      </header>
      {isSample && <p className="mb-3 rounded-control bg-accent-soft px-3 py-2 text-ui-body-sm text-ink-2">公开 Reddit 验收样本，仅供核验页面和归属规则。每个型号只有一条已确认反馈，无法据此判断问题普遍性。</p>}
      <p className="mb-4 text-ui-body-sm leading-relaxed text-ink-3">反馈无法确认到具体型号时，型号级分析没有意义。待确认反馈不计入型号样本数、排名或改良建议。</p>
      <section aria-labelledby="pain-points">
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <h2 id="pain-points" className="text-ui-body-lg font-semibold">痛点列表</h2>
          <p className="text-ui-label text-ink-3">{models.length} 个型号 · {confirmed} 条已确认反馈 · {pending.length} 条待确认</p>
        </div>

        {painPoints.length > 0 && (
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <select aria-label="按品牌筛选" value={brandFilter} onChange={(e) => setBrandFilter(e.target.value)} className={selectStyle}>
              <option value="">全部品牌（{brands.length}）</option>
              {brands.map((b) => <option key={b} value={b}>{b}</option>)}
            </select>
            <select aria-label="按部件筛选" value={componentFilter} onChange={(e) => setComponentFilter(e.target.value)} className={selectStyle}>
              <option value="">全部部件（{components.length}）</option>
              {components.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            {hasFilter && (
              <button
                type="button"
                onClick={() => { setBrandFilter(""); setComponentFilter(""); }}
                className="inline-flex min-h-9 items-center rounded-control border border-line px-2.5 text-ui-label text-ink-3 transition-colors hover:bg-well hover:text-ink"
              >
                重置筛选
              </button>
            )}
            <button
              type="button"
              onClick={() => setOpened(allExpanded ? new Set() : new Set(filteredPoints.map((p) => p.key)))}
              className="ml-auto inline-flex min-h-9 items-center rounded-control border border-line bg-surface px-2.5 text-ui-label text-ink-2 transition-colors hover:border-line-strong hover:text-ink"
            >
              {allExpanded ? "收起全部原评" : "展开全部原评"}
            </button>
          </div>
        )}

        {filteredPoints.length ? (
          <table aria-labelledby="pain-points" className="card block w-full text-left text-ui-body-sm sm:table">
            <thead className="sr-only sm:not-sr-only sm:table-header-group">
              <tr className="border-b border-line text-ui-label text-ink-3">
                {columns.map((column) => <th key={column} scope="col" className="p-2.5 font-semibold">{column}</th>)}
              </tr>
            </thead>
            <tbody className="block sm:table-row-group">
              {filteredPoints.map((point, i) => {
                const on = opened.has(point.key);
                const id = "voc-evidence-" + i;
                return (
                  <Fragment key={point.key}>
                    <tr className="grid grid-cols-2 gap-x-3 gap-y-2 border-b border-line-soft p-3 transition-colors hover:bg-surface-2 sm:table-row sm:p-0">
                      <td className={cell}>
                        <span aria-hidden="true" className="block text-ui-caption font-normal text-ink-4 sm:hidden">品牌</span>
                        <Link to={`/all?q=${encodeURIComponent(point.model.brand)}`} className="hover:text-accent hover:underline" title={`检索 ${point.model.brand} 相关情报`}>
                          {point.model.brand}
                        </Link>
                      </td>
                      {[point.model.model, point.platform, point.issue.component, point.issue.description].map((value, idx) => (
                        <td key={columns[idx + 1]} className={cell + (idx === 3 ? " col-span-2" : "") + (idx === 0 ? " font-semibold" : "")}>
                          <span aria-hidden="true" className="block text-ui-caption font-normal text-ink-4 sm:hidden">{columns[idx + 1]}</span>
                          {value}
                        </td>
                      ))}
                      <td className={cell + " col-span-2 sm:whitespace-nowrap"}>
                        <button type="button" aria-expanded={on} aria-controls={id} className={linkStyle}
                          onClick={() => setOpened((current) => {
                            const next = new Set(current);
                            if (next.has(point.key)) next.delete(point.key);
                            else next.add(point.key);
                            return next;
                          })}>
                          {on ? "收起原评" : "展开原评"} · {point.evidence.length} 条
                        </button>
                      </td>
                    </tr>
                    <tr id={id} hidden={!on} className={on ? "block bg-bg-sunk sm:table-row" : ""}>
                      <td colSpan={columns.length} className="block p-3 sm:table-cell">
                        {on && point.evidence.map(({ review, match }) => <Evidence key={review.id} review={review} match={match} />)}
                      </td>
                    </tr>
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        ) : painPoints.length > 0 ? (
          <div className="card p-4 text-ui-body-sm text-ink-3">
            当前筛选条件下暂无匹配痛点。
            <button type="button" onClick={() => { setBrandFilter(""); setComponentFilter(""); }} className="ml-2 font-medium text-accent underline underline-offset-2">
              重置筛选
            </button>
          </div>
        ) : (
          <div className="card space-y-3 p-4 text-ui-body-sm text-ink-3">
            <p className="text-ink-2">当前站点尚未接入可核验的用户评论（为避免误导判断，未接入真实评论前不展示估算或示例统计）。</p>
            <div className="flex flex-wrap items-center gap-3">
              <Link to="/voc?sample=reddit" className="inline-flex min-h-9 items-center rounded-control bg-accent px-3 text-ui-label font-medium text-[var(--accent-contrast)] transition-opacity hover:opacity-90">
                查看 Reddit 验收样本
              </Link>
              <Link to="/all?category=reviews" className="inline-flex min-h-9 items-center rounded-control border border-line bg-surface px-3 text-ui-label text-ink-2 transition-colors hover:border-line-strong hover:text-ink">
                浏览全部动态中的评测口碑
              </Link>
            </div>
          </div>
        )}
      </section>
      {!!filteredPoints.length && <section aria-labelledby="voc-suggestions" className="mt-5">
        <h2 id="voc-suggestions" className="mb-2 text-ui-body-lg font-semibold">改良建议</h2>
        <div className="card divide-y divide-line-soft px-3">
          {filteredPoints.map((point) => (
            <div key={point.key} className="py-3">
              <h3 className="text-ui-body font-semibold">{point.model.brand} {point.model.model} · {point.issue.component}</h3>
              <p className="mt-1 text-ui-body-sm leading-relaxed text-ink-2">{point.issue.verification}</p>
              <details>
                <summary className={linkStyle + " cursor-pointer"}>展开建议证据 · {point.evidence.length} 条原评</summary>
                {point.evidence.map(({ review, match }) => <Evidence key={review.id} review={review} match={match} />)}
              </details>
            </div>
          ))}
        </div>
      </section>}
      {!!pending.length && <details className="card mt-4 px-3">
        <summary className={linkStyle + " cursor-pointer"}>待确认 · {pending.length} 条</summary>
        <ul className="divide-y divide-line-soft">
          {pending.map(({ review, reason }) => <li key={review.id} className="py-3">
            <p className="mb-2 text-ui-body-sm font-semibold">{review.platform} · {reason}</p>
            <Evidence review={review} />
          </li>)}
        </ul>
      </details>}
    </div>
  );
}
