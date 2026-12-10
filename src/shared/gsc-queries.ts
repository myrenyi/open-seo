import { dedupePluralKeywords } from "./keyword-plurals";

export type GscQueryLike = {
  keyword: string;
  impressions: number;
  clicks: number;
  position: number;
};

export type GscQueryPage = {
  /** Every query the property has (before the search filter). */
  total: number;
  /** How many queries survive the search filter and de-duplication. */
  matched: number;
  /** Offset this slice starts at. */
  offset: number;
  /** The slice itself. */
  rows: GscQueryLike[];
  /** Plural duplicates that were dropped from the result set. */
  pluralsRemoved: number;
};

/**
 * Orders GSC queries by impressions (the words Google actually shows the site
 * for) and returns one page of them. Sorting happens before slicing so paging
 * is stable across requests.
 *
 * Singular/plural duplicates are removed here, on the full query set, rather
 * than in the browser: the picker pages through the queries in blocks, so a
 * pair that straddles a page boundary ("electric crane" on page 1,
 * "electric cranes" on page 2) would otherwise slip through and end up
 * tracked twice.
 */
export function paginateGscQueries(
  queries: GscQueryLike[],
  options: { search?: string; offset: number; limit: number },
): GscQueryPage {
  const sorted = [...queries].sort((a, b) => b.impressions - a.impressions);
  const needle = options.search?.trim().toLowerCase();

  // Total counts what the picker can actually offer, i.e. after the
  // singular/plural collapse.
  const keptAll = keptKeywordSet(sorted);
  const total = sorted.filter((row) => keptAll.has(row.keyword)).length;

  const filtered = needle
    ? sorted.filter((row) => row.keyword.toLowerCase().includes(needle))
    : sorted;
  // De-duplicate within the filtered set so a search for "cars" still finds
  // "false cars" even though "false car" exists elsewhere in the property.
  const keptMatched = keptKeywordSet(filtered);
  const matchedRows = filtered.filter((row) => keptMatched.has(row.keyword));

  return {
    total,
    matched: matchedRows.length,
    offset: options.offset,
    rows: matchedRows.slice(options.offset, options.offset + options.limit),
    pluralsRemoved: filtered.length - matchedRows.length,
  };
}

/** The keywords that survive the singular/plural collapse. */
function keptKeywordSet(rows: GscQueryLike[]): ReadonlySet<string> {
  const present = new Set(rows.map((row) => row.keyword));
  const kept = new Set<string>();
  for (const keyword of dedupePluralKeywords([...present])) {
    kept.add(keyword);
  }
  // dedupePluralKeywords preserves the original casing; match the rows on the
  // very same string so the filter below lines up.
  return kept;
}
