import { describe, expect, it } from "vitest";
import {
  isKeywordTooLong,
  MAX_TRACKED_KEYWORD_LENGTH,
  partitionByKeywordLength,
} from "./keyword-length";

describe("keyword length guard", () => {
  it("accepts a keyword at the limit", () => {
    const word = "a".repeat(MAX_TRACKED_KEYWORD_LENGTH);
    expect(isKeywordTooLong(word)).toBe(false);
    expect(partitionByKeywordLength([word]).tooLong).toEqual([]);
  });

  it("rejects one character over the limit", () => {
    const word = "a".repeat(MAX_TRACKED_KEYWORD_LENGTH + 1);
    expect(isKeywordTooLong(word)).toBe(true);
    const { valid, tooLong } = partitionByKeywordLength([word]);
    expect(valid).toEqual([]);
    expect(tooLong).toEqual([word]);
  });

  it("keeps the good rows when one row is too long", () => {
    const long = "b".repeat(MAX_TRACKED_KEYWORD_LENGTH + 10);
    const { valid, tooLong } = partitionByKeywordLength([
      "bone plate",
      long,
      "welding machine",
    ]);
    expect(valid).toEqual(["bone plate", "welding machine"]);
    expect(tooLong).toEqual([long]);
  });

  it("measures the trimmed keyword", () => {
    const padded = `  ${"c".repeat(MAX_TRACKED_KEYWORD_LENGTH)}  `;
    expect(isKeywordTooLong(padded)).toBe(false);
    expect(partitionByKeywordLength([padded]).valid).toHaveLength(1);
  });

  it("drops empty rows", () => {
    expect(partitionByKeywordLength(["", "   "]).valid).toEqual([]);
  });
});
