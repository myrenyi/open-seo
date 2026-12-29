import { useMemo, useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Check, Loader2, Search, TrendingUp } from "lucide-react";
import { getGscTopQueries } from "@/serverFunctions/rank-tracking";
import { detectKeywordLanguage } from "@/shared/text-language";
import {
  isKeywordAllowed,
  keywordLanguageFilterLabel,
} from "@/shared/keyword-language-allowlist";
import { isKeywordTooLong } from "@/shared/keyword-length";

// The server already pulls the property's whole Search Console query set (up
// to 20,000 rows) before slicing, so one request carries the full list —
// no repeated "加载更多" clicks even for sites with 8,000+ queries.
const PAGE_SIZE = 20_000;

type GscQueryRow = {
  keyword: string;
  impressions: number;
  clicks: number;
  position: number;
};

/**
 * Picks queries straight from Search Console, ordered by impressions so the
 * words Google already shows the site for come first. The whole query set is
 * fetched in one shot, so 「全选」 reaches every query without clicking「加载更多」.
 */
export function GscQueryPicker({
  projectId,
  keywordLanguages,
  isPending,
  onCancel,
  onConfirm,
}: {
  projectId: string;
  /** Keyword language allowlist for this tracker ("en" or "en,zh-TW"). */
  keywordLanguages: string;
  isPending: boolean;
  onCancel: () => void;
  onConfirm: (keywords: string[]) => void;
}) {
  const [filter, setFilter] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  // Language-filtered by default: an export site's query list also carries
  // German, French and Russian rows whose search volume and CPC are not
  // comparable. zh-Hant trackers additionally keep Traditional Chinese.
  const [allowedOnly, setAllowedOnly] = useState(true);
  const languageLabel = keywordLanguageFilterLabel(keywordLanguages);

  const query = useInfiniteQuery({
    queryKey: ["gscTopQueries", projectId, filter.trim()],
    queryFn: ({ pageParam }) =>
      getGscTopQueries({
        data: {
          projectId,
          search: filter.trim() || undefined,
          offset: pageParam,
          limit: PAGE_SIZE,
        },
      }),
    initialPageParam: 0,
    getNextPageParam: (last) =>
      last.offset + last.rows.length < last.matched
        ? last.offset + last.rows.length
        : undefined,
  });

  const rows = useMemo(
    () => query.data?.pages.flatMap((page) => page.rows) ?? [],
    [query.data],
  );
  const total = query.data?.pages[0]?.total ?? 0;
  const matched = query.data?.pages[0]?.matched ?? 0;
  const loadedAll = rows.length >= matched;

  // Singular/plural duplicates are removed server-side, across the whole
  // query set — a pair split across two pages would otherwise be imported
  // twice.
  const pluralsRemoved = query.data?.pages[0]?.pluralsRemoved ?? 0;

  const visible = useMemo(
    () =>
      rows
        // The tracker rejects over-long keywords; drop them here so one bad
        // row cannot block the whole import.
        .filter((row) => !isKeywordTooLong(row.keyword))
        .filter((row) =>
          allowedOnly ? isKeywordAllowed(row.keyword, keywordLanguages) : true,
        ),
    [rows, allowedOnly, keywordLanguages],
  );
  const hiddenCount = rows.length - visible.length;

  const toggle = (keyword: string) => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(keyword)) next.delete(keyword);
      else next.add(keyword);
      return next;
    });
  };

  return (
    <div className="space-y-2 rounded-lg border border-base-300 bg-base-100 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium">
          <span className="inline-flex items-center gap-1">
            <TrendingUp className="size-3.5 text-base-content/50" />
            GSC 热门查询
          </span>
          <span className="ml-1.5 text-xs font-normal text-base-content/50">
            {total > 0
              ? `按展示量排序，共 ${total} 个${
                  matched !== total ? `，匹配 ${matched} 个` : ""
                }${pluralsRemoved > 0 ? `，已去重 ${pluralsRemoved} 个复数词` : ""}${
                  loadedAll ? "" : `，已加载 ${rows.length} 个`
                }`
              : ""}
          </span>
        </p>
        <div className="flex gap-1.5">
          <label
            className="btn btn-ghost btn-xs gap-1"
            title={`只显示${languageLabel}查询词`}
          >
            <input
              type="checkbox"
              className="checkbox checkbox-xs"
              checked={allowedOnly}
              onChange={(event) => setAllowedOnly(event.target.checked)}
            />
            只看{languageLabel}
          </label>
          <button
            type="button"
            className="btn btn-ghost btn-xs"
            onClick={() => setSelected(new Set(visible.map((r) => r.keyword)))}
            disabled={visible.length === 0}
            title={`选中已加载的 ${visible.length} 个查询词`}
          >
            {loadedAll
              ? `全选 ${visible.length} 个`
              : `全选已加载的 ${visible.length}`}
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-xs"
            onClick={() => setSelected(new Set())}
            disabled={selected.size === 0}
          >
            清空
          </button>
        </div>
      </div>

      <label className="flex items-center gap-2 rounded border border-base-300 bg-base-200/40 px-2">
        <Search className="size-3.5 shrink-0 text-base-content/40" />
        <input
          type="text"
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
          placeholder="搜索查询词…"
          className="input input-ghost h-8 w-full px-0 focus:outline-none"
        />
      </label>

      {query.isPending ? (
        <div className="flex justify-center py-6">
          <span className="loading loading-spinner loading-sm" />
        </div>
      ) : query.isError ? (
        <p className="p-4 text-center text-xs text-error">
          读取 Search Console 失败 —— 请确认已连接 GSC 且网络可达。
        </p>
      ) : visible.length === 0 ? (
        <p className="p-4 text-center text-xs text-base-content/50">
          {total === 0 ? "该项目还没有 GSC 查询词数据。" : "没有匹配的查询词。"}
        </p>
      ) : (
        <>
          <div className="max-h-56 overflow-y-auto rounded border border-base-300">
            <table className="table table-zebra table-sm">
              <thead>
                <tr>
                  <th className="w-8"></th>
                  <th>查询词</th>
                  <th className="w-14">语言</th>
                  <th className="w-20 text-right">展示量</th>
                  <th className="w-20 text-right">点击量</th>
                  <th className="w-16 text-right">排名</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((row) => {
                  const isChecked = selected.has(row.keyword);
                  const language = detectKeywordLanguage(row.keyword);
                  const allowed = isKeywordAllowed(
                    row.keyword,
                    keywordLanguages,
                  );
                  const foreign = language !== "english" && !allowed;
                  return (
                    <tr
                      key={row.keyword}
                      className={foreign ? "opacity-70" : ""}
                    >
                      <td>
                        <input
                          type="checkbox"
                          className="checkbox checkbox-xs"
                          checked={isChecked}
                          onChange={() => toggle(row.keyword)}
                        />
                      </td>
                      <td
                        className="max-w-xs truncate text-sm"
                        title={row.keyword}
                      >
                        {row.keyword}
                      </td>
                      <td>
                        {language === "traditional-chinese" && allowed ? (
                          <span
                            className="badge badge-xs border-0 bg-info/15 text-info"
                            title="繁体中文查询词"
                          >
                            繁中
                          </span>
                        ) : foreign ? (
                          <span
                            className="badge badge-xs border-0 bg-warning/15 text-warning"
                            title="非当前站点允许的语言（搜索量与 CPC 无可比性）"
                          >
                            外文
                          </span>
                        ) : (
                          <span className="badge badge-xs border-0 bg-base-200 text-base-content/50">
                            EN
                          </span>
                        )}
                      </td>
                      <td className="text-right font-mono text-xs">
                        {row.impressions.toLocaleString()}
                      </td>
                      <td className="text-right font-mono text-xs">
                        {row.clicks.toLocaleString()}
                      </td>
                      <td className="text-right font-mono text-xs">
                        {row.position > 0 ? row.position.toFixed(1) : "-"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {!loadedAll ? (
            <button
              type="button"
              className="btn btn-ghost btn-xs w-full gap-1"
              onClick={() => void query.fetchNextPage()}
              disabled={query.isFetchingNextPage}
            >
              {query.isFetchingNextPage ? (
                <Loader2 className="size-3 animate-spin" />
              ) : null}
              加载更多（已加载 {rows.length} / {matched}）
            </button>
          ) : null}
        </>
      )}

      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-base-content/60">
          已选 {selected.size} 个
          {hiddenCount > 0
            ? `（已隐藏 ${hiddenCount} 个：非${languageLabel} / 超长）`
            : ""}
          {pluralsRemoved > 0
            ? `（另有 ${pluralsRemoved} 个复数词已在服务端去重）`
            : ""}
          {selected.size > 0 && !loadedAll
            ? `（还有 ${matched - rows.length} 个未加载）`
            : ""}
        </p>
        <div className="flex gap-1.5">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onCancel}
            disabled={isPending}
          >
            返回
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm gap-1"
            onClick={() => onConfirm([...selected])}
            disabled={isPending || selected.size === 0}
          >
            {isPending ? (
              <Loader2 className="size-3 animate-spin" />
            ) : (
              <Check className="size-3" />
            )}
            添加选中的 {selected.size} 个
          </button>
        </div>
      </div>
    </div>
  );
}
