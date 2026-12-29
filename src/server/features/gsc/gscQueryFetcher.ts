import { GscService } from "@/server/features/gsc/services/GscService";
import { GSC_DEFAULT_ROW_LIMIT } from "@/server/features/gsc/searchAnalytics";

export type GscQueryRow = {
  keyword: string;
  clicks: number;
  impressions: number;
  position: number;
};

/** 20 × 1000 rows — matches the per-tracker keyword ceiling, so a large
 *  property's "全选" can still import the whole query list. */
const GSC_MAX_QUERY_PAGES = 20;

/** Search Console data lags by days, so repeated picker requests (typing in
 *  the search box refetches) are served from memory instead of re-paging
 *  through the API on every keystroke. */
const CACHE_TTL_MS = 5 * 60 * 1000;
const CACHE_MAX_ENTRIES = 4;
const queryCache = new Map<
  string,
  { rows: GscQueryRow[]; expiresAt: number }
>();

function readCache(key: string): GscQueryRow[] | null {
  const entry = queryCache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    queryCache.delete(key);
    return null;
  }
  return entry.rows;
}

function writeCache(key: string, rows: GscQueryRow[]): void {
  if (queryCache.size >= CACHE_MAX_ENTRIES) {
    const oldest = queryCache.keys().next().value;
    if (oldest !== undefined) queryCache.delete(oldest);
  }
  queryCache.set(key, { rows, expiresAt: Date.now() + CACHE_TTL_MS });
}

/**
 * Pull every query a property has, paging past GSC's 1000-row per-call cap
 * with `startRow`. GSC returns rows sorted by clicks; callers that care about
 * impressions (e.g. picking the queries worth tracking) re-sort afterwards.
 */
export async function fetchAllGscQueries(input: {
  projectId: string;
  startDate: string;
  endDate: string;
  maxPages?: number;
}): Promise<GscQueryRow[]> {
  const maxPages = input.maxPages ?? GSC_MAX_QUERY_PAGES;
  const cacheKey = [
    input.projectId,
    input.startDate,
    input.endDate,
    maxPages,
  ].join("|");
  const cached = readCache(cacheKey);
  if (cached) return cached;

  const rows: GscQueryRow[] = [];
  const seen = new Set<string>();

  for (let page = 0; page < maxPages; page += 1) {
    const result = await GscService.getPerformance({
      projectId: input.projectId,
      startDate: input.startDate,
      endDate: input.endDate,
      dimensions: ["query"],
      rowLimit: GSC_DEFAULT_ROW_LIMIT,
      startRow: page * GSC_DEFAULT_ROW_LIMIT,
    });

    const pageRows = result.rows;
    if (pageRows.length === 0) break;

    for (const row of pageRows) {
      const keyword = row.keys?.[0]?.trim();
      if (!keyword || seen.has(keyword)) continue;
      seen.add(keyword);
      rows.push({
        keyword,
        clicks: row.clicks,
        impressions: row.impressions,
        position: row.position,
      });
    }

    // A short page means the result set is drained.
    if (pageRows.length < GSC_DEFAULT_ROW_LIMIT) break;
  }

  writeCache(cacheKey, rows);
  return rows;
}
