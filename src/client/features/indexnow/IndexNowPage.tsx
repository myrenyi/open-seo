import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Loader2, Plus } from "lucide-react";
import {
  deleteIndexNowSite,
  getIndexNowHistory,
  getIndexNowSites,
  runIndexNowPush,
  verifyIndexNowKey,
} from "@/serverFunctions/indexnow";
import { getProjects } from "@/serverFunctions/projects";
import { getStandardErrorMessage } from "@/client/lib/error-messages";
import { IndexNowSiteModal, type IndexNowSiteRow } from "./IndexNowSiteModal";
import {
  IndexNowDomainHint,
  IndexNowHistoryPanel,
  IndexNowSiteCard,
  IndexNowStepsCard,
} from "./IndexNowPageParts";

export function IndexNowPage({ projectId }: { projectId: string }) {
  const queryClient = useQueryClient();
  const [modalSite, setModalSite] = useState<
    IndexNowSiteRow | null | undefined
  >(undefined);
  const [busySiteId, setBusySiteId] = useState<string | null>(null);
  const [historySiteId, setHistorySiteId] = useState<string | null>(null);

  const sitesQuery = useQuery({
    queryKey: ["indexNowSites", projectId],
    queryFn: () => getIndexNowSites({ data: { projectId } }),
  });
  const projectsQuery = useQuery({
    queryKey: ["projects"],
    queryFn: () => getProjects(),
  });
  const projectDomain =
    projectsQuery.data?.find((p) => p.id === projectId)?.domain ?? null;

  const historyQuery = useQuery({
    queryKey: ["indexNowHistory", projectId, historySiteId],
    queryFn: () =>
      getIndexNowHistory({ data: { projectId, siteId: historySiteId! } }),
    enabled: !!historySiteId,
  });

  const invalidate = () => {
    void queryClient.invalidateQueries({
      queryKey: ["indexNowSites", projectId],
    });
    void queryClient.invalidateQueries({
      queryKey: ["indexNowHistory", projectId, historySiteId],
    });
  };

  const deleteMutation = useMutation({
    mutationFn: (siteId: string) =>
      deleteIndexNowSite({ data: { projectId, siteId } }),
    onSuccess: () => {
      toast.success("已删除站点");
      invalidate();
    },
    onError: (error) => toast.error(getStandardErrorMessage(error, "删除失败")),
  });

  const verifyMutation = useMutation({
    mutationFn: (siteId: string) =>
      verifyIndexNowKey({ data: { projectId, siteId } }),
    onSuccess: (result) => {
      if (result.valid) {
        toast.success("密钥文件校验通过");
      } else {
        toast.error(result.message);
      }
    },
    onError: (error) => toast.error(getStandardErrorMessage(error, "校验失败")),
    onSettled: () => setBusySiteId(null),
  });

  const pushMutation = useMutation({
    mutationFn: (input: { siteId: string; mode: "incremental" | "full" }) =>
      runIndexNowPush({ data: { projectId, ...input } }),
    onSuccess: (result) => {
      if (result.success) {
        toast.success(
          result.changed === 0
            ? "无变更，跳过推送"
            : `已推送 ${result.pushed} 个 URL`,
        );
      } else {
        toast.error(result.message);
      }
      invalidate();
    },
    onError: (error) => toast.error(getStandardErrorMessage(error, "推送失败")),
    onSettled: () => setBusySiteId(null),
  });

  /** Marks the site as busy while one of its actions is in flight. */
  const runAction = (siteId: string, action: () => void) => {
    setBusySiteId(siteId);
    action();
  };

  const sites = sitesQuery.data ?? [];
  const historyHost =
    sites.find((site) => site.id === historySiteId)?.host ?? null;

  return (
    <div className="overflow-auto">
      <div className="mx-auto max-w-5xl space-y-4 px-4 py-4 pb-28 md:px-6 md:py-6 md:pb-24">
        <header className="space-y-1.5">
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold">推送</h1>
            <span className="badge badge-sm badge-outline">IndexNow</span>
          </div>
          <p className="max-w-3xl text-sm text-base-content/60">
            把 sitemap 里真正变更的 URL 推给 Bing、Yandex 等支持 IndexNow
            的搜索引擎。Google 不直接使用 IndexNow，仍以 Search Console 为准。
          </p>
        </header>

        <IndexNowStepsCard />

        {projectDomain ? <IndexNowDomainHint domain={projectDomain} /> : null}

        <section className="space-y-2">
          <div className="flex items-center justify-between px-0.5">
            <h2 className="text-sm font-semibold text-base-content/70">
              已添加站点
            </h2>
            {sites.length > 0 ? (
              <span className="text-xs text-base-content/45">
                {sites.length} 个
              </span>
            ) : null}
          </div>

          {sitesQuery.isLoading ? (
            <div className="flex items-center gap-2 rounded-xl border border-base-300 p-4 text-sm text-base-content/60">
              <Loader2 className="size-4 animate-spin" /> 正在加载…
            </div>
          ) : sites.length === 0 ? (
            <div className="rounded-xl border border-dashed border-base-300 p-8 text-center text-sm text-base-content/60">
              还没有添加站点。点右下角「添加站点」，填域名和 key 即可。
            </div>
          ) : (
            <div className="space-y-3">
              {sites.map((site) => (
                <IndexNowSiteCard
                  key={site.id}
                  site={site}
                  busy={busySiteId === site.id}
                  historyActive={historySiteId === site.id}
                  onVerify={() =>
                    runAction(site.id, () => verifyMutation.mutate(site.id))
                  }
                  onPush={(mode) =>
                    runAction(site.id, () =>
                      pushMutation.mutate({ siteId: site.id, mode }),
                    )
                  }
                  onToggleHistory={() =>
                    setHistorySiteId(historySiteId === site.id ? null : site.id)
                  }
                  onEdit={() => setModalSite(site)}
                  onDelete={() => deleteMutation.mutate(site.id)}
                />
              ))}
            </div>
          )}
        </section>

        {historySiteId ? (
          <IndexNowHistoryPanel
            host={historyHost}
            loading={historyQuery.isLoading}
            entries={historyQuery.data ?? []}
            onClose={() => setHistorySiteId(null)}
          />
        ) : null}
      </div>

      <button
        type="button"
        className="btn btn-primary fixed bottom-20 right-5 z-30 gap-2 rounded-full px-5 shadow-xl md:right-6"
        onClick={() => setModalSite(null)}
        title="添加站点"
        aria-label="添加站点"
      >
        <Plus className="size-4" />
        添加站点
      </button>

      {modalSite !== undefined ? (
        <IndexNowSiteModal
          projectId={projectId}
          site={modalSite}
          defaultHost={projectDomain}
          onClose={() => setModalSite(undefined)}
          onSaved={invalidate}
        />
      ) : null}
    </div>
  );
}
