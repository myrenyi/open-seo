import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2, ReceiptText, RefreshCw } from "lucide-react";
import { getRankCheckSpends } from "@/serverFunctions/rank-tracking";
import { Modal } from "@/client/components/Modal";
import {
  bucketSpendByTime,
  sumBuckets,
  type SpendBucketGranularity,
} from "@/shared/spend-buckets";
import { SpendTrendChart } from "./SpendTrendChart";

function formatTime(value: string | Date | null | undefined) {
  if (!value) return "-";
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

const GRANULARITIES: Array<{ value: SpendBucketGranularity; label: string }> = [
  { value: "day", label: "按日" },
  { value: "week", label: "按周" },
  { value: "month", label: "按月" },
];

export function RankCheckSpendsModal({
  projectId,
  onClose,
}: {
  projectId?: string;
  onClose: () => void;
}) {
  const spendQuery = useQuery({
    queryKey: ["rankCheckSpends", projectId ?? "all"],
    queryFn: () => getRankCheckSpends({ data: { projectId, limit: 100 } }),
    // The ledger grows with every check, so always re-read it on open rather
    // than showing the snapshot cached when the panel was last opened.
    refetchOnMount: "always",
    staleTime: 0,
  });

  const rows = spendQuery.data?.rows ?? [];
  const totals = spendQuery.data?.totals;

  const [granularity, setGranularity] = useState<SpendBucketGranularity>("day");
  const buckets = useMemo(
    () => bucketSpendByTime(rows, granularity),
    [rows, granularity],
  );
  const periodTotal = useMemo(() => sumBuckets(buckets), [buckets]);

  const byDomain = useMemo(() => {
    const map = new Map<
      string,
      { checks: number; usd: number; keywords: number }
    >();
    for (const row of rows) {
      const current = map.get(row.domain) ?? { checks: 0, usd: 0, keywords: 0 };
      current.checks += 1;
      current.usd += row.costUsd ?? 0;
      current.keywords += row.keywordCount;
      map.set(row.domain, current);
    }
    return [...map.entries()].sort((a, b) => b[1].usd - a[1].usd);
  }, [rows]);

  return (
    <Modal
      onClose={onClose}
      labelledBy="rank-spends-title"
      maxWidth="max-w-3xl"
    >
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3
              id="rank-spends-title"
              className="flex items-center gap-2 text-lg font-semibold"
            >
              <ReceiptText className="size-5 text-base-content/50" />
              排名查询消费记录
            </h3>
            <p className="text-sm text-base-content/70">
              每次排名检查的覆盖范围与预估花费。托管版通过 Autumn 计量积分，
              自建版以这张表为准。
            </p>
          </div>
          <button
            className="btn btn-ghost btn-xs gap-1"
            onClick={() => void spendQuery.refetch()}
            disabled={spendQuery.isFetching}
            title="重新读取消费记录"
          >
            {spendQuery.isFetching ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <RefreshCw className="size-3.5" />
            )}
            刷新
          </button>
        </div>

        {spendQuery.isPending ? (
          <div className="flex justify-center py-10">
            <span className="loading loading-spinner loading-md" />
          </div>
        ) : totals && totals.totalChecks === 0 && !spendQuery.isFetching ? (
          <div className="rounded-xl border border-dashed border-base-300 p-10 text-center text-sm text-base-content/55">
            还没有消费记录。完成一次排名检查后，这里会记录它的花费。
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <SummaryCard
                label="检查次数"
                value={String(totals?.totalChecks ?? 0)}
              />
              <SummaryCard
                label="总花费"
                value={`$${(totals?.totalCostUsd ?? 0).toFixed(2)}`}
                accent
              />
              <SummaryCard
                label="消耗积分"
                value={String(totals?.totalCostCredits ?? 0)}
              />
              <SummaryCard
                label="查询词次"
                value={String(totals?.totalKeywords ?? 0)}
              />
            </div>

            {buckets.length > 0 && <SpendTrendChart buckets={buckets} />}

            {buckets.length > 0 && (
              <div className="rounded-lg border border-base-300">
                <div className="flex items-center justify-between gap-2 border-b border-base-300 px-3 py-2">
                  <p className="text-xs font-medium text-base-content/60">
                    按时间统计
                  </p>
                  <div className="flex gap-1">
                    {GRANULARITIES.map((option) => (
                      <button
                        key={option.value}
                        type="button"
                        className={`btn btn-xs ${granularity === option.value ? "btn-primary" : "btn-ghost"}`}
                        onClick={() => setGranularity(option.value)}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="max-h-56 overflow-y-auto">
                  <table className="table table-zebra table-sm">
                    <thead>
                      <tr>
                        <th>期间</th>
                        <th className="text-right">检查次数</th>
                        <th className="text-right">查询词次</th>
                        <th className="text-right">花费</th>
                        <th className="text-right">积分</th>
                      </tr>
                    </thead>
                    <tbody>
                      {buckets.map((bucket) => (
                        <tr key={bucket.key}>
                          <td className="whitespace-nowrap text-sm">
                            {bucket.label}
                          </td>
                          <td className="text-right font-mono text-sm">
                            {bucket.checks}
                          </td>
                          <td className="text-right font-mono text-sm">
                            {bucket.keywords}
                          </td>
                          <td className="text-right font-mono text-sm">
                            ${bucket.costUsd.toFixed(2)}
                          </td>
                          <td className="text-right font-mono text-sm">
                            {bucket.costCredits}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="bg-base-200 font-medium">
                        <td>合计</td>
                        <td className="text-right font-mono text-sm">
                          {periodTotal.checks}
                        </td>
                        <td className="text-right font-mono text-sm">
                          {periodTotal.keywords}
                        </td>
                        <td className="text-right font-mono text-sm">
                          ${periodTotal.costUsd.toFixed(2)}
                        </td>
                        <td className="text-right font-mono text-sm">
                          {periodTotal.costCredits}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            )}
            {byDomain.length > 0 && (
              <div className="rounded-lg border border-base-300">
                <p className="border-b border-base-300 px-3 py-2 text-xs font-medium text-base-content/60">
                  按域名
                </p>
                <ul className="max-h-28 divide-y divide-base-300 overflow-y-auto">
                  {byDomain.map(([domain, stat]) => (
                    <li
                      key={domain}
                      className="flex items-center gap-3 px-3 py-1.5 text-sm"
                    >
                      <span className="min-w-0 flex-1 truncate">{domain}</span>
                      <span className="text-xs text-base-content/55">
                        {stat.checks} 次 · {stat.keywords} 词
                      </span>
                      <span className="font-mono text-sm">
                        ${stat.usd.toFixed(2)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="max-h-72 overflow-y-auto rounded-lg border border-base-300">
              <table className="table table-zebra table-sm">
                <thead>
                  <tr>
                    <th>时间</th>
                    <th>域名</th>
                    <th className="text-right">词数</th>
                    <th className="text-right">深度</th>
                    <th>方式</th>
                    <th className="text-right">花费</th>
                    <th className="text-right">积分</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.id}>
                      <td className="whitespace-nowrap text-xs">
                        {formatTime(row.createdAt)}
                      </td>
                      <td className="max-w-40 truncate text-sm">
                        {row.domain}
                      </td>
                      <td className="text-right font-mono text-sm">
                        {row.keywordCount}
                      </td>
                      <td className="text-right font-mono text-sm">
                        {row.serpDepth / 10} 页
                      </td>
                      <td className="text-xs text-base-content/60">
                        {row.method === "queued" ? "队列" : "实时"}
                      </td>
                      <td className="text-right font-mono text-sm">
                        ${(row.costUsd ?? 0).toFixed(4)}
                      </td>
                      <td className="text-right font-mono text-sm">
                        {row.costCredits}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}

function SummaryCard({
  label,
  value,
  accent,
}: {
  label: string;
  value: string;
  accent?: boolean;
}) {
  return (
    <div
      className={`rounded-lg border px-3 py-2 ${
        accent
          ? "border-primary/40 bg-primary/5"
          : "border-base-300 bg-base-100"
      }`}
    >
      <p className="text-xs text-base-content/60">{label}</p>
      <p
        className={`font-mono text-lg font-semibold ${
          accent ? "text-primary" : ""
        }`}
      >
        {value}
      </p>
    </div>
  );
}
