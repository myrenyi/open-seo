import { useCallback, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { FileDown, Loader2, Sheet, Trash2, Zap } from "lucide-react";
import { Modal } from "@/client/components/Modal";
import {
  AppDataTable,
  useAppTable,
} from "@/client/components/table/AppDataTable";
import {
  TableBulkActionBar,
  TableBulkActionButton,
  TableBulkExportMenu,
} from "@/client/components/table/TableBulkActionBar";
import { buildCsv } from "@/client/lib/csv";
import { downloadCsv } from "@/client/lib/csv";
import { exportTableToSheets } from "@/client/lib/exportToSheets";
import { captureClientEvent } from "@/client/lib/posthog";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { removeTrackingKeywords } from "@/serverFunctions/rank-tracking";
import { getStandardErrorMessage } from "@/client/lib/error-messages";
import type { RankTrackingRow } from "@/types/schemas/rank-tracking";
import {
  isKeywordAllowed,
  keywordLanguageFilterLabel,
} from "@/shared/keyword-language-allowlist";
import { useRankTrackingColumns } from "./RankTrackingColumns";
import { buildRankTrackingExport } from "./RankTrackingTableParts";
import {
  KeywordTrendModal,
  type KeywordTrendTarget,
} from "./KeywordTrendModal";
import type { SelectionAnchor } from "@/client/components/table/tableSelection";
import type { GscTrackerPosition } from "@/types/schemas/rank-tracking";

export function RankTrackingTable({
  totalCount,
  rows,
  resultsLoading,
  showDesktop,
  showMobile,
  defaultSortId,
  domain,
  configId,
  projectId,
  locationCode,
  locationName,
  serpDepth,
  onCheckKeyword,
  onCheckSelected,
  gscPositions,
  countryLabel,
  keywordLanguages,
}: {
  totalCount: number;
  rows: RankTrackingRow[];
  resultsLoading: boolean;
  showDesktop: boolean;
  showMobile: boolean;
  defaultSortId: string;
  domain: string;
  configId: string;
  projectId: string;
  locationCode: number;
  locationName?: string | null;
  serpDepth: number;
  /** Run a rank check for a single keyword. */
  onCheckKeyword: (row: RankTrackingRow) => void;
  /** Run a rank check for the rows currently ticked in the table. */
  onCheckSelected: (keywordIds: string[]) => void;
  /** Search Console positions for the tracker's market, keyed by keyword. */
  gscPositions?: {
    desktop?: Record<string, GscTrackerPosition>;
    mobile?: Record<string, GscTrackerPosition>;
  };
  /** Human-readable name of the market the tracker watches. */
  countryLabel?: string;
  /** Keyword language allowlist for this tracker ("en" or "en,zh-TW"). */
  keywordLanguages: string;
}) {
  const queryClient = useQueryClient();
  const [showConfirm, setShowConfirm] = useState(false);
  const [trendTarget, setTrendTarget] = useState<KeywordTrendTarget | null>(
    null,
  );
  const selectAnchorRef = useRef<SelectionAnchor | null>(null);
  // Language-filtered by default: only the tracker's allowed languages are
  // shown (English only on English sites; English + Traditional Chinese on
  // zh-Hant sites). Everything else is hidden until toggled on.
  const [allowedOnly, setAllowedOnly] = useState(true);
  const languageLabel = keywordLanguageFilterLabel(keywordLanguages);

  const handleKeywordClick = useCallback(
    (row: RankTrackingRow) =>
      setTrendTarget({
        trackingKeywordId: row.trackingKeywordId,
        keyword: row.keyword,
      }),
    [],
  );

  const columns = useRankTrackingColumns({
    showDesktop,
    showMobile,
    domain,
    selectAnchorRef,
    onKeywordClick: handleKeywordClick,
    onCheckKeyword,
    locationName,
    gscPositions,
    countryLabel,
    serpDepth,
    keywordLanguages,
  });

  const visibleRows = useMemo(
    () =>
      allowedOnly
        ? rows.filter((row) => isKeywordAllowed(row.keyword, keywordLanguages))
        : rows,
    [rows, allowedOnly, keywordLanguages],
  );
  const foreignCount = rows.length - visibleRows.length;

  const table = useAppTable({
    data: visibleRows,
    columns,
    initialState: {
      sorting: [{ id: defaultSortId, desc: false }],
    },
    withSorting: true,
    getRowId: (row) => row.trackingKeywordId,
    enableRowSelection: true,
  });

  // Only includes rows that are in the current data (respects parent filtering)
  const selectedRows = table.getSelectedRowModel().rows;
  const selectedCount = selectedRows.length;
  const selectedRankRows = selectedRows.map((row) => row.original);

  const exportSelectionToSheets = () => {
    const { headers, rows: exportRows } = buildRankTrackingExport(
      selectedRankRows,
      showDesktop,
      showMobile,
    );
    void exportTableToSheets({
      headers,
      rows: exportRows,
      feature: "rank_tracking",
    });
  };

  const exportSelectionCsv = () => {
    const { headers, rows: exportRows } = buildRankTrackingExport(
      selectedRankRows,
      showDesktop,
      showMobile,
    );
    const csvRows = exportRows.map((row) =>
      row.map((cell, idx) =>
        idx === 3 && typeof cell === "number" ? cell.toFixed(2) : cell,
      ),
    );
    downloadCsv(
      `rank-tracking-${domain}-selected.csv`,
      buildCsv(headers, csvRows),
    );
    captureClientEvent("rank_tracking:export_csv", { scope: "selection" });
  };

  const removeMutation = useMutation({
    mutationFn: (keywordIds: string[]) =>
      removeTrackingKeywords({ data: { projectId, configId, keywordIds } }),
    onSuccess: (result) => {
      table.resetRowSelection();
      setShowConfirm(false);
      void queryClient.invalidateQueries({
        queryKey: ["rankTrackingResults", projectId, configId],
      });
      void queryClient.invalidateQueries({
        queryKey: ["rankTrackingCostEstimate", projectId, configId],
      });
      toast.success(
        `${result.removed} keyword${result.removed !== 1 ? "s" : ""} removed`,
      );
    },
    onError: (error) => {
      toast.error(getStandardErrorMessage(error, "关键词移除失败"));
    },
  });

  if (resultsLoading) {
    return (
      <div className="flex items-center justify-center p-8">
        <Loader2 className="size-5 animate-spin text-base-content/50" />
      </div>
    );
  }

  if (rows.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-base-300 p-10 text-center text-sm text-base-content/55">
        {totalCount === 0
          ? "还没有排名数据。点击「立即检查」运行第一次检查。"
          : "没有匹配你搜索条件的关键词。"}
      </div>
    );
  }

  if (visibleRows.length === 0 && foreignCount > 0) {
    return (
      <div className="rounded-xl border border-dashed border-base-300 p-10 text-center text-sm text-base-content/55 space-y-2">
        <p>
          这 {foreignCount} 个关键词都不是{languageLabel}，已被「只看
          {languageLabel}」过滤掉。
        </p>
        <button
          className="btn btn-ghost btn-xs"
          onClick={() => setAllowedOnly(false)}
        >
          显示全部 {foreignCount} 个
        </button>
      </div>
    );
  }

  return (
    <>
      <TableBulkActionBar
        selectedCount={selectedCount}
        onClear={() => table.resetRowSelection()}
        actions={
          <div className="flex items-center px-1.5">
            <TableBulkActionButton
              icon={<Zap className="size-3.5" />}
              onClick={() => onCheckSelected(selectedRows.map((row) => row.id))}
            >
              检查选中的 {selectedCount} 个
            </TableBulkActionButton>
            <TableBulkActionButton
              icon={<Trash2 className="size-3.5" />}
              onClick={() => setShowConfirm(true)}
              variant="danger"
            >
              移除
            </TableBulkActionButton>
            <TableBulkExportMenu
              actions={[
                {
                  label: "导出到表格",
                  icon: <Sheet className="size-4" />,
                  onClick: exportSelectionToSheets,
                },
                {
                  label: "导出 CSV",
                  icon: <FileDown className="size-4" />,
                  onClick: exportSelectionCsv,
                },
              ]}
            />
          </div>
        }
      />

      {/* Confirm modal */}
      {showConfirm && (
        <Modal
          onClose={() => setShowConfirm(false)}
          labelledBy="remove-keywords-title"
        >
          <h3 id="remove-keywords-title" className="text-lg font-semibold">
            移除关键词？
          </h3>
          <p className="text-sm text-base-content/70">
            This will stop tracking {selectedCount} keyword
            {selectedCount !== 1 ? "s" : ""}. Historical ranking data is
            preserved but won't appear in the table.
          </p>
          <div className="flex justify-end gap-2">
            <button
              className="btn btn-ghost btn-sm"
              onClick={() => setShowConfirm(false)}
            >
              取消
            </button>
            <button
              className="btn btn-error btn-sm gap-1"
              onClick={() =>
                removeMutation.mutate(selectedRows.map((r) => r.id))
              }
              disabled={removeMutation.isPending}
            >
              {removeMutation.isPending && (
                <Loader2 className="size-3 animate-spin" />
              )}
              移除 {selectedCount} 个关键词
              {selectedCount !== 1 ? "s" : ""}
            </button>
          </div>
        </Modal>
      )}

      {trendTarget && (
        <KeywordTrendModal
          target={trendTarget}
          projectId={projectId}
          configId={configId}
          domain={domain}
          locationCode={locationCode}
          locationName={locationName ?? undefined}
          serpDepth={serpDepth}
          onClose={() => setTrendTarget(null)}
        />
      )}

      <AppDataTable table={table} getCellClassName={() => "align-top"} />
      <p className="text-xs text-base-content/60 pt-2 flex flex-wrap items-center gap-2">
        <span>
          共 {totalCount} 个关键词，显示 {visibleRows.length} 个
        </span>
        {foreignCount > 0 ? (
          <>
            <span>
              已隐藏 {foreignCount} 个非{languageLabel}词
            </span>
            <label className="inline-flex items-center gap-1 cursor-pointer">
              <input
                type="checkbox"
                className="checkbox checkbox-xs"
                checked={allowedOnly}
                onChange={(event) => setAllowedOnly(event.target.checked)}
              />
              只看{languageLabel}
            </label>
          </>
        ) : null}
      </p>
    </>
  );
}
