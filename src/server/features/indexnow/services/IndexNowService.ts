import { IndexNowRepository } from "../repositories/IndexNowRepository";
import {
  generateIndexNowKey,
  hashUrlChange,
  isValidIndexNowKey,
  loadSitemapEntries,
  pushUrlsToIndexNow,
  verifyIndexNowKey,
  type IndexNowTarget,
} from "@/server/lib/indexnow/indexnow";
import { AppError } from "@/server/lib/errors";
import { toSqliteTimestamp } from "@/server/features/rank-tracking/rankTrackingTimestamps";

export type IndexNowPushMode = "incremental" | "full";

export type IndexNowPushResult = {
  success: boolean;
  mode: IndexNowPushMode;
  /** URLs the sitemap lists. */
  total: number;
  /** URLs that were sent to IndexNow. */
  changed: number;
  /** URLs IndexNow accepted. */
  pushed: number;
  httpCode: number;
  message: string;
  sitemapUrl: string | null;
};

/** Strips a scheme, path and trailing slash down to a bare host. */
export function normalizeIndexNowHost(input: string): string {
  const trimmed = input.trim().toLowerCase();
  if (!trimmed) return "";
  const withScheme = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;
  try {
    return new URL(withScheme).hostname.toLowerCase();
  } catch {
    return trimmed.replace(/^https?:\/\//, "").split("/")[0] ?? "";
  }
}

async function getSiteOrThrow(siteId: string, projectId: string) {
  const site = await IndexNowRepository.getSiteById(siteId, projectId);
  if (!site) {
    throw new AppError("NOT_FOUND", "IndexNow 站点不存在");
  }
  return site;
}

async function getSites(projectId: string) {
  return IndexNowRepository.getSitesForProject(projectId);
}

/**
 * Registers a site for IndexNow pushes.
 *
 * The host is derived from the input, the key is validated against the
 * IndexNow rules, and the site's own project is the scope — a site always
 * belongs to exactly one project.
 */
async function addSite(input: {
  projectId: string;
  host: string;
  key?: string | null;
  sitemapUrl?: string | null;
  scheduleInterval?: "manual" | "hourly" | "daily" | "weekly";
  target?: IndexNowTarget;
}) {
  const host = normalizeIndexNowHost(input.host);
  if (!host || !host.includes(".")) {
    throw new AppError("VALIDATION_ERROR", "请填写有效的域名");
  }
  const key = input.key?.trim() || null;
  if (key && !isValidIndexNowKey(key)) {
    throw new AppError(
      "VALIDATION_ERROR",
      "IndexNow key 必须是 8-128 位字母、数字或短横线",
    );
  }
  const existing = await IndexNowRepository.getSiteByHost(input.projectId, host);
  if (existing) {
    throw new AppError("VALIDATION_ERROR", "该域名已经添加过了");
  }
  return IndexNowRepository.createSite({
    id: crypto.randomUUID(),
    projectId: input.projectId,
    host,
    key,
    sitemapUrl: input.sitemapUrl?.trim() || null,
    scheduleInterval: input.scheduleInterval ?? "manual",
    target: input.target ?? "all",
    isActive: true,
  });
}

async function updateSite(input: {
  projectId: string;
  siteId: string;
  key?: string | null;
  sitemapUrl?: string | null;
  scheduleInterval?: "manual" | "hourly" | "daily" | "weekly";
  target?: IndexNowTarget;
  isActive?: boolean;
}) {
  const site = await getSiteOrThrow(input.siteId, input.projectId);
  const updates: Parameters<typeof IndexNowRepository.updateSite>[2] = {};
  if (input.key !== undefined) {
    const key = input.key?.trim() || null;
    if (key && !isValidIndexNowKey(key)) {
      throw new AppError(
        "VALIDATION_ERROR",
        "IndexNow key 必须是 8-128 位字母、数字或短横线",
      );
    }
    updates.key = key;
  }
  if (input.sitemapUrl !== undefined) {
    updates.sitemapUrl = input.sitemapUrl?.trim() || null;
  }
  if (input.scheduleInterval !== undefined) {
    updates.scheduleInterval = input.scheduleInterval;
  }
  if (input.target !== undefined) {
    updates.target = input.target;
  }
  if (input.isActive !== undefined) {
    updates.isActive = input.isActive;
  }
  void site;
  return IndexNowRepository.updateSite(input.siteId, input.projectId, updates);
}

async function removeSite(projectId: string, siteId: string) {
  await getSiteOrThrow(siteId, projectId);
  await IndexNowRepository.deleteSite(siteId, projectId);
}

function generateKey() {
  return generateIndexNowKey();
}

/**
 * Checks that the key file is reachable at the site's root.
 *
 * The key file has to be uploaded to the site's own web root — OpenSEO
 * cannot do that for the user, so this only reports whether it is there.
 */
async function verifyKey(projectId: string, siteId: string) {
  const site = await getSiteOrThrow(siteId, projectId);
  if (!site.key) {
    throw new AppError("VALIDATION_ERROR", "请先填写 IndexNow Key");
  }
  return verifyIndexNowKey({ host: site.host, key: site.key });
}

/**
 * Pushes the site's changed URLs to IndexNow.
 *
 * "incremental" sends only the URLs whose `lastmod` changed since the last
 * push; "full" sends everything the sitemap lists.
 */
async function runPush(input: {
  projectId: string;
  siteId: string;
  mode: IndexNowPushMode;
}): Promise<IndexNowPushResult> {
  const site = await getSiteOrThrow(input.siteId, input.projectId);
  const pushedAt = toSqliteTimestamp(new Date());

  if (!site.key) {
    throw new AppError("VALIDATION_ERROR", "请先填写 IndexNow Key");
  }
  if (!isValidIndexNowKey(site.key)) {
    throw new AppError(
      "VALIDATION_ERROR",
      "IndexNow key 必须是 8-128 位字母、数字或短横线",
    );
  }

  let sitemapUrl: string | null = site.sitemapUrl;
  let entries;
  try {
    const resolved = await loadSitemapEntries({
      host: site.host,
      configuredSitemapUrl: site.sitemapUrl,
    });
    sitemapUrl = resolved.sitemapUrl;
    entries = resolved.entries;
  } catch (error) {
    const message = `sitemap 读取失败: ${
      error instanceof Error ? error.message : String(error)
    }`;
    await IndexNowRepository.addHistoryEntry({
      id: crypto.randomUUID(),
      siteId: site.id,
      pushedAt,
      mode: input.mode,
      urlCount: 0,
      success: false,
      httpCode: 0,
      message,
    });
    await IndexNowRepository.updateSite(site.id, input.projectId, {
      sitemapUrl,
      lastPushedAt: pushedAt,
      lastPushUrlCount: 0,
      lastPushSuccess: false,
      lastPushMessage: message,
    });
    return {
      success: false,
      mode: input.mode,
      total: 0,
      changed: 0,
      pushed: 0,
      httpCode: 0,
      message,
      sitemapUrl,
    };
  }

  if (entries.length === 0) {
    const message = "sitemap 中未解析到 URL";
    await IndexNowRepository.addHistoryEntry({
      id: crypto.randomUUID(),
      siteId: site.id,
      pushedAt,
      mode: input.mode,
      urlCount: 0,
      success: false,
      httpCode: 0,
      message,
    });
    await IndexNowRepository.updateSite(site.id, input.projectId, {
      sitemapUrl,
      lastPushedAt: pushedAt,
      lastPushUrlCount: 0,
      lastPushSuccess: false,
      lastPushMessage: message,
    });
    return {
      success: false,
      mode: input.mode,
      total: 0,
      changed: 0,
      pushed: 0,
      httpCode: 0,
      message,
      sitemapUrl,
    };
  }

  let toPush: string[];
  let stateEntries: Array<{
    url: string;
    lastmodHash: string;
    pushedAt: string;
  }>;

  if (input.mode === "full") {
    toPush = entries.map((entry) => entry.url);
    stateEntries = entries.map((entry) => ({
      url: entry.url,
      lastmodHash: hashUrlChange(entry.url, entry.lastmod),
      pushedAt,
    }));
  } else {
    const known = await IndexNowRepository.getUrlState(site.id);
    const changed = entries.filter((entry) => {
      const hash = hashUrlChange(entry.url, entry.lastmod);
      return known.get(entry.url) !== hash;
    });
    toPush = changed.map((entry) => entry.url);
    stateEntries = changed.map((entry) => ({
      url: entry.url,
      lastmodHash: hashUrlChange(entry.url, entry.lastmod),
      pushedAt,
    }));
  }

  if (toPush.length === 0) {
    const message = "无变更，跳过推送";
    await IndexNowRepository.addHistoryEntry({
      id: crypto.randomUUID(),
      siteId: site.id,
      pushedAt,
      mode: input.mode,
      urlCount: 0,
      success: true,
      httpCode: 0,
      message,
    });
    await IndexNowRepository.updateSite(site.id, input.projectId, {
      sitemapUrl,
      lastPushedAt: pushedAt,
      lastPushUrlCount: 0,
      lastPushSuccess: true,
      lastPushMessage: message,
    });
    return {
      success: true,
      mode: input.mode,
      total: entries.length,
      changed: 0,
      pushed: 0,
      httpCode: 0,
      message,
      sitemapUrl,
    };
  }

  const result = await pushUrlsToIndexNow({
    host: site.host,
    key: site.key,
    urls: toPush,
    target: site.target ?? "all",
  });

  if (result.success) {
    await IndexNowRepository.upsertUrlState(site.id, stateEntries);
  }

  const message = result.success
    ? `已推送 ${result.pushed} 个 URL`
    : (result.error ?? "推送失败");

  await IndexNowRepository.addHistoryEntry({
    id: crypto.randomUUID(),
    siteId: site.id,
    pushedAt,
    mode: input.mode,
    urlCount: toPush.length,
    success: result.success,
    httpCode: result.httpCode,
    message,
  });
  await IndexNowRepository.updateSite(site.id, input.projectId, {
    sitemapUrl,
    lastPushedAt: pushedAt,
    lastPushUrlCount: result.pushed,
    lastPushSuccess: result.success,
    lastPushMessage: message,
  });

  return {
    success: result.success,
    mode: input.mode,
    total: entries.length,
    changed: toPush.length,
    pushed: result.pushed,
    httpCode: result.httpCode,
    message,
    sitemapUrl,
  };
}

async function getHistory(projectId: string, siteId: string) {
  await getSiteOrThrow(siteId, projectId);
  return IndexNowRepository.getHistory(siteId);
}

/**
 * Runs the scheduled pushes that are due.
 *
 * Called from the app's 5-minute cron; only sites whose interval has
 * elapsed are pushed, so a cheap tick costs one query.
 */
async function runDuePushes(): Promise<void> {
  const due = await IndexNowRepository.getDueSites(new Date());
  for (const site of due) {
    try {
      await runPush({
        projectId: site.projectId,
        siteId: site.id,
        mode: "incremental",
      });
    } catch (error) {
      console.error(
        `[index-now] scheduled push failed for ${site.host}:`,
        error,
      );
    }
  }
}

export const IndexNowService = {
  getSites,
  addSite,
  updateSite,
  removeSite,
  generateKey,
  verifyKey,
  runPush,
  getHistory,
  runDuePushes,
};
