import { describe, expect, it } from "vitest";
import {
  parseKeywordCsv,
  parseKeywordLines,
  parseTagCell,
} from "./keywordImport";

describe("parseKeywordLines", () => {
  it("splits one keyword per line and trims blanks", () => {
    expect(parseKeywordLines("  hospital bed \n\n trolley  \n")).toEqual([
      "hospital bed",
      "trolley",
    ]);
  });

  it("also accepts a spreadsheet row of comma-separated keywords", () => {
    expect(parseKeywordLines("bed, trolley,iv stand")).toEqual([
      "bed",
      "trolley",
      "iv stand",
    ]);
  });

  it("drops exact duplicates and collapses inner whitespace", () => {
    // Casing is preserved (and de-duplicated case-sensitively) so the stored
    // keyword matches what the user typed, like saveKeywords does.
    expect(parseKeywordLines("bed\nbed\nmedical   bed")).toEqual([
      "bed",
      "medical bed",
    ]);
  });
});

describe("parseTagCell", () => {
  it("splits on commas, semicolons and pipes", () => {
    expect(parseTagCell("a, b; c|d")).toEqual(["a", "b", "c", "d"]);
  });
});

describe("parseKeywordCsv", () => {
  it("reads a header row with keyword and tags columns", () => {
    const csv = "keyword,tags\nhospital bed,medical equipment\ntrolley,;";
    expect(parseKeywordCsv(csv)).toEqual({
      keywords: ["hospital bed", "trolley"],
      tags: ["medical equipment"],
      skippedRows: 0,
      hasHeader: true,
    });
  });

  it("reads a headerless file positionally", () => {
    const result = parseKeywordCsv("hospital bed,medical\ntrolley,");
    expect(result.hasHeader).toBe(false);
    expect(result.keywords).toEqual(["hospital bed", "trolley"]);
    expect(result.tags).toEqual(["medical"]);
  });

  it("keeps commas inside quoted cells", () => {
    const result = parseKeywordCsv('keyword,tags\n"bed, trolley",a');
    expect(result.keywords).toEqual(["bed, trolley"]);
    expect(result.tags).toEqual(["a"]);
  });

  it("counts rows without a keyword as skipped", () => {
    const result = parseKeywordCsv("keyword,tags\n,orphan\nreal,");
    expect(result.keywords).toEqual(["real"]);
    expect(result.skippedRows).toBe(1);
  });

  it("treats a chinese header as a header", () => {
    const result = parseKeywordCsv("关键词,标签\n医院床,医疗");
    expect(result.hasHeader).toBe(true);
    expect(result.keywords).toEqual(["医院床"]);
    expect(result.tags).toEqual(["医疗"]);
  });
});
