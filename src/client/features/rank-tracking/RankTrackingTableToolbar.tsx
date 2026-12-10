import { useMemo } from "react";
import { CalendarDays, Loader2, SlidersHorizontal, Table } from "lucide-react";
import { parseDbTimestamp } from "@/shared/db-timestamp";
import { SegmentedToggle } from "@/client/components/SegmentedToggle";
import { ExportMenu, MoreMenu } from "./ToolbarMenus";

/** Renders a rough "time left" from the run's own throughput. The provider
 *  decides the real pace, so this is an estimate, not a guarantee. */
function formatRemaining(ms: number): string {
  const minutes = Math.round(ms / 60000);
  if (minutes < 1) return "预计不到 1 分钟";
  if (minutes < 60) return `预计还需约 ${minutes} 分钟`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return `预计还需约 ${hours} 小时 ${rest} 分`;
}

export function RankTrackingTableToolbar({
  showFilters,
  onToggleFilters,
  activeFilterCount,
  isRunning,
  latestRun,
  keywordCount,
  viewMode,
  onViewModeChange,
  historyAvailable,
  onExport,
  onExportToSheets,
  onCopyKeywords,
  onCheckNow,
  onRefreshMetrics,
  metricsRefreshing,
  checkBusy,
  checkDisabled,
  hasData,
}: {
  showFilters: boolean;
  onToggleFilters: () => void;
  activeFilterCount: number;
  isRunning: boolean;
  latestRun:
    | {
        status: string;
        keywordsChecked: number;
        keywordsTotal: number;
        /** When the run started — used to estimate the remaining time. */
        startedAt?: string;
      }
    | null
    | undefined;
  keywordCount: number;
  viewMode: "table" | "history";
  onViewModeChange: (v: "table" | "history") => void;
  historyAvailable: boolean;
  onExport: () => void;
  onExportToSheets: () => void;
  onCopyKeywords: () => void;
  onCheckNow: () => void;
  onRefreshMetrics: () => void;
  metricsRefreshing: boolean;
  checkBusy: boolean;
  checkDisabled: boolean;
  hasData: boolean;
}) {
  const remainingText = useMemo(() => {
    if (!isRunning || !latestRun?.startedAt) return null;
    const total = latestRun.keywordsTotal ?? 0;
    const checked = latestRun.keywordsChecked ?? 0;
    if (!total || checked <= 0) return null;
    const startedAt = parseDbTimestamp(latestRun.startedAt);
    if (!startedAt) return null;
    const elapsed = Date.now() - startedAt.getTime();
    if (!Number.isFinite(elapsed) || elapsed <= 0) return null;
    return formatRemaining((elapsed / checked) * (total - checked));
  }, [isRunning, latestRun]);

  return (
    <div className="shrink-0 flex flex-wrap items-center gap-2 px-4 py-2 border-y border-base-300">
      {/* History needs at least two checks to compare; until then the toggle
          would only offer a worse copy of the Latest table. */}
      {historyAvailable && (
        <SegmentedToggle
          showLabels
          items={[
            {
              value: "table" as const,
              icon: <Table className="size-3.5" />,
              label: "最新",
            },
            {
              value: "history" as const,
              icon: <CalendarDays className="size-3.5" />,
              label: "历史",
            },
          ]}
          value={viewMode}
          onChange={onViewModeChange}
        />
      )}

      <button
        className={`btn btn-ghost btn-sm gap-1.5 ${showFilters ? "btn-active" : ""}`}
        onClick={onToggleFilters}
        title="切换表格筛选面板"
      >
        <SlidersHorizontal className="size-3.5" />
        筛选
        {activeFilterCount > 0 && (
          <span className="badge badge-xs badge-primary border-0 text-primary-content">
            {activeFilterCount}
          </span>
        )}
      </button>

      {isRunning && latestRun ? (
        <div className="flex flex-wrap items-center gap-2 text-sm text-base-content/70">
          <Loader2 className="size-3.5 animate-spin text-primary" />
          <span>
            {latestRun.status === "pending"
              ? "准备中..."
              : latestRun.keywordsChecked === 0
                ? `正在发起首批请求…（共 ${latestRun.keywordsTotal || "?"} 个关键词，首批通常需要 1 分钟）`
                : `正在获取 ${latestRun.keywordsTotal || "?"} 个关键词的排名...`}{" "}
            {latestRun.keywordsChecked}/{latestRun.keywordsTotal || "?"}
          </span>
          {latestRun.keywordsTotal > 0 && (
            <progress
              className="progress progress-primary w-24"
              value={latestRun.keywordsChecked}
              max={latestRun.keywordsTotal}
            />
          )}
          {remainingText ? (
            <span className="text-xs text-base-content/50">
              {remainingText}
            </span>
          ) : null}
        </div>
      ) : (
        <span className="text-sm text-base-content/60">
          {keywordCount} 个关键词
        </span>
      )}

      <div className="flex-1" />

      <ExportMenu
        onExport={onExport}
        onExportToSheets={onExportToSheets}
        onCopyKeywords={onCopyKeywords}
        hasData={hasData}
      />

      <MoreMenu
        onCheckNow={onCheckNow}
        checkBusy={checkBusy}
        checkDisabled={checkDisabled}
        onRefreshMetrics={onRefreshMetrics}
        metricsRefreshing={metricsRefreshing}
        hasData={hasData}
      />
    </div>
  );
}
