import { useEffect, useState } from "react";
import { toast } from "sonner";
import { KeyRound, Loader2 } from "lucide-react";
import { Modal } from "@/client/components/Modal";
import {
  addIndexNowSite,
  generateIndexNowKey,
  updateIndexNowSite,
} from "@/serverFunctions/indexnow";

export type IndexNowSiteRow = {
  id: string;
  host: string;
  key: string | null;
  sitemapUrl: string | null;
  target: "all" | "bing";
  scheduleInterval: "manual" | "hourly" | "daily" | "weekly";
  isActive: boolean;
  lastPushedAt: string | null;
  lastPushUrlCount: number | null;
  lastPushSuccess: boolean | null;
  lastPushMessage: string | null;
};

const SCHEDULE_OPTIONS: Array<{ value: IndexNowSiteRow["scheduleInterval"]; label: string }> = [
  { value: "manual", label: "仅手动" },
  { value: "hourly", label: "每小时" },
  { value: "daily", label: "每天" },
  { value: "weekly", label: "每周" },
];

const TARGET_OPTIONS: Array<{ value: IndexNowSiteRow["target"]; label: string; hint: string }> = [
  {
    value: "bing",
    label: "仅 Bing",
    hint: "只通知 Bing 抓取（bing.com/indexnow）。",
  },
  {
    value: "all",
    label: "全部 IndexNow 参与方",
    hint: "同时通知 Bing、Yandex、百度、Naver 等（api.indexnow.org），一样免费。",
  },
];

export function IndexNowSiteModal({
  projectId,
  site,
  defaultHost,
  onClose,
  onSaved,
}: {
  projectId: string;
  /** null = adding a new site. */
  site: IndexNowSiteRow | null;
  defaultHost?: string | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [host, setHost] = useState(site?.host ?? defaultHost ?? "");
  const [key, setKey] = useState(site?.key ?? "");
  const [sitemapUrl, setSitemapUrl] = useState(site?.sitemapUrl ?? "");
  const [scheduleInterval, setScheduleInterval] = useState<
    IndexNowSiteRow["scheduleInterval"]
  >(site?.scheduleInterval ?? "manual");
  const [target, setTarget] = useState<IndexNowSiteRow["target"]>(
    site?.target ?? "bing",
  );
  const [isSaving, setIsSaving] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);

  useEffect(() => {
    if (!site && defaultHost) setHost(defaultHost);
  }, [site, defaultHost]);

  const handleGenerate = async () => {
    setIsGenerating(true);
    try {
      const result = await generateIndexNowKey({ data: { projectId } });
      setKey(result.key);
      toast.success("已生成密钥，请把同名的 {key}.txt 上传到网站根目录");
    } catch (error) {
      toast.error("生成密钥失败");
    } finally {
      setIsGenerating(false);
    }
  };

  const handleSave = async () => {
    if (!host.trim()) {
      toast.error("请填写域名");
      return;
    }
    setIsSaving(true);
    try {
      if (site) {
        await updateIndexNowSite({
          data: {
            projectId,
            siteId: site.id,
            key: key.trim() || null,
            sitemapUrl: sitemapUrl.trim() || null,
            scheduleInterval,
            target,
          },
        });
      } else {
        await addIndexNowSite({
          data: {
            projectId,
            host: host.trim(),
            key: key.trim() || null,
            sitemapUrl: sitemapUrl.trim() || null,
            scheduleInterval,
            target,
          },
        });
      }
      toast.success(site ? "已保存" : "已添加");
      onSaved();
      onClose();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "保存失败",
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Modal onClose={onClose} maxWidth="max-w-lg" labelledBy="indexnow-modal-title">
      <h2 id="indexnow-modal-title" className="card-title">
        {site ? "编辑站点" : "添加站点"}
      </h2>

      <div className="form-control">
        <label className="label" htmlFor="indexnow-host">
          <span className="label-text font-medium">域名</span>
        </label>
        <input
          id="indexnow-host"
          type="text"
          placeholder="example.com"
          className="input input-bordered w-full"
          value={host}
          onChange={(e) => setHost(e.target.value)}
          disabled={!!site}
        />
      </div>

      <div className="form-control">
        <label className="label" htmlFor="indexnow-key">
          <span className="label-text font-medium">IndexNow Key</span>
        </label>
        <div className="flex gap-2">
          <input
            id="indexnow-key"
            type="text"
            placeholder="8-128 位字母、数字或短横线"
            className="input input-bordered w-full font-mono text-xs"
            value={key}
            onChange={(e) => setKey(e.target.value)}
          />
          <button
            type="button"
            className="btn btn-outline btn-sm whitespace-nowrap"
            onClick={handleGenerate}
            disabled={isGenerating}
          >
            {isGenerating ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <KeyRound className="size-3.5" />
            )}
            生成
          </button>
        </div>
        <span className="mt-1 text-xs text-base-content/50">
          点「生成」后，把{" "}
          <code className="rounded bg-base-200 px-1">
            {key.trim() || "{key}"}.txt
          </code>{" "}
          上传到该网站的根目录（与 robots.txt 同层），浏览器能打开即成功。
          每个域名必须用自己的 key，不能共用。
        </span>
      </div>

      <div className="form-control">
        <label className="label" htmlFor="indexnow-sitemap">
          <span className="label-text font-medium">Sitemap（可选）</span>
        </label>
        <input
          id="indexnow-sitemap"
          type="text"
          placeholder="留空则自动探测 /sitemap.xml 等常见位置"
          className="input input-bordered w-full"
          value={sitemapUrl}
          onChange={(e) => setSitemapUrl(e.target.value)}
        />
      </div>

      <div className="form-control">
        <label className="label" htmlFor="indexnow-target">
          <span className="label-text font-medium">推送给谁</span>
        </label>
        <select
          id="indexnow-target"
          className="select select-bordered w-full"
          value={target}
          onChange={(e) => setTarget(e.target.value as IndexNowSiteRow["target"])}
        >
          {TARGET_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <span className="mt-1 text-xs text-base-content/50">
          {TARGET_OPTIONS.find((option) => option.value === target)?.hint}
        </span>
      </div>

      <div className="form-control">
        <label className="label" htmlFor="indexnow-schedule">
          <span className="label-text font-medium">自动推送</span>
        </label>
        <select
          id="indexnow-schedule"
          className="select select-bordered w-full"
          value={scheduleInterval}
          onChange={(e) =>
            setScheduleInterval(
              e.target.value as IndexNowSiteRow["scheduleInterval"],
            )
          }
        >
          {SCHEDULE_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </div>

      <div className="card-actions justify-end">
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={onClose}
          disabled={isSaving}
        >
          取消
        </button>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          onClick={handleSave}
          disabled={isSaving || !host.trim()}
        >
          {isSaving ? <Loader2 className="size-3.5 animate-spin" /> : null}
          保存
        </button>
      </div>
    </Modal>
  );
}
