import { useMemo } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { TooltipContentProps } from "recharts";
import { useChartWidth } from "./RankTrackingTrendChart";
import type { SpendBucket } from "@/shared/spend-buckets";

const CHART_HEIGHT = 190;

/**
 * Column chart of the rank-check spend over time. Bars are shaded by size so
 * the expensive periods stand out without needing a second axis.
 */
export function SpendTrendChart({ buckets }: { buckets: SpendBucket[] }) {
  const { containerRef, width } = useChartWidth();

  const data = useMemo(
    () =>
      buckets
        .slice()
        .reverse()
        .map((bucket) => ({
          ...bucket,
          shortLabel: shortenLabel(bucket.label),
        })),
    [buckets],
  );

  const max = useMemo(
    () => Math.max(...data.map((row) => row.costUsd), 0),
    [data],
  );

  if (data.length === 0) return null;

  return (
    <div className="rounded-lg border border-base-300 p-3 space-y-2">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-sm font-medium">花费趋势</span>
        <span className="text-xs text-base-content/55">
          最高 ${max.toFixed(2)}
        </span>
      </div>
      <div
        ref={containerRef}
        className="w-full min-w-0"
        style={{ height: CHART_HEIGHT }}
      >
        {width > 0 ? (
          <BarChart
            width={width}
            height={CHART_HEIGHT}
            data={data}
            margin={{ top: 8, right: 8, bottom: 0, left: 0 }}
          >
            <CartesianGrid
              strokeDasharray="3 3"
              stroke="currentColor"
              opacity={0.1}
              vertical={false}
            />
            <XAxis
              dataKey="shortLabel"
              tick={{ fontSize: 10, fill: "#888" }}
              tickLine={false}
              axisLine={false}
              interval="preserveStartEnd"
              minTickGap={16}
            />
            <YAxis
              allowDecimals={false}
              tick={{ fontSize: 10, fill: "#888" }}
              tickLine={false}
              axisLine={false}
              width={34}
              tickFormatter={(value: number) => `$${value.toFixed(2)}`}
            />
            <Tooltip
              content={(props: TooltipContentProps<number, string>) => {
                if (!props.active) return null;
                // Recharts v3 hands us wrapper entries ({ dataKey, value,
                // payload: <original row> }), not the original buckets.
                const entry = props.payload?.[0] as
                  | { payload?: SpendBucket }
                  | undefined;
                const bucket = entry?.payload;
                if (!bucket) return null;
                return <SpendTooltip bucket={bucket} />;
              }}
              cursor={{ fill: "rgba(150,150,150,0.12)" }}
            />
            <Bar
              dataKey="costUsd"
              radius={[3, 3, 0, 0]}
              isAnimationActive={false}
            >
              {data.map((row) => (
                <Cell key={row.key} fill={barColor(row.costUsd, max)} />
              ))}
            </Bar>
          </BarChart>
        ) : null}
      </div>
    </div>
  );
}

/** Shades the bar by how large it is relative to the peak. */
function barColor(value: number, max: number): string {
  if (max <= 0) return "#94a3b8";
  const ratio = value / max;
  if (ratio > 0.66) return "#dc2626";
  if (ratio > 0.33) return "#f59e0b";
  return "#60a5fa";
}

/** Keeps axis labels short enough to fit side by side. */
function shortenLabel(label: string): string {
  return label
    .replace(/^\d{4} 年 /, "")
    .replace(/ 月 /, "/")
    .replace(/ 日$/, "")
    .replace(/ 年第 /, " W")
    .replace(/ 周$/, "");
}

function SpendTooltip({ bucket }: { bucket: SpendBucket }) {
  const row = bucket;
  return (
    <div className="rounded-md border border-base-300 bg-base-100 px-3 py-2 shadow-sm space-y-0.5">
      <p className="text-xs font-medium">{row.label}</p>
      <p className="text-xs text-base-content/60">
        {row.checks} 次检查 · {row.keywords} 词次
      </p>
      <p className="text-sm font-semibold tabular-nums">
        ${(row.costUsd ?? 0).toFixed(4)}
        <span className="ml-1.5 text-xs font-normal text-base-content/55">
          {row.costCredits} 积分
        </span>
      </p>
      {row.domains.length > 0 ? (
        <p className="max-w-52 truncate text-[11px] text-base-content/50">
          {row.domains.join("、")}
        </p>
      ) : null}
    </div>
  );
}
