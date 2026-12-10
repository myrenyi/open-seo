import { useMemo } from "react";
import { Download } from "lucide-react";
import { toast } from "sonner";
import type { RankTrackingRow } from "@/types/schemas/rank-tracking";
import { buildCsv, downloadCsv } from "@/client/lib/csv";
import { captureClientEvent } from "@/client/lib/posthog";

/** The SERP blocks worth watching for SEO impact. */
const WATCHED = [
  {
    key: "ai_overview",
    label: "AI 概览",
    hint: "搜索顶部由 Google 生成的 AI 摘要。出现它意味着该词的点击容易被答案截走。",
    tone: "text-warning",
  },
  {
    key: "people_also_ask",
    label: "相关问题",
    hint: "可展开的相关问题列表。里面出现的长尾问句可以直接拿来做小标题。",
    tone: "text-info",
  },
  {
    key: "images",
    label: "图片",
    hint: "结果页嵌入了图片版块，说明该词有强视觉搜索需求。",
    tone: "text-success",
  },
  {
    key: "video",
    label: "视频",
    hint: "结果页嵌入了视频版块。",
    tone: "text-primary",
  },
  {
    key: "featured_snippet",
    label: "精选摘要",
    hint: "结果顶部高亮显示的答案框。",
    tone: "text-secondary",
  },
] as const;

type WatchedKey = (typeof WATCHED)[number]["key"];

/**
 * How many of the tracked queries have each notable SERP block. A query can
 * appear under several blocks at once, so the counts overlap.
 */
export function SerpFeatureCoverage({
  rows,
  device,
  domain,
}: {
  rows: RankTrackingRow[];
  device: "desktop" | "mobile";
  /** Only used for the export filename. */
  domain?: string;
}) {
  const stats = useMemo(() => {
    const counts = new Map<WatchedKey, number>();
    for (const item of WATCHED) counts.set(item.key, 0);

    // Rows with no snapshot yet carry no features — they are not evidence of
    // "this query has no AI overview", so they stay out of the denominator.
    const withData = rows.filter((row) => row[device].serpFeatures.length > 0);
    for (const row of withData) {
      for (const feature of row[device].serpFeatures) {
        if (counts.has(feature as WatchedKey)) {
          counts.set(
            feature as WatchedKey,
            (counts.get(feature as WatchedKey) ?? 0) + 1,
          );
        }
      }
    }

    return { total: withData.length, counts };
  }, [rows, device]);

  const exportCoverage = () => {
    const headers = [
      "关键词",
      "排名",
      "落地页",
      "AI 概览",
      "相关问题",
      "图片",
      "视频",
      "精选摘要",
      "全部特性",
    ];

    // AI-covered queries first — those are the ones where the click is most
    // likely to be intercepted — then best-ranking first.
    const ordered = [...rows].sort((a, b) => {
      const aiA = a[device].serpFeatures.includes("ai_overview") ? 1 : 0;
      const aiB = b[device].serpFeatures.includes("ai_overview") ? 1 : 0;
      if (aiA !== aiB) return aiB - aiA;
      const posA = a[device].position ?? Number.MAX_SAFE_INTEGER;
      const posB = b[device].position ?? Number.MAX_SAFE_INTEGER;
      return posA - posB;
    });

    const mark = (features: string[], key: string) =>
      features.includes(key) ? "是" : "";

    const csvRows = ordered.map((row) => {
      const features = row[device].serpFeatures;
      return [
        row.keyword,
        row[device].position ?? "",
        row[device].rankingUrl ?? "",
        mark(features, "ai_overview"),
        mark(features, "people_also_ask"),
        mark(features, "images"),
        mark(features, "video"),
        mark(features, "featured_snippet"),
        features.join(", "),
      ];
    });

    downloadCsv(
      `serp-features-${domain ?? "keywords"}-${device}.csv`,
      buildCsv(headers, csvRows),
    );
    captureClientEvent("rank_tracking:export_csv", { scope: "serp_features" });
    toast.success(`已导出 ${csvRows.length} 个关键词的特性明细`);
  };

  if (stats.total === 0) {
    return (
      <div className="rounded-lg border border-base-300 px-3 py-3 text-xs text-base-content/55">
        还没有 SERP 特性数据 —— 运行一次排名检查后即可看到各版块的覆盖情况。
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-base-300 p-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-baseline gap-2">
          <span className="text-sm font-medium">SERP 特性覆盖</span>
          <span className="text-xs text-base-content/55">
            {stats.total} 个词有结果数据
          </span>
        </div>
        <button
          className="btn btn-ghost btn-xs gap-1"
          onClick={exportCoverage}
          title="导出每个关键词命中的 SERP 版块（CSV）"
        >
          <Download className="size-3.5" />
          导出明细
        </button>
      </div>

      <div className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3 lg:grid-cols-5">
        {WATCHED.map((item) => {
          const count = stats.counts.get(item.key) ?? 0;
          const share = Math.round((count / stats.total) * 100);
          return (
            <div key={item.key} className="space-y-1" title={item.hint}>
              <div className="flex items-baseline justify-between gap-1">
                <span className="text-xs text-base-content/70">
                  {item.label}
                </span>
                <span className="font-mono text-xs tabular-nums">
                  {count}
                  <span className="ml-1 text-base-content/45"> · {share}%</span>
                </span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-base-200">
                <div
                  className={`h-full rounded-full bg-current ${item.tone}`}
                  style={{ width: `${share}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>

      <p className="text-[11px] leading-relaxed text-base-content/50">
        同一关键词可能同时命中多个版块，所以各项占比之和会超过 100%。 带 AI
        概览的词，点击更容易被答案截走 —— 这类词优先补强答案式内容；
        相关问题里的问句则可以直接拿来做小标题选题。
      </p>
    </div>
  );
}
