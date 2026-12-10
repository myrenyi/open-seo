import { describe, expect, it } from "vitest";
import { paginateGscQueries } from "./gsc-queries";

const QUERIES = [
  { keyword: "alpha", impressions: 10, clicks: 1, position: 3 },
  { keyword: "beta", impressions: 50, clicks: 5, position: 8 },
  { keyword: "gamma", impressions: 30, clicks: 3, position: 5 },
  { keyword: "alphabet", impressions: 20, clicks: 2, position: 4 },
];

describe("paginateGscQueries", () => {
  it("orders by impressions, descending", () => {
    const page = paginateGscQueries(QUERIES, { offset: 0, limit: 4 });
    expect(page.rows.map((r) => r.keyword)).toEqual([
      "beta",
      "gamma",
      "alphabet",
      "alpha",
    ]);
    expect(page.total).toBe(4);
    expect(page.matched).toBe(4);
  });

  it("pages through the whole set without gaps or repeats", () => {
    const first = paginateGscQueries(QUERIES, { offset: 0, limit: 2 });
    const second = paginateGscQueries(QUERIES, { offset: 2, limit: 2 });
    expect(first.rows.map((r) => r.keyword)).toEqual(["beta", "gamma"]);
    expect(second.rows.map((r) => r.keyword)).toEqual(["alphabet", "alpha"]);
    expect(second.offset).toBe(2);
  });

  it("filters by substring and reports the matched count", () => {
    const page = paginateGscQueries(QUERIES, {
      search: "alpha",
      offset: 0,
      limit: 10,
    });
    expect(page.rows.map((r) => r.keyword)).toEqual(["alphabet", "alpha"]);
    expect(page.matched).toBe(2);
    // The unfiltered total stays the property's query count.
    expect(page.total).toBe(4);
  });

  it("returns an empty slice past the end", () => {
    const page = paginateGscQueries(QUERIES, { offset: 99, limit: 10 });
    expect(page.rows).toEqual([]);
    expect(page.matched).toBe(4);
  });
});

describe("paginateGscQueries plural de-duplication", () => {
  const PAIRS = [
    { keyword: "electric crane", impressions: 30, clicks: 3, position: 4 },
    { keyword: "electric cranes", impressions: 20, clicks: 2, position: 5 },
    { keyword: "false car", impressions: 15, clicks: 1, position: 6 },
    { keyword: "false cars", impressions: 10, clicks: 1, position: 7 },
  ];

  it("keeps the singular when both forms are present", () => {
    const page = paginateGscQueries(PAIRS, { offset: 0, limit: 10 });
    expect(page.rows.map((r) => r.keyword)).toEqual([
      "electric crane",
      "false car",
    ]);
    expect(page.pluralsRemoved).toBe(2);
    expect(page.total).toBe(2);
  });

  it("removes a pair that straddles a page boundary", () => {
    // The plural ranks far below the singular, so a browser-side filter
    // paging through the raw list would never see the two together.
    const fillers = Array.from({ length: 12 }, (_, index) => ({
      keyword: `filler ${index}`,
      impressions: 29 - index,
      clicks: 1,
      position: 5,
    }));
    const spread = [
      { keyword: "electric crane", impressions: 100, clicks: 9, position: 1 },
      ...fillers,
      { keyword: "electric cranes", impressions: 10, clicks: 1, position: 9 },
    ];

    const first = paginateGscQueries(spread, { offset: 0, limit: 5 });
    const second = paginateGscQueries(spread, { offset: 5, limit: 5 });
    expect(first.rows.map((r) => r.keyword)).toEqual([
      "electric crane",
      "filler 0",
      "filler 1",
      "filler 2",
      "filler 3",
    ]);
    expect(second.rows.map((r) => r.keyword)).not.toContain("electric cranes");
    expect(second.pluralsRemoved).toBe(1);
  });

  it("still finds a plural when the search only matches the plural", () => {
    const page = paginateGscQueries(PAIRS, {
      search: "cars",
      offset: 0,
      limit: 10,
    });
    expect(page.rows.map((r) => r.keyword)).toEqual(["false cars"]);
  });
});
