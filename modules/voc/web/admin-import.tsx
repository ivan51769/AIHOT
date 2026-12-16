import { useState } from "react";
import { useLoaderData } from "react-router";
import { adminPageGet, GRAY_HEADERS } from "../../../apps/web/app/lib/admin.server";
import { withBasePath } from "../../../apps/web/app/lib/base-path";
import { sourceUrl } from "../analysis";
import { channelDisplayLabel, ingestModeLabel, pendingReasonLabel } from "./types";

interface ImportOverview {
  csrf: string;
  operator: string;
  batches: Array<{
    id: string;
    ingestMode: string;
    sourceId: string | null;
    operator: string | null;
    fileName: string | null;
    totalRows: number;
    insertedRows: number;
    dedupedRows: number;
    pendingRows: number;
    createdAt: string;
  }>;
  pending: Array<{
    id: string;
    platform: string;
    countryCode: string;
    reason: string;
    bodyOriginal: string;
    sourceUrl: string;
    publishedAt: string;
  }>;
}

interface ImportReceipt {
  batchId: string;
  parsedRows: number;
  validRows: number;
  insertedRows: number;
  dedupedRows: number;
  pendingRows: number;
  invalidRows: number;
  elapsedMs: number;
  errors: Array<{ row: number; reason: string }>;
}

export const headers = () => GRAY_HEADERS;
export const meta = () => [{ title: "VoC 补录与待核 · 后台" }, { name: "robots", content: "noindex" }];

export async function loader({ request }: { request: Request }) {
  return adminPageGet<ImportOverview>(request, "/api/admin/voc/import-overview");
}

const SAMPLE_HISTORICAL_CSV = [
  "平台,原帖链接,发布日期,品牌,国家/语种,原始评论,型号,作者,浏览量,点赞,评论数",
  'Facebook,https://www.facebook.com/groups/rugged/posts/hist_01,2026-11-20,Ulefone,DE,"Der Akku vom Armor 28 Ultra ist sehr stark, aber das Gewicht ist hoch.",Armor 28 Ultra,hist_user_1,900,24,5',
  'Instagram,https://www.instagram.com/p/hist_02/,2026-11-25,RugOne,US,"RugOne Xever 7 survived a 2m drop on gravel without a scratch!",Xever 7,hist_user_2,1500,68,9',
  'TikTok,https://www.tiktok.com/@demo/video/hist_03,2026-12-01,Doogee,ES,"Doogee V40 Pro tiene gran batería pero el software tarda en actualizar.",V40 Pro,hist_user_3,4200,140,14',
].join("\n");

export default function VocAdminImportPage() {
  const initial = useLoaderData<typeof loader>();
  const [csvText, setCsvText] = useState("");
  const [fileName, setFileName] = useState("social-upload.csv");
  const [isHistorical, setIsHistorical] = useState(false);
  const [isSample, setIsSample] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [receipt, setReceipt] = useState<ImportReceipt | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function submitImport() {
    if (!csvText.trim()) {
      setErrorMsg("请先选择 CSV/TSV 文件或粘贴表格内容。");
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    setReceipt(null);
    try {
      const res = await fetch(withBasePath("/api/admin/voc/import-csv"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-csrf-token": initial.csrf,
        },
        body: JSON.stringify({ csvText, fileName, isHistorical, isSample }),
      });
      const json = (await res.json()) as ImportReceipt & { error?: string };
      if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
      setReceipt(json);
    } catch (err) {
      setErrorMsg(`导入失败：${(err as Error).message}`);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-5 p-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-ui-heading-plus font-semibold text-ink">
            用户声音受限社媒补录与待核队列 <span className="font-normal text-ink-3">(VoC)</span>
          </h1>
          <p className="mt-1 text-ui-caption text-ink-3">
            支持 Facebook / Instagram / TikTok 标准 CSV 或从 Excel 复制的制表符表格（含历史手工表冷启动），上传后自动去重、归属并归入社交媒体 (Social)。
          </p>
        </div>
        <a
          href={withBasePath("/api/voc/import/template")}
          className="inline-flex min-h-9 items-center rounded-control bg-accent px-3 text-ui-label font-medium text-[var(--accent-contrast)] hover:opacity-90"
        >
          下载标准 CSV 模板
        </a>
      </header>

      <section className="card space-y-3 p-4">
        <div className="flex flex-wrap items-center gap-3 text-ui-caption">
          <input
            type="file"
            accept=".csv,.tsv,.txt"
            aria-label="选择 CSV 或 TSV 文件"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              setFileName(f.name);
              setCsvText(await f.text());
            }}
            className="text-ui-caption text-ink"
          />
          <label className="inline-flex items-center gap-1.5 text-ink">
            <input type="checkbox" checked={isHistorical} onChange={(e) => setIsHistorical(e.target.checked)} />
            标记为历史手工表冷启动
          </label>
          <button
            type="button"
            onClick={() => {
              setCsvText(SAMPLE_HISTORICAL_CSV);
              setFileName("sample-historical-marketing.csv");
              setIsHistorical(true);
              setIsSample(true);
            }}
            className="rounded-control border border-line bg-surface-2 px-2.5 py-1 text-ui-caption text-ink-2 hover:text-ink"
          >
            填入历史手工表样例（仅测试用，自动标注样例）
          </button>
        </div>

        <textarea
          rows={8}
          value={csvText}
          onChange={(e) => setCsvText(e.target.value)}
          placeholder="在此粘贴标准 CSV 或直接从 Excel 复制粘贴（支持英文标准表头与中文历史表头）..."
          className="w-full rounded-control border border-line bg-surface-2 p-2.5 font-mono text-ui-caption text-ink outline-none focus:border-accent"
        />

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={submitting}
            onClick={() => void submitImport()}
            className="inline-flex min-h-9 items-center rounded-control bg-accent px-4 text-ui-label font-medium text-[var(--accent-contrast)] disabled:opacity-50"
          >
            {submitting ? "正在校验与入库..." : "提交校验并入库"}
          </button>
          {isSample && (
            <span className="rounded-mark bg-accent-softer px-2 py-0.5 text-ui-caption font-medium text-accent-ink">
              当前为样例数据：入库后看板顶部将自动显示「演示数据」标记
            </span>
          )}
        </div>

        {errorMsg && <p className="text-ui-body-sm text-[var(--voc-neg)]">{errorMsg}</p>}

        {receipt && (
          <div className="rounded-card border border-line bg-surface-2 p-3 text-ui-caption text-ink">
            <p className="font-semibold">
              导入完成（批次 {receipt.batchId} · 耗时 {receipt.elapsedMs}ms）
            </p>
            <p className="mt-1 text-ink-2">
              总行数 {receipt.parsedRows} · 新增 {receipt.insertedRows} 条 · 链接/内容去重 {receipt.dedupedRows} 条 · 型号待核 {receipt.pendingRows} 条 · 校验未通过 {receipt.invalidRows} 条
            </p>
            {receipt.errors.length > 0 && (
              <ul className="mt-2 list-disc space-y-0.5 pl-5 text-[var(--voc-neg)]">
                {receipt.errors.map((err, i) => (
                  <li key={i}>第 {err.row} 行：{err.reason}</li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>

      <section className="card p-4">
        <h2 className="mb-2 text-ui-body font-semibold text-ink">最近导入批次（{initial.batches.length}）</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-ui-caption">
            <thead>
              <tr className="border-b border-line text-ink-3">
                <th className="py-1.5 pr-3">批次</th>
                <th className="py-1.5 pr-3">模式</th>
                <th className="py-1.5 pr-3">文件 / 来源</th>
                <th className="py-1.5 pr-3">新增 / 去重 / 待核</th>
                <th className="py-1.5">时间</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line-soft">
              {initial.batches.map((b) => (
                <tr key={b.id}>
                  <td className="py-1.5 pr-3 font-mono text-ink-2">{b.id}</td>
                  <td className="py-1.5 pr-3">{ingestModeLabel(b.ingestMode)}</td>
                  <td className="py-1.5 pr-3">{b.fileName ?? b.sourceId ?? "—"}</td>
                  <td className="py-1.5 pr-3 tabular-nums">{b.insertedRows} / {b.dedupedRows} / {b.pendingRows}</td>
                  <td className="py-1.5 text-ink-3">{b.createdAt.slice(0, 19).replace("T", " ")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card p-4">
        <h2 className="mb-2 text-ui-body font-semibold text-ink">待核拦截队列（{initial.pending.length}）</h2>
        {initial.pending.length === 0 ? (
          <p className="text-ui-caption text-ink-3">暂无待核样本。</p>
        ) : (
          <ul className="divide-y divide-line-soft text-ui-caption">
            {initial.pending.map((p) => {
              const safe = sourceUrl(p.sourceUrl);
              return (
                <li key={p.id} className="py-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-mark bg-accent-soft px-1.5 py-0.5 font-semibold text-accent-ink">{pendingReasonLabel(p.reason)}</span>
                    <span className="text-ink-3">{channelDisplayLabel(p.platform)} · {p.countryCode} · {p.publishedAt.slice(0, 10)}</span>
                    {safe && <a href={safe} target="_blank" rel="noreferrer" className="ml-auto text-accent underline">原链</a>}
                  </div>
                  <p className="mt-1 text-ink-2">{p.bodyOriginal}</p>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
