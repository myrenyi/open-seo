import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { FileUp, Loader2, Plus, X } from "lucide-react";
import { Modal } from "@/client/components/Modal";
import { getStandardErrorMessage } from "@/client/lib/error-messages";
import {
  MAX_IMPORT_KEYWORDS,
  parseKeywordCsv,
  parseKeywordLines,
  parseTagCell,
} from "@/client/features/saved-keywords/keywordImport";
import { saveKeywords } from "@/serverFunctions/keywords";
import { getProjects } from "@/serverFunctions/projects";
import {
  addTrackingKeywords,
  createRankTrackingConfig,
  getRankTrackingConfigs,
} from "@/serverFunctions/rank-tracking";

type ImportMode = "single" | "bulk" | "csv";

export function AddKeywordsModal({
  projectId,
  onClose,
}: {
  projectId: string;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [mode, setMode] = React.useState<ImportMode>("single");
  const [singleInput, setSingleInput] = React.useState("");
  const [picked, setPicked] = React.useState<string[]>([]);
  const [bulkText, setBulkText] = React.useState("");
  const [csvText, setCsvText] = React.useState("");
  const [csvFileName, setCsvFileName] = React.useState<string | null>(null);
  const [csvSkipped, setCsvSkipped] = React.useState(0);
  const [tagText, setTagText] = React.useState("");
  const [alsoTrack, setAlsoTrack] = React.useState(false);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const projectQuery = useQuery({
    queryKey: ["projects"],
    queryFn: () => getProjects(),
  });
  const project = React.useMemo(
    () => projectQuery.data?.find((item) => item.id === projectId) ?? null,
    [projectId, projectQuery.data],
  );

  const bulkKeywords = React.useMemo(
    () => parseKeywordLines(bulkText),
    [bulkText],
  );
  const csv = React.useMemo(() => parseKeywordCsv(csvText), [csvText]);
  const tags = React.useMemo(() => parseTagCell(tagText), [tagText]);

  const keywords = React.useMemo(() => {
    if (mode === "single") return picked;
    if (mode === "bulk") return bulkKeywords;
    return csv.keywords;
  }, [bulkKeywords, csv.keywords, mode, picked]);

  const addSingle = () => {
    const keyword = singleInput.trim();
    if (!keyword) return;
    if (picked.some((item) => item.toLowerCase() === keyword.toLowerCase())) {
      toast.error("该关键词已添加");
      return;
    }
    setPicked((current) => [...current, keyword]);
    setSingleInput("");
  };

  const handleFile = async (file: File) => {
    const text = await file.text();
    setCsvText(text);
    setCsvFileName(file.name);
    setCsvSkipped(parseKeywordCsv(text).skippedRows);
  };

  const importMutation = useMutation({
    mutationFn: async () => {
      const list = keywords.slice(0, MAX_IMPORT_KEYWORDS);
      await saveKeywords({
        data: {
          projectId,
          keywords: list,
          tags: tags.length > 0 ? tags : undefined,
        },
      });
      if (alsoTrack) {
        await trackKeywords(projectId, list, project?.domain ?? null);
      }
      return list.length;
    },
    onSuccess: async (count) => {
      await queryClient.invalidateQueries({
        queryKey: ["savedKeywords", projectId],
      });
      await queryClient.invalidateQueries({ queryKey: ["projects"] });
      toast.success(`已添加 ${count} 个关键词`);
      onClose();
    },
    onError: (error) =>
      toast.error(getStandardErrorMessage(error, "关键词导入失败")),
  });

  const isPending = importMutation.isPending;
  const isOverLimit = keywords.length > MAX_IMPORT_KEYWORDS;
  const canSubmit = keywords.length > 0 && !isPending && !isOverLimit;

  const tabs: { id: ImportMode; label: string }[] = [
    { id: "single", label: "手动添加" },
    { id: "bulk", label: "批量粘贴" },
    { id: "csv", label: "CSV 导入" },
  ];

  return (
    <Modal
      maxWidth="max-w-2xl"
      onClose={isPending ? undefined : onClose}
      labelledBy="add-keywords-title"
    >
      <div className="space-y-4">
        <div>
          <h2 id="add-keywords-title" className="text-lg font-semibold">
            添加关键词
          </h2>
          <p className="mt-1 text-sm text-base-content/60">
            添加到当前项目
            {project?.domain ? `（${project.domain}）` : ""}
            。导入本身不消耗积分， 之后可在「操作 →
            更新关键词统计」拉取搜索量、难度和 CPC。
          </p>
        </div>

        <div role="tablist" className="tabs tabs-border w-full">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={mode === tab.id}
              className={`tab flex-1 ${mode === tab.id ? "tab-active" : ""}`}
              onClick={() => setMode(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {mode === "single" ? (
          <div className="space-y-3">
            <div className="flex gap-2">
              <input
                type="text"
                value={singleInput}
                onChange={(event) => setSingleInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    addSingle();
                  }
                }}
                placeholder="输入一个关键词后回车"
                className="input input-bordered flex-1"
                autoFocus
              />
              <button
                type="button"
                className="btn btn-primary btn-sm gap-1"
                onClick={addSingle}
                disabled={!singleInput.trim()}
              >
                <Plus className="size-4" />
                添加
              </button>
            </div>
            {picked.length > 0 ? (
              <ul className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto">
                {picked.map((keyword) => (
                  <li
                    key={keyword}
                    className="flex items-center gap-1 rounded-full bg-base-300/70 px-2.5 py-1 text-xs"
                  >
                    {keyword}
                    <button
                      type="button"
                      className="text-base-content/50 hover:text-error"
                      aria-label={`移除 ${keyword}`}
                      onClick={() =>
                        setPicked((current) =>
                          current.filter((item) => item !== keyword),
                        )
                      }
                    >
                      <X className="size-3" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}

        {mode === "bulk" ? (
          <div className="space-y-2">
            <textarea
              className="textarea textarea-bordered w-full font-mono text-sm"
              rows={8}
              placeholder={
                "每行一个关键词，例如：\nhospital bed manufacturer\nmedical trolley"
              }
              value={bulkText}
              onChange={(event) => setBulkText(event.target.value)}
            />
            <p className="text-xs text-base-content/50">
              支持每行一个，也支持从表格复制的一行多个（用逗号分隔）。
            </p>
          </div>
        ) : null}

        {mode === "csv" ? (
          <div className="space-y-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void handleFile(file);
                event.target.value = "";
              }}
            />
            <button
              type="button"
              className="btn btn-outline btn-sm gap-1.5"
              onClick={() => fileInputRef.current?.click()}
            >
              <FileUp className="size-4" />
              选择 CSV 文件
            </button>
            {csvFileName ? (
              <p className="text-sm text-base-content/70">
                {csvFileName} · 解析到 {csv.keywords.length} 个关键词
                {csv.tags.length > 0 ? ` · 标签：${csv.tags.join("、")}` : ""}
                {csvSkipped > 0 ? ` · 跳过 ${csvSkipped} 行空数据` : ""}
              </p>
            ) : (
              <p className="text-xs text-base-content/50">
                支持有表头（keyword, tags）或直接每行一个关键词的 CSV。
              </p>
            )}
          </div>
        ) : null}

        <label className="flex flex-col gap-1.5 text-sm">
          <span className="font-medium">标签（可选，逗号分隔）</span>
          <input
            type="text"
            value={tagText}
            onChange={(event) => setTagText(event.target.value)}
            placeholder="medical, 重点客户"
            className="input input-bordered w-full"
          />
        </label>

        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            className="checkbox checkbox-sm mt-0.5"
            checked={alsoTrack}
            onChange={(event) => setAlsoTrack(event.target.checked)}
          />
          <span>
            同时加入排名跟踪
            <span className="block text-xs text-base-content/50">
              用当前项目域名创建（复用）跟踪配置并加入这些词。排名检查会消耗积分。
            </span>
          </span>
        </label>

        <div className="flex items-center justify-between gap-3">
          <p className="text-xs text-base-content/60">
            将添加{" "}
            <span className="font-medium text-base-content">
              {keywords.length}
            </span>{" "}
            个关键词
            {isOverLimit ? (
              <span className="text-error">
                ，超过单次上限 {MAX_IMPORT_KEYWORDS}，请分批导入
              </span>
            ) : null}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={onClose}
              disabled={isPending}
            >
              取消
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm gap-1"
              onClick={() => importMutation.mutate()}
              disabled={!canSubmit}
            >
              {isPending ? <Loader2 className="size-4 animate-spin" /> : null}
              导入
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}

/** Adds the imported keywords to a rank tracker for the project domain,
 *  creating the config when the project has none yet. */
async function trackKeywords(
  projectId: string,
  keywords: string[],
  projectDomain: string | null,
) {
  if (!projectDomain) return;
  const configs = await getRankTrackingConfigs({ data: { projectId } });
  const existing = configs.find((config) => config.domain === projectDomain);
  let configId = existing?.id;
  if (!configId) {
    const created = await createRankTrackingConfig({
      data: {
        projectId,
        domain: projectDomain,
        serpDepth: 20,
      },
    });
    configId = created.id;
  }
  await addTrackingKeywords({ data: { projectId, configId, keywords } });
}
