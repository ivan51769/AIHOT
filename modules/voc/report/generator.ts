import type { Db } from "@aihot/backend/db";
import { queryVocEvidence, queryVocOverview } from "../aggregate/query.ts";
import { queryVocQuestions } from "../aggregate/questions.ts";

export type VocReportPeriod = "daily" | "weekly" | "monthly";

export interface VocReportPayload {
  periodType: VocReportPeriod;
  periodKey: string;
  dateFrom: string;
  dateTo: string;
  sampleCount: number;
  lowSample: boolean;
  hasDemoData: boolean;
  title: string;
  executiveSummary: string[];
  negativeAlerts: Array<{ brand: string; negativeCount: number; totalCount: number; negativePct: number; note: string }>;
  competitorHighlights: Array<{ topic: string; priority: string; competitorMentions: number; sampleQuote: string }>;
  evidenceLinks: Array<{ brand: string; model: string; platform: string; summaryZh: string; sourceUrl: string }>;
  summaryMd: string;
}

export interface StoredVocReport {
  id: string;
  periodType: VocReportPeriod;
  periodKey: string;
  dateFrom: string;
  dateTo: string;
  sampleCount: number;
  lowSample: boolean;
  title: string;
  summaryMd: string;
  payload: VocReportPayload;
  feishuPushed: boolean;
  createdAt: string;
}

const PERIOD_LABELS: Record<VocReportPeriod, string> = {
  daily: "日报",
  weekly: "周报",
  monthly: "月报",
};

function formatDateUtc(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function windowForPeriod(periodType: VocReportPeriod, now: Date): { periodKey: string; dateFrom: string; dateTo: string } {
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const start = new Date(end);
  if (periodType === "daily") {
    start.setUTCDate(start.getUTCDate() - 1);
    return { periodKey: formatDateUtc(end), dateFrom: formatDateUtc(start), dateTo: formatDateUtc(end) };
  }
  if (periodType === "weekly") {
    start.setUTCDate(start.getUTCDate() - 7);
    return { periodKey: `W-${formatDateUtc(end)}`, dateFrom: formatDateUtc(start), dateTo: formatDateUtc(end) };
  }
  start.setUTCDate(start.getUTCDate() - 30);
  return { periodKey: formatDateUtc(end).slice(0, 7), dateFrom: formatDateUtc(start), dateTo: formatDateUtc(end) };
}

/**
 * 生成 VoC 日报 / 周报 / 月报，包含 6 问核心结论、异常差评预警、竞品动态与可点击原评链接；
 * 低样本周期（sampleCount < 10）自动克制措辞，严禁输出“暴涨/暴跌/明显恶化”等强结论。
 */
export async function generateVocReport(
  db: Db,
  periodType: VocReportPeriod,
  opts?: { now?: Date; dateFrom?: string; dateTo?: string; periodKey?: string },
): Promise<StoredVocReport> {
  const now = opts?.now ?? new Date();
  const win = windowForPeriod(periodType, now);
  const dateFrom = opts?.dateFrom ?? win.dateFrom;
  const dateTo = opts?.dateTo ?? win.dateTo;
  const periodKey = opts?.periodKey ?? win.periodKey;

  const [overview, questions, evidence] = await Promise.all([
    queryVocOverview(db, { from: dateFrom, to: dateTo, granularity: "day" }),
    queryVocQuestions(db, { from: dateFrom, to: dateTo, minRecurrenceSamples: 2 }),
    queryVocEvidence(db, { from: dateFrom, to: dateTo, limit: 8 }),
  ]);

  const sampleCount = overview.meta.totalMentions;
  const lowSample = sampleCount < 10;
  const label = PERIOD_LABELS[periodType];
  const title = `Ulefone 全球用户声音（VoC）${label} · ${periodKey}${overview.meta.hasDemoData ? " [含演示样本]" : ""}`;

  const executiveSummary: string[] = [];
  if (lowSample) {
    executiveSummary.push(
      `本周期（${dateFrom} 至 ${dateTo}）累计可核验已归属反馈仅 ${sampleCount} 条（n < 10，低样本），以下内容仅作原始记录摘录，不作趋势强结论。`,
    );
  } else {
    executiveSummary.push(
      `本周期（${dateFrom} 至 ${dateTo}）共收录五品牌可核验反馈 ${sampleCount} 条（独立声音 ${overview.meta.uniqueVoices} 个，待核拦截 ${overview.meta.pendingCount} 条）。`,
    );
  }

  const topPro = questions.q1ProsCons.pros[0];
  const topCon = questions.q1ProsCons.cons[0];
  if (topPro || topCon) {
    executiveSummary.push(
      `Q1 自有品牌口碑：高频正面「${topPro ? `${topPro.labelZh} (${topPro.count}/${topPro.denominator})` : "暂无"}」；高频负面「${topCon ? `${topCon.labelZh} (${topCon.count}/${topCon.denominator})` : "暂无"}」。`,
    );
  }

  const topReq = questions.q2NextGen.improve[0] ?? questions.q2NextGen.add[0];
  if (topReq) {
    executiveSummary.push(`Q2 下代诉求焦点：「${topReq.featureZh}」（${topReq.count}/${topReq.denominator}，覆盖 ${topReq.modelCount} 款机型）。`);
  }

  const topRec = questions.q4Recurrence.items[0];
  if (topRec) {
    executiveSummary.push(
      `Q4 跨国跨平台复发：「${topRec.labelZh}」在 ${topRec.countryCount} 国 × ${topRec.platformCount} 平台共出现 ${topRec.count} 次（复发指数 ${topRec.recurrenceIndex}）。`,
    );
  }

  // 异常差评预警：仅在品牌样本 >= 10 且负面占比 >= 40% 时给出强预警；低样本下克制提示
  const negativeAlerts: VocReportPayload["negativeAlerts"] = [];
  for (const sb of overview.sentimentBreakdown) {
    if (sb.negative <= 0 || sb.total <= 0) continue;
    const negPct = Number(((sb.negative / sb.total) * 100).toFixed(1));
    if (sb.total >= 10 && negPct >= 40) {
      negativeAlerts.push({
        brand: sb.label,
        negativeCount: sb.negative,
        totalCount: sb.total,
        negativePct: negPct,
        note: `${sb.label} 负面占比达 ${negPct}%（${sb.negative}/${sb.total}），建议核查对应原评。`,
      });
    } else if (sb.total < 10 && sb.negative >= 2) {
      negativeAlerts.push({
        brand: sb.label,
        negativeCount: sb.negative,
        totalCount: sb.total,
        negativePct: negPct,
        note: `${sb.label} 出现 ${sb.negative}/${sb.total} 条负面原评（低样本，仅供参考，持续观察）。`,
      });
    }
  }

  const competitorHighlights = questions.q5CompetitorGap.items.slice(0, 5).map((g) => ({
    topic: g.labelZh,
    priority: g.priority,
    competitorMentions: g.totalCompetitorMentions,
    sampleQuote: g.sampleQuote,
  }));

  const evidenceLinks = evidence.items.slice(0, 6).map((item) => ({
    brand: item.brandLabel,
    model: item.modelName ?? "品牌级",
    platform: `${item.platform} (${item.countryCode})`,
    summaryZh: item.summaryZh ?? item.bodyOriginal.slice(0, 90),
    sourceUrl: item.sourceUrl,
  }));

  const mdLines: string[] = [
    `# ${title}`,
    "",
    `- 统计窗口：${dateFrom} ~ ${dateTo} | 已确认样本：n = ${sampleCount}${lowSample ? "（低样本，克制解读）" : ""}`,
    "",
    "## 核心结论（6 问汇总）",
    ...executiveSummary.map((line) => `- ${line}`),
    "",
    "## 差评观察与预警",
    ...(negativeAlerts.length > 0 ? negativeAlerts.map((a) => `- ${a.note}`) : ["- 本周期未触发异常差评阈值。"]),
    "",
    "## 竞品动态与差距（Blackview / Oukitel / Doogee）",
    ...(competitorHighlights.length > 0
      ? competitorHighlights.map((c) => `- [${c.priority}] ${c.topic}（竞品提及 ${c.competitorMentions} 次，原声：“${c.sampleQuote}”）`)
      : ["- 本周期暂无显著竞品差距条目。"]),
    "",
    "## 典型原评证据链接",
    ...(evidenceLinks.length > 0
      ? evidenceLinks.map((e) => `- [${e.brand} ${e.model} · ${e.platform}](${e.sourceUrl})：${e.summaryZh}`)
      : ["- 本周期暂无原评链接。"]),
  ];

  const summaryMd = mdLines.join("\n");
  const payload: VocReportPayload = {
    periodType,
    periodKey,
    dateFrom,
    dateTo,
    sampleCount,
    lowSample,
    hasDemoData: overview.meta.hasDemoData,
    title,
    executiveSummary,
    negativeAlerts,
    competitorHighlights,
    evidenceLinks,
    summaryMd,
  };

  const id = `vocrpt_${periodType}_${periodKey.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const [saved] = await db<{
    id: string;
    period_type: VocReportPeriod;
    period_key: string;
    date_from: Date | string;
    date_to: Date | string;
    sample_count: number;
    low_sample: boolean;
    title: string;
    summary_md: string;
    payload_json: VocReportPayload | string;
    feishu_pushed: boolean;
    created_at: Date;
  }[]>`
    INSERT INTO voc_reports (
      id, period_type, period_key, date_from, date_to,
      sample_count, low_sample, title, summary_md, payload_json
    )
    VALUES (
      ${id},
      ${periodType},
      ${periodKey},
      ${dateFrom}::date,
      ${dateTo}::date,
      ${sampleCount},
      ${lowSample},
      ${title},
      ${summaryMd},
      ${JSON.stringify(payload)}::jsonb
    )
    ON CONFLICT (period_type, period_key) DO UPDATE SET
      date_from = EXCLUDED.date_from,
      date_to = EXCLUDED.date_to,
      sample_count = EXCLUDED.sample_count,
      low_sample = EXCLUDED.low_sample,
      title = EXCLUDED.title,
      summary_md = EXCLUDED.summary_md,
      payload_json = EXCLUDED.payload_json,
      created_at = now()
    RETURNING *
  `;

  return mapStoredReport(saved!);
}

function mapStoredReport(r: {
  id: string;
  period_type: VocReportPeriod;
  period_key: string;
  date_from: Date | string;
  date_to: Date | string;
  sample_count: number;
  low_sample: boolean;
  title: string;
  summary_md: string;
  payload_json: VocReportPayload | string;
  feishu_pushed: boolean;
  created_at: Date;
}): StoredVocReport {
  return {
    id: r.id,
    periodType: r.period_type,
    periodKey: r.period_key,
    dateFrom: typeof r.date_from === "string" ? r.date_from.slice(0, 10) : r.date_from.toISOString().slice(0, 10),
    dateTo: typeof r.date_to === "string" ? r.date_to.slice(0, 10) : r.date_to.toISOString().slice(0, 10),
    sampleCount: r.sample_count,
    lowSample: r.low_sample,
    title: r.title,
    summaryMd: r.summary_md,
    payload: typeof r.payload_json === "string" ? JSON.parse(r.payload_json) : r.payload_json,
    feishuPushed: r.feishu_pushed,
    createdAt: new Date(r.created_at).toISOString(),
  };
}

export async function listVocReports(db: Db, limit = 12): Promise<StoredVocReport[]> {
  const rows = await db<Parameters<typeof mapStoredReport>[0][]>`
    SELECT * FROM voc_reports
    ORDER BY created_at DESC, period_key DESC
    LIMIT ${Math.min(Math.max(limit, 1), 50)}
  `;
  return rows.map(mapStoredReport);
}
