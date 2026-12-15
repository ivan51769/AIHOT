import type { Db } from "@aihot/backend/db";
import type { StoredVocReport } from "./generator.ts";

export interface FeishuCardPayload {
  msg_type: "interactive";
  card: {
    header: {
      template: "orange" | "blue" | "turquoise";
      title: { tag: "plain_text"; content: string };
    };
    elements: Array<
      | { tag: "markdown"; content: string }
      | { tag: "action"; actions: Array<{ tag: "button"; text: { tag: "plain_text"; content: string }; type: "primary"; url: string }> }
    >;
  };
}

/** 构造飞书群交互卡片（严格附带样本量与原评溯源链接） */
export function buildVocFeishuCard(report: StoredVocReport, siteUrl: string): FeishuCardPayload {
  const base = siteUrl.replace(/\/+$/, "");
  const template = report.periodType === "daily" ? "turquoise" : report.periodType === "weekly" ? "blue" : "orange";
  const bodyLines = [
    `**周期**：${report.dateFrom} ~ ${report.dateTo} | **已确认样本**：n = ${report.sampleCount}${report.lowSample ? "（低样本，仅供参考）" : ""}`,
    "",
    ...report.payload.executiveSummary.map((line) => `- ${line}`),
    ...(report.payload.negativeAlerts.length > 0
      ? ["", "**差评观察**：", ...report.payload.negativeAlerts.slice(0, 3).map((a) => `- ${a.note}`)]
      : []),
    ...(report.payload.evidenceLinks.length > 0
      ? [
          "",
          "**典型原评链接**：",
          ...report.payload.evidenceLinks.slice(0, 3).map((e) => `- [${e.brand} ${e.model} · ${e.platform}](${e.sourceUrl})`),
        ]
      : []),
  ];

  return {
    msg_type: "interactive",
    card: {
      header: {
        template,
        title: { tag: "plain_text", content: report.title },
      },
      elements: [
        { tag: "markdown", content: bodyLines.join("\n") },
        {
          tag: "action",
          actions: [
            {
              tag: "button",
              text: { tag: "plain_text", content: "打开站内 VoC 看板" },
              type: "primary",
              url: `${base}/voc`,
            },
          ],
        },
      ],
    },
  };
}

/**
 * 飞书群卡片推送：严格受安全阀 VOC_FEISHU_PUSH_ENABLED 控制（默认关闭，仅设成 "true" 才外发）。
 */
export async function pushVocReportToFeishu(
  db: Db,
  report: StoredVocReport,
  opts?: { fetchImpl?: typeof fetch; siteUrl?: string },
): Promise<{ pushed: boolean; reason: "disabled" | "missing_webhook" | "sent" | "http_error"; status?: number }> {
  if (process.env.VOC_FEISHU_PUSH_ENABLED !== "true") {
    return { pushed: false, reason: "disabled" };
  }
  const webhook = (process.env.VOC_FEISHU_WEBHOOK_URL ?? "").trim();
  if (!webhook) {
    return { pushed: false, reason: "missing_webhook" };
  }
  const card = buildVocFeishuCard(report, opts?.siteUrl ?? process.env.SITE_URL ?? "http://localhost:3000");
  const fetchImpl = opts?.fetchImpl ?? fetch;
  const res = await fetchImpl(webhook, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(card),
  });
  if (!res.ok) {
    return { pushed: false, reason: "http_error", status: res.status };
  }
  await db`UPDATE voc_reports SET feishu_pushed = true WHERE id = ${report.id}`;
  return { pushed: true, reason: "sent", status: res.status };
}
