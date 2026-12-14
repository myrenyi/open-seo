import { Loader2, Zap } from "lucide-react";
import { Modal } from "@/client/components/Modal";
import type { RankTrackingConfig } from "@/types/schemas/rank-tracking";
import {
  estimateRankCheckCredits,
  devicesCount,
  KEYWORDS_PER_BATCH,
  SECONDS_PER_BATCH,
} from "@/shared/rank-tracking";

export function CheckConfirmModal({
  keywordCount,
  devices,
  serpDepth,
  sampleCount = 1,
  isPending,
  onRunNow,
  onCancel,
}: {
  keywordCount: number;
  devices: RankTrackingConfig["devices"];
  serpDepth: number;
  /** How many times a keyword may be resampled when it is not found. */
  sampleCount?: number;
  isPending: boolean;
  onRunNow: () => void;
  onCancel: () => void;
}) {
  // Worst case: every keyword takes every sampling round.
  const { costUsd } = estimateRankCheckCredits(
    keywordCount,
    devices,
    serpDepth,
    "live",
    sampleCount,
  );
  const dc = devicesCount(devices);
  const totalChecks = keywordCount * dc;
  const liveTime =
    Math.ceil(totalChecks / KEYWORDS_PER_BATCH) * SECONDS_PER_BATCH;

  return (
    <Modal
      maxWidth="max-w-md"
      onClose={onCancel}
      labelledBy="rank-check-confirm-title"
    >
      <div>
        <h3 id="rank-check-confirm-title" className="text-lg font-semibold">
          检查 {keywordCount} 个关键词
        </h3>
        <p className="text-sm text-base-content/60 mt-1">
          {keywordCount} 个关键词 &times; {dc} 个设备 = {totalChecks} 次 SERP 检查
          {sampleCount > 1
            ? `（没找到的词最多再采 ${sampleCount - 1} 次，最坏情况 ${totalChecks * sampleCount} 次）`
            : ""}
        </p>
      </div>

      <button
        className="flex w-full items-center gap-4 rounded-xl border-2 border-base-300 p-4 text-left transition-colors hover:border-primary hover:bg-primary/5"
        onClick={onRunNow}
        disabled={isPending}
      >
        <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10">
          <Zap className="size-5 text-primary" />
        </div>
        <div className="flex-1">
          <p className="font-medium">立即检查</p>
          <p className="text-xs text-base-content/60">
            预计耗时约
            {liveTime < 60 ? `${liveTime} 秒` : `${Math.ceil(liveTime / 60)} 分钟`}
          </p>
        </div>
        <div className="text-right">
          <p className="font-mono font-semibold">~${costUsd.toFixed(2)}</p>
          {isPending && <Loader2 className="size-3 animate-spin ml-auto" />}
        </div>
      </button>

      <button className="btn btn-ghost btn-sm self-center" onClick={onCancel}>
        取消
      </button>
    </Modal>
  );
}
