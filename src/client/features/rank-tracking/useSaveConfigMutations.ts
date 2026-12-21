import { toast } from "sonner";
import { useMutation } from "@tanstack/react-query";
import {
  createRankTrackingConfig,
  updateRankTrackingConfig,
} from "@/serverFunctions/rank-tracking";
import { getStandardErrorMessage } from "@/client/lib/error-messages";
import { captureClientEvent } from "@/client/lib/posthog";
import type { RankTrackingConfig } from "@/types/schemas/rank-tracking";
import type { KeywordLanguageAllowlist } from "@/shared/keyword-language-allowlist";

type ConfigFields = {
  devices: "both" | "desktop" | "mobile";
  serpDepth: number;
  locationCode: number;
  languageCode: string;
  targetingMode: "national" | "local";
  locationName: string | undefined;
  schedule: RankTrackingConfig["scheduleInterval"];
  /** How many times a keyword is sampled when the first result set misses it. */
  sampleCount: number;
  /** Comma-separated keyword language allowlist ("en" or "en,zh-TW"). */
  keywordLanguages: KeywordLanguageAllowlist;
};

export function useSaveConfigMutations(input: {
  projectId: string;
  existingConfig?: RankTrackingConfig | null;
  fields: ConfigFields;
  onCreated: (configId: string) => void;
  onUpdated: () => void;
}) {
  const { projectId, existingConfig, fields, onCreated, onUpdated } = input;
  const common = {
    devices: fields.devices,
    serpDepth: fields.serpDepth,
    locationCode: fields.locationCode,
    languageCode: fields.languageCode,
    scheduleInterval: fields.schedule,
    sampleCount: fields.sampleCount,
    keywordLanguages: fields.keywordLanguages,
  };

  const createMutation = useMutation({
    mutationFn: (payload: { domain: string; hostFilter: string | null }) =>
      createRankTrackingConfig({
        data: {
          projectId,
          domain: payload.domain,
          ...common,
          hostFilter: payload.hostFilter,
          locationName:
            fields.targetingMode === "local" ? fields.locationName : undefined,
        },
      }),
    onSuccess: (result) => {
      captureClientEvent("rank_tracking:config_create");
      toast.success("已添加域名用于排名追踪");
      onCreated(result.id);
    },
    onError: (error) => {
      toast.error(getStandardErrorMessage(error, "保存配置失败"));
    },
  });

  const updateMutation = useMutation({
    mutationFn: (payload: { domain: string; hostFilter: string | null }) =>
      updateRankTrackingConfig({
        data: {
          projectId,
          configId: existingConfig!.id,
          domain: payload.domain,
          ...common,
          hostFilter: payload.hostFilter,
          // null clears a previously-set local target; undefined would leave
          // the old location_name in the DB and silently keep city targeting.
          locationName:
            fields.targetingMode === "local" ? fields.locationName : null,
        },
      }),
    onSuccess: () => {
      captureClientEvent("rank_tracking:config_update");
      toast.success("Configuration updated");
      onUpdated();
    },
    onError: (error) => {
      toast.error(getStandardErrorMessage(error, "更新配置失败"));
    },
  });

  return { createMutation, updateMutation };
}
