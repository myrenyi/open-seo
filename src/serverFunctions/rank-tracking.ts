import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { waitUntil } from "cloudflare:workers";
import { RankTrackingRepository } from "@/server/features/rank-tracking/repositories/RankTrackingRepository";
import {
  normalizeDomain,
  RankTrackingService,
} from "@/server/features/rank-tracking/services/RankTrackingService";
import { DEFAULT_SERP_DEPTH } from "@/shared/rank-tracking";
import { paginateGscQueries } from "@/shared/gsc-queries";
import { getLatestResults } from "@/server/features/rank-tracking/services/rankTrackingResults";
import { AppError, asAppError } from "@/server/lib/errors";
import { captureServerEvent } from "@/server/lib/posthog";
import {
  requireAuthenticatedContext,
  requireProjectContext,
} from "@/serverFunctions/middleware";
import { ProjectRepository } from "@/server/features/projects/repositories/ProjectRepository";
import { fetchAllGscQueries } from "@/server/features/gsc/gscQueryFetcher";
import { GscConnectionRepository } from "@/server/features/gsc/repositories/GscConnectionRepository";
import { resolveDateRange } from "@/server/features/gsc/searchAnalytics";
import { getTrackerGscPositions as fetchTrackerGscPositions } from "@/server/features/rank-tracking/services/gscTrackerPositions";

import {
  getConfigsSchema,
  bulkAdjustRankTrackingSchema,
  bulkSetupRankTrackingSchema,
  createConfigSchema,
  updateConfigSchema,
  triggerCheckSchema,
  getLatestResultsSchema,
  getLatestRunSchema,
  estimateCostSchema,
  addKeywordsSchema,
  removeKeywordsSchema,
  refreshMetricsSchema,
  getKeywordHistorySchema,
  getConfigTrendSchema,
  getPositionMatrixSchema,
} from "@/types/schemas/rank-tracking";

export interface RankKeywordHistoryPoint {
  device: "desktop" | "mobile";
  checkedAt: string;
  position: number | null;
}

interface RankConfigTrendPoint {
  runId: string;
  checkedAt: string;
  top3: number;
  top4to10: number;
  top11to20: number;
  notRanking: number;
}

export interface RankPositionMatrixCell {
  runId: string;
  checkedAt: string;
  trackingKeywordId: string;
  position: number | null;
}

async function requireConfig(configId: string, projectId: string) {
  const config = await RankTrackingRepository.getConfigById({
    configId,
    projectId,
  });
  if (!config) {
    throw new AppError("INTERNAL_ERROR", "Rank tracking config not found");
  }
  return config;
}

export const getRankTrackingConfigs = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(getConfigsSchema)
  .handler(async ({ context }) => {
    return RankTrackingRepository.getConfigsForProject(context.projectId);
  });

export const getRankTrackingConfigSummaries = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(getConfigsSchema)
  .handler(async ({ context }) => {
    return RankTrackingRepository.getConfigSummaries(context.projectId);
  });

export const createRankTrackingConfig = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(createConfigSchema)
  .handler(async ({ data, context }) => {
    const result = await RankTrackingService.createConfig({
      projectId: context.projectId,
      projectMarket: context.project,
      domain: data.domain,
      locationCode: data.locationCode,
      languageCode: data.languageCode,
      locationName: data.locationName,
      devices: data.devices,
      serpDepth: data.serpDepth,
      scheduleInterval: data.scheduleInterval,
      sampleCount: data.sampleCount,
      hostFilter: data.hostFilter,
      keywordLanguages: data.keywordLanguages,
    });

    waitUntil(
      captureServerEvent({
        distinctId: context.userId,
        event: "rank_tracking:config_create",
        organizationId: context.organizationId,
        properties: {
          project_id: context.projectId,
          domain: data.domain,
          devices: data.devices ?? "both",
          schedule: data.scheduleInterval ?? "weekly",
        },
      }),
    );

    return result;
  });

export const updateRankTrackingConfig = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(updateConfigSchema)
  .handler(async ({ data, context }) => {
    await RankTrackingService.updateConfig(data.configId, context.projectId, {
      domain: data.domain,
      locationCode: data.locationCode,
      languageCode: data.languageCode,
      locationName: data.locationName,
      devices: data.devices,
      serpDepth: data.serpDepth,
      scheduleInterval: data.scheduleInterval,
      isActive: data.isActive,
      sampleCount: data.sampleCount,
      hostFilter: data.hostFilter,
      keywordLanguages: data.keywordLanguages,
    });
    return { success: true };
  });

export const triggerRankCheck = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(triggerCheckSchema)
  .handler(async ({ data, context }) => {
    const result = await RankTrackingService.triggerCheck({
      configId: data.configId,
      projectId: context.projectId,
      billingCustomer: context,
      keywordIds: data.keywordIds,
    });

    if (result.ok) {
      waitUntil(
        captureServerEvent({
          distinctId: context.userId,
          event: "rank_tracking:check_trigger",
          organizationId: context.organizationId,
          properties: {
            project_id: context.projectId,
            config_id: data.configId,
            run_id: result.runId,
          },
        }),
      );
    }

    return result;
  });

export const getLatestRankResults = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(getLatestResultsSchema)
  .handler(async ({ data, context }) => {
    return getLatestResults(
      data.configId,
      context.projectId,
      data.comparePeriod,
    );
  });

/**
 * Search Console positions for the tracker's market.
 *
 * The live SERP snapshot is the only source that shows a rank for a query
 * the site has never seen, but recovering the domain behind Google's opaque
 * redirect is throttled. Search Console's own per-country average is free,
 * unlimited and exact — it is what "how does this site rank in the US"
 * actually means.
 */
export const getTrackerGscPositions = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(
    z.object({
      projectId: z.string().uuid(),
      configId: z.string().uuid(),
    }),
  )
  .handler(async ({ data, context }) => {
    const config = await RankTrackingRepository.getConfigById({
      configId: data.configId,
      projectId: context.projectId,
    });
    if (!config) {
      throw new AppError("NOT_FOUND", "追踪配置不存在");
    }
    const { startDate, endDate } = resolveDateRange({
      dateRange: "last_28_days",
    });
    try {
      return await fetchTrackerGscPositions({
        projectId: context.projectId,
        locationCode: config.locationCode,
        startDate,
        endDate,
      });
    } catch (error) {
      // No Search Console connection, or the grant died — the live SERP
      // positions still work, so this is not a hard failure.
      console.info("[rank-tracking] GSC positions unavailable:", error);
      return { countryCode: null, desktop: {}, mobile: {} };
    }
  });

export const getLatestRankRun = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(getLatestRunSchema)
  .handler(async ({ data, context }) => {
    return RankTrackingService.getLatestRun(data.configId, context.projectId);
  });

export const estimateRankCheckCost = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(estimateCostSchema)
  .handler(async ({ data, context }) => {
    return RankTrackingService.estimateCost(data.configId, context.projectId);
  });

function logAutoActionFailure(action: string, err: unknown) {
  const appErr = asAppError(err);
  if (appErr?.code === "PAYMENT_REQUIRED") {
    console.info(`[rank-tracking] ${action} skipped: paid plan required`);
  } else if (appErr?.code === "INSUFFICIENT_CREDITS") {
    console.info(`[rank-tracking] ${action} skipped: insufficient credits`);
  } else {
    console.error(`[rank-tracking] ${action} failed:`, err);
  }
}

/**
 * Projects the current organization owns that could get a rank tracker, with
 * the GSC property to pull queries from and any tracker that already exists.
 */
export const listBulkSetupCandidates = createServerFn({ method: "POST" })
  .middleware(requireAuthenticatedContext)
  .validator(z.object({}))
  .handler(async ({ context }) => {
    const projects = await ProjectRepository.listProjects(
      context.organizationId,
    );

    const candidates = [];
    for (const project of projects) {
      const connection = await GscConnectionRepository.getByProjectId(
        project.id,
      );
      if (!connection) continue;

      const configs = await RankTrackingService.getConfigs(project.id);
      const site = connection.siteUrl.replace(/^sc-domain:/, "");
      const queries = await fetchAllGscQueries({
        projectId: project.id,
        startDate: resolveDateRange({ dateRange: "last_3_months" }).startDate,
        endDate: resolveDateRange({ dateRange: "last_3_months" }).endDate,
      });

      candidates.push({
        projectId: project.id,
        projectName: project.name,
        site,
        gscQueryCount: queries.length,
        projectLocationCode: project.locationCode,
        projectLanguageCode: project.languageCode,
        existingTrackers: configs
          .filter((config) => config.isActive)
          .map((config) => ({
            id: config.id,
            domain: config.domain,
            locationCode: config.locationCode,
            keywordCount: 0,
          })),
      });
    }

    return { candidates };
  });

/**
 * Sets up rank tracking for several projects in one go: creates the tracker
 * for each domain if needed, then seeds it with that property's top GSC
 * queries (ranked by impressions, so the tracked set is the one most likely
 * to move traffic).
 *
 * Deliberately does NOT trigger a rank check or refresh keyword metrics —
 * both are billable, and a 23-domain bulk run would charge without the user
 * asking for it. The user can start a check per domain when ready.
 */
export const bulkSetupRankTracking = createServerFn({ method: "POST" })
  .middleware(requireAuthenticatedContext)
  .validator(bulkSetupRankTrackingSchema)
  .handler(async ({ data, context }) => {
    const { startDate, endDate } = resolveDateRange({
      dateRange: "last_3_months",
    });

    const results: Array<{
      projectId: string;
      domain?: string;
      ok: boolean;
      added?: number;
      tracked?: number;
      error?: string;
    }> = [];

    for (const entry of data.entries) {
      try {
        const project = await ProjectRepository.getProjectForOrganization(
          entry.projectId,
          context.organizationId,
        );
        if (!project) {
          results.push({
            projectId: entry.projectId,
            ok: false,
            error: "无权访问该项目",
          });
          continue;
        }

        const domain = normalizeDomain(entry.domain);
        const configs = await RankTrackingService.getConfigs(entry.projectId);
        let config = configs.find(
          (item) =>
            item.domain === domain &&
            item.locationCode === entry.locationCode &&
            item.isActive,
        );

        if (!config) {
          config = await RankTrackingService.createConfig({
            projectId: entry.projectId,
            projectMarket: {
              locationCode: project.locationCode,
              languageCode: project.languageCode,
            },
            domain,
            locationCode: entry.locationCode,
            languageCode: entry.languageCode,
            locationName: entry.locationName,
            // Desktop only: a bulk run should not double the SERP bill by
            // checking both devices for every keyword.
            devices: "desktop",
            serpDepth: DEFAULT_SERP_DEPTH,
            // Manual: a bulk run must not start billing weekly checks on its
            // own. The user schedules or triggers checks explicitly.
            scheduleInterval: "manual",
          });
        }

        const queries = await fetchAllGscQueries({
          projectId: entry.projectId,
          startDate,
          endDate,
        });
        // GSC returns clicks-ordered rows; the queries worth tracking are the
        // ones with the most impressions.
        const keywords = queries
          .toSorted((a, b) => b.impressions - a.impressions)
          .slice(0, entry.limit)
          .map((row) => row.keyword);

        const added = await RankTrackingService.addKeywords(
          config.id,
          entry.projectId,
          keywords,
          { kind: "direct_user_action" },
        );

        results.push({
          projectId: entry.projectId,
          domain: config.domain,
          ok: true,
          added: added.added,
          tracked: added.addedIds.length,
        });
      } catch (error) {
        results.push({
          projectId: entry.projectId,
          ok: false,
          error:
            error instanceof Error ? error.message.slice(0, 200) : "初始化失败",
        });
      }
    }

    return { results };
  });

/**
 * Resizes each tracker's keyword set to a target count, keeping the
 * property's highest-impression GSC queries and dropping the rest.
 *
 * GSC query order is the only signal of which words are worth watching, so
 * trimming keeps the head of that list rather than an arbitrary subset.
 * Does NOT trigger a rank check — that is billable and stays an explicit
 * user action.
 */
export const bulkAdjustRankTracking = createServerFn({ method: "POST" })
  .middleware(requireAuthenticatedContext)
  .validator(bulkAdjustRankTrackingSchema)
  .handler(async ({ data, context }) => {
    const { startDate, endDate } = resolveDateRange({
      dateRange: "last_3_months",
    });

    const results: Array<{
      projectId: string;
      domain?: string;
      ok: boolean;
      added?: number;
      removed?: number;
      total?: number;
      error?: string;
    }> = [];

    for (const entry of data.entries) {
      try {
        const project = await ProjectRepository.getProjectForOrganization(
          entry.projectId,
          context.organizationId,
        );
        if (!project) {
          results.push({
            projectId: entry.projectId,
            ok: false,
            error: "无权访问该项目",
          });
          continue;
        }

        const domain = normalizeDomain(entry.domain);
        const configs = await RankTrackingService.getConfigs(entry.projectId);
        const config = configs.find(
          (item) =>
            item.domain === domain &&
            item.locationCode === entry.locationCode &&
            item.isActive,
        );
        if (!config) {
          results.push({
            projectId: entry.projectId,
            domain,
            ok: false,
            error: "未找到该域名的追踪配置",
          });
          continue;
        }

        const queries = await fetchAllGscQueries({
          projectId: entry.projectId,
          startDate,
          endDate,
        });
        const target = queries
          .toSorted((a, b) => b.impressions - a.impressions)
          .slice(0, entry.targetCount)
          .map((row) => row.keyword.toLowerCase());
        const targetSet = new Set(target);

        const existing = await RankTrackingRepository.getKeywordsForConfig(
          config.id,
        );
        const existingSet = new Set(
          existing.map((row) => row.keyword.toLowerCase()),
        );

        const toRemove = existing
          .filter((row) => !targetSet.has(row.keyword.toLowerCase()))
          .map((row) => row.id);
        const toAdd = target.filter((keyword) => !existingSet.has(keyword));

        if (toRemove.length > 0) {
          await RankTrackingService.removeKeywords(
            config.id,
            entry.projectId,
            toRemove,
          );
        }
        if (toAdd.length > 0) {
          await RankTrackingService.addKeywords(
            config.id,
            entry.projectId,
            toAdd,
            { kind: "direct_user_action" },
          );
        }

        results.push({
          projectId: entry.projectId,
          domain,
          ok: true,
          added: toAdd.length,
          removed: toRemove.length,
          total: target.length,
        });
      } catch (error) {
        results.push({
          projectId: entry.projectId,
          ok: false,
          error:
            error instanceof Error ? error.message.slice(0, 200) : "调整失败",
        });
      }
    }

    return { results };
  });

/**
 * The rank-check spend ledger: every completed check with what it cost.
 * Scoped to the caller's organization.
 */
export const getRankCheckSpends = createServerFn({ method: "POST" })
  .middleware(requireAuthenticatedContext)
  .validator(
    z.object({
      projectId: z.string().uuid().optional(),
      limit: z.number().int().min(1).max(200).default(50),
    }),
  )
  .handler(async ({ data, context }) => {
    const [rows, totals] = await Promise.all([
      RankTrackingRepository.listSpends({
        organizationId: context.organizationId,
        projectId: data.projectId,
        limit: data.limit,
      }),
      RankTrackingRepository.getSpendTotals({
        organizationId: context.organizationId,
        projectId: data.projectId,
      }),
    ]);

    return { rows, totals };
  });

/**
 * The project's GSC queries, ordered by impressions — the words Google
 * actually shows the site for. Lets a rank tracker be seeded straight from
 * Search Console without going through the saved-keyword list first.
 */
export const getGscTopQueries = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(
    z.object({
      // The middleware reads the project id off the payload, so it has to be
      // part of the request — not just the route.
      projectId: z.string().uuid(),
      /** Substring filter over the query text. */
      search: z.string().trim().max(200).optional(),
      /** How many rows to return after filtering. */
      limit: z.number().int().min(1).max(500).default(300),
      /** Rows to skip — lets the picker page through the whole query set. */
      offset: z.number().int().min(0).default(0),
    }),
  )
  .handler(async ({ data }) => {
    const { startDate, endDate } = resolveDateRange({
      dateRange: "last_3_months",
    });
    const queries = await fetchAllGscQueries({
      projectId: data.projectId,
      startDate,
      endDate,
    });

    return paginateGscQueries(queries, {
      search: data.search,
      offset: data.offset,
      limit: data.limit,
    });
  });

export const addTrackingKeywords = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(addKeywordsSchema)
  .handler(async ({ data, context }) => {
    const result = await RankTrackingService.addKeywords(
      data.configId,
      context.projectId,
      data.keywords,
      { kind: "direct_user_action" },
    );

    let checkTriggered = false;
    if (result.addedIds.length > 0) {
      try {
        const triggerResult = await RankTrackingService.triggerCheck({
          configId: data.configId,
          projectId: context.projectId,
          billingCustomer: context,
          keywordIds: result.addedIds,
        });
        checkTriggered = triggerResult.ok;
        if (!triggerResult.ok) {
          console.info(
            "[rank-tracking] auto-check skipped: %s",
            triggerResult.reason,
          );
        }
      } catch (err) {
        logAutoActionFailure("auto-check", err);
      }
    }

    // Fetch keyword metrics (awaited so they're in the DB before client re-fetches)
    if (result.added > 0) {
      try {
        await RankTrackingService.refreshKeywordMetrics(
          data.configId,
          context.projectId,
          context,
        );
      } catch (err) {
        logAutoActionFailure("auto-metrics-refresh", err);
      }
    }

    return { ...result, checkTriggered };
  });

export const removeTrackingKeywords = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(removeKeywordsSchema)
  .handler(async ({ data, context }) => {
    return RankTrackingService.removeKeywords(
      data.configId,
      context.projectId,
      data.keywordIds,
    );
  });

export const refreshTrackingKeywordMetrics = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(refreshMetricsSchema)
  .handler(async ({ data, context }) => {
    const result = await RankTrackingService.refreshKeywordMetrics(
      data.configId,
      context.projectId,
      context,
    );

    waitUntil(
      captureServerEvent({
        distinctId: context.userId,
        event: "rank_tracking:metrics_refresh",
        organizationId: context.organizationId,
        properties: {
          project_id: context.projectId,
          config_id: data.configId,
          updated: result.updated,
        },
      }),
    );

    return result;
  });

export const getRankKeywordHistory = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(getKeywordHistorySchema)
  .handler(async ({ data, context }): Promise<RankKeywordHistoryPoint[]> => {
    await requireConfig(data.configId, context.projectId);
    return RankTrackingRepository.getKeywordHistory(
      data.configId,
      data.trackingKeywordId,
      data.sinceDays,
    );
  });

export const getRankConfigTrend = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(getConfigTrendSchema)
  .handler(async ({ data, context }): Promise<RankConfigTrendPoint[]> => {
    await requireConfig(data.configId, context.projectId);
    const rows = await RankTrackingRepository.getConfigTrend(
      data.configId,
      data.device,
      data.sinceDays,
    );
    // SQLite sum()/count() can return strings; coerce and derive "not ranking"
    // (position > 20 or null) as the remainder so the buckets cover every kw.
    return rows.map((row) => {
      const top3 = Number(row.top3) || 0;
      const top4to10 = Number(row.top4to10) || 0;
      const top11to20 = Number(row.top11to20) || 0;
      const total = Number(row.total) || 0;
      return {
        runId: row.runId,
        checkedAt: row.checkedAt,
        top3,
        top4to10,
        top11to20,
        notRanking: Math.max(0, total - top3 - top4to10 - top11to20),
      };
    });
  });

export const getRankPositionMatrix = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(getPositionMatrixSchema)
  .handler(async ({ data, context }): Promise<RankPositionMatrixCell[]> => {
    await requireConfig(data.configId, context.projectId);
    return RankTrackingRepository.getPositionMatrix(
      data.configId,
      data.device,
      data.runLimit,
    );
  });
