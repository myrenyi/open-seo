import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Globe, Loader2, Play, SlidersHorizontal } from "lucide-react";
import {
  bulkAdjustRankTracking,
  bulkSetupRankTracking,
  listBulkSetupCandidates,
} from "@/serverFunctions/rank-tracking";
import { Modal } from "@/client/components/Modal";
import { getStandardErrorMessage } from "@/client/lib/error-messages";
import { MAX_KEYWORDS_PER_CONFIG } from "@/shared/rank-tracking";

/** Markets a tracker can run in. The language code must be one the SERP API
 *  supports — an unknown code is a charged failure. */
const MARKETS = [
  { code: 2840, label: "美国 US", languageCode: "en" },
  { code: 2344, label: "中国香港 HK", languageCode: "zh-TW" },
  { code: 2826, label: "英国 UK", languageCode: "en" },
  { code: 2823, label: "加拿大 CA", languageCode: "en" },
  { code: 2077, label: "澳大利亚 AU", languageCode: "en" },
  { code: 2880, label: "新加坡 SG", languageCode: "en" },
  { code: 2392, label: "日本 JP", languageCode: "ja" },
  { code: 2751, label: "德国 DE", languageCode: "de" },
] as const;

const DEFAULT_MARKET = 2840;

/** Hong Kong sites get the HK market by default; everything else US. */
function guessMarket(site: string): number {
  return site.endsWith(".hk") ? 2344 : DEFAULT_MARKET;
}

export function RankTrackingBulkSetupModal({
  onClose,
  onDone,
}: {
  onClose: () => void;
  onDone: () => void;
}) {
  const queryClient = useQueryClient();
  const [limit, setLimit] = useState(200);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [markets, setMarkets] = useState<Record<string, number>>({});
  const [targets, setTargets] = useState<Record<string, number>>({});
  const [results, setResults] = useState<Array<{
    projectId: string;
    domain?: string;
    ok: boolean;
    added?: number;
    tracked?: number;
    error?: string;
  }> | null>(null);

  const candidatesQuery = useQuery({
    queryKey: ["bulkSetupCandidates"],
    queryFn: () => listBulkSetupCandidates({ data: {} }),
  });
  const candidates = useMemo(
    () => candidatesQuery.data?.candidates ?? [],
    [candidatesQuery.data],
  );

  const marketFor = (projectId: string, site: string) =>
    markets[projectId] ?? guessMarket(site);

  const targetFor = (projectId: string) => targets[projectId] ?? 50;

  /** Suggest a tracking size from the property's query volume: big sites track
   *  more, small ones less. Capped so a busy domain cannot blow the bill. */
  const suggestTarget = (gscQueryCount: number) =>
    Math.min(1000, Math.max(50, Math.round(gscQueryCount * 0.1)));

  const applySuggestions = () => {
    const next: Record<string, number> = {};
    for (const candidate of candidates) {
      next[candidate.projectId] = suggestTarget(candidate.gscQueryCount);
    }
    setTargets(next);
  };

  const toggle = (projectId: string) => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(projectId)) next.delete(projectId);
      else next.add(projectId);
      return next;
    });
  };

  const adjust = useMutation({
    mutationFn: async () => {
      const entries = candidates
        .filter((candidate) => selected.has(candidate.projectId))
        .map((candidate) => {
          const market =
            MARKETS.find(
              (m) => m.code === marketFor(candidate.projectId, candidate.site),
            ) ?? MARKETS[0];
          return {
            projectId: candidate.projectId,
            domain: candidate.site,
            locationCode: market.code,
            languageCode: market.languageCode,
            targetCount: targetFor(candidate.projectId),
          };
        });

      const response = await bulkAdjustRankTracking({ data: { entries } });
      return response.results;
    },
    onSuccess: (rows) => {
      const okCount = rows.filter((row) => row.ok).length;
      const added = rows.reduce((sum, row) => sum + (row.added ?? 0), 0);
      const removed = rows.reduce((sum, row) => sum + (row.removed ?? 0), 0);
      toast.success(
        `已调整 ${okCount} 个站点：新增 ${added} 个、移除 ${removed} 个关键词`,
      );
      void queryClient.invalidateQueries({
        queryKey: ["rankTrackingConfigSummaries"],
      });
      void queryClient.invalidateQueries({ queryKey: ["rankTrackingConfigs"] });
      onDone();
    },
    onError: (error) => {
      toast.error(getStandardErrorMessage(error, "调整追踪词数失败"));
    },
  });

  const run = useMutation({
    mutationFn: async () => {
      const entries = candidates
        .filter((candidate) => selected.has(candidate.projectId))
        .map((candidate) => {
          const market =
            MARKETS.find(
              (m) => m.code === marketFor(candidate.projectId, candidate.site),
            ) ?? MARKETS[0];
          return {
            projectId: candidate.projectId,
            domain: candidate.site,
            locationCode: market.code,
            languageCode: market.languageCode,
            limit,
          };
        });

      const response = await bulkSetupRankTracking({ data: { entries } });
      return response.results;
    },
    onSuccess: (rows) => {
      setResults(rows);
      const okCount = rows.filter((row) => row.ok).length;
      const added = rows.reduce((sum, row) => sum + (row.added ?? 0), 0);
      toast.success(
        `已为 ${okCount} 个站点建立排名追踪，共加入 ${added} 个关键词`,
      );
      void queryClient.invalidateQueries({ queryKey: ["rankTrackingConfigs"] });
      void queryClient.invalidateQueries({
        queryKey: ["rankTrackingConfigSummaries"],
      });
      onDone();
    },
    onError: (error) => {
      toast.error(getStandardErrorMessage(error, "批量初始化失败"));
    },
  });

  return (
    <Modal onClose={onClose} labelledBy="bulk-setup-title" maxWidth="max-w-3xl">
      <div className="space-y-3">
        <div>
          <h3 id="bulk-setup-title" className="text-lg font-semibold">
            批量初始化排名追踪
          </h3>
          <p className="text-sm text-base-content/70">
            为每个站点创建排名追踪域名，并导入该站点在 Search Console
            中展示量最高的查询词。追踪频率设为「手动」，不会自动发起排名检查，
            也就不会产生自动检查费用。
          </p>
        </div>

        {candidatesQuery.isPending ? (
          <div className="flex justify-center py-8">
            <span className="loading loading-spinner loading-md" />
          </div>
        ) : candidates.length === 0 ? (
          <p className="py-6 text-center text-sm text-base-content/60">
            没有已连接 Search Console 的项目。
          </p>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="flex items-center gap-2 text-sm">
                <span className="text-base-content/70">每个站点追踪</span>
                <input
                  type="number"
                  className="input input-bordered input-sm w-20"
                  value={limit}
                  min={1}
                  max={1000}
                  onChange={(event) =>
                    setLimit(
                      Math.min(
                        1000,
                        Math.max(1, Number(event.target.value) || 1),
                      ),
                    )
                  }
                />
                <span className="text-base-content/70">个关键词</span>
              </label>
              <div className="flex gap-2">
                <button
                  className="btn btn-ghost btn-xs"
                  onClick={applySuggestions}
                  title="按各站 GSC 词数的 10% 预填目标词数（50–1000）"
                >
                  自动建议
                </button>
                <button
                  className="btn btn-ghost btn-xs"
                  onClick={() =>
                    setSelected(new Set(candidates.map((c) => c.projectId)))
                  }
                >
                  全选
                </button>
                <button
                  className="btn btn-ghost btn-xs"
                  onClick={() => setSelected(new Set())}
                  disabled={selected.size === 0}
                >
                  清空
                </button>
              </div>
            </div>

            <div className="max-h-80 overflow-y-auto rounded-lg border border-base-300">
              <table className="table table-zebra table-sm">
                <thead>
                  <tr>
                    <th className="w-8"></th>
                    <th>项目</th>
                    <th>Search Console 站点</th>
                    <th className="w-40">市场</th>
                    <th className="w-32">目标词数</th>
                  </tr>
                </thead>
                <tbody>
                  {candidates.map((candidate) => (
                    <tr key={candidate.projectId}>
                      <td>
                        <input
                          type="checkbox"
                          className="checkbox checkbox-xs"
                          checked={selected.has(candidate.projectId)}
                          onChange={() => toggle(candidate.projectId)}
                        />
                      </td>
                      <td className="text-sm">{candidate.projectName}</td>
                      <td className="text-sm text-base-content/70">
                        <span className="inline-flex items-center gap-1">
                          <Globe className="size-3.5 text-base-content/40" />
                          {candidate.site}
                        </span>
                      </td>
                      <td>
                        <select
                          className="select select-bordered select-xs w-full"
                          value={marketFor(candidate.projectId, candidate.site)}
                          onChange={(event) =>
                            setMarkets((current) => ({
                              ...current,
                              [candidate.projectId]: Number(event.target.value),
                            }))
                          }
                        >
                          {MARKETS.map((market) => (
                            <option key={market.code} value={market.code}>
                              {market.label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td>
                        <input
                          type="number"
                          min={1}
                          max={MAX_KEYWORDS_PER_CONFIG}
                          className="input input-bordered input-xs w-full"
                          value={targetFor(candidate.projectId)}
                          onChange={(event) =>
                            setTargets((current) => ({
                              ...current,
                              [candidate.projectId]: Math.max(
                                1,
                                Number(event.target.value) || 1,
                              ),
                            }))
                          }
                        />
                        <p className="mt-0.5 text-[10px] text-base-content/45">
                          GSC 共 {candidate.gscQueryCount} 词
                        </p>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {results && (
              <div className="max-h-40 overflow-y-auto rounded-lg border border-base-300 bg-base-200/40 p-2 text-xs">
                {results.map((row) => (
                  <p
                    key={row.projectId}
                    className={row.ok ? "text-base-content/80" : "text-error"}
                  >
                    {row.ok
                      ? `✓ ${row.domain}：新增 ${row.added} 个关键词（共 ${row.tracked} 个）`
                      : `✗ ${row.domain ?? row.projectId}：${row.error}`}
                  </p>
                ))}
              </div>
            )}

            <div className="flex justify-end gap-2">
              <button className="btn btn-ghost btn-sm" onClick={onClose}>
                关闭
              </button>
              <button
                className="btn btn-outline btn-sm gap-1"
                onClick={() => adjust.mutate()}
                disabled={selected.size === 0 || adjust.isPending}
                title="按目标词数保留 GSC 展示量最高的词，移除其余"
              >
                {adjust.isPending ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <SlidersHorizontal className="size-3.5" />
                )}
                按目标词数调整
              </button>
              <button
                className="btn btn-primary btn-sm gap-1"
                onClick={() => run.mutate()}
                disabled={selected.size === 0 || run.isPending}
              >
                {run.isPending ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <Play className="size-3.5" />
                )}
                开始批量初始化（{selected.size} 个站点）
              </button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
