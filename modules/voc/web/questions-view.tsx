import { channelDisplayLabel, type DrilldownFilter, type VocQuestionsResponse } from "./types";

function LowSampleBadge({ n }: { n: number }) {
  if (n >= 10) return null;
  return (
    <span className="rounded-mark bg-accent-softer px-1.5 py-0.5 text-ui-micro-8 font-medium text-accent-ink">
      低样本 (n={n}&lt;10)
    </span>
  );
}

/** Q1 / Q2 / Q3 / Q4 / Q6 六问专题视图（每个指标均显示分子/分母与低样本提醒，点击任意条目下钻原评抽屉） */
export function VocQuestionsSection({
  data,
  onDrill,
}: {
  data: VocQuestionsResponse;
  onDrill: (f: DrilldownFilter) => void;
}) {
  return (
    <div className="space-y-4" data-voc-questions>
      {/* Q1: Ulefone / RugOne 优缺点榜 */}
      <section data-voc-question="q1" className="card p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-ui-body font-semibold text-ink">Q1. {data.q1ProsCons.brandScope} 优缺点红黑榜</h2>
            <p className="mt-0.5 text-ui-caption text-ink-3">
              分母：自有品牌已抽取样本 n = {data.q1ProsCons.denominator}（点击条目下钻原评证据）
            </p>
          </div>
          <LowSampleBadge n={data.q1ProsCons.denominator} />
        </div>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="rounded-card border border-line bg-surface-2 p-3">
            <h3 className="mb-2 text-ui-label font-semibold" style={{ color: "var(--voc-pos)" }}>
              高频优点 <span className="font-normal text-ink-3">(Positive)</span>
            </h3>
            {data.q1ProsCons.pros.length === 0 ? (
              <p className="py-4 text-ui-caption text-ink-3">暂无已抽取优点样本。</p>
            ) : (
              <ul className="space-y-2 text-ui-caption">
                {data.q1ProsCons.pros.map((item) => (
                  <li key={`pro-${item.issueKey}`}>
                    <button
                      type="button"
                      onClick={() =>
                        onDrill({
                          title: `Q1 优点 · ${item.labelZh}`,
                          issueKey: item.issueKey,
                          tagType: "aspect",
                        })
                      }
                      className="flex w-full flex-col gap-0.5 rounded-control border border-line-soft bg-surface p-2 text-left hover:border-line-strong"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-medium text-ink">{item.labelZh}</span>
                        <span className="flex items-center gap-1.5 tabular-nums text-ink-2">
                          <span>{item.count}/{item.denominator} ({item.pct}%)</span>
                          <LowSampleBadge n={item.count} />
                        </span>
                      </div>
                      {item.sampleSummaryZh && (
                        <p className="truncate text-ui-caption-sm text-ink-2">提炼：{item.sampleSummaryZh}</p>
                      )}
                      <p className="truncate text-ui-caption-sm text-ink-4">原声：“{item.sampleQuote}”</p>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="rounded-card border border-line bg-surface-2 p-3">
            <h3 className="mb-2 text-ui-label font-semibold" style={{ color: "var(--voc-neg)" }}>
              高频缺点 <span className="font-normal text-ink-3">(Negative)</span>
            </h3>
            {data.q1ProsCons.cons.length === 0 ? (
              <p className="py-4 text-ui-caption text-ink-3">暂无已抽取缺点样本。</p>
            ) : (
              <ul className="space-y-2 text-ui-caption">
                {data.q1ProsCons.cons.map((item) => (
                  <li key={`con-${item.issueKey}`}>
                    <button
                      type="button"
                      onClick={() =>
                        onDrill({
                          title: `Q1 缺点 · ${item.labelZh}`,
                          issueKey: item.issueKey,
                          tagType: "aspect",
                        })
                      }
                      className="flex w-full flex-col gap-0.5 rounded-control border border-line-soft bg-surface p-2 text-left hover:border-line-strong"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-medium text-ink">{item.labelZh}</span>
                        <span className="flex items-center gap-1.5 tabular-nums text-ink-2">
                          <span>{item.count}/{item.denominator} ({item.pct}%)</span>
                          <LowSampleBadge n={item.count} />
                        </span>
                      </div>
                      {item.sampleSummaryZh && (
                        <p className="truncate text-ui-caption-sm text-ink-2">提炼：{item.sampleSummaryZh}</p>
                      )}
                      <p className="truncate text-ui-caption-sm text-ink-4">原声：“{item.sampleQuote}”</p>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </section>

      {/* Q2: 下代功能增删改需求榜 */}
      <section data-voc-question="q2" className="card p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-ui-body font-semibold text-ink">Q2. 下一代产品功能诉求（增加 / 删除 / 改进）</h2>
            <p className="mt-0.5 text-ui-caption text-ink-3">
              分母：全量已抽取样本 n = {data.q2NextGen.denominator}（区分已购用户 vs 购前潜客）
            </p>
          </div>
          <LowSampleBadge n={data.q2NextGen.denominator} />
        </div>
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
          {(
            [
              { key: "add", title: "希望增加", en: "Add", items: data.q2NextGen.add, color: "var(--voc-pos)" },
              { key: "improve", title: "希望改进", en: "Improve", items: data.q2NextGen.improve, color: "var(--voc-c1)" },
              { key: "remove", title: "希望删除", en: "Remove", items: data.q2NextGen.remove, color: "var(--voc-neg)" },
            ] as const
          ).map((col) => (
            <div key={col.key} className="rounded-card border border-line bg-surface-2 p-3">
              <h3 className="mb-2 text-ui-label font-semibold" style={{ color: col.color }}>
                {col.title} <span className="font-normal text-ink-3">({col.en})</span>
              </h3>
              {col.items.length === 0 ? (
                <p className="py-4 text-ui-caption text-ink-3">暂无此类诉求样本。</p>
              ) : (
                <ul className="space-y-2 text-ui-caption">
                  {col.items.map((item) => (
                    <li key={`${col.key}-${item.featureKey}`}>
                      <button
                        type="button"
                        onClick={() =>
                          onDrill({
                            title: `Q2 ${col.title} · ${item.featureZh}`,
                            issueKey: item.featureKey,
                            tagType: "next_gen",
                          })
                        }
                        className="flex w-full flex-col gap-1 rounded-control border border-line-soft bg-surface p-2 text-left hover:border-line-strong"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-ink">{item.featureZh}</span>
                          <span className="shrink-0 tabular-nums text-ink-2">
                            {item.count}/{item.denominator} ({item.pct}%)
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-ui-caption-sm text-ink-3">
                          <span>已购 {item.postPurchaseCount} · 购前 {item.prePurchaseCount}</span>
                          <span>覆盖 {item.modelCount} 款机型</span>
                          <LowSampleBadge n={item.count} />
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Q3: 购前关注 vs 购后不满 */}
      <section data-voc-question="q3" className="card p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-ui-body font-semibold text-ink">Q3. 购前最关注 vs 购后最不满对照</h2>
            <p className="mt-0.5 text-ui-caption text-ink-3">
              购前样本 n = {data.q3Journey.preDenominator} · 购后样本 n = {data.q3Journey.postDenominator}
            </p>
          </div>
          {(data.q3Journey.preDenominator < 10 || data.q3Journey.postDenominator < 10) && (
            <LowSampleBadge n={Math.min(data.q3Journey.preDenominator, data.q3Journey.postDenominator)} />
          )}
        </div>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="rounded-card border border-line bg-surface-2 p-3">
            <h3 className="mb-2 text-ui-label font-semibold text-ink">
              购前最关注 <span className="font-normal text-ink-3">(Pre-purchase · n={data.q3Journey.preDenominator})</span>
            </h3>
            {data.q3Journey.prePurchaseFocus.length === 0 ? (
              <p className="py-4 text-ui-caption text-ink-3">暂无购前阶段样本。</p>
            ) : (
              <ul className="space-y-1.5 text-ui-caption">
                {data.q3Journey.prePurchaseFocus.map((item) => (
                  <li key={`pre-${item.issueKey}`}>
                    <button
                      type="button"
                      onClick={() =>
                        onDrill({
                          title: `Q3 购前关注 · ${item.labelZh}`,
                          issueKey: item.issueKey,
                          tagType: "aspect",
                          journeyStage: "pre_purchase",
                        })
                      }
                      className="flex w-full items-center justify-between gap-2 rounded-control border border-line-soft bg-surface px-2.5 py-2 text-left hover:border-line-strong"
                    >
                      <span className="flex items-center gap-1.5 font-medium text-ink">
                        {item.labelZh}
                        {item.expectationGap && (
                          <span className="rounded-mark bg-accent-soft px-1.5 py-0.5 text-ui-micro-8 text-accent-ink">预期落差</span>
                        )}
                      </span>
                      <span className="shrink-0 tabular-nums text-ink-2">
                        {item.count}/{item.denominator} ({item.pct}%)
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="rounded-card border border-line bg-surface-2 p-3">
            <h3 className="mb-2 text-ui-label font-semibold" style={{ color: "var(--voc-neg)" }}>
              购后最不满 <span className="font-normal text-ink-3">(Post-purchase · n={data.q3Journey.postDenominator})</span>
            </h3>
            {data.q3Journey.postPurchasePain.length === 0 ? (
              <p className="py-4 text-ui-caption text-ink-3">暂无购后负面样本。</p>
            ) : (
              <ul className="space-y-1.5 text-ui-caption">
                {data.q3Journey.postPurchasePain.map((item) => (
                  <li key={`post-${item.issueKey}`}>
                    <button
                      type="button"
                      onClick={() =>
                        onDrill({
                          title: `Q3 购后不满 · ${item.labelZh}`,
                          issueKey: item.issueKey,
                          tagType: "aspect",
                          journeyStage: "post_purchase",
                        })
                      }
                      className="flex w-full items-center justify-between gap-2 rounded-control border border-line-soft bg-surface px-2.5 py-2 text-left hover:border-line-strong"
                    >
                      <span className="flex items-center gap-1.5 font-medium text-ink">
                        {item.labelZh}
                        {item.expectationGap && (
                          <span className="rounded-mark bg-accent-soft px-1.5 py-0.5 text-ui-micro-8 text-accent-ink">预期落差</span>
                        )}
                      </span>
                      <span className="shrink-0 tabular-nums text-ink-2">
                        {item.count}/{item.denominator} ({item.pct}%)
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </section>

      {/* Q4: 跨国跨平台复发雷达 */}
      <section data-voc-question="q4" className="card p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-ui-body font-semibold text-ink">Q4. 跨国跨平台复发问题雷达</h2>
            <p className="mt-0.5 text-ui-caption text-ink-3">
              判定口径：独立国家数 ≥ 2 且 独立平台数 ≥ 2 且 去重样本 ≥ {data.q4Recurrence.minSamples}（分母 n = {data.q4Recurrence.denominator}）
            </p>
          </div>
          <LowSampleBadge n={data.q4Recurrence.denominator} />
        </div>
        {data.q4Recurrence.items.length === 0 ? (
          <p className="py-4 text-ui-body-sm text-ink-3">当前周期内暂无同时满足 ≥2 国且 ≥2 平台阈值的复发负面问题。</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-ui-caption">
              <thead>
                <tr className="border-b border-line text-ink-3">
                  <th className="py-2 pr-3 font-semibold">复发问题</th>
                  <th className="py-2 pr-3 font-semibold">样本数（分子/分母）</th>
                  <th className="py-2 pr-3 font-semibold">覆盖国家</th>
                  <th className="py-2 pr-3 font-semibold">覆盖平台</th>
                  <th className="py-2 font-semibold">复发指数</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line-soft">
                {data.q4Recurrence.items.map((item) => (
                  <tr key={item.issueKey} className="hover:bg-surface-2">
                    <td className="py-2 pr-3 font-medium text-ink">
                      <button
                        type="button"
                        onClick={() =>
                          onDrill({
                            title: `Q4 跨国复发 · ${item.labelZh}`,
                            issueKey: item.issueKey,
                            tagType: "aspect",
                          })
                        }
                        className="text-left text-accent underline underline-offset-2"
                      >
                        {item.labelZh}
                      </button>
                    </td>
                    <td className="py-2 pr-3 tabular-nums text-ink-2">
                      {item.count}/{item.denominator} ({item.pct}%) <LowSampleBadge n={item.count} />
                    </td>
                    <td className="py-2 pr-3 text-ink-2">{item.countryCount} 国：{item.countries.join("、")}</td>
                    <td className="py-2 pr-3 text-ink-2">{item.platformCount} 平台：{item.platforms.map(channelDisplayLabel).join("、")}</td>
                    <td className="py-2 font-semibold tabular-nums" style={{ color: "var(--voc-neg)" }}>
                      {item.recurrenceIndex}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Q6: 品牌 / 售后 / 系统更新 / 价格 / 产品质量五维评分卡 */}
      <section data-voc-question="q6" className="card p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-ui-body font-semibold text-ink">Q6. 品牌五维口碑评分卡（含品牌级评论）</h2>
            <p className="mt-0.5 text-ui-caption text-ink-3">
              覆盖 Ulefone / RugOne 的品牌认知、售后服务、系统更新、价格性价比、产品质量五大支柱（分母为各支柱有效提及数）
            </p>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {data.q6BrandPillars.pillars.map((p) => (
            <button
              key={p.pillar}
              type="button"
              onClick={() =>
                onDrill({
                  title: `Q6 品牌五维 · ${p.labelZh}`,
                  issueKey: p.pillar,
                  tagType: "brand_pillar",
                })
              }
              className="flex flex-col justify-between rounded-card border border-line bg-surface-2 p-3 text-left transition-colors hover:border-line-strong"
            >
              <div>
                <div className="flex items-center justify-between gap-1">
                  <span className="text-ui-label font-semibold text-ink">{p.labelZh}</span>
                  <LowSampleBadge n={p.total} />
                </div>
                <p
                  className="mt-2 text-ui-heading font-bold tabular-nums"
                  style={{ color: p.total === 0 ? "var(--ink-4)" : p.netSentiment >= 0 ? "var(--voc-pos)" : "var(--voc-neg)" }}
                >
                  {p.total === 0 ? "—" : `${p.netSentiment > 0 ? "+" : ""}${p.netSentiment}%`}
                </p>
                <p className="text-ui-micro-8 text-ink-3">净情感（正% - 负%）</p>
              </div>
              <div className="mt-2 border-t border-line-soft pt-2 text-ui-caption-sm tabular-nums text-ink-2">
                正 {p.positive}/{p.total} · 负 {p.negative}/{p.total}
              </div>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
