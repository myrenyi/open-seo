import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Info, Loader2 } from "lucide-react";
import { Modal } from "@/client/components/Modal";
import type { RankTrackingConfig } from "@/types/schemas/rank-tracking";
import { domainField, normalizeDomain } from "@/types/schemas/domain";
import {
  DEFAULT_SERP_DEPTH,
  depthToPages,
  pagesToDepth,
  estimateRankCheckCredits,
} from "@/shared/rank-tracking";
import { getLanguageCode } from "@/client/features/keywords/locations";
import {
  SERP_LANGUAGE_OPTIONS,
  getIsoCountryCode,
} from "@/shared/keyword-locations";
import {
  KEYWORD_LANGUAGE_OPTIONS,
  defaultKeywordLanguagesForSerpLanguage,
  normalizeKeywordLanguageOption,
  type KeywordLanguageAllowlist,
} from "@/shared/keyword-language-allowlist";
import { LocationSelect } from "@/client/components/LocationSelect";
import type { ProjectMarket } from "@/client/features/projects/types";
import { useProjectMarket } from "@/client/features/projects/useProjectMarket";
import { SearchTargetingField } from "./SearchTargetingField";
import { KeywordSuggestionStep } from "./KeywordSuggestionStep";
import { useSaveConfigMutations } from "./useSaveConfigMutations";
import { getGscConnection } from "@/serverFunctions/gsc";

type Props = {
  projectId: string;
  existingConfig?: RankTrackingConfig | null;
  onClose: () => void;
  onSaved: (createdConfigId?: string) => void;
  onConfigCreated?: () => void;
};

function initialKeywordLanguages(
  existingConfig: RankTrackingConfig | null | undefined,
  initialMarket: ProjectMarket,
): KeywordLanguageAllowlist {
  return normalizeKeywordLanguageOption(
    existingConfig?.keywordLanguages ??
      defaultKeywordLanguagesForSerpLanguage(
        existingConfig?.languageCode ?? initialMarket.languageCode,
      ),
  );
}

export function RankTrackingConfigModal({
  projectId,
  existingConfig,
  onClose,
  onSaved,
  onConfigCreated,
}: Props) {
  const projectMarket = useProjectMarket(projectId);

  if (!existingConfig && !projectMarket) {
    return (
      <Modal
        maxWidth="max-w-lg"
        onClose={onClose}
        labelledBy="rank-config-modal-title"
      >
        <h2 id="rank-config-modal-title" className="sr-only">
          添加域名
        </h2>
        <div className="flex min-h-40 items-center justify-center">
          <Loader2 className="size-5 animate-spin text-base-content/50" />
        </div>
      </Modal>
    );
  }

  return (
    <RankTrackingConfigModalContent
      projectId={projectId}
      existingConfig={existingConfig}
      initialMarket={existingConfig ?? projectMarket!}
      onClose={onClose}
      onSaved={onSaved}
      onConfigCreated={onConfigCreated}
    />
  );
}

function RankTrackingConfigModalContent({
  projectId,
  existingConfig,
  initialMarket,
  onClose,
  onSaved,
  onConfigCreated,
}: Props & { initialMarket: ProjectMarket }) {
  const isEdit = !!existingConfig;
  const [step, setStep] = useState<"config" | "keywords">("config");
  const [domain, setDomain] = useState(existingConfig?.domain ?? "");
  // Both devices by default so nothing is dropped silently; the
  // single-device options stay available for anyone who wants them.
  const [devices, setDevices] = useState<"both" | "desktop" | "mobile">(
    existingConfig?.devices ?? "both",
  );
  const [locationCode, setLocationCode] = useState(
    existingConfig?.locationCode ?? initialMarket.locationCode,
  );
  const [languageCode, setLanguageCode] = useState(
    existingConfig?.languageCode ?? initialMarket.languageCode,
  );
  const [keywordLanguages, setKeywordLanguages] =
    useState<KeywordLanguageAllowlist>(
      initialKeywordLanguages(existingConfig, initialMarket),
    );
  // Until the user picks a keyword language by hand, keep the filter in step
  // with the SERP language (zh-TW -> English + Traditional Chinese).
  const [keywordLanguagesTouched, setKeywordLanguagesTouched] = useState(false);
  const handleSerpLanguageChange = (nextLanguage: string) => {
    setLanguageCode(nextLanguage);
    if (!keywordLanguagesTouched) {
      setKeywordLanguages(
        defaultKeywordLanguagesForSerpLanguage(nextLanguage),
      );
    }
  };
  const [serpDepth, setSerpDepth] = useState(
    existingConfig?.serpDepth ?? DEFAULT_SERP_DEPTH,
  );
  const [schedule, setSchedule] = useState<
    RankTrackingConfig["scheduleInterval"]
  >(existingConfig?.scheduleInterval ?? "manual");
  const [sampleCount, setSampleCount] = useState(
    existingConfig?.sampleCount ?? 1,
  );
  // Matching scope: "domain" keeps the default (the domain plus every one of
  // its subdomains); "host" narrows it to one exact hostname.
  const [hostScope, setHostScope] = useState<"domain" | "host">(
    existingConfig?.hostFilter ? "host" : "domain",
  );
  const [hostFilter, setHostFilter] = useState(
    existingConfig?.hostFilter ?? "",
  );
  const [targetingMode, setTargetingMode] = useState<"national" | "local">(
    existingConfig?.locationName ? "local" : "national",
  );
  const [locationName, setLocationName] = useState<string | undefined>(
    existingConfig?.locationName ?? undefined,
  );
  const [createdConfigId, setCreatedConfigId] = useState<string | null>(null);

  const selectedCountryCode = useMemo(
    () => getIsoCountryCode(locationCode),
    [locationCode],
  );

  const { createMutation, updateMutation } = useSaveConfigMutations({
    projectId,
    existingConfig,
    fields: {
      devices,
      serpDepth,
      locationCode,
      languageCode,
      targetingMode,
      locationName,
      schedule,
      sampleCount,
      keywordLanguages,
    },
    onCreated: (configId) => {
      setCreatedConfigId(configId);
      onConfigCreated?.();
      setStep("keywords");
    },
    onUpdated: () => onSaved(),
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isPending) return;
    if (!domain.trim()) {
      toast.error("请输入域名");
      return;
    }
    if (targetingMode === "local" && !locationName) {
      toast.error("请选择用于本地定向的城市或地区");
      return;
    }
    const parsedDomain = domainField.safeParse(domain);
    if (!parsedDomain.success) {
      toast.error("请输入有效域名");
      return;
    }
    setDomain(parsedDomain.data);
    const finalHostFilter =
      hostScope === "host"
        ? hostFilter.trim().toLowerCase() || `www.${parsedDomain.data}`
        : null;
    if (finalHostFilter && !finalHostFilter.includes(".")) {
      toast.error("主机名格式不正确，请填写类似 www.example.com 的完整主机名");
      return;
    }
    if (isEdit) {
      updateMutation.mutate({
        domain: parsedDomain.data,
        hostFilter: finalHostFilter,
      });
    } else {
      createMutation.mutate({
        domain: parsedDomain.data,
        hostFilter: finalHostFilter,
      });
    }
  };

  const project = useProjectMarket(projectId);
  const gscConnectionQuery = useQuery({
    queryKey: ["gscConnection", projectId],
    queryFn: () => getGscConnection({ data: { projectId } }),
  });

  // Domains the user can pick without typing: the project's own domain and
  // the Search Console property bound to it.
  const domainSuggestions = useMemo(() => {
    const suggestions: { value: string; label: string }[] = [];
    const seen = new Set<string>();
    const push = (value: string | null | undefined, label: string) => {
      if (!value) return;
      let normalized: string;
      try {
        normalized = normalizeDomain(value);
      } catch {
        return;
      }
      if (seen.has(normalized)) return;
      seen.add(normalized);
      suggestions.push({ value: normalized, label });
    };

    push(
      project?.domain,
      `项目域名${project?.domain ? `（${project.domain}）` : ""}`,
    );
    const siteUrl = gscConnectionQuery.data?.siteUrl;
    if (siteUrl) {
      const host = siteUrl.startsWith("sc-domain:")
        ? siteUrl.slice("sc-domain:".length)
        : siteUrl;
      push(host, `Search Console 站点（${siteUrl}）`);
    }
    return suggestions;
  }, [gscConnectionQuery.data?.siteUrl, project?.domain]);

  const handleDomainBlur = () => {
    try {
      setDomain(normalizeDomain(domain));
    } catch {
      // Keep invalid partial input editable; submit validation will show the error.
    }
  };

  const isPending = createMutation.isPending || updateMutation.isPending;

  if (step === "keywords" && createdConfigId) {
    const closeKeywordStep = () => onSaved(createdConfigId);

    return (
      <Modal
        maxWidth="max-w-3xl"
        onClose={closeKeywordStep}
        labelledBy="keyword-suggestions-title"
      >
        <KeywordSuggestionStep
          configId={createdConfigId}
          projectId={projectId}
          domain={domain}
          locationCode={locationCode}
          keywordLanguages={keywordLanguages}
          onDone={(id) => onSaved(id)}
          onClose={closeKeywordStep}
        />
      </Modal>
    );
  }

  return (
    <Modal
      maxWidth="max-w-lg"
      onClose={onClose}
      labelledBy="rank-config-modal-title"
    >
      <h2 id="rank-config-modal-title" className="text-lg font-semibold pr-8">
        {isEdit ? "编辑域名配置" : "添加域名"}
      </h2>

      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <div className="form-control">
          <label className="label">
            <span className="label-text font-medium">目标域名</span>
          </label>
          <input
            type="text"
            list="rank-tracking-domain-suggestions"
            placeholder="example.com"
            className="input input-bordered w-full"
            value={domain}
            onChange={(e) => setDomain(e.target.value)}
            onBlur={handleDomainBlur}
          />
          <datalist id="rank-tracking-domain-suggestions">
            {domainSuggestions.map((suggestion) => (
              <option key={suggestion.value} value={suggestion.value}>
                {suggestion.label}
              </option>
            ))}
          </datalist>
          {domainSuggestions.length > 0 ? (
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-base-content/50">
                从项目中选择：
              </span>
              {domainSuggestions.map((suggestion) => (
                <button
                  key={suggestion.value}
                  type="button"
                  className="badge badge-sm badge-outline cursor-pointer hover:badge-primary"
                  onClick={() => setDomain(suggestion.value)}
                >
                  {suggestion.label}
                </button>
              ))}
            </div>
          ) : null}
        </div>

        <div className="form-control">
          <label className="label">
            <span className="label-text font-medium">国家</span>
          </label>
          <LocationSelect
            value={locationCode}
            onChange={(newLocationCode) => {
              setLocationCode(newLocationCode);
              handleSerpLanguageChange(getLanguageCode(newLocationCode));
              // A picked city belongs to the previous country.
              setLocationName(undefined);
            }}
          />
        </div>

        <SearchTargetingField
          mode={targetingMode}
          onModeChange={setTargetingMode}
          locationName={locationName}
          onLocationNameChange={setLocationName}
          countryCode={selectedCountryCode}
        />

        <div className="form-control">
          <label className="label">
            <span className="label-text font-medium">语言</span>
          </label>
          <select
            className="select select-bordered w-full"
            value={languageCode}
            onChange={(e) => handleSerpLanguageChange(e.target.value)}
          >
            {SERP_LANGUAGE_OPTIONS.map((language) => (
              <option key={language.code} value={language.code}>
                {language.label}
              </option>
            ))}
          </select>
          <div className="mt-1.5 text-xs text-base-content/50">
            默认使用该国家的语言。任何语言都可以在任意国家追踪 ——
            请选择你的客户实际使用的语言。
          </div>
        </div>

        <div className="form-control">
          <label className="label">
            <span className="label-text font-medium">关键词语言</span>
          </label>
          <select
            className="select select-bordered w-full"
            value={keywordLanguages}
            onChange={(e) => {
              setKeywordLanguages(
                normalizeKeywordLanguageOption(e.target.value),
              );
              setKeywordLanguagesTouched(true);
            }}
          >
            {KEYWORD_LANGUAGE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <div className="mt-1.5 text-xs text-base-content/50">
            英文站保持「仅英文」；繁体中文站选「英文 +
            繁体中文」。简体中文、日文、德文等其他语言一律屏蔽，添加关键词时也会自动跳过。
          </div>
        </div>

        <div className="form-control">
          <label className="label">
            <span className="label-text font-medium">设备</span>
          </label>
          <select
            className="select select-bordered w-full"
            value={devices}
            onChange={(e) => {
              const value = e.target.value;
              if (
                value === "both" ||
                value === "desktop" ||
                value === "mobile"
              ) {
                setDevices(value);
              }
            }}
          >
            <option value="both">桌面端 + 移动端</option>
            <option value="desktop">仅桌面端</option>
            <option value="mobile">仅移动端</option>
          </select>
          <div className="mt-1.5 text-xs text-base-content/50">
            默认两种设备都追：每个词每次检查消耗 2
            倍积分，但桌面端和移动端的排名 都能看到。只追一端可以省一半积分。
          </div>
          {devices === "both" && (
            <div className="mt-1.5 flex items-start gap-1.5 text-xs text-info">
              <Info className="size-3.5 shrink-0 mt-0.5" />
              <span>同时追踪两种设备时，每次关键词检查会消耗 2 倍积分</span>
            </div>
          )}
        </div>

        <div className="form-control">
          <label className="label">
            <span className="label-text font-medium">检查频率</span>
          </label>
          <select
            className="select select-bordered w-full"
            value={schedule}
            onChange={(e) => {
              const value = e.target.value;
              if (
                value === "daily" ||
                value === "weekly" ||
                value === "monthly" ||
                value === "manual"
              ) {
                setSchedule(value);
              }
            }}
          >
            <option value="daily">每天</option>
            <option value="weekly">每周</option>
            <option value="monthly">每月（月末）</option>
            <option value="manual">仅手动</option>
          </select>
          {schedule === "daily" && (
            <div className="mt-1.5 flex items-start gap-1.5 text-xs text-warning">
              <Info className="size-3.5 shrink-0 mt-0.5" />
              <span>每天检查比每周消耗多 7 倍积分</span>
            </div>
          )}
        </div>

        <div className="form-control">
          <label className="label">
            <span className="label-text font-medium">搜索深度</span>
          </label>
          <select
            className="select select-bordered w-full"
            value={depthToPages(serpDepth)}
            onChange={(e) => setSerpDepth(pagesToDepth(Number(e.target.value)))}
          >
            {Array.from({ length: 10 }, (_, i) => i + 1).map((pages) => (
              <option key={pages} value={pages}>
                {pages} 页（前 {pages * 10} 条结果）
              </option>
            ))}
          </select>
          <div className="mt-1.5 text-xs text-base-content/50">
            10 页的成本约为 1 页的 8 倍
          </div>
        </div>

        <div className="form-control">
          <label className="label">
            <span className="label-text font-medium">复采次数</span>
          </label>
          <select
            className="select select-bordered w-full"
            value={sampleCount}
            onChange={(e) => setSampleCount(Number(e.target.value))}
          >
            {[1, 2, 3, 4, 5].map((count) => (
              <option key={count} value={count}>
                {count} 次{count === 1 ? "（默认，最快）" : ""}
              </option>
            ))}
          </select>
          <div className="mt-1.5 text-xs text-base-content/50">
            Google 对同一个词会返回多套结果页（本地版、语言聚簇版等），单次查询
            有时恰好不含你的站点。开多次时，系统会重复查询并取其中
            <strong>最好的名次</strong>
            。只对没命中的词加查，所以成本只按实际多查的次数增加。
          </div>
        </div>

        <div className="form-control">
          <label className="label">
            <span className="label-text font-medium">匹配范围</span>
          </label>
          <select
            className="select select-bordered w-full"
            value={hostScope}
            onChange={(e) =>
              setHostScope(e.target.value === "host" ? "host" : "domain")
            }
          >
            <option value="domain">整个域名（含所有子域）</option>
            <option value="host">仅指定主机名</option>
          </select>
          {hostScope === "host" ? (
            <input
              type="text"
              className="input input-bordered w-full mt-2"
              value={hostFilter}
              placeholder={`www.${domain || "example.com"}`}
              onChange={(e) => setHostFilter(e.target.value)}
            />
          ) : null}
          <div className="mt-1.5 text-xs text-base-content/50">
            {hostScope === "host"
              ? "只把这个主机名的结果算作你的排名；域名下的其他站点（de.、fil. 等子站）一律不计。"
              : "默认：域名本身和它的所有子站都算作你的排名。"}
          </div>
        </div>

        {(() => {
          // Scheduled checks run through the cheaper task queue; manual
          // configs only ever pay the live price.
          const { costUsd: costPerKeyword } = estimateRankCheckCredits(
            1,
            devices,
            serpDepth,
            schedule === "manual" ? "live" : "queued",
            sampleCount,
          );
          const checksPerMonth =
            schedule === "daily" ? 30 : schedule === "weekly" ? 4 : 1;
          return (
            <div className="rounded-lg bg-base-200/50 px-3 py-2.5 text-xs text-base-content/70 space-y-0.5">
              <div>
                <span className="font-mono font-semibold text-base-content">
                  ~${costPerKeyword.toFixed(4)}
                </span>{" "}
                每个关键词每次检查
              </div>
              {sampleCount > 1 ? (
                <div>
                  复采 {sampleCount} 次：没找到的词会再查，最坏情况每个词花到{" "}
                  <span className="font-mono font-semibold text-base-content">
                    ~${(costPerKeyword * sampleCount).toFixed(4)}
                  </span>
                </div>
              ) : null}
              {schedule !== "manual" && (
                <div>
                  50 个关键词每月约需{" "}
                  <span className="font-mono font-semibold text-base-content">
                    ~${(costPerKeyword * 50 * checksPerMonth).toFixed(2)}
                  </span>
                </div>
              )}
            </div>
          );
        })()}

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onClose}
          >
            取消
          </button>
          <button
            type="submit"
            className="btn btn-primary btn-sm"
            disabled={isPending || !domain.trim()}
          >
            {isPending && <Loader2 className="size-3.5 animate-spin" />}
            {isEdit ? "保存修改" : "添加域名"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
