import {
  Clock,
  Globe,
  History,
  KeyRound,
  Lightbulb,
  Loader2,
  Pencil,
  RefreshCw,
  Send,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import type { getIndexNowHistory } from "@/serverFunctions/indexnow";
import type { IndexNowSiteRow } from "./IndexNowSiteModal";

export type IndexNowHistoryEntry = Awaited<
  ReturnType<typeof getIndexNowHistory>
>[number];

const SCHEDULE_LABEL: Record<IndexNowSiteRow["scheduleInterval"], string> = {
  manual: "仅手动",
  hourly: "每小时",
  daily: "每天",
  weekly: "每周",
};

export function IndexNowStepsCard() {
  return (
    <section className="card border border-base-300 bg-base-100">
      <div className="card-body gap-3 p-4 md:p-5">
        <div className="flex items-center gap-2 text-sm font-medium">
          <Lightbulb className="size-4 text-warning" />
          想让 Bing 收录，这两步都要做
        </div>
        <ol className="grid gap-2 md:grid-cols-2">
          <li className="flex gap-2.5 rounded-lg bg-base-200/50 p-3 text-sm leading-relaxed text-base-content/75">
            <span className="badge badge-sm badge-primary shrink-0 font-semibold">
              1
            </span>
            <span>
              在{" "}
              <a
                href="https://www.bing.com/webmasters/about"
                target="_blank"
                rel="noreferrer"
                className="link link-primary link-hover"
              >
                Bing 站长工具
              </a>{" "}
              里验证站点，并把 sitemap 也提交一份（这是让 Bing
              认识你网站的关键）。
            </span>
          </li>
          <li className="flex gap-2.5 rounded-lg bg-base-200/50 p-3 text-sm leading-relaxed text-base-content/75">
            <span className="badge badge-sm badge-primary shrink-0 font-semibold">
              2
            </span>
            <span>
              把密钥文件放到网站根目录，再用本页的「验 key」确认，
              之后「增量推送」就会在内容更新后立刻通知 Bing。
            </span>
          </li>
        </ol>
        <p className="text-xs leading-relaxed text-base-content/50">
          IndexNow 只是加速通知，Bing
          不会因为收到推送就直接收录；真正决定收录的是站点内容质量和站长的审核。
        </p>
      </div>
    </section>
  );
}

export function IndexNowDomainHint({ domain }: { domain: string }) {
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-base-300 bg-base-200/40 px-3 py-2 text-sm text-base-content/70">
      <Globe className="size-4 shrink-0 text-base-content/45" />
      <span>当前项目域名</span>
      <span className="font-mono font-medium text-base-content">{domain}</span>
      <span className="text-xs text-base-content/45">
        右下角「添加站点」会直接带出
      </span>
    </div>
  );
}

export function IndexNowSiteCard({
  site,
  busy,
  historyActive,
  onVerify,
  onPush,
  onToggleHistory,
  onEdit,
  onDelete,
}: {
  site: IndexNowSiteRow;
  busy: boolean;
  historyActive: boolean;
  onVerify: () => void;
  onPush: (mode: "incremental" | "full") => void;
  onToggleHistory: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <div className="rounded-xl border border-base-300 bg-base-100 p-4 shadow-sm transition-shadow hover:shadow-md">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="truncate text-base font-semibold">
              {site.host}
            </span>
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

          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-base-content/50">
            <span className="inline-flex items-center gap-1">
              <KeyRound className="size-3.5" />
              {site.key ? (
                <span className="font-mono">{site.key.slice(0, 8)}…</span>
              ) : (
                <span className="text-warning">未设置 key</span>
              )}
            </span>
            {site.sitemapUrl ? (
              <span className="max-w-full truncate" title={site.sitemapUrl}>
                sitemap: {site.sitemapUrl}
              </span>
            ) : null}
            <span className="inline-flex items-center gap-1">
              <Clock className="size-3.5" />
              {site.lastPushedAt
                ? `上次推送 ${new Date(site.lastPushedAt).toLocaleString("zh-CN")}${
                    site.lastPushUrlCount
                      ? `（${site.lastPushUrlCount} 个 URL）`
                      : ""
                  }`
                : "从未推送"}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            className="btn btn-ghost btn-xs gap-1"
            onClick={onEdit}
          >
            <Pencil className="size-3.5" />
            编辑
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-xs text-error"
            onClick={onDelete}
            title="删除站点"
            aria-label={`删除 ${site.host}`}
          >
            <Trash2 className="size-3.5" />
          </button>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-base-300 pt-3">
        <button
          type="button"
          className="btn btn-primary btn-sm gap-1.5"
          onClick={() => onPush("incremental")}
          disabled={!site.key || busy}
        >
          {busy ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : (
            <RefreshCw className="size-3.5" />
          )}
          增量推送
        </button>
        <button
          type="button"
          className="btn btn-outline btn-sm gap-1.5"
          onClick={() => onPush("full")}
          disabled={!site.key || busy}
        >
          <Send className="size-3.5" />
          全量推送
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-sm gap-1.5"
          onClick={onVerify}
          disabled={!site.key || busy}
        >
          <ShieldCheck className="size-3.5" />验 key
        </button>
        <button
          type="button"
          className={`btn btn-ghost btn-sm gap-1.5 ${
            historyActive ? "btn-active" : ""
          }`}
          onClick={onToggleHistory}
        >
          <History className="size-3.5" />
          历史
        </button>
      </div>
    </div>
  );
}

export function IndexNowHistoryPanel({
  host,
  loading,
  entries,
  onClose,
}: {
  host: string | null;
  loading: boolean;
  entries: IndexNowHistoryEntry[];
  onClose: () => void;
}) {
  return (
    <section className="rounded-xl border border-base-300 bg-base-100 p-4 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2 text-sm font-medium">
          <History className="size-4 shrink-0 text-base-content/50" />
          <span>推送历史</span>
          {host ? (
            <span className="truncate text-xs font-normal text-base-content/50">
              · {host}
            </span>
          ) : null}
        </div>
        <button
          type="button"
          className="btn btn-ghost btn-xs"
          onClick={onClose}
        >
          收起
        </button>
      </div>
      {loading ? (
        <div className="mt-3 text-xs text-base-content/60">加载中…</div>
      ) : entries.length === 0 ? (
        <div className="mt-3 text-xs text-base-content/60">
          还没有推送记录。
        </div>
      ) : (
        <div className="mt-3 divide-y divide-base-300">
          {entries.map((entry) => (
            <div
              key={entry.id}
              className="flex flex-wrap items-center gap-2 py-2 text-xs"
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
                {entry.mode === "full" ? "全量" : "增量"} · {entry.urlCount} 个
                URL
              </span>
              {entry.httpCode ? (
                <span className="font-mono text-base-content/50">
                  HTTP {entry.httpCode}
                </span>
              ) : null}
              <span className="truncate text-base-content/50">
                {entry.message}
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
