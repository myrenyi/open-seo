import { describe, expect, it } from "vitest";
import { pickBestResult } from "@/shared/rank-tracking";

type Sample = { position: number | null };

describe("pickBestResult", () => {
  it("keeps the first result when there is nothing to compare it to", () => {
    const result: Sample = { position: 12 };
    expect(pickBestResult(undefined, result)).toBe(result);
  });

  it("prefers a found position over a miss", () => {
    const miss: Sample = { position: null };
    const hit: Sample = { position: 27 };
    expect(pickBestResult(miss, hit)).toBe(hit);
  });

  it("keeps the better position when both samples found the domain", () => {
    const worse: Sample = { position: 42 };
    const better: Sample = { position: 27 };
    expect(pickBestResult(worse, better)).toBe(better);
  });

  it("does not lose a hit when a later sample misses", () => {
    const hit: Sample = { position: 22 };
    const miss: Sample = { position: null };
    expect(pickBestResult(hit, miss)).toBe(hit);
  });
});
