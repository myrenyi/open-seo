import { GscService } from "@/server/features/gsc/services/GscService";
import { GSC_DEFAULT_ROW_LIMIT } from "@/server/features/gsc/searchAnalytics";

export type GscQueryRow = {
  keyword: string;
  clicks: number;
  impressions: number;
  position: number;
};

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
  const maxPages = input.maxPages ?? 10;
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

  return rows;
}
