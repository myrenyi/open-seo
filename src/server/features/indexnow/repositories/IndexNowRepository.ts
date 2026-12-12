import { and, desc, eq, inArray } from "drizzle-orm";
import type { InferInsertModel } from "drizzle-orm";
import { db } from "@/db";
import {
  indexNowSites,
  indexNowPushHistory,
  indexNowUrlState,
} from "@/db/schema";
import { executeInBatches } from "@/db/runBatch";

// ---------------------------------------------------------------------------
// Sites
// ---------------------------------------------------------------------------

async function getSitesForProject(projectId: string) {
  return db
    .select()
    .from(indexNowSites)
    .where(eq(indexNowSites.projectId, projectId));
}

async function getSiteById(siteId: string, projectId: string) {
  const rows = await db
    .select()
    .from(indexNowSites)
    .where(
      and(
        eq(indexNowSites.id, siteId),
        eq(indexNowSites.projectId, projectId),
      ),
    )
    .limit(1);
  return rows[0] ?? null;
}

async function getSiteByHost(projectId: string, host: string) {
  const rows = await db
    .select()
    .from(indexNowSites)
    .where(
      and(
        eq(indexNowSites.projectId, projectId),
        eq(indexNowSites.host, host),
      ),
    )
    .limit(1);
  return rows[0] ?? null;
}

async function createSite(data: InferInsertModel<typeof indexNowSites>) {
  await db.insert(indexNowSites).values(data);
  return getSiteById(data.id, data.projectId);
}

async function updateSite(
  siteId: string,
  projectId: string,
  data: Partial<InferInsertModel<typeof indexNowSites>>,
) {
  await db
    .update(indexNowSites)
    .set(data)
    .where(
      and(
        eq(indexNowSites.id, siteId),
        eq(indexNowSites.projectId, projectId),
      ),
    );
  return getSiteById(siteId, projectId);
}

async function deleteSite(siteId: string, projectId: string) {
  await db
    .delete(indexNowSites)
    .where(
      and(
        eq(indexNowSites.id, siteId),
        eq(indexNowSites.projectId, projectId),
      ),
    );
}

// ---------------------------------------------------------------------------
// URL state
// ---------------------------------------------------------------------------

/** The stored fingerprint of every URL we have already pushed. */
async function getUrlState(siteId: string): Promise<Map<string, string>> {
  const rows = await db
    .select({
      url: indexNowUrlState.url,
      lastmodHash: indexNowUrlState.lastmodHash,
    })
    .from(indexNowUrlState)
    .where(eq(indexNowUrlState.siteId, siteId));
  const map = new Map<string, string>();
  for (const row of rows) {
    if (row.lastmodHash) map.set(row.url, row.lastmodHash);
  }
  return map;
}

/**
 * Writes the fingerprint of every URL we just pushed.
 *
 * The rows are upserted rather than replaced: URLs that disappeared from
 * the sitemap keep their old state so a later re-appearance is not pushed
 * as "changed" again.
 */
async function upsertUrlState(
  siteId: string,
  entries: Array<{ url: string; lastmodHash: string; pushedAt: string }>,
) {
  await executeInBatches(entries, (tx, entry) =>
    tx
      .insert(indexNowUrlState)
      .values({
        siteId,
        url: entry.url,
        lastmodHash: entry.lastmodHash,
        lastPushedAt: entry.pushedAt,
        pushCount: 1,
      })
      .onConflictDoUpdate({
        target: [indexNowUrlState.siteId, indexNowUrlState.url],
        set: {
          lastmodHash: entry.lastmodHash,
          lastPushedAt: entry.pushedAt,
          pushCount: 1,
        },
      }),
  );
}

// ---------------------------------------------------------------------------
// History
// ---------------------------------------------------------------------------

async function addHistoryEntry(
  data: InferInsertModel<typeof indexNowPushHistory>,
) {
  await db.insert(indexNowPushHistory).values(data);
}

async function getHistory(siteId: string, limit = 50) {
  return db
    .select()
    .from(indexNowPushHistory)
    .where(eq(indexNowPushHistory.siteId, siteId))
    .orderBy(desc(indexNowPushHistory.pushedAt))
    .limit(limit);
}

/** Sites that are due for a scheduled push, across every project. */
async function getDueSites(now: Date) {
  const rows = await db.select().from(indexNowSites);
  return rows.filter((site) => {
    if (!site.isActive) return false;
    if (site.scheduleInterval === "manual") return false;
    if (!site.lastPushedAt) return true;
    const last = new Date(site.lastPushedAt).getTime();
    const ageMs = now.getTime() - last;
    if (site.scheduleInterval === "hourly") return ageMs >= 60 * 60 * 1000;
    if (site.scheduleInterval === "daily") return ageMs >= 24 * 60 * 60 * 1000;
    if (site.scheduleInterval === "weekly") return ageMs >= 7 * 24 * 60 * 60 * 1000;
    return false;
  });
}

async function getSiteIdsForProjects(projectIds: string[]) {
  if (projectIds.length === 0) return [];
  const rows = await db
    .select({ id: indexNowSites.id })
    .from(indexNowSites)
    .where(inArray(indexNowSites.projectId, projectIds));
  return rows.map((row) => row.id);
}

export const IndexNowRepository = {
  getSitesForProject,
  getSiteById,
  getSiteByHost,
  createSite,
  updateSite,
  deleteSite,
  getUrlState,
  upsertUrlState,
  addHistoryEntry,
  getHistory,
  getDueSites,
  getSiteIdsForProjects,
};
