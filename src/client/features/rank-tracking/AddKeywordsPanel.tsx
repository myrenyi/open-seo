import { useMemo, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Check,
  ClipboardList,
  FileSpreadsheet,
  Loader2,
  Search,
  TrendingUp,
  Upload,
} from "lucide-react";
import { addTrackingKeywords } from "@/serverFunctions/rank-tracking";
import { getSavedKeywords } from "@/serverFunctions/keywords";
import {
  MAX_KEYWORDS_PER_CONFIG,
  MAX_TRACKED_KEYWORD_LENGTH,
} from "@/shared/rank-tracking";
import { dedupePluralKeywords } from "@/shared/keyword-plurals";
import {
  isKeywordAllowed,
  keywordLanguageFilterLabel,
} from "@/shared/keyword-language-allowlist";
import {
  isKeywordTooLong,
  partitionByKeywordLength,
} from "@/shared/keyword-length";
import { getStandardErrorMessage } from "@/client/lib/error-messages";
import {
  parseKeywordCsv,
  parseKeywordLines,
} from "@/client/features/saved-keywords/keywordImport";
import { GscQueryPicker } from "./GscQueryPicker";

/** How many keywords one add request may carry. */
const MAX_ADD_KEYWORDS = MAX_KEYWORDS_PER_CONFIG;

/** How many saved keywords the picker loads in one go. Sites with thousands
 *  of saved queries need the search box to reach the rest. */
const SAVED_PICKER_PAGE_SIZE = 500;

/** The ways keywords can be brought into a rank tracker. */
type ImportTab = "manual" | "csv" | "saved" | "gsc";

const TABS: {
  id: ImportTab;
  label: string;
  hint: string;
  icon: typeof ClipboardList;
}[] = [
  {
    id: "manual",
    label: "手动输入 / 粘贴",
    hint: "每行一个关键词，也可直接从表格粘贴",
    icon: ClipboardList,
  },
  {
    id: "csv",
    label: "导入 CSV 文件",
    hint: "选择 .csv 文件，自动解析关键词列",
    icon: FileSpreadsheet,
  },
  {
    id: "saved",
    label: "从已保存关键词导入",
    hint: "批量勾选本项目已保存的关键词",
    icon: Upload,
  },
  {
    id: "gsc",
    label: "从 GSC 热门查询导入",
    hint: "按 Search Console 展示量排序，直接挑选",
    icon: TrendingUp,
  },
];

export function AddKeywordsPanel({
  configId,
  projectId,
  keywordLanguages,
  onSuccess,
  onCancel,
}: {
  configId: string;
  projectId: string;
  /** Keyword language allowlist for this tracker ("en" or "en,zh-TW"). */
  keywordLanguages: string;
  onSuccess: (result: { added: number; checkTriggered: boolean }) => void;
  onCancel: () => void;
}) {
  const [tab, setTab] = useState<ImportTab>("manual");
  const [keywordInput, setKeywordInput] = useState("");
  const [csvNote, setCsvNote] = useState<string | null>(null);
  const [csvFileName, setCsvFileName] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const parsedKeywords = useMemo(
    () => parseKeywordLines(keywordInput),
    [keywordInput],
  );
  const languageLabel = keywordLanguageFilterLabel(keywordLanguages);

  const mutation = useMutation({
    mutationFn: (kws: string[]) =>
      addTrackingKeywords({ data: { projectId, configId, keywords: kws } }),
    onSuccess: (result) => {
      setKeywordInput("");
      setCsvNote(null);
      setCsvFileName(null);
      // Singular/plural duplicates are reconciled server-side; say what
      // happened so a silently dropped keyword is not a mystery.
      if (
        result.removed > 0 ||
        result.skipped > 0 ||
        result.blockedByLanguage > 0
      ) {
        toast.success(
          `已添加 ${result.added} 个关键词` +
            (result.removed > 0
              ? `，移除 ${result.removed} 个重复复数词`
              : "") +
            (result.skipped > 0
              ? `，跳过 ${result.skipped} 个重复复数词`
              : "") +
            (result.blockedByLanguage > 0
              ? `，跳过 ${result.blockedByLanguage} 个语言不符的词`
              : ""),
        );
      }
      onSuccess(result);
    },
    onError: (error) => {
      toast.error(getStandardErrorMessage(error, "关键词添加失败"));
    },
  });
  const isPending = mutation.isPending;

  const submit = (kws: string[]) => {
    const unique = [...new Set(kws.map((k) => k.trim()).filter(Boolean))];
    if (unique.length === 0) {
      toast.error("请输入关键词");
      return;
    }
    // Over-long rows are dropped instead of failing the whole batch — one
    // pasted sentence should not block the rest.
    const { valid, tooLong } = partitionByKeywordLength(unique);
    if (tooLong.length > 0) {
      toast.warning(
        `已跳过 ${tooLong.length} 个超过 ${MAX_TRACKED_KEYWORD_LENGTH} 字符的关键词`,
      );
    }
    if (valid.length === 0) {
      toast.error(`关键词长度不能超过 ${MAX_TRACKED_KEYWORD_LENGTH} 个字符。`);
      return;
    }
    // Drop keywords outside the tracker's language allowlist before sending —
    // the server enforces the same rule, this just tells the user why.
    const allowedKeywords = valid.filter((keyword) =>
      isKeywordAllowed(keyword, keywordLanguages),
    );
    const blockedByLanguage = valid.length - allowedKeywords.length;
    if (blockedByLanguage > 0) {
      toast.warning(
        `已跳过 ${blockedByLanguage} 个不在允许语言（${languageLabel}）内的关键词`,
      );
    }
    if (allowedKeywords.length === 0) {
      toast.error(`没有可添加的关键词：此站点只允许 ${languageLabel}。`);
      return;
    }
    if (valid.length > MAX_ADD_KEYWORDS) {
      toast.error(`单次最多添加 ${MAX_ADD_KEYWORDS} 个关键词。`);
      return;
    }
    mutation.mutate(allowedKeywords);
  };

  const handleCsv = async (file: File) => {
    const text = await file.text();
    const parsed = parseKeywordCsv(text);
    if (parsed.keywords.length === 0) {
      toast.error("CSV 里没有解析到关键词");
      return;
    }
    setKeywordInput(parsed.keywords.join("\n"));
    setCsvFileName(file.name);
    setCsvNote(
      `解析到 ${parsed.keywords.length} 个关键词` +
        (parsed.skippedRows > 0 ? `，跳过 ${parsed.skippedRows} 行空数据` : ""),
    );
  };

  return (
    <div className="space-y-3">
      {/* Source picker: the import options are the headline, not a footnote. */}
      <div
        role="tablist"
        aria-label="关键词导入方式"
        className="grid gap-2 sm:grid-cols-3"
      >
        {TABS.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              disabled={isPending}
              onClick={() => setTab(item.id)}
              className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-left transition-colors ${
                active
                  ? "border-primary bg-primary/10 ring-1 ring-primary"
                  : "border-base-300 bg-base-100 hover:bg-base-200/60"
              }`}
            >
              <Icon
                className={`mt-0.5 size-4 shrink-0 ${active ? "text-primary" : "text-base-content/50"}`}
              />
              <span className="min-w-0">
                <span className="block text-sm font-medium leading-tight">
                  {item.label}
                </span>
                <span className="mt-0.5 block text-xs leading-tight text-base-content/55">
                  {item.hint}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      {tab === "manual" && (
        <div className="space-y-2">
          <div className="flex gap-2 items-end">
            <textarea
              className="textarea textarea-bordered textarea-sm flex-1"
              rows={5}
              placeholder="输入关键词，每行一个"
              value={keywordInput}
              onChange={(e) => setKeywordInput(e.target.value)}
            />
            <div className="flex flex-col gap-1">
              <button
                className="btn btn-primary btn-sm"
                onClick={() => submit(parsedKeywords)}
                disabled={isPending || !keywordInput.trim()}
              >
                {isPending && <Loader2 className="size-3 animate-spin" />}
                添加
              </button>
              <button className="btn btn-ghost btn-sm" onClick={onCancel}>
                取消
              </button>
            </div>
          </div>
          {parsedKeywords.length > 0 && (
            <p className="text-xs text-base-content/60">
              已识别 {parsedKeywords.length} 个关键词
            </p>
          )}
        </div>
      )}

      {tab === "csv" && (
        <div className="space-y-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void handleCsv(file);
              event.target.value = "";
            }}
          />
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="btn btn-outline btn-sm gap-1"
              onClick={() => fileInputRef.current?.click()}
              disabled={isPending}
            >
              <FileSpreadsheet className="size-3.5" />
              选择 CSV 文件
            </button>
            {csvFileName && (
              <span className="text-xs text-base-content/60">
                {csvFileName}
              </span>
            )}
            <span className="text-xs text-base-content/50">
              支持含 keyword / 关键词 表头的 CSV，也支持无表头文件
            </span>
          </div>
          {csvNote && <p className="text-xs text-base-content/60">{csvNote}</p>}
          {keywordInput.trim() && (
            <div className="flex gap-2 items-end">
              <textarea
                className="textarea textarea-bordered textarea-sm flex-1"
                rows={5}
                value={keywordInput}
                onChange={(e) => setKeywordInput(e.target.value)}
              />
              <div className="flex flex-col gap-1">
                <button
                  className="btn btn-primary btn-sm"
                  onClick={() => submit(parsedKeywords)}
                  disabled={isPending || !keywordInput.trim()}
                >
                  {isPending && <Loader2 className="size-3 animate-spin" />}
                  添加 {parsedKeywords.length} 个
                </button>
                <button className="btn btn-ghost btn-sm" onClick={onCancel}>
                  取消
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === "saved" && (
        <SavedKeywordsPicker
          projectId={projectId}
          keywordLanguages={keywordLanguages}
          isPending={isPending}
          onCancel={() => setTab("manual")}
          onConfirm={(keywords) => submit(keywords)}
        />
      )}

      {tab === "gsc" && (
        <GscQueryPicker
          projectId={projectId}
          keywordLanguages={keywordLanguages}
          isPending={isPending}
          onCancel={() => setTab("manual")}
          onConfirm={(keywords) => submit(keywords)}
        />
      )}
    </div>
  );
}

/** Bulk-picks from the project's saved keywords to seed a rank tracker. */
function SavedKeywordsPicker({
  projectId,
  keywordLanguages,
  isPending,
  onCancel,
  onConfirm,
}: {
  projectId: string;
  keywordLanguages: string;
  isPending: boolean;
  onCancel: () => void;
  onConfirm: (keywords: string[]) => void;
}) {
  const [filter, setFilter] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const savedQuery = useQuery({
    queryKey: ["savedKeywords", projectId, "rankPicker"],
    queryFn: () =>
      getSavedKeywords({
        data: { projectId, pageSize: SAVED_PICKER_PAGE_SIZE, page: 1 },
      }),
  });
  const rows = savedQuery.data?.rows ?? [];
  const totalCount = savedQuery.data?.totalCount ?? 0;

  // Same rule as the GSC picker: when a query appears in both singular and
  // plural, keep the singular — tracking both doubles the check cost.
  const withoutPlurals = useMemo(
    () => dedupePluralKeywords(rows.map((row) => String(row.keyword))),
    [rows],
  );
  const pluralKeywords = useMemo(
    () =>
      new Set(
        rows
          .map((row) => String(row.keyword))
          .filter((keyword) => !withoutPlurals.includes(keyword)),
      ),
    [rows, withoutPlurals],
  );

  const visible = useMemo(() => {
    const needle = filter.trim().toLowerCase();
    return rows
      .filter((row) => !pluralKeywords.has(String(row.keyword)))
      .filter((row) => !isKeywordTooLong(String(row.keyword)))
      .filter((row) => isKeywordAllowed(String(row.keyword), keywordLanguages))
      .filter((row) =>
        needle ? String(row.keyword).toLowerCase().includes(needle) : true,
      );
  }, [filter, rows, pluralKeywords, keywordLanguages]);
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
          从已保存关键词选择
          <span className="ml-1.5 text-xs font-normal text-base-content/50">
            共 {totalCount} 个
            {totalCount > rows.length ? `，已加载前 ${rows.length} 个` : ""}
          </span>
        </p>
        <div className="flex gap-1.5">
          <button
            type="button"
            className="btn btn-ghost btn-xs"
            onClick={() => setSelected(new Set(visible.map((r) => r.keyword)))}
            disabled={visible.length === 0}
          >
            全选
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
          placeholder="搜索已保存关键词…"
          className="input input-ghost h-8 w-full px-0 focus:outline-none"
        />
      </label>

      <div className="max-h-48 overflow-y-auto rounded border border-base-300">
        {savedQuery.isLoading ? (
          <div className="flex justify-center py-6">
            <span className="loading loading-spinner loading-sm" />
          </div>
        ) : visible.length === 0 ? (
          <p className="p-4 text-center text-xs text-base-content/50">
            {totalCount === 0 ? "该项目还没有已保存关键词" : "没有匹配的关键词"}
          </p>
        ) : (
          <ul className="divide-y divide-base-300">
            {visible.map((row) => {
              const keyword = String(row.keyword);
              const isChecked = selected.has(keyword);
              return (
                <li key={keyword}>
                  <label className="flex cursor-pointer items-center gap-2 px-2 py-1.5 text-sm hover:bg-base-200/50">
                    <input
                      type="checkbox"
                      className="checkbox checkbox-xs"
                      checked={isChecked}
                      onChange={() => toggle(keyword)}
                    />
                    <span className="truncate">{keyword}</span>
                    {row.searchVolume != null ? (
                      <span className="ml-auto shrink-0 text-xs text-base-content/45">
                        {row.searchVolume}
                      </span>
                    ) : null}
                  </label>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-base-content/60">
          已选 {selected.size} 个
          {selected.size > MAX_ADD_KEYWORDS && (
            <span className="ml-1 text-error">
              单次最多添加 {MAX_ADD_KEYWORDS} 个，请分批选择
            </span>
          )}
          {hiddenCount > 0 && (
            <span className="ml-1 text-base-content/50">
              （已隐藏 {hiddenCount} 个：复数 / 超长 / 语言不符）
            </span>
          )}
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
            disabled={
              isPending ||
              selected.size === 0 ||
              selected.size > MAX_ADD_KEYWORDS
            }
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
