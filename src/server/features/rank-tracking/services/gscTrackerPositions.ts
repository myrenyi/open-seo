import { GscService } from "@/server/features/gsc/services/GscService";
import { getGscCountryCode } from "@/shared/gsc-country-codes";
import { getIsoCountryCode } from "@/shared/keyword-locations";
import type { GscTrackerPosition } from "@/types/schemas/rank-tracking";

/**
 * Search Console's own ranking for a query, in one country.
 *
 * This is Google telling us where the site actually ranks for real users,
 * averaged over the period. Unlike a live SERP snapshot it is free, it
 * covers every query the site gets impressions for, and it is scoped to the
 * country the tracker watches.
 */


export type GscTrackerPositions = {
  /** The Search Console country code the data was filtered to. */
  countryCode: string | null;
  /** Query (lowercased) -> position, per device. */
  desktop: Record<string, GscTrackerPosition>;
  mobile: Record<string, GscTrackerPosition>;
};

/** Search Console returns at most this many rows per request. */
const PAGE_SIZE = 1000;
/** Upper bound on paging, so a huge property cannot stall the tracker page. */
const MAX_PAGES = 5;

/**
 * Per-query positions for the tracker's market.
 *
 * Returns an empty result when the project has no Search Console connection
 * or the market has no country code — the caller renders the live SERP
 * positions instead.
 */
export async function getTrackerGscPositions(input: {
  projectId: string;
  locationCode: number;
  startDate: string;
  endDate: string;
}): Promise<GscTrackerPositions> {
  const alpha2 = getIsoCountryCode(input.locationCode);
  const countryCode = getGscCountryCode(input.locationCode, alpha2);
  if (!countryCode) return { countryCode: null, desktop: {}, mobile: {} };

  const desktop: Record<string, GscTrackerPosition> = {};
  const mobile: Record<string, GscTrackerPosition> = {};
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const result = await GscService.getPerformance({
      projectId: input.projectId,
      startDate: input.startDate,
      endDate: input.endDate,
      dimensions: ["query", "device"],
      filters: [
        { dimension: "country", operator: "equals", expression: countryCode },
      ],
      rowLimit: PAGE_SIZE,
      startRow: page * PAGE_SIZE,
    });

    for (const row of result.rows) {
      const keyword = row.keys?.[0]?.trim();
      if (!keyword) continue;
      const device = (row.keys?.[1] ?? "").toUpperCase();
      // Search Console reports DESKTOP / MOBILE / TABLET; the tracker only
      // watches desktop and mobile, so tablet rows are left out instead of
      // being folded into one of them.
      const bucket =
        device === "MOBILE" ? mobile : device === "DESKTOP" ? desktop : null;
      if (!bucket) continue;
      const key = keyword.toLowerCase();
      const existing = bucket[key];
      // Search Console reports one row per (query, device); a keyword can
      // still come back twice, so keep the better (lower) position.
      if (existing && existing.position <= row.position) continue;
      bucket[key] = {
        position: row.position,
        impressions: row.impressions,
        clicks: row.clicks,
      };
    }

    if (result.rows.length < PAGE_SIZE) break;
  }

  return { countryCode, desktop, mobile };
}
