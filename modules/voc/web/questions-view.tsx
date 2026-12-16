import { useState, type ReactNode } from "react";
import {
  channelDisplayLabel,
  directionTone,
  modelChipView,
  type ActionDirectionItem,
  type DrilldownFilter,
  type ModelBreakdownChip,
  type VocQuestionsResponse,
} from "./types";

function LowSampleBadge({ n }: { n: number }) {
  if (n >= 10) return null;
  return (
    <span className="rounded-full bg-accent-softer px-2 py-0.5 text-ui-micro-8 font-medium text-accent-ink">
      低样本 (n={n}&lt;10)
    </span>
  );
}

/** 明确调整方向胶囊列表（基于真实原文证据，绝不编造） */
export function DirectionBadges({
  directions,
  onSelect,
}: {
  directions?: readonly ActionDirectionItem[];
  onSelect: (dir: ActionDirectionItem) => void;
}) {
  if (!directions || directions.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5" data-voc-directions>
      {directions.map((dir) => (
        <button
          key={dir.key}
          type="button"
          data-tone={directionTone(dir.arrow)}
          title={dir.sampleInsightZh ? `原声要点：${dir.sampleInsightZh}` : "查看该主题原评"}
          onClick={() => onSelect(dir)}
        >
          <b>{dir.arrow}</b> {dir.labelZh} <span>({dir.count})</span>
        </button>
      ))}
    </div>
  );
}

/** 具体机型胶囊列表（区分具体型号 vs 品牌泛指，绝不编造；点击直接下钻该机型在该主题下的原评） */
export function ModelChips({
  models,
  onSelect,
}: {
  models?: readonly ModelBreakdownChip[];
  onSelect: (chip: ModelBreakdownChip) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  if (!models || models.length === 0) return null;
  const { visible, more } = modelChipView(models, expanded);
  return (
    <div className="flex flex-wrap items-center gap-1.5" data-voc-model-chips>
      {visible.map((chip) => (
        <button
          key={chip.modelId ? `m:${chip.modelId}` : `b:${chip.brand}`}
          type="button"
          title={
            chip.isBrandOnly
              ? `仅提及品牌未指定型号（${chip.brandLabel}，${chip.count} 条），点击下钻`
              : `点击下钻 ${chip.brandLabel} ${chip.label} 在该主题下的 ${chip.count} 条原评`
          }
          onClick={() => onSelect(chip)}
          className="voc-model"
          data-voc-model-chip={chip.isBrandOnly ? "brand_only" : "model_exact"}
        >
          <span>{chip.label}</span>
          <span>({chip.count})</span>
        </button>
      ))}
      {more > 0 && (
        <button type="button" className="voc-expand" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}
          title={expanded ? "收起机型与品牌" : "展开全部机型与品牌泛指"}>
          {expanded ? "收起 ↑" : `+${more} 款`}
        </button>
      )}
    </div>
  );
}

/** Q1 / Q2 / Q3 / Q4 / Q6 六问专题视图（显式展示具体机型胶囊 + 明确调整方向，点击任意条目/胶囊下钻真实原评） */
export function VocQuestionsSection({
  data,
  children,
  onDrill,
}: {
  data: VocQuestionsResponse;
  children: ReactNode;
  onDrill: (f: DrilldownFilter) => void;
}) {
  return (
    <div className="space-y-4" data-voc-questions>
      {/* Q1: Ulefone / RugOne 优缺点榜 */}
      <section id="voc-q1" data-voc-question="q1" className="voc-lg-card scroll-mt-24 p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-ui-body font-semibold text-ink">Q1. {data.q1ProsCons.brandScope} 优缺点红黑榜</h2>
            <p className="mt-0.5 text-ui-caption text-ink-3 tabular-nums">
              分母：自有品牌已抽取样本 n = {data.q1ProsCons.denominator}，选择机型查看对应原评
            </p>
          </div>
          <LowSampleBadge n={data.q1ProsCons.denominator} />
        </div>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="voc-lg-subpanel p-3">
            <h3 className="mb-2 text-ui-label font-semibold" style={{ color: "var(--voc-pos)" }}>
              高频优点 <span className="font-normal text-ink-3">(Positive)</span>
            </h3>
            {data.q1ProsCons.pros.length === 0 ? (
              <p className="py-4 text-ui-caption text-ink-3">暂无已抽取优点样本。</p>
            ) : (
              <ul className="space-y-2 text-ui-caption">
                {data.q1ProsCons.pros.map((item) => (
                  <li key={`pro-${item.issueKey}`} className="voc-lg-topic-card space-y-1.5 p-2.5">
                    <button
                      type="button"
                      onClick={() =>
                        onDrill({
                          title: `Q1 优点 · ${item.labelZh}`,
                          issueKey: item.issueKey,
                          tagType: "aspect",
                        })
                      }
                      className="flex w-full flex-wrap items-center justify-between gap-2 text-left"
                    >
                      <span className="font-semibold text-ink hover:text-accent">{item.labelZh}</span>
                      <span className="flex items-center gap-1.5 tabular-nums text-ink-2">
                        <span>{item.count}/{item.denominator} ({item.pct}%)</span>
                        <LowSampleBadge n={item.count} />
                      </span>
                    </button>
                    <div className="voc-ratio" aria-hidden="true"><i style={{ width: `${item.pct}%` }} /></div>
                    <DirectionBadges
                      directions={item.directions}
                      onSelect={(dir) =>
                        onDrill({
                          title: `Q1 优点 · ${item.labelZh}（${dir.arrow} ${dir.labelZh}）`,
                          issueKey: item.issueKey,
                          tagType: "aspect",
                        })
                      }
                    />
                    <ModelChips
                      models={item.models}
                      onSelect={(chip) =>
                        onDrill({
                          title: `Q1 优点 · ${item.labelZh} · ${chip.label}`,
                          issueKey: item.issueKey,
                          tagType: "aspect",
                          brand: chip.brand,
                          modelId: chip.isBrandOnly ? "__brand_only__" : (chip.modelId ?? undefined),
                        })
                      }
                    />
                    {item.sampleSummaryZh && (
                      <p className="line-clamp-2 text-ui-caption-sm text-ink-2">要点：{item.sampleSummaryZh}</p>
                    )}
                    {item.sampleQuote && (
                      <p className="truncate text-ui-caption-sm text-ink-4">原声：“{item.sampleQuote}”</p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="voc-lg-subpanel p-3">
            <h3 className="mb-2 text-ui-label font-semibold" style={{ color: "var(--voc-neg)" }}>
              高频缺点 <span className="font-normal text-ink-3">(Negative)</span>
            </h3>
            {data.q1ProsCons.cons.length === 0 ? (
              <p className="py-4 text-ui-caption text-ink-3">暂无已抽取缺点样本。</p>
            ) : (
              <ul className="space-y-2 text-ui-caption">
                {data.q1ProsCons.cons.map((item) => (
                  <li key={`con-${item.issueKey}`} className="voc-lg-topic-card space-y-1.5 p-2.5">
                    <button
                      type="button"
                      onClick={() =>
                        onDrill({
                          title: `Q1 缺点 · ${item.labelZh}`,
                          issueKey: item.issueKey,
                          tagType: "aspect",
                        })
                      }
                      className="flex w-full flex-wrap items-center justify-between gap-2 text-left"
                    >
                      <span className="font-semibold text-ink hover:text-accent">{item.labelZh}</span>
                      <span className="flex items-center gap-1.5 tabular-nums text-ink-2">
                        <span>{item.count}/{item.denominator} ({item.pct}%)</span>
                        <LowSampleBadge n={item.count} />
                      </span>
                    </button>
                    <div className="voc-ratio" aria-hidden="true"><i style={{ width: `${item.pct}%` }} /></div>
                    <DirectionBadges
                      directions={item.directions}
                      onSelect={(dir) =>
                        onDrill({
                          title: `Q1 缺点 · ${item.labelZh}（${dir.arrow} ${dir.labelZh}）`,
                          issueKey: item.issueKey,
                          tagType: "aspect",
                        })
                      }
                    />
                    <ModelChips
                      models={item.models}
                      onSelect={(chip) =>
                        onDrill({
                          title: `Q1 缺点 · ${item.labelZh} · ${chip.label}`,
                          issueKey: item.issueKey,
                          tagType: "aspect",
                          brand: chip.brand,
                          modelId: chip.isBrandOnly ? "__brand_only__" : (chip.modelId ?? undefined),
                        })
                      }
                    />
                    {item.sampleSummaryZh && (
                      <p className="line-clamp-2 text-ui-caption-sm text-ink-2">要点：{item.sampleSummaryZh}</p>
                    )}
                    {item.sampleQuote && (
                      <p className="truncate text-ui-caption-sm text-ink-4">原声：“{item.sampleQuote}”</p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </section>

      {/* Q2: 下代功能增删改需求榜 */}
      <section id="voc-q2" data-voc-question="q2" className="voc-lg-card scroll-mt-24 p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-ui-body font-semibold text-ink">Q2. 下一代产品功能诉求（增加 / 改进 / 删除）</h2>
            <p className="mt-0.5 text-ui-caption text-ink-3 tabular-nums">
              分母：全量已抽取样本 n = {data.q2NextGen.denominator}，选择机型查看对应原评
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
            <div key={col.key} className="voc-lg-subpanel p-3">
              <h3 className="mb-2 text-ui-label font-semibold" style={{ color: col.color }}>
                {col.title} <span className="font-normal text-ink-3">({col.en})</span>
              </h3>
              {col.items.length === 0 ? (
                <p className="py-4 text-ui-caption text-ink-3">暂无此类诉求样本。</p>
              ) : (
                <ul className="space-y-2.5 text-ui-caption">
                  {col.items.map((item) => (
                    <li key={`${col.key}-${item.featureKey}`} className="voc-lg-topic-card space-y-1.5 p-2.5">
                      <button
                        type="button"
                        onClick={() =>
                          onDrill({
                            title: `Q2 ${col.title} · ${item.featureZh}`,
                            issueKey: item.featureKey,
                            tagType: "next_gen",
                          })
                        }
                        className="flex w-full items-center justify-between gap-2 text-left"
                      >
                        <span className="font-semibold text-ink hover:text-accent">{item.featureZh}</span>
                        <span className="shrink-0 tabular-nums text-ink-2">
                          {item.count}/{item.denominator} ({item.pct}%)
                        </span>
                      </button>

                      <div className="voc-ratio" aria-hidden="true"><i style={{ width: `${item.pct}%` }} /></div>
                      <DirectionBadges
                        directions={item.directions}
                        onSelect={(dir) =>
                          onDrill({
                            title: `Q2 ${col.title} · ${item.featureZh}（${dir.arrow} ${dir.labelZh}）`,
                            issueKey: item.featureKey,
                            tagType: "next_gen",
                          })
                        }
                      />

                      <ModelChips
                        models={item.models}
                        onSelect={(chip) =>
                          onDrill({
                            title: `Q2 ${col.title} · ${item.featureZh} · ${chip.label}`,
                            issueKey: item.featureKey,
                            tagType: "next_gen",
                            brand: chip.brand,
                            modelId: chip.isBrandOnly ? "__brand_only__" : (chip.modelId ?? undefined),
                          })
                        }
                      />

                      {item.sampleSummaryZh && (
                        <p className="line-clamp-2 text-ui-caption-sm text-ink-2">要点：{item.sampleSummaryZh}</p>
                      )}

                      <div className="flex flex-wrap items-center gap-2 pt-0.5 text-ui-caption-sm text-ink-3 tabular-nums">
                        <span className="voc-stage">已购 {item.postPurchaseCount}</span>
                        <span className="voc-stage">购前 {item.prePurchaseCount}</span>
                        <LowSampleBadge n={item.count} />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Q3: 购前关注 vs 购后不满 */}
      <section id="voc-q3" data-voc-question="q3" className="voc-lg-card scroll-mt-24 p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-ui-body font-semibold text-ink">Q3. 购前最关注 vs 购后最不满对照</h2>
            <p className="mt-0.5 text-ui-caption text-ink-3 tabular-nums">
              购前样本 n = {data.q3Journey.preDenominator} · 购后样本 n = {data.q3Journey.postDenominator}
            </p>
          </div>
          {(data.q3Journey.preDenominator < 10 || data.q3Journey.postDenominator < 10) && (
            <LowSampleBadge n={Math.min(data.q3Journey.preDenominator, data.q3Journey.postDenominator)} />
          )}
        </div>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="voc-lg-subpanel p-3">
            <h3 className="mb-2 text-ui-label font-semibold text-ink">
              购前最关注 <span className="font-normal text-ink-3">(Pre-purchase · n={data.q3Journey.preDenominator})</span>
            </h3>
            {data.q3Journey.prePurchaseFocus.length === 0 ? (
              <p className="py-4 text-ui-caption text-ink-3">暂无购前阶段样本。</p>
            ) : (
              <ul className="space-y-2 text-ui-caption">
                {data.q3Journey.prePurchaseFocus.map((item) => (
                  <li key={`pre-${item.issueKey}`} className="voc-lg-topic-card space-y-1.5 p-2.5">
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
                      className="flex w-full items-center justify-between gap-2 text-left"
                    >
                      <span className="flex flex-wrap items-center gap-1.5 font-semibold text-ink hover:text-accent">
                        {item.labelZh}
                        {item.expectationGap && (
                          <span className="rounded-full bg-accent-soft px-2 py-0.5 text-ui-micro-8 font-medium text-accent-ink">预期落差</span>
                        )}
                      </span>
                      <span className="shrink-0 tabular-nums text-ink-2">
                        {item.count}/{item.denominator} ({item.pct}%)
                      </span>
                    </button>
                    <div className="voc-ratio" aria-hidden="true"><i style={{ width: `${item.pct}%` }} /></div>
                    <DirectionBadges
                      directions={item.directions}
                      onSelect={(dir) =>
                        onDrill({
                          title: `Q3 购前关注 · ${item.labelZh}（${dir.arrow} ${dir.labelZh}）`,
                          issueKey: item.issueKey,
                          tagType: "aspect",
                          journeyStage: "pre_purchase",
                        })
                      }
                    />
                    <ModelChips
                      models={item.models}
                      onSelect={(chip) =>
                        onDrill({
                          title: `Q3 购前关注 · ${item.labelZh} · ${chip.label}`,
                          issueKey: item.issueKey,
                          tagType: "aspect",
                          journeyStage: "pre_purchase",
                          brand: chip.brand,
                          modelId: chip.isBrandOnly ? "__brand_only__" : (chip.modelId ?? undefined),
                        })
                      }
                    />
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="voc-lg-subpanel p-3">
            <h3 className="mb-2 text-ui-label font-semibold" style={{ color: "var(--voc-neg)" }}>
              购后最不满 <span className="font-normal text-ink-3">(Post-purchase · n={data.q3Journey.postDenominator})</span>
            </h3>
            {data.q3Journey.postPurchasePain.length === 0 ? (
              <p className="py-4 text-ui-caption text-ink-3">暂无购后负面样本。</p>
            ) : (
              <ul className="space-y-2 text-ui-caption">
                {data.q3Journey.postPurchasePain.map((item) => (
                  <li key={`post-${item.issueKey}`} className="voc-lg-topic-card space-y-1.5 p-2.5">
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
                      className="flex w-full items-center justify-between gap-2 text-left"
                    >
                      <span className="flex flex-wrap items-center gap-1.5 font-semibold text-ink hover:text-accent">
                        {item.labelZh}
                        {item.expectationGap && (
                          <span className="rounded-full bg-accent-soft px-2 py-0.5 text-ui-micro-8 font-medium text-accent-ink">预期落差</span>
                        )}
                      </span>
                      <span className="shrink-0 tabular-nums text-ink-2">
                        {item.count}/{item.denominator} ({item.pct}%)
                      </span>
                    </button>
                    <div className="voc-ratio" aria-hidden="true"><i style={{ width: `${item.pct}%` }} /></div>
                    <DirectionBadges
                      directions={item.directions}
                      onSelect={(dir) =>
                        onDrill({
                          title: `Q3 购后不满 · ${item.labelZh}（${dir.arrow} ${dir.labelZh}）`,
                          issueKey: item.issueKey,
                          tagType: "aspect",
                          journeyStage: "post_purchase",
                        })
                      }
                    />
                    <ModelChips
                      models={item.models}
                      onSelect={(chip) =>
                        onDrill({
                          title: `Q3 购后不满 · ${item.labelZh} · ${chip.label}`,
                          issueKey: item.issueKey,
                          tagType: "aspect",
                          journeyStage: "post_purchase",
                          brand: chip.brand,
                          modelId: chip.isBrandOnly ? "__brand_only__" : (chip.modelId ?? undefined),
                        })
                      }
                    />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </section>

      {/* Q4: 跨国跨平台复发雷达 */}
      <section id="voc-q4" data-voc-question="q4" className="voc-lg-card scroll-mt-24 p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-ui-body font-semibold text-ink">Q4. 跨国跨平台复发问题雷达</h2>
            <p className="mt-0.5 text-ui-caption text-ink-3 tabular-nums">
              判定口径：独立国家数 ≥ 2 且 独立平台数 ≥ 2 且 去重样本 ≥ {data.q4Recurrence.minSamples}（分母 n = {data.q4Recurrence.denominator}）
            </p>
          </div>
          <LowSampleBadge n={data.q4Recurrence.denominator} />
        </div>
        {data.q4Recurrence.items.length === 0 ? (
          <p className="py-4 text-ui-body-sm text-ink-3">当前周期内暂无同时满足 ≥2 国且 ≥2 平台阈值的复发负面问题。</p>
        ) : (
          <div className="voc-lg-subpanel overflow-x-auto">
            <table className="w-full text-left text-ui-caption">
              <thead className="voc-lg-table-head">
                <tr className="text-ink-3">
                  <th className="px-3 py-2.5 font-semibold">复发问题 · 调整方向与涉及机型</th>
                  <th className="px-3 py-2.5 font-semibold">样本数（分子/分母）</th>
                  <th className="px-3 py-2.5 font-semibold">覆盖国家</th>
                  <th className="px-3 py-2.5 font-semibold">覆盖平台</th>
                  <th className="px-3 py-2.5 font-semibold">复发指数</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line-soft">
                {data.q4Recurrence.items.map((item) => (
                  <tr key={item.issueKey} className="hover:bg-surface-2">
                    <td className="space-y-1.5 px-3 py-2.5 font-medium text-ink">
                      <button
                        type="button"
                        onClick={() =>
                          onDrill({
                            title: `Q4 跨国复发 · ${item.labelZh}`,
                            issueKey: item.issueKey,
                            tagType: "aspect",
                          })
                        }
                        className="text-left font-semibold text-accent underline underline-offset-2"
                      >
                        {item.labelZh}
                      </button>
                      <DirectionBadges
                        directions={item.directions}
                        onSelect={(dir) =>
                          onDrill({
                            title: `Q4 跨国复发 · ${item.labelZh}（${dir.arrow} ${dir.labelZh}）`,
                            issueKey: item.issueKey,
                            tagType: "aspect",
                          })
                        }
                      />
                      <ModelChips
                        models={item.models}
                        onSelect={(chip) =>
                          onDrill({
                            title: `Q4 跨国复发 · ${item.labelZh} · ${chip.label}`,
                            issueKey: item.issueKey,
                            tagType: "aspect",
                            brand: chip.brand,
                            modelId: chip.isBrandOnly ? "__brand_only__" : (chip.modelId ?? undefined),
                          })
                        }
                      />
                    </td>
                    <td className="px-3 py-2.5 tabular-nums text-ink-2">
                      {item.count}/{item.denominator} ({item.pct}%) <LowSampleBadge n={item.count} />
                    </td>
                    <td className="px-3 py-2.5 text-ink-2">{item.countryCount} 国：{item.countries.join("、")}</td>
                    <td className="px-3 py-2.5 text-ink-2">{item.platformCount} 平台：{item.platforms.map(channelDisplayLabel).join("、")}</td>
                    <td className="px-3 py-2.5 font-semibold tabular-nums" style={{ color: "var(--voc-neg)" }}>
                      {item.recurrenceIndex}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {children}

      {/* Q6: 品牌 / 售后 / 系统更新 / 价格 / 产品质量五维评分卡 */}
      <section id="voc-q6" data-voc-question="q6" className="voc-lg-card scroll-mt-24 p-4">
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
              className="voc-lg-topic-card flex flex-col justify-between p-3 text-left"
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
