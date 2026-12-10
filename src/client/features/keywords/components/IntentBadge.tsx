import { createPortal } from "react-dom";
import type { KeywordIntent } from "@/types/keywords";
import { FloatingTooltip, useFloatingTooltip } from "./FloatingTooltip";

const COLORS: Record<KeywordIntent, string> = {
  informational: "border-info/30 bg-info/15 text-info",
  commercial: "border-warning/35 bg-warning/20 text-warning",
  transactional: "border-success/30 bg-success/15 text-success",
  navigational: "border-primary/30 bg-primary/15 text-primary",
  unknown: "border-base-300 bg-base-200 text-base-content/60",
};

const SHORT_LABELS: Record<KeywordIntent, string> = {
  informational: "资讯",
  commercial: "商业",
  transactional: "交易",
  navigational: "导航",
  unknown: "?",
};

/** Full intent labels, shared with the keyword filters so both stay in sync. */
export const INTENT_LABELS: Record<KeywordIntent, string> = {
  informational: "资讯型",
  commercial: "商业型",
  transactional: "交易型",
  navigational: "导航型",
  unknown: "未知",
};

const DESCRIPTIONS: Record<
  KeywordIntent,
  { label: string; description: string }
> = {
  informational: {
    label: INTENT_LABELS.informational,
    description:
      "搜索者希望获取信息或答案。适用于教程、指南以及轻对比类的科普内容。",
  },
  commercial: {
    label: INTENT_LABELS.commercial,
    description:
      "搜索者正在比较购买前的选项。可视为购买意图，适合对比页、替代方案页和产品导向页面。",
  },
  transactional: {
    label: INTENT_LABELS.transactional,
    description:
      "搜索者已准备好执行操作，通常是购买。应优先提供清晰的优惠、价格、试用或转化路径。",
  },
  navigational: {
    label: INTENT_LABELS.navigational,
    description:
      "搜索者在寻找某个特定站点、品牌或页面。此类查询通常需要与目标落地页高度匹配。",
  },
  unknown: {
    label: INTENT_LABELS.unknown,
    description:
      "该关键词暂无可用的搜索意图数据，请勿仅凭此标签制定内容策略。",
  },
};

export function IntentBadge({ intent }: { intent: KeywordIntent }) {
  const tooltip = useFloatingTooltip<HTMLSpanElement>({ delayMs: 0 });
  const details = DESCRIPTIONS[intent];

  return (
    <span
      ref={tooltip.triggerRef}
      className={`inline-flex h-6 min-w-11 cursor-help items-center justify-center rounded-full border px-2 text-xs font-semibold leading-none ${COLORS[intent]}`}
      tabIndex={0}
      aria-label={`${details.label}搜索意图`}
      aria-describedby={tooltip.isOpen ? tooltip.tooltipId : undefined}
      onMouseEnter={tooltip.open}
      onMouseLeave={tooltip.close}
      onFocus={tooltip.open}
      onBlur={tooltip.close}
      onKeyDown={(e) => {
        if (e.key === "Escape") tooltip.close();
      }}
    >
      {SHORT_LABELS[intent]}
      {tooltip.isOpen && typeof document !== "undefined"
        ? createPortal(
            <FloatingTooltip id={tooltip.tooltipId} position={tooltip.position}>
              <span className="block font-semibold">{details.label}</span>
              <span className="mt-1 block">{details.description}</span>
            </FloatingTooltip>,
            document.body,
          )
        : null}
    </span>
  );
}
