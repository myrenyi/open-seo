import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  History,
  Loader2,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  Trash2,
} from "lucide-react";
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

const SCHEDULE_LABEL: Record<IndexNowSiteRow["scheduleInterval"], string> = {
  manual: "仅手动",
  hourly: "每小时",
  daily: "每天",
  weekly: "每周",
};

export function IndexNowPage({ projectId }: { projectId: string }) {
  const queryClient = useQueryClient();
  const [modalSite, setModalSite] = useState<IndexNowSiteRow | null | undefined>(
    undefined,
  );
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
    void queryClient.invalidateQueries({ queryKey: ["indexNowSites", projectId] });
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
    onError: (error) =>
      toast.error(getStandardErrorMessage(error, "删除失败")),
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
    onError: (error) =>
      toast.error(getStandardErrorMessage(error, "校验失败")),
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
    onError: (error) =>
      toast.error(getStandardErrorMessage(error, "推送失败")),
  });

  const runAction = (
    siteId: string,
    action: () => void,
    pending: boolean,
  ) => {
    setBusySiteId(siteId);
    action();
    void pending;
  };

  const sites = sitesQuery.data ?? [];

  return (
    <div className="px-4 pt-4 pb-4 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h1 className="text-lg font-semibold">IndexNow 推送</h1>
          <p className="text-sm text-base-content/60">
            把 sitemap 里真正变更的 URL 推给 Bing、Yandex 等支持 IndexNow
            的搜索引擎。Google 不直接使用 IndexNow，仍以 Search Console 为准。
          </p>
        </div>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          onClick={() => setModalSite(null)}
        >
          <Plus className="size-4" />
          添加站点
        </button>
      </div>

      {projectDomain ? (
        <div className="alert">
          <span className="text-sm">
            当前项目域名是{" "}
            <span className="font-mono">{projectDomain}</span>，
            点「添加站点」可直接带出。
          </span>
        </div>
      ) : null}

      <div className="rounded-lg border border-base-300 p-3 text-sm space-y-1">
        <div className="font-medium">想让 Bing 收录，这两步都要做</div>
        <ol className="list-decimal list-inside text-base-content/60 space-y-0.5">
          <li>
            在{" "}
            <a
              href="https://www.bing.com/webmasters/about"
              target="_blank"
              rel="noreferrer"
              className="link link-hover"
            >
              Bing 站长工具
            </a>{" "}
            里验证站点，并把 sitemap 也提交一份（这是让 Bing 认识你网站的关键）。
          </li>
          <li>
            把密钥文件放到网站根目录，再用本页的「验 key」确认，
            之后「增量推送」就会在内容更新后立刻通知 Bing。
          </li>
        </ol>
        <p className="text-xs text-base-content/50">
          IndexNow 只是加速通知，Bing 不会因为收到推送就直接收录；
          真正决定收录的是站点内容质量和站长的审核。
        </p>
      </div>

      {sitesQuery.isLoading ? (
        <div className="flex items-center gap-2 text-sm text-base-content/60">
          <Loader2 className="size-4 animate-spin" />
          正在加载…
        </div>
      ) : sites.length === 0 ? (
        <div className="rounded-lg border border-dashed border-base-300 p-8 text-center text-sm text-base-content/60">
          还没有添加 IndexNow 站点。点右上角「添加站点」，填域名和 key 即可。
        </div>
      ) : (
        <div className="space-y-2">
          {sites.map((site) => (
            <div
              key={site.id}
              className="rounded-lg border border-base-300 p-3 flex flex-wrap items-center gap-3"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="font-medium truncate">{site.host}</span>
                  {site.lastPushSuccess === false ? (
                    <span className="badge badge-xs border-0 bg-error/15 text-error">
                      上次推送失败
                    </span>
                  ) : null}
                  {site.target === "bing" ? (
                    <span className="badge badge-xs border-0 bg-info/15 text-info">
                      仅 Bing
                    </span>
                  ) : null}
                  {site.scheduleInterval !== "manual" ? (
                    <span className="badge badge-xs border-0 bg-base-200 text-base-content/60">
                      {SCHEDULE_LABEL[site.scheduleInterval]}
                    </span>
                  ) : null}
                </div>
                <div className="text-xs text-base-content/50 mt-0.5">
                  {site.key ? (
                    <span className="font-mono">{site.key.slice(0, 8)}…</span>
                  ) : (
                    <span className="text-warning">未设置 key</span>
                  )}
                  {site.sitemapUrl ? (
                    <> · {site.sitemapUrl}</>
                  ) : null}
                  {site.lastPushedAt ? (
                    <>
                      {" · 上次推送 "}
                      {new Date(site.lastPushedAt).toLocaleString("zh-CN")}
                      {site.lastPushUrlCount
                        ? `（${site.lastPushUrlCount} 个 URL）`
                        : ""}
                    </>
                  ) : (
                    " · 从未推送"
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  className="btn btn-outline btn-xs"
                  onClick={() =>
                    runAction(
                      site.id,
                      () => verifyMutation.mutate(site.id),
                      verifyMutation.isPending,
                    )
                  }
                  disabled={!site.key || busySiteId === site.id}
                >
                  <ShieldCheck className="size-3.5" />
                  验 key
                </button>
                <button
                  type="button"
                  className="btn btn-outline btn-xs"
                  onClick={() =>
                    runAction(
                      site.id,
                      () =>
                        pushMutation.mutate({
                          siteId: site.id,
                          mode: "incremental",
                        }),
                      pushMutation.isPending,
                    )
                  }
                  disabled={!site.key || busySiteId === site.id}
                >
                  <RefreshCw className="size-3.5" />
                  增量推送
                </button>
                <button
                  type="button"
                  className="btn btn-outline btn-xs"
                  onClick={() =>
                    runAction(
                      site.id,
                      () =>
                        pushMutation.mutate({
                          siteId: site.id,
                          mode: "full",
                        }),
                      pushMutation.isPending,
                    )
                  }
                  disabled={!site.key || busySiteId === site.id}
                >
                  <Send className="size-3.5" />
                  全量推送
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-xs"
                  onClick={() => setHistorySiteId(site.id)}
                >
                  <History className="size-3.5" />
                  历史
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-xs"
                  onClick={() => setModalSite(site)}
                >
                  编辑
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-xs text-error"
                  onClick={() => deleteMutation.mutate(site.id)}
                  title="删除站点"
                >
                  <Trash2 className="size-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {modalSite !== undefined ? (
        <IndexNowSiteModal
          projectId={projectId}
          site={modalSite}
          defaultHost={projectDomain}
          onClose={() => setModalSite(undefined)}
          onSaved={invalidate}
        />
      ) : null}

      {historySiteId ? (
        <div className="rounded-lg border border-base-300 p-3">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium">推送历史</span>
            <button
              type="button"
              className="btn btn-ghost btn-xs"
              onClick={() => setHistorySiteId(null)}
            >
              收起
            </button>
          </div>
          {historyQuery.isLoading ? (
            <div className="mt-2 text-xs text-base-content/60">加载中…</div>
          ) : (historyQuery.data ?? []).length === 0 ? (
            <div className="mt-2 text-xs text-base-content/60">
              还没有推送记录。
            </div>
          ) : (
            <div className="mt-2 space-y-1">
              {(historyQuery.data ?? []).map((entry) => (
                <div
                  key={entry.id}
                  className="flex flex-wrap items-center gap-2 text-xs"
                >
                  <span
                    className={`badge badge-xs border-0 ${
                      entry.success
                        ? "bg-success/15 text-success"
                        : "bg-error/15 text-error"
                    }`}
                  >
                    {entry.success ? "成功" : "失败"}
                  </span>
                  <span className="text-base-content/60">
                    {new Date(entry.pushedAt).toLocaleString("zh-CN")}
                  </span>
                  <span>
                    {entry.mode === "full" ? "全量" : "增量"} ·{" "}
                    {entry.urlCount} 个 URL
                  </span>
                  {entry.httpCode ? (
                    <span className="font-mono text-base-content/50">
                      HTTP {entry.httpCode}
                    </span>
                  ) : null}
                  <span className="text-base-content/50 truncate">
                    {entry.message}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}
