import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, Globe, Loader2 } from "lucide-react";
import { getRankTrackingConfigSummaries } from "@/serverFunctions/rank-tracking";
import { Modal } from "@/client/components/Modal";
import { AddKeywordsPanel } from "./AddKeywordsPanel";

/** Adds keywords to a tracked domain straight from the domain list, so the
 *  import options are one click away instead of buried in a domain detail. */
export function RankTrackingAddKeywordsModal({
  projectId,
  onClose,
  onAdded,
  onAddDomain,
}: {
  projectId: string;
  onClose: () => void;
  onAdded: (result: { added: number; checkTriggered: boolean }) => void;
  /** Opens the "add domain" dialog — the only way out of the empty state. */
  onAddDomain?: () => void;
}) {
  const [configId, setConfigId] = useState<string | null>(null);
  const summariesQuery = useQuery({
    queryKey: ["rankTrackingConfigSummaries", projectId],
    queryFn: () => getRankTrackingConfigSummaries({ data: { projectId } }),
  });
  const summaries = useMemo(
    () => summariesQuery.data ?? [],
    [summariesQuery.data],
  );
  const active = useMemo(
    () => summaries.filter((summary) => summary.isActive !== false),
    [summaries],
  );
  const selectedConfig = useMemo(
    () => active.find((summary) => summary.id === configId) ?? null,
    [active, configId],
  );

  return (
    <Modal
      onClose={onClose}
      labelledBy="rank-add-keywords-title"
      maxWidth="max-w-2xl"
    >
      <h3 id="rank-add-keywords-title" className="text-lg font-semibold">
        添加关键词
      </h3>

      {configId ? (
        <AddKeywordsPanel
          configId={configId}
          projectId={projectId}
          keywordLanguages={selectedConfig?.keywordLanguages ?? "en"}
          onSuccess={onAdded}
          onCancel={() => setConfigId(null)}
        />
      ) : summariesQuery.isPending ? (
        <div className="flex justify-center py-8">
          <span className="loading loading-spinner loading-md" />
        </div>
      ) : active.length === 0 ? (
        <div className="py-6 text-center space-y-3">
          <p className="text-sm text-base-content/60">
            还没有追踪的域名，请先添加域名。
          </p>
          {onAddDomain ? (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={onAddDomain}
            >
              去添加域名
            </button>
          ) : null}
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-sm text-base-content/70">
            选择要添加关键词的目标域名：
          </p>
          <ul className="max-h-72 divide-y divide-base-300 overflow-y-auto rounded-lg border border-base-300">
            {active.map((summary) => (
              <li key={summary.id}>
                <button
                  type="button"
                  className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-base-200/60"
                  onClick={() => setConfigId(summary.id)}
                >
                  <Globe className="size-4 shrink-0 text-base-content/40" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">
                      {summary.domain}
                    </span>
                    <span className="block text-xs text-base-content/55">
                      已有 {summary.keywordCount} 个关键词
                    </span>
                  </span>
                  <Check className="size-4 shrink-0 text-base-content/25" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Modal>
  );
}
