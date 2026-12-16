import { useMemo, useState } from "react";
import { priorityLabel, type DrilldownFilter, type VocBrand, type VocQuestionsResponse } from "./types";

const COMPETITORS: Array<{ key: VocBrand; label: string }> = [
  { key: "blackview", label: "Blackview" },
  { key: "oukitel", label: "Oukitel" },
  { key: "doogee", label: "Doogee" },
];

/** Q5. 竞品（Blackview / Oukitel / Doogee）未满足需求差距矩阵（支持按特性和品牌筛选并下钻竞品原评） */
export function CompetitorGapMatrix({
  data,
  onDrill,
}: {
  data: VocQuestionsResponse["q5CompetitorGap"];
  onDrill: (f: DrilldownFilter) => void;
}) {
  const [compBrand, setCompBrand] = useState<"" | "blackview" | "oukitel" | "doogee">("");
  const [featureQuery, setFeatureQuery] = useState("");
  const [showOtherGeneral, setShowOtherGeneral] = useState(false);

  const { coreRows, otherRows } = useMemo(() => {
    const q = featureQuery.trim().toLowerCase();
    const matched = data.items.filter((row) => {
      if (compBrand && row.byCompetitor[compBrand] <= 0) return false;
      if (q && !row.labelZh.toLowerCase().includes(q) && !row.topicKey.toLowerCase().includes(q)) return false;
      return true;
    });
    return {
      coreRows: matched.filter((row) => row.topicKey !== "other_general"),
      otherRows: matched.filter((row) => row.topicKey === "other_general"),
    };
  }, [data.items, compBrand, featureQuery]);

  const filtered = useMemo(
    () => (showOtherGeneral || featureQuery.trim().length > 0 ? [...coreRows, ...otherRows] : coreRows),
    [coreRows, otherRows, showOtherGeneral, featureQuery],
  );

  return (
    <section data-voc-question="q5" className="card p-4">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-ui-body font-semibold text-ink">Q5. 竞品未满足需求与卖点差距矩阵（Blackview / Oukitel / Doogee）</h2>
          <p className="mt-0.5 text-ui-caption text-ink-3">
            竞品已抽取分母 n = {data.competitorDenominator}（点击任意特性或品牌数字下钻对应竞品原评）
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="按竞品品牌筛选差距矩阵"
            value={compBrand}
            onChange={(e) => setCompBrand(e.target.value as "" | "blackview" | "oukitel" | "doogee")}
            className="min-h-9 rounded-control border border-line bg-surface px-2.5 text-ui-caption text-ink"
          >
            <option value="">全部三大竞品</option>
            {COMPETITORS.map((c) => (
              <option key={c.key} value={c.key}>{c.label}</option>
            ))}
          </select>
          <input
            type="search"
            aria-label="按特性筛选差距矩阵"
            placeholder="筛选特性关键词..."
            value={featureQuery}
            onChange={(e) => setFeatureQuery(e.target.value)}
            className="min-h-9 rounded-control border border-line bg-surface px-2.5 text-ui-caption text-ink outline-none focus:border-accent"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <p className="py-6 text-center text-ui-body-sm text-ink-3">当前筛选条件下暂无竞品差距条目。</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-ui-caption">
            <thead>
              <tr className="border-b border-line text-ink-3">
                <th className="py-2 pr-3 font-semibold">优先级</th>
                <th className="py-2 pr-3 font-semibold">特性 / 需求主题</th>
                <th className="py-2 pr-3 font-semibold">差距类型</th>
                <th className="py-2 pr-3 font-semibold">Blackview</th>
                <th className="py-2 pr-3 font-semibold">Oukitel</th>
                <th className="py-2 pr-3 font-semibold">Doogee</th>
                <th className="py-2 pr-3 font-semibold">Ulefone/RugOne 基线</th>
                <th className="py-2 font-semibold">竞品合计（分子/分母）</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line-soft">
              {filtered.map((row) => (
                <tr key={row.topicKey} className="hover:bg-surface-2">
                  <td className="py-2 pr-3">
                    <span
                      className="inline-block whitespace-nowrap rounded-mark px-1.5 py-0.5 text-ui-micro-8 font-bold"
                      style={{
                        backgroundColor: "var(--bg-muted)",
                        color: row.priority === "P0" ? "var(--voc-neg)" : row.priority === "P1" ? "var(--voc-c1)" : "var(--ink-2)",
                      }}
                    >
                      {priorityLabel(row.priority)}
                    </span>
                  </td>
                  <td className="py-2 pr-3 font-medium text-ink">
                    <button
                      type="button"
                      onClick={() =>
                        onDrill({
                          title: `Q5 竞品差距 · ${row.labelZh}`,
                          issueKey: row.topicKey,
                          brand: compBrand || undefined,
                        })
                      }
                      className="text-left text-accent underline underline-offset-2"
                    >
                      {row.labelZh}
                    </button>
                  </td>
                  <td className="py-2 pr-3 text-ink-3">
                    {row.gapType === "competitor_unmet_need" ? "未满足需求" : "竞品好评卖点"}
                  </td>
                  {COMPETITORS.map((comp) => (
                    <td key={comp.key} className="py-2 pr-3 tabular-nums">
                      {row.byCompetitor[comp.key as "blackview" | "oukitel" | "doogee"] > 0 ? (
                        <button
                          type="button"
                          onClick={() =>
                            onDrill({
                              title: `Q5 ${comp.label} · ${row.labelZh}`,
                              brand: comp.key,
                              issueKey: row.topicKey,
                            })
                          }
                          className="rounded-mark bg-accent-soft px-2 py-0.5 font-semibold text-accent-ink hover:opacity-80"
                        >
                          {row.byCompetitor[comp.key as "blackview" | "oukitel" | "doogee"]}
                        </button>
                      ) : (
                        <span className="text-ink-4">0</span>
                      )}
                    </td>
                  ))}
                  <td className="py-2 pr-3 tabular-nums text-ink-2">
                    正 {row.ownPositiveCount} / 负 {row.ownNegativeCount}
                  </td>
                  <td className="py-2 tabular-nums text-ink-2">
                    {row.totalCompetitorMentions}/{row.denominator} ({row.pct}%)
                    {row.lowSample && (
                      <span className="ml-1.5 rounded-mark bg-accent-softer px-1.5 py-0.5 text-ui-micro-8 text-accent-ink">
                        低样本
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {otherRows.length > 0 && featureQuery.trim().length === 0 && (
            <div className="mt-2 flex items-center justify-between border-t border-line-soft pt-2 text-ui-caption text-ink-3">
              <span>已沉底折叠「其他综合反馈」（竞品 {otherRows[0]!.totalCompetitorMentions} 条，不占 P0/P1 核心差距位）</span>
              <button
                type="button"
                onClick={() => setShowOtherGeneral((prev) => !prev)}
                className="text-accent underline underline-offset-2"
              >
                {showOtherGeneral ? "收起其他综合反馈" : "展开查看"}
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
