/**
 * Time-bucketed roll-ups of the rank-check spend ledger.
 *
 * The ledger rows are individual checks; the question people actually ask is
 * "what did I burn this week", so the totals need a time axis.
 */

import { parseDbTimestamp } from "@/shared/db-timestamp";

export type SpendBucketGranularity = "day" | "week" | "month";

export type SpendRow = {
  createdAt: string;
  costUsd: number;
  costCredits: number;
  keywordCount: number;
  domain?: string;
};

export type SpendBucket = {
  /** Bucket key, e.g. "2026-10-27", "2026-W44", "2026-10". */
  key: string;
  /** Human label for the bucket. */
  label: string;
  checks: number;
  keywords: number;
  costUsd: number;
  costCredits: number;
  domains: string[];
};

/** @deprecated use {@link parseDbTimestamp} — kept for existing callers. */
export const parseSpendDate = parseDbTimestamp;

/** ISO-8601 week key, e.g. "2026-W44" — weeks start on Monday. */
export function isoWeekKey(date: Date): string {
  const target = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  );
  // Thursday of the current week decides the ISO year.
  const day = target.getUTCDay() || 7;
  target.setUTCDate(target.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(target.getUTCFullYear(), 0, 1));
  const week = Math.ceil(
    ((target.getTime() - yearStart.getTime()) / 86400000 + 1) / 7,
  );
  return `${target.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

function bucketKey(date: Date, granularity: SpendBucketGranularity): string {
  if (granularity === "month") {
    return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
  }
  if (granularity === "week") return isoWeekKey(date);
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}`;
}

function bucketLabel(key: string, granularity: SpendBucketGranularity): string {
  if (granularity === "month") {
    const [year, month] = key.split("-");
    return `${year} 年 ${Number(month)} 月`;
  }
  if (granularity === "week") {
    const [year, week] = key.split("-W");
    return `${year} 年第 ${week} 周`;
  }
  const [, month, day] = key.split("-");
  return `${Number(month)} 月 ${Number(day)} 日`;
}

/** Rolls ledger rows up into time buckets, newest bucket first. */
export function bucketSpendByTime(
  rows: SpendRow[],
  granularity: SpendBucketGranularity,
): SpendBucket[] {
  const buckets = new Map<string, SpendBucket>();

  for (const row of rows) {
    const date = parseDbTimestamp(row.createdAt);
    if (!date) continue;
    const key = bucketKey(date, granularity);
    const bucket = buckets.get(key) ?? {
      key,
      label: bucketLabel(key, granularity),
      checks: 0,
      keywords: 0,
      costUsd: 0,
      costCredits: 0,
      domains: [],
    };
    bucket.checks += 1;
    bucket.keywords += row.keywordCount ?? 0;
    bucket.costUsd += row.costUsd ?? 0;
    bucket.costCredits += row.costCredits ?? 0;
    if (row.domain && !bucket.domains.includes(row.domain)) {
      bucket.domains.push(row.domain);
    }
    buckets.set(key, bucket);
  }

  return [...buckets.values()].sort((a, b) => (a.key < b.key ? 1 : -1));
}

/** Totals restricted to the buckets whose label contains the given text. */
export function sumBuckets(buckets: SpendBucket[]): SpendBucket {
  return buckets.reduce<SpendBucket>(
    (acc, bucket) => ({
      ...acc,
      checks: acc.checks + bucket.checks,
      keywords: acc.keywords + bucket.keywords,
      costUsd: acc.costUsd + bucket.costUsd,
      costCredits: acc.costCredits + bucket.costCredits,
      domains: [...new Set([...acc.domains, ...bucket.domains])],
    }),
    {
      key: "all",
      label: "全部",
      checks: 0,
      keywords: 0,
      costUsd: 0,
      costCredits: 0,
      domains: [],
    },
  );
}
