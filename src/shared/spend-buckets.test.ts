import { describe, expect, it } from "vitest";
import {
  bucketSpendByTime,
  isoWeekKey,
  parseSpendDate,
  sumBuckets,
} from "./spend-buckets";

const ROWS = [
  {
    createdAt: "2026-10-27 02:14:55",
    costUsd: 0.5,
    costCredits: 60,
    keywordCount: 100,
    domain: "a.com",
  },
  {
    createdAt: "2026-10-27 18:30:00",
    costUsd: 0.25,
    costCredits: 30,
    keywordCount: 50,
    domain: "b.com",
  },
  {
    createdAt: "2026-10-21 09:00:00",
    costUsd: 1,
    costCredits: 120,
    keywordCount: 200,
    domain: "a.com",
  },
  {
    createdAt: "2026-09-30 09:00:00",
    costUsd: 2,
    costCredits: 240,
    keywordCount: 400,
    domain: "c.com",
  },
];

describe("parseSpendDate", () => {
  it("reads the SQLite timestamp format D1 stores", () => {
    const parsed = parseSpendDate("2026-10-27 02:14:55");
    expect(parsed?.toISOString()).toBe("2026-10-27T02:14:55.000Z");
  });

  it("passes through ISO strings and Date objects", () => {
    expect(parseSpendDate("2026-10-27T02:14:55.000Z")?.getUTCFullYear()).toBe(
      2026,
    );
    const date = new Date("2026-10-27T00:00:00Z");
    expect(parseSpendDate(date)).toBe(date);
  });

  it("returns null for junk", () => {
    expect(parseSpendDate("")).toBeNull();
    expect(parseSpendDate("not a date")).toBeNull();
  });
});

describe("isoWeekKey", () => {
  it("numbers weeks from Monday", () => {
    expect(isoWeekKey(new Date("2026-10-27T00:00:00Z"))).toBe("2026-W44");
    // Sunday belongs to the same week as the Monday before it.
    expect(isoWeekKey(new Date("2026-11-01T00:00:00Z"))).toBe("2026-W44");
    expect(isoWeekKey(new Date("2026-11-02T00:00:00Z"))).toBe("2026-W45");
  });
});

describe("bucketSpendByTime", () => {
  it("groups by day", () => {
    const buckets = bucketSpendByTime(ROWS, "day");
    expect(buckets[0].key).toBe("2026-10-27");
    expect(buckets[0].checks).toBe(2);
    expect(buckets[0].costUsd).toBeCloseTo(0.75);
    expect(buckets[0].keywords).toBe(150);
    expect(buckets[0].domains).toEqual(["a.com", "b.com"]);
  });

  it("groups by month", () => {
    const buckets = bucketSpendByTime(ROWS, "month");
    expect(buckets.map((b) => b.key)).toEqual([
      "2026-10",
      "2026-09",
    ]);
    expect(buckets[0].costUsd).toBeCloseTo(1.75);
  });

  it("groups by week", () => {
    const buckets = bucketSpendByTime(ROWS, "week");
    // Oct 27 (Tue) and Oct 21 (Wed) fall in different ISO weeks; Sep 30 in a third.
    expect(buckets.map((b) => b.key)).toEqual([
      "2026-W44",
      "2026-W43",
      "2026-W40",
    ]);
  });

  it("keeps newest first", () => {
    const buckets = bucketSpendByTime(ROWS, "day");
    const keys = buckets.map((b) => b.key);
    expect([...keys].sort().reverse()).toEqual(keys);
  });

  it("sums buckets for a grand total", () => {
    const total = sumBuckets(bucketSpendByTime(ROWS, "day"));
    expect(total.checks).toBe(4);
    expect(total.costUsd).toBeCloseTo(3.75);
    expect(total.costCredits).toBe(450);
    expect(total.domains).toHaveLength(3);
  });
});
