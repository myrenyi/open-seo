import { describe, expect, it } from "vitest";
import {
  countPluralDuplicates,
  dedupePluralKeywords,
  findPluralFormsOf,
  reconcilePluralKeywords,
} from "./keyword-plurals";

describe("dedupePluralKeywords", () => {
  it("keeps the singular when both forms are present", () => {
    expect(
      dedupePluralKeywords([
        "bone plate",
        "bone plates",
        "welding machine",
        "welding machines",
      ]),
    ).toEqual(["bone plate", "welding machine"]);
  });

  it("keeps a word that only appears in plural form", () => {
    expect(
      dedupePluralKeywords(["hospital beds", "surgical tools"]),
    ).toEqual(["hospital beds", "surgical tools"]);
  });

  it("does not treat -ss, -us or -is endings as plurals", () => {
    const words = ["class", "focus", "analysis", "laser class"];
    expect(dedupePluralKeywords(words)).toEqual(words);
  });

  it("keeps only the singular of a transformer-style pair", () => {
    // The case that showed up in the domain keyword suggestions:
    // "rectifier transformer" and "rectifier transformers" are two rows
    // but one ranking.
    expect(
      dedupePluralKeywords(["rectifier transformer", "rectifier transformers"]),
    ).toEqual(["rectifier transformer"]);
  });

  it("matches the -es plural form when the singular is present", () => {
    expect(dedupePluralKeywords(["box", "boxes", "torch", "torches"])).toEqual([
      "box",
      "torch",
    ]);
  });

  it("ignores case differences", () => {
    expect(dedupePluralKeywords(["Bone Plate", "bone plates"])).toEqual([
      "Bone Plate",
    ]);
  });

  it("keeps three-word queries intact", () => {
    const words = [
      "high pressure hydraulic hose",
      "high pressure hydraulic hoses",
    ];
    expect(dedupePluralKeywords(words)).toEqual([words[0]]);
  });

  it("reports how many rows would be dropped", () => {
    // "as" is the plural of "a" and "bs" the plural of "b".
    expect(countPluralDuplicates(["a", "as", "b", "bs"])).toBe(2);
    expect(countPluralDuplicates(["a", "b"])).toBe(0);
  });
});

describe("word-order plurals", () => {
  it("treats a plural in the middle of a query as a duplicate", () => {
    expect(
      dedupePluralKeywords(["crane electric", "cranes electric"]),
    ).toEqual(["crane electric"]);
  });

  it("keeps a query whose singular form is not tracked", () => {
    const words = ["crane electric", "hoist materials"];
    expect(dedupePluralKeywords(words)).toEqual(words);
  });

  it("evicts a tracked word-order plural", () => {
    const result = reconcilePluralKeywords(["crane electric"], [
      "cranes electric",
    ]);
    expect(result.toAdd).toEqual(["crane electric"]);
    expect(result.toRemove).toEqual(["cranes electric"]);
  });

  it("skips an incoming word-order plural whose singular is tracked", () => {
    const result = reconcilePluralKeywords(["cranes electric"], [
      "crane electric",
    ]);
    expect(result.toAdd).toEqual([]);
    expect(result.skipped).toEqual(["cranes electric"]);
  });
});

describe("reconcilePluralKeywords", () => {
  it("drops the plural of a singular in the same batch", () => {
    const result = reconcilePluralKeywords(
      ["electric crane", "electric cranes", "false car", "false cars"],
      [],
    );
    expect(result.toAdd).toEqual(["electric crane", "false car"]);
    expect(result.toRemove).toEqual([]);
    expect(result.skipped).toEqual([]);
  });

  it("skips an incoming plural whose singular is already tracked", () => {
    const result = reconcilePluralKeywords(["electric cranes"], [
      "electric crane",
    ]);
    expect(result.toAdd).toEqual([]);
    expect(result.skipped).toEqual(["electric cranes"]);
  });

  it("evicts a tracked plural when its singular arrives", () => {
    const result = reconcilePluralKeywords(["electric crane"], [
      "electric cranes",
    ]);
    expect(result.toAdd).toEqual(["electric crane"]);
    expect(result.toRemove).toEqual(["electric cranes"]);
  });

  it("leaves a word alone when only its plural is tracked", () => {
    const result = reconcilePluralKeywords(["bone plate"], ["bone plates"]);
    expect(result.toRemove).toEqual(["bone plates"]);
  });

  it("keeps an ambiguous word whose other singular is tracked", () => {
    // "cares" is the plural of "care" as well as of "car" — with "care"
    // tracked the word must not be treated as the plural of "car".
    const result = reconcilePluralKeywords(["car"], ["care", "cares"]);
    expect(result.toRemove).toEqual([]);
  });

  it("normalizes casing and drops blanks", () => {
    const result = reconcilePluralKeywords(["  Electric Crane  ", ""], []);
    expect(result.toAdd).toEqual(["electric crane"]);
  });
});

describe("findPluralFormsOf", () => {
  it("finds the tracked plural of a word", () => {
    expect(
      findPluralFormsOf("electric crane", new Set(["electric cranes"])),
    ).toEqual(["electric cranes"]);
  });

  it("finds the -es plural spelling", () => {
    expect(findPluralFormsOf("box", new Set(["boxes"]))).toEqual(["boxes"]);
  });

  it("returns nothing when no plural is tracked", () => {
    expect(findPluralFormsOf("bone plate", new Set(["bone plate"]))).toEqual([]);
  });
});
