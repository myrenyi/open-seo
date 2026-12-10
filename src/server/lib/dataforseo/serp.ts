import { z } from "zod";
import {
  SerpApiStopCrawlOnMatchInfo,
  SerpGoogleLocalFinderLiveAdvancedRequestInfo,
  SerpGoogleMapsLiveAdvancedRequestInfo,
  SerpGoogleOrganicLiveAdvancedRequestInfo,
  SerpGoogleOrganicTaskPostRequestInfo,
} from "dataforseo-client";
import { serpApi } from "@/server/lib/dataforseo/core";
import { MAX_TASKS_PER_POST } from "@/server/lib/dataforseo/shared";
import {
  assertOk,
  buildTaskBilling,
  isNoResultsTask,
  isTaskInProgress,
  parseTaskItems,
  type DataforseoApiResponse,
} from "@/server/lib/dataforseo/envelope";
import { AppError } from "@/server/lib/errors";
import { getOptionalEnvValue } from "@/server/lib/runtime-env";
import {
  findTargetDomainByResolving,
  isOpaqueGoogleRedirect,
  resolveOpaqueRedirect,
} from "@/server/lib/dataforseo/serp-domain-resolver";

/**
 * DataForSEO's `depth` is the number of organic results to return, not the
 * number of pages — 100 means "the top 100 results" (10 pages), 10 means
 * "page one only". Values outside 10-100 are rejected, so the UI's page
 * count (1-10) maps onto this as depth = pages * 10.
 */
function clampSerpDepth(depth: number): number {
  return Math.min(100, Math.max(10, depth));
}

// Kept as a hand-written schema: the SDK's BaseSerpApiElementItem type omits
// etv / estimated_paid_traffic_cost / backlinks_info / rank_changes, which we
// rely on. The fields survive deserialization (the SDK copies unknown keys), so
// validating here is both our type-safety guard and how we read those fields.
const serpSnapshotItemSchema = z
  .object({
    type: z.string(),
    // People Also Ask blocks nest their questions under items[].
    items: z
      .array(
        z.union([
          z.object({ title: z.string().nullable().optional() }).passthrough(),
          z.string(),
        ]),
      )
      .nullable()
      .optional(),
    rank_group: z.number().nullable().optional(),
    rank_absolute: z.number().nullable().optional(),
    domain: z.string().nullable().optional(),
    title: z.string().nullable().optional(),
    url: z.string().nullable().optional(),
    description: z.string().nullable().optional(),
    breadcrumb: z.string().nullable().optional(),
    website_name: z.string().nullable().optional(),
    etv: z.number().nullable().optional(),
    estimated_paid_traffic_cost: z.number().nullable().optional(),
    backlinks_info: z
      .object({
        referring_domains: z.number().nullable().optional(),
        backlinks: z.number().nullable().optional(),
      })
      .passthrough()
      .nullable()
      .optional(),
    rank_changes: z
      .object({
        previous_rank_absolute: z.number().nullable().optional(),
        is_new: z.boolean().nullable().optional(),
        is_up: z.boolean().nullable().optional(),
        is_down: z.boolean().nullable().optional(),
      })
      .passthrough()
      .nullable()
      .optional(),
  })
  .passthrough();

export type SerpLiveItem = z.infer<typeof serpSnapshotItemSchema>;

export async function fetchLiveSerp(input: {
  keyword: string;
  locationCode: number;
  languageCode: string;
}): Promise<DataforseoApiResponse<SerpLiveItem[]>> {
  const response = await serpApi().googleOrganicLiveAdvanced([
    new SerpGoogleOrganicLiveAdvancedRequestInfo({
      keyword: input.keyword,
      location_code: input.locationCode,
      language_code: input.languageCode,
      device: "desktop",
      os: "windows",
      depth: 100,
    }),
  ]);
  const task = assertOk(response);
  return {
    data: parseTaskItems(
      "google-organic-live-advanced",
      task,
      serpSnapshotItemSchema,
    ),
    billing: buildTaskBilling(task),
  };
}

export interface RankCheckResult {
  keywordId: string;
  keyword: string;
  position: number | null;
  url: string | null;
  serpFeatures: string[];
  /** The People Also Ask questions Google showed for this query. */
  paaQuestions: string[];
  /**
   * True when Google blocked so many of the redirect lookups that the result
   * set could not be searched reliably. Such a result must not be stored:
   * it would record "no ranking" for a keyword that may well rank.
   */
  unverified?: boolean;
}

/**
 * Recovers a result's real host and landing URL.
 *
 * Google hides the destination of a result behind an opaque redirect
 * (google.com/goto?url=...), so DataForSEO reports every domain as
 * "google.com". The breadcrumb still starts with the real URL
 * ("https://example.com › section › page"), and the site name is the bare
 * domain for many results — either one is enough to recognise the site
 * without asking Google to resolve anything.
 */
export function extractResultHost(item: SerpLiveItem): {
  host: string | null;
  url: string | null;
} {
  const breadcrumb = (item.breadcrumb ?? "").trim();
  if (/^https?:\/\//i.test(breadcrumb)) {
    const first = breadcrumb.split(" › ")[0].trim();
    try {
      const parsed = new URL(first);
      return { host: parsed.hostname.toLowerCase(), url: parsed.href };
    } catch {
      // Fall through to the site name.
    }
  }

  const siteName = (item.website_name ?? "").trim();
  if (/^[a-z0-9][a-z0-9.-]*\.[a-z]{2,}$/i.test(siteName)) {
    return { host: siteName.toLowerCase(), url: null };
  }

  return { host: null, url: null };
}

function buildRankCheckResult(
  input: { keywordId: string; keyword: string; targetDomain: string },
  items: SerpLiveItem[],
): RankCheckResult {
  const target = input.targetDomain.toLowerCase();
  // Prefer the host recovered from the breadcrumb: it is the result's real
  // domain, while item.domain is "google.com" for every result whose
  // destination Google hides.
  const organicMatch = items.find((item) => {
    if (item.type !== "organic") return false;
    const { host } = extractResultHost(item);
    const domain = host ?? item.domain?.toLowerCase() ?? null;
    if (!domain) return false;
    return domain === target || domain.endsWith(`.${target}`);
  });

  // PAA questions live one level down: the block's items[] each carry the
  // question text. They are real, measured search demand - useful as topic
  // seeds.
  const paaQuestions = [
    ...new Set(
      items
        .filter((item) => item.type === "people_also_ask")
        .flatMap((item) => item.items ?? [])
        .map((element) =>
        typeof element === "string" ? "" : (element.title?.trim() ?? ""),
      )
        .filter(Boolean),
    ),
  ];

  return {
    keywordId: input.keywordId,
    keyword: input.keyword,
    // rank_group = position among organic results only (what users count as
    // "my ranking"). rank_absolute would also count SERP features (local
    // pack, PAA, AI overviews) and reads as worse than what users see.
    position: organicMatch
      ? (organicMatch.rank_group ?? organicMatch.rank_absolute ?? null)
      : null,
    // The recovered landing page is the real one; the raw item URL is
    // Google's opaque redirect.
    url: organicMatch
      ? (extractResultHost(organicMatch).url ?? organicMatch.url ?? null)
      : null,
    serpFeatures: [...new Set(items.map((item) => item.type).filter(Boolean))],
    paaQuestions,
  };
}

/**
 * Minimum share of the SERP that must resolve before a "not found" counts.
 *
 * Google throttles the redirect lookups under load; below this share the
 * result set was never really searched, so the keyword must not be
 * recorded as "not ranking".
 */
const MIN_RESOLVED_COVERAGE = 0.6;

/**
 * How many results the domain resolver may look at per keyword.
 *
 * Each unresolved candidate costs one outbound request to Google, and a
 * Cloudflare Worker invocation only gets a limited number of subrequests, so
 * the default stops at the top 25 (two and a half pages). Raise it for
 * self-hosted deployments that track deeper positions.
 */
async function serpResolveLimit(depth: number): Promise<number> {
  const raw = (await getOptionalEnvValue("RANK_CHECK_SERP_RESOLVE_LIMIT"))?.trim();
  const parsed = Number(raw);
  if (!raw || !Number.isFinite(parsed) || parsed <= 0) {
    // Google only lets a handful of redirect lookups through per window, so
    // looking further ahead than this mostly burns time. Deeper positions
    // come from Search Console instead.
    return Math.min(10, depth);
  }
  return Math.floor(parsed);
}

/**
 * Builds the rank check result, falling back to resolving Google's opaque
 * result links when DataForSEO reports the domain as "google.com".
 *
 * The direct match is tried first and costs nothing; the resolution only
 * runs when it fails and the payload really contains opaque links.
 */
async function buildRankCheckResultResolving(
  input: {
    keywordId: string;
    keyword: string;
    targetDomain: string;
    /** How deep the SERP was requested — the resolver looks that far. */
    depth: number;
  },
  items: SerpLiveItem[],
): Promise<RankCheckResult> {
  const direct = buildRankCheckResult(input, items);
  if (direct.position !== null) return direct;

  // Only organic results carry a ranking. People-also-ask blocks, the AI
  // overview and the other SERP elements also carry a Google link, and
  // sorting them in by rank_group would push the real results out of the
  // resolver's look-ahead budget.
  const opaque = items.filter(
    (item) => item.type === "organic" && isOpaqueGoogleRedirect(item.url),
  );
  if (opaque.length === 0) return direct;

  // Only the results whose real host could not be read from the
  // breadcrumb are worth a Google lookup — the rest were already matched
  // (and did not match).
  const unknownHost = opaque.filter(
    (item) => extractResultHost(item).host === null,
  );
  if (unknownHost.length === 0) return direct;

  let coverage = { resolved: 0, total: 0 };
  const match = await findTargetDomainByResolving(
    unknownHost.map((item) => ({
      rankGroup: item.rank_group ?? null,
      url: item.url ?? null,
    })),
    input.targetDomain,
    {
      resolve: (url) => resolveOpaqueRedirect(url),
      // Every unresolved candidate costs one request to Google, so the
      // look-ahead is bounded. RANK_CHECK_SERP_RESOLVE_LIMIT tunes it.
      limit: await serpResolveLimit(input.depth),
      onCoverage: (value) => {
        coverage = value;
      },
    },
  );
  if (match) return { ...direct, position: match.position, url: match.url };

  // Google throttles the redirect lookups under load and answers with a
  // bot-check page instead of the destination. When too few candidates
  // came back, "not found" means "not looked at", not "not ranking" —
  // flag it so the caller keeps it out of the history.
  if (coverage.total > 0 && coverage.resolved / coverage.total < MIN_RESOLVED_COVERAGE) {
    return { ...direct, unverified: true };
  }

  return direct;
}

export async function fetchRankCheckSerp(input: {
  keyword: string;
  keywordId: string;
  locationCode: number;
  languageCode: string;
  locationName?: string;
  device: "desktop" | "mobile";
  targetDomain: string;
  depth: number;
}): Promise<DataforseoApiResponse<RankCheckResult>> {
  const depth = clampSerpDepth(input.depth);
  const locationParams = input.locationName
    ? { location_name: input.locationName }
    : { location_code: input.locationCode };
  const response = await serpApi().googleOrganicLiveAdvanced([
    new SerpGoogleOrganicLiveAdvancedRequestInfo({
      keyword: input.keyword,
      ...locationParams,
      language_code: input.languageCode,
      device: input.device,
      os: input.device === "desktop" ? "windows" : "android",
      depth,
    }),
  ]);

  // "No Search Results" (40501) is valid for obscure/new keywords — treat as an
  // empty result set rather than failing the whole rank-tracking run.
  const task = assertOk(response, { treatNoResultsAsEmpty: true });
  const items = parseTaskItems(
    "google-organic-live-advanced",
    task,
    serpSnapshotItemSchema,
  );

  return {
    data: await buildRankCheckResultResolving(input, items),
    billing: buildTaskBilling(task),
  };
}

// ---------------------------------------------------------------------------
// Task-queue rank checks (scheduled runs). DataForSEO's standard queue costs
// ~30% of the live endpoint; tasks complete in ~5 minutes on average. The flow
// is task_post (charged) -> poll task_get (free) -> live fallback for
// stragglers, orchestrated by the rank check workflow.
// ---------------------------------------------------------------------------

export interface RankCheckTaskInput {
  keyword: string;
  keywordId: string;
  device: "desktop" | "mobile";
}

export interface PostedRankCheckTask extends RankCheckTaskInput {
  taskId: string;
}

export async function postRankCheckTasks(input: {
  tasks: RankCheckTaskInput[];
  locationCode: number;
  languageCode: string;
  locationName?: string;
  depth: number;
  targetDomain: string;
}): Promise<DataforseoApiResponse<PostedRankCheckTask[]>> {
  if (input.tasks.length === 0 || input.tasks.length > MAX_TASKS_PER_POST) {
    throw new AppError(
      "INTERNAL_ERROR",
      `task_post accepts 1-${MAX_TASKS_PER_POST} tasks, got ${input.tasks.length}`,
    );
  }
  const depth = clampSerpDepth(input.depth);
  const locationParams = input.locationName
    ? { location_name: input.locationName }
    : { location_code: input.locationCode };
  const response = await serpApi().googleOrganicTaskPost(
    input.tasks.map(
      (task) =>
        new SerpGoogleOrganicTaskPostRequestInfo({
          keyword: task.keyword,
          ...locationParams,
          language_code: input.languageCode,
          device: task.device,
          os: task.device === "desktop" ? "windows" : "android",
          depth,
          // Queued tasks are billed provisionally at full depth at post time;
          // task_get later reports the settled actual cost. We meter customers
          // on the post-time amount — collection-time metering is a possible
          // future optimization.
          // Echoed back on the response entry and task_get; used to map a
          // DataForSEO task id back to our keyword without relying on order.
          tag: `${task.keywordId}:${task.device}`,
        }),
    ),
  );

  if (!response || response.status_code !== 20000) {
    throw new AppError(
      "INTERNAL_ERROR",
      response?.status_message || "DataForSEO task_post failed",
    );
  }

  // One response entry per submitted task; accepted entries have status 20100
  // "Task Created" and their own cost (charged at post time). Cost is summed
  // over every entry — accepted or not — so anything DataForSEO charged is
  // metered. Rejected entries get no posted task; the workflow falls back to
  // the live endpoint for any keyword/device pair missing from the result.
  const byTag = new Map(
    input.tasks.map((task) => [`${task.keywordId}:${task.device}`, task]),
  );
  const posted: PostedRankCheckTask[] = [];
  let costUsd = 0;
  for (const entry of response.tasks ?? []) {
    costUsd += entry.cost ?? 0;
    const tag: unknown = entry.data?.tag;
    const task = typeof tag === "string" ? byTag.get(tag) : undefined;
    if (entry.status_code !== 20100 || !entry.id || !task) {
      console.warn(
        `dataforseo.task_post.rejected-entry (${entry.status_code}): ${entry.status_message}`,
      );
      continue;
    }
    posted.push({ ...task, taskId: entry.id });
  }

  return {
    data: posted,
    billing: {
      path: ["v3", "serp", "google", "organic", "task_post"],
      costUsd,
    },
  };
}

type RankCheckTaskOutcome =
  | { status: "pending" }
  | { status: "failed"; message: string }
  | { status: "completed"; result: RankCheckResult };

/**
 * Collect one queued task's result. Deliberately not metered and not wrapped
 * in the billing envelope: collection is free (the task was charged at
 * task_post), and the task_get response carries the task's settled cost
 * (reduced when stop_crawl_on_match ended the crawl early) — running it
 * through the metering seam would charge the customer twice.
 */
export async function fetchRankCheckTaskResult(input: {
  taskId: string;
  keywordId: string;
  keyword: string;
  targetDomain: string;
  /** How deep the queued task was posted with — the resolver looks that far. */
  depth: number;
}): Promise<RankCheckTaskOutcome> {
  const response = await serpApi().googleOrganicTaskGetAdvanced(input.taskId);
  const task = response?.tasks?.[0];
  if (!response || response.status_code !== 20000 || !task) {
    throw new AppError(
      "INTERNAL_ERROR",
      response?.status_message || "DataForSEO task_get failed",
    );
  }

  if (isTaskInProgress(task)) {
    return { status: "pending" };
  }

  if (task.status_code !== 20000) {
    // "No Search Results" is valid for obscure/new keywords — same treatment
    // as the live path's treatNoResultsAsEmpty.
    if (!isNoResultsTask(task)) {
      return {
        status: "failed",
        message:
          task.status_message || `DataForSEO task failed (${task.status_code})`,
      };
    }
    return {
      status: "completed",
      result: buildRankCheckResult(input, []),
    };
  }

  const items = parseTaskItems(
    "google-organic-task-get-advanced",
    task,
    serpSnapshotItemSchema,
  );
  return {
    status: "completed",
    result: await buildRankCheckResultResolving(input, items),
  };
}

export async function fetchLocalSerp(input: {
  keyword: string;
  locationCoordinate?: string;
  languageCode: string;
  searchType: "maps" | "local_finder";
  device: "desktop" | "mobile";
  depth: number;
  searchPlaces?: boolean;
}): Promise<DataforseoApiResponse<Record<string, unknown>[]>> {
  const os = input.device === "desktop" ? "windows" : "android";

  // Maps and Local Finder return different SDK item models; both carry an index
  // signature, so the typed items assign cleanly to the generic row shape.
  if (input.searchType === "maps") {
    const response = await serpApi().googleMapsLiveAdvanced([
      new SerpGoogleMapsLiveAdvancedRequestInfo({
        keyword: input.keyword,
        location_coordinate: input.locationCoordinate,
        language_code: input.languageCode,
        device: input.device,
        os,
        depth: input.depth,
        search_places: input.searchPlaces,
      }),
    ]);
    // 40501 = billed empty SERP; DataForSEO returns it for some coordinate-only
    // Maps and Local Finder queries (both paths below opt in).
    const task = assertOk(response, { treatNoResultsAsEmpty: true });
    return {
      data: task.result?.[0]?.items ?? [],
      billing: buildTaskBilling(task),
    };
  }

  const response = await serpApi().googleLocalFinderLiveAdvanced([
    new SerpGoogleLocalFinderLiveAdvancedRequestInfo({
      keyword: input.keyword,
      location_coordinate: input.locationCoordinate,
      language_code: input.languageCode,
      device: input.device,
      os,
      depth: input.depth,
    }),
  ]);
  const task = assertOk(response, { treatNoResultsAsEmpty: true });
  return {
    data: task.result?.[0]?.items ?? [],
    billing: buildTaskBilling(task),
  };
}
