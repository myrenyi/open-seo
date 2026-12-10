import * as React from "react";
import { useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Search } from "lucide-react";
import { Modal } from "@/client/components/Modal";
import { getStandardErrorMessage } from "@/client/lib/error-messages";
import { setLastProjectId } from "@/client/lib/active-project";
import {
  DEFAULT_LOCATION_CODE,
  getLanguageCode,
} from "@/client/features/keywords/locations";
import { ProjectMarketFields } from "@/client/features/projects/ProjectMarketFields";
import { startGoogleLink } from "@/client/features/integrations/startGoogleLink";
import {
  createProjectWithGscSite,
  listMyGscSites,
} from "@/serverFunctions/gsc";

type SiteSelection = { accountId: string; siteUrl: string };

/** Strips the GSC prefixes so "sc-domain:acme.com" reads as "acme.com". */
function displayDomain(siteUrl: string): string {
  return siteUrl
    .replace(/^sc-domain:/, "")
    .replace(/^https?:\/\//, "")
    .replace(/\/$/, "");
}

export function AddSiteModal({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [filter, setFilter] = React.useState("");
  const [selection, setSelection] = React.useState<SiteSelection | null>(null);
  const [name, setName] = React.useState("");
  const [market, setMarket] = React.useState({
    locationCode: DEFAULT_LOCATION_CODE,
    languageCode: getLanguageCode(DEFAULT_LOCATION_CODE),
  });

  const sitesQuery = useQuery({
    queryKey: ["myGscSites"],
    queryFn: () => listMyGscSites(),
  });
  const accounts = React.useMemo(
    () => sitesQuery.data?.accounts ?? [],
    [sitesQuery.data?.accounts],
  );

  const visibleAccounts = React.useMemo(() => {
    const needle = filter.trim().toLowerCase();
    if (!needle) return accounts;
    return accounts
      .map((account) => ({
        ...account,
        sites: account.sites.filter(
          (site) =>
            site.siteUrl.toLowerCase().includes(needle) ||
            (account.email ?? "").toLowerCase().includes(needle),
        ),
      }))
      .filter((account) => account.sites.length > 0);
  }, [accounts, filter]);

  const totalSites = accounts.reduce(
    (sum, account) => sum + account.sites.length,
    0,
  );

  const createMutation = useMutation({
    mutationFn: () =>
      createProjectWithGscSite({
        data: {
          name: name.trim(),
          domain: displayDomain(selection!.siteUrl),
          locationCode: market.locationCode,
          languageCode: market.languageCode,
          accountId: selection!.accountId,
          siteUrl: selection!.siteUrl,
        },
      }),
    onSuccess: async (result) => {
      setLastProjectId(result.project.id);
      await queryClient.invalidateQueries({ queryKey: ["projects"] });
      onClose();
      toast.success(`已添加站点 ${displayDomain(result.siteUrl)}`);
      void navigate({
        to: "/p/$projectId",
        params: { projectId: result.project.id },
      });
    },
    onError: (error) =>
      toast.error(getStandardErrorMessage(error, "添加站点失败")),
  });

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (createMutation.isPending) return;
    if (!selection) {
      toast.error("请选择一个 Search Console 站点");
      return;
    }
    if (!name.trim()) {
      toast.error("请填写项目名称");
      return;
    }
    createMutation.mutate();
  };

  const handlePick = (site: {
    siteUrl: string;
    accountId: string;
  }) => {
    setSelection(site);
    if (!name.trim()) setName(displayDomain(site.siteUrl));
  };

  const hasGrant = accounts.length > 0;
  const allNeedReconnect =
    hasGrant && accounts.every((account) => account.requiresReconnect);

  return (
    <Modal
      maxWidth="max-w-2xl"
      onClose={createMutation.isPending ? undefined : onClose}
      labelledBy="add-site-title"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <h2 id="add-site-title" className="text-lg font-semibold">
            添加站点
          </h2>
          <p className="mt-1 text-sm text-base-content/60">
            从你已连接的 Google 账号里选一个 Search Console 站点，
            会自动创建对应的项目并绑定。
          </p>
        </div>

        {sitesQuery.isLoading ? (
          <div className="flex justify-center py-8">
            <span className="loading loading-spinner loading-md" />
          </div>
        ) : !hasGrant ? (
          <div className="space-y-3 rounded-lg border border-base-300 bg-base-200 p-4">
            <p className="text-sm text-base-content/70">
              还没有连接 Google 账号。先授权一次，之后添加站点就不需要再授权了。
            </p>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => {
                void startGoogleLink(
                  "gsc",
                  window.location.href,
                );
              }}
            >
              使用 Google 账号连接
            </button>
          </div>
        ) : allNeedReconnect ? (
          <div className="space-y-3 rounded-lg border border-error/30 bg-error/10 p-4">
            <p className="text-sm text-error">连接已过期，请重新连接后继续。</p>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                void startGoogleLink(
                  "gsc",
                  window.location.href,
                );
              }}
            >
              使用 Google 账号重新连接
            </button>
          </div>
        ) : (
          <>
            <div className="space-y-2">
              <label className="flex items-center gap-2 rounded-lg border border-base-300 bg-base-100 px-3">
                <Search className="size-4 shrink-0 text-base-content/40" />
                <input
                  type="text"
                  value={filter}
                  onChange={(event) => setFilter(event.target.value)}
                  placeholder="搜索站点…"
                  className="input input-ghost h-10 w-full px-0 focus:outline-none"
                />
              </label>

              <div className="max-h-56 overflow-y-auto rounded-lg border border-base-300">
                {visibleAccounts.length === 0 ? (
                  <p className="p-4 text-center text-sm text-base-content/50">
                    没有匹配的站点
                  </p>
                ) : (
                  visibleAccounts.map((account) => (
                    <div key={account.accountId}>
                      <p className="sticky top-0 bg-base-200 px-3 py-1.5 text-xs font-medium text-base-content/60">
                        {account.email ?? "Google 账号"}
                      </p>
                      {account.sites.map((site) => {
                        const isPicked =
                          selection?.siteUrl === site.siteUrl &&
                          selection?.accountId === account.accountId;
                        return (
                          <button
                            key={site.siteUrl}
                            type="button"
                            disabled={!site.selectable}
                            onClick={() =>
                              handlePick({
                                siteUrl: site.siteUrl,
                                accountId: account.accountId,
                              })
                            }
                            className={`flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm transition-colors hover:bg-base-200/60 disabled:opacity-40 ${
                              isPicked ? "bg-primary/10" : ""
                            }`}
                          >
                            <span className="truncate font-mono">
                              {displayDomain(site.siteUrl)}
                            </span>
                            {site.boundProjectId ? (
                              <span className="shrink-0 text-xs text-base-content/45">
                                已在其他项目监控
                              </span>
                            ) : null}
                          </button>
                        );
                      })}
                    </div>
                  ))
                )}
              </div>
              <p className="text-xs text-base-content/50">
                共 {totalSites} 个站点可用
                {filter.trim() ? `，匹配 ${visibleAccounts.reduce((sum, a) => sum + a.sites.length, 0)} 个` : ""}
              </p>
            </div>

            <label className="flex flex-col gap-1.5 text-sm">
              <span className="font-medium">项目名称</span>
              <input
                type="text"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Acme Inc."
                maxLength={120}
                className="input input-bordered w-full"
              />
            </label>

            <div className="flex flex-col gap-1.5">
              <ProjectMarketFields value={market} onChange={setMarket} />
              <span className="text-xs text-base-content/50">
                该项目的关键词、SERP 和域名数据默认使用这个国家和语言。
              </span>
            </div>
          </>
        )}

        <div className="flex justify-end gap-2">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onClose}
            disabled={createMutation.isPending}
          >
            取消
          </button>
          {hasGrant && !allNeedReconnect ? (
            <button
              type="submit"
              className="btn btn-primary btn-sm"
              disabled={createMutation.isPending || !selection || !name.trim()}
            >
              {createMutation.isPending ? "添加中…" : "添加站点"}
            </button>
          ) : null}
        </div>
      </form>
    </Modal>
  );
}



