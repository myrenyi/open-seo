import { useMemo, type MutableRefObject } from "react";
import { ArrowUp, ArrowDown, Zap } from "lucide-react";
import type { ColumnDef } from "@tanstack/react-table";
import { makeSelectionColumn } from "@/client/components/table/AppDataTable";
import type { RankTrackingRow } from "@/types/schemas/rank-tracking";
import { detectKeywordLanguage } from "@/shared/text-language";
import { isKeywordAllowed } from "@/shared/keyword-language-allowlist";
import type { GscTrackerPosition } from "@/types/schemas/rank-tracking";
import { formatLocationLabel } from "@/shared/keyword-locations";
import { GSC_DATA_LAG_DAYS } from "@/shared/gsc";
import {
  CpcCell,
  DeviceRankCell,
  DeviceUrlCell,
  DifficultyCell,
  SerpFeatureTags,
  VolumeCell,
} from "./RankTrackingTableParts";
import type { SelectionAnchor } from "@/client/components/table/tableSelection";

const HEADER_TOOLTIPS: Record<string, string> = {
  keyword: "正在 Google 中追踪的搜索词",
  volume: "来自 Google 的预估月搜索量",
  kd: "关键词难度分数（0-100）—— 分数越高越难排名",
  cpc: "Google Ads 平均每次点击费用（美元）",
  desktopPosition:
    "实时查询得到的当前排名，并显示与对比周期的变化。查不到时改显 Search Console 近 28 天平均排名，并标上 GSC 角标。",
  mobilePosition:
    "实时查询得到的当前排名，并显示与对比周期的变化。查不到时改显 Search Console 近 28 天平均排名，并标上 GSC 角标。",
  url: "你站点上为该关键词获得排名的页面",
  serp: "搜索结果页上出现的特殊版块（如 AI 概览、相关问题）",
  gscDesktopPosition:
    "Search Console 给出的近 28 天平均排名（美国 · 电脑端），不是此刻的实时排名",
  gscMobilePosition:
    "Search Console 给出的近 28 天平均排名（美国 · 移动端），不是此刻的实时排名",
};

export function SortableHeader({
  column,
  label,
  id,
  tooltip,
}: {
  column: {
    getIsSorted: () => false | "asc" | "desc";
    getToggleSortingHandler: () => ((event: unknown) => void) | undefined;
  };
  label: string;
  id: string;
  tooltip?: string;
}) {
  const sorted = column.getIsSorted();
  return (
    <button
      type="button"
      className="inline-flex items-center gap-1 text-xs uppercase tracking-wide font-medium text-base-content/60 transition-colors hover:text-base-content"
      onClick={column.getToggleSortingHandler()}
      title={tooltip ?? HEADER_TOOLTIPS[id]}
      aria-label={`Sort by ${label}`}
      aria-pressed={!!sorted}
    >
      {label}
      {sorted === "asc" ? (
        <ArrowUp className="size-3 shrink-0" />
      ) : sorted === "desc" ? (
        <ArrowDown className="size-3 shrink-0" />
      ) : null}
    </button>
  );
}

// Local configs fetch volume scoped to the tracked city, so the header must
// say which number the user is looking at — national volume can overstate
// local demand by orders of magnitude.
function makeVolumeColumn(locationLabel?: string): ColumnDef<RankTrackingRow> {
  return {
    id: "volume",
    accessorFn: (row) => row.searchVolume ?? undefined,
    header: ({ column }) => (
      <SortableHeader
        column={column}
        label={locationLabel ? "本地搜索量" : "搜索量"}
        id="volume"
        tooltip={
          locationLabel
            ? `来自 Google Ads 的 ${locationLabel} 预估月搜索量`
            : undefined
        }
      />
    ),
    size: 90,
    cell: ({ getValue }) => (
      <VolumeCell value={getValue<number | undefined>() ?? null} />
    ),
    sortUndefined: "last",
  };
}

const kdColumn: ColumnDef<RankTrackingRow> = {
  id: "kd",
  accessorFn: (row) => row.keywordDifficulty ?? undefined,
  header: ({ column }) => (
    <SortableHeader column={column} label="难度" id="kd" />
  ),
  size: 70,
  cell: ({ getValue }) => (
    <DifficultyCell value={getValue<number | undefined>() ?? null} />
  ),
  sortUndefined: "last",
};

const cpcColumn: ColumnDef<RankTrackingRow> = {
  id: "cpc",
  accessorFn: (row) => row.cpc ?? undefined,
  header: ({ column }) => (
    <SortableHeader column={column} label="CPC" id="cpc" />
  ),
  size: 80,
  cell: ({ getValue }) => (
    <CpcCell value={getValue<number | undefined>() ?? null} />
  ),
  sortUndefined: "last",
};

function makeKeywordColumn(
  onKeywordClick: (row: RankTrackingRow) => void,
  keywordLanguages?: string,
): ColumnDef<RankTrackingRow> {
  return {
    id: "keyword",
    accessorKey: "keyword",
    header: ({ column }) => (
      <SortableHeader column={column} label="关键词" id="keyword" />
    ),
    cell: ({ row }) => {
      const language = detectKeywordLanguage(row.original.keyword);
      const allowed = isKeywordAllowed(row.original.keyword, keywordLanguages);
      const blocked = !allowed && language !== "english";
      const traditional = language === "traditional-chinese" && allowed;
      return (
        <span className="inline-flex items-center gap-1.5">
          <button
            type="button"
            className="font-medium text-left link link-hover decoration-dotted underline-offset-2"
            onClick={() => onKeywordClick(row.original)}
            title="查看排名历史"
          >
            {row.original.keyword}
          </button>
          {blocked ? (
            <span
              className="badge badge-xs shrink-0 border-0 bg-warning/15 text-warning"
              title="当前站点不允许的语言（搜索量与 CPC 无可比性）"
            >
              外文
            </span>
          ) : traditional ? (
            <span
              className="badge badge-xs shrink-0 border-0 bg-info/15 text-info"
              title="繁体中文关键词"
            >
              繁中
            </span>
          ) : null}
        </span>
      );
    },
    sortingFn: "alphanumeric",
  };
}

/**
 * Search Console's own ranking for the query in the tracker's market.
 *
 * Free, unlimited and exact — Google's average position over the period,
 * for the country the tracker watches. The live SERP column answers a
 * different question (where does the site sit right now), so both are shown.
 */
function makeGscPositionColumn(
  positions: Record<string, GscTrackerPosition> | undefined,
  countryLabel: string | undefined,
  device: "desktop" | "mobile",
  /** Both device columns are on screen, so the header has to say which is which. */
  showDeviceLabel: boolean,
): ColumnDef<RankTrackingRow> {
  const deviceLabel = device === "desktop" ? "电脑端" : "移动端";
  const id = device === "desktop" ? "gscDesktopPosition" : "gscMobilePosition";
  return {
    id,
    accessorFn: (row) =>
      positions?.[row.keyword.trim().toLowerCase()]?.position ?? undefined,
    header: ({ column }) => (
      <SortableHeader
        column={column}
        label={showDeviceLabel ? `GSC ${deviceLabel}` : "GSC 排名"}
        id={id}
      />
    ),
    size: 110,
    cell: ({ row }) => {
      const entry = positions?.[row.original.keyword.trim().toLowerCase()];
      if (!entry) {
        return (
          <span
            className="text-xs text-base-content/40"
            title={`Search Console 近 28 天内没有该词在${countryLabel ?? "目标市场"} · ${deviceLabel}的展示数据（该词近期在${countryLabel ?? "目标市场"}的展示次数为 0）`}
          >
            —
          </span>
        );
      }
      const title = [
        `Search Console 数据，不是此刻的排名：`,
        `近 28 天（截至 ${GSC_DATA_LAG_DAYS} 天前）${countryLabel ?? "目标市场"} · ${deviceLabel}的平均排名，第 ${entry.position.toFixed(1)} 位`,
        `（${entry.impressions} 次展示 / ${entry.clicks} 次点击）。`,
      ].join("");
      return (
        <span className="font-mono text-xs" title={title}>
          {entry.position.toFixed(1)}
        </span>
      );
    },
    sortUndefined: "last",
  };
}

function makeDeviceColumn(
  device: "desktop" | "mobile",
  gscPositions: Record<string, GscTrackerPosition> | undefined,
  countryLabel: string | undefined,
  serpDepth: number | undefined,
  /** Both device columns are on screen, so the header has to say which is which. */
  showDeviceLabel: boolean,
): ColumnDef<RankTrackingRow> {
  const id = device === "desktop" ? "desktopPosition" : "mobilePosition";
  const deviceLabel = device === "desktop" ? "电脑端" : "移动端";
  return {
    id,
    accessorFn: (row) =>
      row[device].position ??
      gscPositions?.[row.keyword.trim().toLowerCase()]?.position ??
      undefined,
    header: ({ column }) => (
      <SortableHeader
        column={column}
        label={showDeviceLabel ? `排名 · ${deviceLabel}` : "排名"}
        id={id}
      />
    ),
    size: 120,
    maxSize: 140,
    cell: ({ row }) => {
      const live = row.original[device];
      // The live snapshot only lands when Google lets us recover the domain
      // behind its opaque redirect. When it does not, Search Console's own
      // ranking for the same market is the next best answer — showing it
      // beats showing an empty cell.
      if (live.position === null && live.previousPosition === null) {
        const gsc = gscPositions?.[row.original.keyword.trim().toLowerCase()];
        if (gsc) {
          const deviceLabel = device === "desktop" ? "电脑端" : "移动端";
          const market = countryLabel ?? "目标市场";
          // Spell out what this number is and is not: it is a historical
          // average from Search Console, not where the site sits right now.
          const title = [
            `Search Console 数据，不是此刻的排名：`,
            `近 28 天（截至 ${GSC_DATA_LAG_DAYS} 天前）${market} · ${deviceLabel}的平均排名，第 ${gsc.position.toFixed(1)} 位`,
            `（${gsc.impressions} 次展示 / ${gsc.clicks} 次点击）。`,
            `本次实时查询没在前 ${serpDepth ?? 40} 条结果里找到本站，所以这里用 GSC 数据替代。`,
          ].join("");
          return (
            <span className="inline-flex items-center gap-1" title={title}>
              <span className="font-mono text-xs">
                {gsc.position.toFixed(1)}
              </span>
              <span className="badge badge-xs border-0 bg-info/15 text-info">
                GSC
              </span>
            </span>
          );
        }
      }
      return <DeviceRankCell result={live} />;
    },
    sortUndefined: "last",
  };
}

function makeUrlColumn(
  device: "desktop" | "mobile",
  domain: string,
  showDeviceLabel: boolean,
): ColumnDef<RankTrackingRow> {
  const deviceLabel = device === "desktop" ? "电脑端" : "移动端";
  return {
    id: device === "desktop" ? "desktopUrl" : "mobileUrl",
    enableSorting: false,
    header: () => (
      <span
        className="text-xs uppercase tracking-wide font-medium text-base-content/60 cursor-help"
        title={HEADER_TOOLTIPS.url}
      >
        {showDeviceLabel ? `网址 · ${deviceLabel}` : "网址"}
      </span>
    ),
    size: 240,
    cell: ({ row }) => (
      <DeviceUrlCell result={row.original[device]} domain={domain} />
    ),
  };
}

function makeSerpColumn(
  device: "desktop" | "mobile",
): ColumnDef<RankTrackingRow> {
  return {
    id: device === "desktop" ? "desktopSerp" : "mobileSerp",
    enableSorting: false,
    header: () => (
      <span
        className="text-xs uppercase tracking-wide font-medium text-base-content/60 cursor-help"
        title={HEADER_TOOLTIPS.serp}
      >
        SERP 特性
      </span>
    ),
    cell: ({ row }) => {
      const features = row.original[device].serpFeatures;
      if (features.length === 0) return null;
      return <SerpFeatureTags features={features} />;
    },
  };
}

/** Per-row button that runs a rank check for that one keyword only. */
function makeCheckColumn(
  onCheckKeyword: (row: RankTrackingRow) => void,
): ColumnDef<RankTrackingRow> {
  return {
    id: "check",
    enableSorting: false,
    header: () => (
      <span
        className="text-xs uppercase tracking-wide font-medium text-base-content/60 cursor-help"
        title="只检查这一个关键词的排名"
      >
        检查
      </span>
    ),
    size: 56,
    cell: ({ row }) => (
      <button
        type="button"
        className="btn btn-ghost btn-xs text-base-content/40 hover:text-primary"
        title={`立即检查「${row.original.keyword}」的排名`}
        aria-label={`立即检查 ${row.original.keyword}`}
        onClick={(event) => {
          event.stopPropagation();
          onCheckKeyword(row.original);
        }}
      >
        <Zap className="size-3.5" />
      </button>
    ),
  };
}

export function useRankTrackingColumns(options: {
  showDesktop: boolean;
  showMobile: boolean;
  domain: string;
  selectAnchorRef: MutableRefObject<SelectionAnchor | null>;
  onKeywordClick: (row: RankTrackingRow) => void;
  onCheckKeyword: (row: RankTrackingRow) => void;
  locationName?: string | null;
  /** Search Console positions for the tracker's market, keyed by keyword. */
  gscPositions?: {
    desktop?: Record<string, GscTrackerPosition>;
    mobile?: Record<string, GscTrackerPosition>;
  };
  /** Human-readable name of the market the tracker watches. */
  countryLabel?: string;
  /** How many results the live check looks at, quoted in the GSC tooltip. */
  serpDepth?: number;
  /** Keyword language allowlist for this tracker ("en" or "en,zh-TW"). */
  keywordLanguages?: string;
}): ColumnDef<RankTrackingRow>[] {
  const {
    showDesktop,
    showMobile,
    domain,
    selectAnchorRef,
    onKeywordClick,
    onCheckKeyword,
    locationName,
    gscPositions,
    countryLabel,
    serpDepth,
    keywordLanguages,
  } = options;
  const locationLabel = locationName
    ? formatLocationLabel(locationName, 2)
    : undefined;
  return useMemo(() => {
    const cols: ColumnDef<RankTrackingRow>[] = [
      makeSelectionColumn<RankTrackingRow>(selectAnchorRef),
      makeKeywordColumn(onKeywordClick, keywordLanguages),
    ];
    const bothDevices = showDesktop && showMobile;
    if (showDesktop) {
      cols.push(
        makeDeviceColumn(
          "desktop",
          gscPositions?.desktop,
          countryLabel,
          serpDepth,
          bothDevices,
        ),
      );
      cols.push(makeUrlColumn("desktop", domain, bothDevices));
      cols.push(
        makeGscPositionColumn(
          gscPositions?.desktop,
          countryLabel,
          "desktop",
          bothDevices,
        ),
      );
    }
    if (showMobile) {
      cols.push(
        makeDeviceColumn(
          "mobile",
          gscPositions?.mobile,
          countryLabel,
          serpDepth,
          bothDevices,
        ),
      );
      cols.push(makeUrlColumn("mobile", domain, bothDevices));
      cols.push(
        makeGscPositionColumn(
          gscPositions?.mobile,
          countryLabel,
          "mobile",
          bothDevices,
        ),
      );
    }
    cols.push(makeVolumeColumn(locationLabel), kdColumn, cpcColumn);
    cols.push(makeCheckColumn(onCheckKeyword));
    if (showDesktop) {
      cols.push(makeSerpColumn("desktop"));
    }
    if (showMobile) {
      cols.push(makeSerpColumn("mobile"));
    }
    return cols;
  }, [
    showDesktop,
    showMobile,
    domain,
    selectAnchorRef,
    onKeywordClick,
    onCheckKeyword,
    locationLabel,
    countryLabel,
    serpDepth,
    keywordLanguages,
  ]);
}
