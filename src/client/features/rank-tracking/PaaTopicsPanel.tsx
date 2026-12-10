import { useMemo } from "react";
import { useState } from "react";
import { ChevronDown, ChevronUp, Download, Lightbulb } from "lucide-react";
import { toast } from "sonner";
import type { RankTrackingRow } from "@/types/schemas/rank-tracking";
import { buildCsv, downloadCsv } from "@/client/lib/csv";
import { captureClientEvent } from "@/client/lib/posthog";

export type PaaTopic = {
  question: string;
  /** Keywords whose SERP surfaced this question. */
  sources: Array<{
    keyword: string;
    position: number | null;
    url: string | null;
  }>;
};

/**
 * People Also Ask questions harvested from the tracked SERPs. These are
 * measured search demand that Google itself chose to surface, so they make
 * better topic seeds than a keyword tool's guesses.
 */
export function usePaaTopics(
  rows: RankTrackingRow[],
  device: "desktop" | "mobile",
): PaaTopic[] {
  return useMemo(() => {
    const map = new Map<string, PaaTopic>();
    for (const row of rows) {
      for (const raw of row[device].paaQuestions) {
        const question = raw.trim();
        if (!question) continue;
        const key = question.toLowerCase();
        const entry = map.get(key) ?? { question, sources: [] };
        entry.sources.push({
          keyword: row.keyword,
          position: row[device].position,
          url: row[device].rankingUrl,
        });
        map.set(key, entry);
      }
    }
    // Questions that surface across several keywords are the broad, evergreen
    // ones — they win a slot on more pages than a one-off phrasing.
    return [...map.values()].sort(
      (a, b) =>
        b.sources.length - a.sources.length ||
        a.question.localeCompare(b.question),
    );
  }, [rows, device]);
}

export function PaaTopicsPanel({
  topics,
  expanded,
  onToggleExpanded,
  domain,
}: {
  topics: PaaTopic[];
  expanded: boolean;
  onToggleExpanded: () => void;
  domain?: string;
}) {
  const sourceKeywords = useMemo(
    () =>
      new Set(topics.flatMap((topic) => topic.sources.map((s) => s.keyword)))
        .size,
    [topics],
  );

  const exportTopics = () => {
    const headers = [
      "问题",
      "出现次数",
      "来源关键词",
      "最佳排名",
      "示例落地页",
    ];
    const csvRows = topics.map((topic) => {
      const best = topic.sources
        .map((source) => source.position)
        .filter((position): position is number => position != null)
        .sort((a, b) => a - b)[0];
      return [
        topic.question,
        topic.sources.length,
        topic.sources.map((source) => source.keyword).join(" | "),
        best ?? "",
        topic.sources.find((source) => source.url)?.url ?? "",
      ];
    });

    downloadCsv(
      `paa-topics-${domain ?? "keywords"}-desktop.csv`,
      buildCsv(headers, csvRows),
    );
    captureClientEvent("rank_tracking:export_csv", { scope: "paa_topics" });
    toast.success(`已导出 ${csvRows.length} 个 PAA 选题`);
  };

  if (topics.length === 0) {
    return (
      <div className="rounded-lg border border-base-300 px-3 py-3 text-xs text-base-content/55">
        还没有采集到 PAA 问句 —— 运行一次排名检查后，Google「相关问题」里的
        问句会出现在这里，可直接作为选题。
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-base-300 p-3 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          className="flex items-center gap-2 text-sm font-medium"
          onClick={onToggleExpanded}
          aria-expanded={expanded}
        >
          <Lightbulb className="size-4 text-base-content/50" />
          PAA 选题库
          <span className="text-xs font-normal text-base-content/55">
            {topics.length} 个问句 · 来自 {sourceKeywords} 个关键词
          </span>
          {expanded ? (
            <ChevronUp className="size-3.5 text-base-content/40" />
          ) : (
            <ChevronDown className="size-3.5 text-base-content/40" />
          )}
        </button>
        <button
          className="btn btn-ghost btn-xs gap-1"
          onClick={exportTopics}
          title="导出 PAA 问句选题表（CSV）"
        >
          <Download className="size-3.5" />
          导出选题表
        </button>
      </div>

      {expanded ? (
        <div className="max-h-80 overflow-y-auto rounded border border-base-300">
          <table className="table table-zebra table-sm">
            <thead>
              <tr>
                <th>问题</th>
                <th className="w-16 text-right">出现</th>
                <th className="w-64">来源关键词</th>
              </tr>
            </thead>
            <tbody>
              {topics.map((topic) => (
                <tr key={topic.question}>
                  <td className="text-sm">{topic.question}</td>
                  <td className="text-right font-mono text-sm">
                    {topic.sources.length}
                  </td>
                  <td className="max-w-64 truncate text-xs text-base-content/60">
                    {topic.sources.map((source) => source.keyword).join(" | ")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-[11px] leading-relaxed text-base-content/50">
          这些问句是 Google 自己选择展示的，属于有真实搜索量的长尾需求 ——
          展开可以浏览，或导出选题表直接开工。
        </p>
      )}
    </div>
  );
}
