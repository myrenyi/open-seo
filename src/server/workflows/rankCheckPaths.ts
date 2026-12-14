import type { WorkflowStep } from "cloudflare:workers";
import { RankTrackingRepository } from "@/server/features/rank-tracking/repositories/RankTrackingRepository";
import {
  fetchRankCheckTaskResult,
  MAX_TASKS_PER_POST,
} from "@/server/lib/dataforseo";
import type {
  createDataforseoClient,
  PostedRankCheckTask,
  RankCheckResult,
  RankCheckTaskInput,
} from "@/server/lib/dataforseo";
import type { RankTrackingConfig } from "@/types/schemas/rank-tracking";
import { KEYWORDS_PER_BATCH, pickBestResult } from "@/shared/rank-tracking";
import { pgStep } from "@/server/workflows/pgStep";

const SINGLE_ATTEMPT_STEP_CONFIG = {
  retries: { limit: 0, delay: "1 second" as const },
  // Every keyword may need one Google lookup per SERP result to recover the
  // real domain behind Google's opaque redirect, so a batch takes minutes
  // rather than seconds. Two minutes was not enough — the step timed out
  // mid-batch and the run died after 20 of 221 keywords.
  // Sampling rounds (see SAMPLE_ROUND_DELAY_MS) add a few minutes to a
  // batch, so the ceiling has to cover them.
  timeout: "10 minutes" as const,
};

/**
 * Keywords checked per live step.
 *
 * Smaller than the queued path's batch on purpose: each keyword resolves
 * its SERP candidates concurrently, so the batch size decides how many
 * requests hit Google at once. Too many and Google throttles the redirect
 * lookups, which turns a fast check into a failed one.
 */
const LIVE_KEYWORDS_PER_BATCH = 2;

/**
 * Pause before retrying a failed live call. Long enough for DataForSEO's
 * transient failures to clear, short enough to stay inside the step timeout.
 */
const LIVE_RETRY_DELAY_MS = 12_000;

/**
 * Pause between sampling rounds for a keyword the first round did not find.
 *
 * Google does not serve one fixed SERP per query: the same query answered a
 * few minutes apart can be a completely different result set (a local
 * variant, a language-cluster variant, ...). Sampling again only helps if
 * the two rounds actually see different variants, hence the pause.
 */
const SAMPLE_ROUND_DELAY_MS = 10_000;

type KeywordEntry = { id: string; keyword: string };
type RankCheckResultWithDevice = RankCheckResult & {
  device: "desktop" | "mobile";
};

function mapResultsToSnapshotRows(
  runId: string,
  results: RankCheckResultWithDevice[],
) {
  // A result whose SERP could not be resolved reliably must not become a
  // snapshot: it would claim "no ranking" for a keyword the site may well
  // rank for. Leaving it out keeps the history honest.
  const verified = results.filter((r) => !r.unverified);
  const skipped = results.length - verified.length;
  if (skipped > 0) {
    console.warn(
      `[rank-check] ${runId} skipped ${skipped} keyword(s): Google's redirect lookups were throttled, so the domain could not be resolved`,
    );
  }
  return verified.map((r) => ({
    runId,
    trackingKeywordId: r.keywordId,
    keyword: r.keyword,
    device: r.device,
    position: r.position,
    url: r.url,
    serpFeatures:
      r.serpFeatures.length > 0 ? JSON.stringify(r.serpFeatures) : null,
    paaQuestions:
      r.paaQuestions.length > 0 ? JSON.stringify(r.paaQuestions) : null,
  }));
}

interface CheckContext {
  client: ReturnType<typeof createDataforseoClient>;
  keywords: KeywordEntry[];
  devices: RankTrackingConfig["devices"];
  serpDepth: number;
  domain: string;
  /**
   * Restrict the match to one exact hostname. When set, the domain's other
   * subdomains (de., fil., ...) no longer count as a ranking.
   */
  hostFilter: string | null;
  /**
   * How many times a keyword is sampled when the target domain is not in the
   * first result set. The best (lowest) position across the samples wins.
   */
  sampleCount: number;
  locationCode: number;
  languageCode: string;
  locationName?: string;
  runId: string;
}

/** Expand keywords into one task input per keyword/device pair. */
function expandToTaskInputs(
  keywords: KeywordEntry[],
  devices: RankTrackingConfig["devices"],
): RankCheckTaskInput[] {
  const deviceList: Array<"desktop" | "mobile"> =
    devices === "both" ? ["desktop", "mobile"] : [devices];
  return keywords.flatMap((kw) =>
    deviceList.map((device) => ({
      keyword: kw.keyword,
      keywordId: kw.id,
      device,
    })),
  );
}

// ---------------------------------------------------------------------------
// Step bodies. Each runs inside a single step.do: inputs are its parameters,
// the return value is what the workflow engine persists and replays. They must
// not touch any mutable state outside their arguments.
// ---------------------------------------------------------------------------

/**
 * Check keyword/device pairs against the live endpoint and persist snapshots.
 * Per-call failures are logged and skipped (the metered client already charged
 * or refused each call individually). Returns the snapshot count written.
 */
async function checkBatchLive(
  ctx: CheckContext,
  tasks: RankCheckTaskInput[],
): Promise<{ written: number; failed: RankCheckTaskInput[]; calls: number }> {
  const call = (task: RankCheckTaskInput) =>
    ctx.client.serp
      .rankCheck({
        keyword: task.keyword,
        keywordId: task.keywordId,
        locationCode: ctx.locationCode,
        languageCode: ctx.languageCode,
        locationName: ctx.locationName,
        device: task.device,
        targetDomain: ctx.domain,
        hostFilter: ctx.hostFilter,
        depth: ctx.serpDepth,
      })
      .then((r) => ({ ...r, device: task.device }));

  const taskKey = (task: RankCheckTaskInput) =>
    `${task.keywordId}:${task.device}`;
  const best = new Map<string, RankCheckResultWithDevice>();
  const failed: RankCheckTaskInput[] = [];
  // Every call to the live endpoint is billed, including the ones that fail
  // and the extra sampling rounds — the ledger has to reflect that.
  let calls = tasks.length;

  const keepBest = (task: RankCheckTaskInput, result: RankCheckResultWithDevice) => {
    const key = taskKey(task);
    best.set(key, pickBestResult(best.get(key), result));
  };

  const settled = await Promise.allSettled(tasks.map(call));
  settled.forEach((outcome, index) => {
    if (outcome.status === "fulfilled") {
      keepBest(tasks[index]!, outcome.value);
    } else {
      failed.push(tasks[index]!);
    }
  });

  // DataForSEO's live endpoint answers "Internal SE Server Error" for a share
  // of long-tail queries once the requested depth grows — and it bills the
  // call anyway. The very same keyword succeeds on a second attempt, so a
  // failed call is retried once after a short pause instead of being written
  // off as "not ranking" — which is what used to make rankings vanish from
  // the table even though the site ranks for the word.
  if (failed.length > 0) {
    console.warn(
      `[rank-check] ${ctx.runId} ${failed.length} live call(s) failed, retrying once`,
    );
    await new Promise((resolve) => setTimeout(resolve, LIVE_RETRY_DELAY_MS));
    calls += failed.length;
    const retried = await Promise.allSettled(failed.map(call));
    retried.forEach((outcome, index) => {
      if (outcome.status === "fulfilled") {
        keepBest(failed[index]!, outcome.value);
      } else {
        console.error(
          `[rank-check] ${ctx.runId} live call failed twice:`,
          outcome.reason,
        );
      }
    });
  }

  // Sampling: Google serves a different result set for the same query
  // depending on which variant it hands out (a local one, a language-cluster
  // one, ...). A single snapshot therefore misses the target's real position
  // most of the time, and the check reports "not ranking" for words the site
  // does rank for. Sampling the keyword again and keeping the best position
  // across the rounds is what matches what a searcher actually sees.
  const rounds = Math.max(1, ctx.sampleCount);
  for (let round = 1; round < rounds; round++) {
    const pending = tasks.filter((task) => {
      const current = best.get(taskKey(task));
      return !current || current.position === null;
    });
    if (pending.length === 0) break;
    console.log(
      `[rank-check] ${ctx.runId} sampling round ${round + 1}/${rounds} for ${pending.length} keyword(s) the first round did not find`,
    );
    await new Promise((resolve) => setTimeout(resolve, SAMPLE_ROUND_DELAY_MS));
    calls += pending.length;
    const sampled = await Promise.allSettled(pending.map(call));
    sampled.forEach((outcome, index) => {
      if (outcome.status === "fulfilled") {
        keepBest(pending[index]!, outcome.value);
      }
    });
  }

  const results = [...best.values()];
  if (results.length > 0) {
    await RankTrackingRepository.insertSnapshots(
      mapResultsToSnapshotRows(ctx.runId, results),
    );
  }
  // Keyword/device pairs the live endpoint could not answer. The caller
  // sends them through the task queue, which serves the same depth reliably.
  const stillFailed = tasks.filter((task) => !best.has(taskKey(task)));
  return { written: results.length, failed: stillFailed, calls };
}

/**
 * Check keywords via Live API, parallel devices per keyword, real-time progress.
 * Snapshots are written incrementally after each batch so partial results
 * survive batch failures. ~6s per keyword batch.
 * Billing is handled per-call by the metered client.
 */
export async function runLiveCheck(
  step: WorkflowStep,
  ctx: CheckContext,
): Promise<{ failedKeywords: KeywordEntry[]; calls: number }> {
  const failedKeywordIds = new Set<string>();
  let calls = 0;
  for (let i = 0; i < ctx.keywords.length; i += LIVE_KEYWORDS_PER_BATCH) {
    const keywordBatch = ctx.keywords.slice(i, i + LIVE_KEYWORDS_PER_BATCH);
    const batchTasks = expandToTaskInputs(keywordBatch, ctx.devices);
    const batchIndex = Math.floor(i / LIVE_KEYWORDS_PER_BATCH);
    const keywordsChecked = i + keywordBatch.length;

    const batch = await pgStep(
      step,
      `live-batch-${batchIndex}`,
      SINGLE_ATTEMPT_STEP_CONFIG,
      async () => {
        const { written, failed, calls: batchCalls } = await checkBatchLive(ctx, batchTasks);
        // Progress for the UI; finalize recounts from the DB anyway.
        await RankTrackingRepository.updateRun(ctx.runId, {
          keywordsChecked,
        });
        return { written, failed: failed.map((task) => task.keywordId), calls: batchCalls };
      },
    );
    for (const keywordId of batch.failed) failedKeywordIds.add(keywordId);
    calls += batch.calls;
  }
  return {
    failedKeywords: ctx.keywords.filter((keyword) => failedKeywordIds.has(keyword.id)),
    calls,
  };
}

// Poll cadence for queued tasks. Standard-priority tasks complete in ~5
// minutes on average, so the first check waits 4 minutes; cumulative waits are
// 4 / 6 / 8 / 10 / 12 / 15 minutes, after which stragglers fall back to the
// live endpoint.
const QUEUED_POLL_INTERVALS = [
  "4 minutes",
  "2 minutes",
  "2 minutes",
  "2 minutes",
  "2 minutes",
  "3 minutes",
] as const;



/** Max task_get calls per collect round (bounds one round's fan-out). */
const TASK_GETS_PER_COLLECT = 500;

/**
 * Concurrent task_get calls per collect round.
 *
 * Each collected task also resolves its SERP candidates, so this doubles as
 * the cap on how many Google lookups run at the same time.
 */
const TASK_GET_CONCURRENCY = 5;

// Collect steps may issue hundreds of task_get calls, so they get more room
// than SINGLE_ATTEMPT_STEP_CONFIG's 2-minute timeout. Unlike the metered
// steps, retrying is safe and free: task_get isn't charged and snapshot
// inserts are onConflictDoNothing.
const COLLECT_STEP_CONFIG = {
  retries: { limit: 2, delay: "10 seconds" as const },
  timeout: "5 minutes" as const,
};

interface CollectRoundOutcome {
  /** Snapshots written this round. */
  collected: number;
  /** Tasks still in DataForSEO's queue — poll again next round. */
  stillPending: PostedRankCheckTask[];
  /** Tasks DataForSEO failed — route to the live fallback. */
  failed: PostedRankCheckTask[];
}

/**
 * Fetch results for queued tasks (one free task_get each), persist completed
 * snapshots, and update run progress. Transient task_get failures stay
 * pending for the next round.
 */
async function collectQueuedRound(
  ctx: CheckContext,
  tasks: PostedRankCheckTask[],
): Promise<CollectRoundOutcome> {
  const completed: RankCheckResultWithDevice[] = [];
  const stillPending: PostedRankCheckTask[] = [];
  const failed: PostedRankCheckTask[] = [];

  for (let i = 0; i < tasks.length; i += TASK_GET_CONCURRENCY) {
    const chunk = tasks.slice(i, i + TASK_GET_CONCURRENCY);
    const settled = await Promise.allSettled(
      chunk.map((task) =>
        fetchRankCheckTaskResult({
          taskId: task.taskId,
          keywordId: task.keywordId,
          keyword: task.keyword,
          targetDomain: ctx.domain,
          hostFilter: ctx.hostFilter,
          depth: ctx.serpDepth,
        }),
      ),
    );
    settled.forEach((result, index) => {
      const task = chunk[index];
      if (result.status === "rejected") {
        // Transient fetch failure — try again next round.
        console.warn(
          `[rank-check] ${ctx.runId} task_get failed:`,
          result.reason,
        );
        stillPending.push(task);
      } else if (result.value.status === "pending") {
        stillPending.push(task);
      } else if (result.value.status === "failed") {
        console.warn(
          `[rank-check] ${ctx.runId} task ${task.taskId} failed: ${result.value.message}`,
        );
        failed.push(task);
      } else {
        completed.push({ ...result.value.result, device: task.device });
      }
    });
  }

  if (completed.length > 0) {
    await RankTrackingRepository.insertSnapshots(
      mapResultsToSnapshotRows(ctx.runId, completed),
    );
    // Progress for the UI; finalize recounts from the DB anyway.
    const snapshots = await RankTrackingRepository.getSnapshotsForRun(
      ctx.runId,
    );
    await RankTrackingRepository.updateRun(ctx.runId, {
      keywordsChecked: new Set(snapshots.map((s) => s.trackingKeywordId)).size,
    });
  }

  return { collected: completed.length, stillPending, failed };
}

/** Per-run accounting for the queued path, in keyword/device task units. */
export interface QueuedCheckStats {
  /** Tasks accepted into DataForSEO's queue. */
  queueTasks: number;
  /** Task results collected from the queue within the polling window. */
  queueCollected: number;
  /** Tasks routed to the live fallback (rejected, failed, or timed out). */
  fallbackTasks: number;
  /** Fallback tasks that produced a snapshot. */
  fallbackChecked: number;
  /** Live SERP calls made by the fallback (each one is billed). */
  liveCalls: number;
}

/**
 * Check keywords via DataForSEO's standard task queue (~30% of live cost).
 * Posts every keyword/device pair as a queued task, then polls task_get for
 * ~15 minutes, writing snapshots incrementally as tasks complete. Anything
 * still unfinished after the polling window — plus tasks DataForSEO rejected
 * or failed — gets one shot at the live endpoint so a run never hangs on a
 * stuck queue. Billing happens at task_post (and per live-fallback call).
 */
export async function runQueuedCheck(
  step: WorkflowStep,
  ctx: CheckContext,
): Promise<QueuedCheckStats> {
  const taskInputs = expandToTaskInputs(ctx.keywords, ctx.devices);

  // Post all tasks to the queue, <=100 per request, one metered step each.
  // A failed chunk must not abort the run — earlier chunks were already
  // charged at DataForSEO, so their results have to be collected. The failed
  // chunk's pairs go to the live fallback instead.
  let pending: PostedRankCheckTask[] = [];
  const fallback: RankCheckTaskInput[] = [];
  for (let i = 0; i < taskInputs.length; i += MAX_TASKS_PER_POST) {
    const chunk = taskInputs.slice(i, i + MAX_TASKS_PER_POST);
    const postIndex = Math.floor(i / MAX_TASKS_PER_POST);
    let posted: PostedRankCheckTask[];
    try {
      posted = await pgStep(
        step,
        `post-tasks-${postIndex}`,
        SINGLE_ATTEMPT_STEP_CONFIG,
        async () =>
          ctx.client.serp.rankCheckTaskPost({
            tasks: chunk,
            locationCode: ctx.locationCode,
            languageCode: ctx.languageCode,
            locationName: ctx.locationName,
            depth: ctx.serpDepth,
            targetDomain: ctx.domain,
          }),
      );
    } catch (error) {
      console.warn(
        `[rank-check] ${ctx.runId} post-tasks-${postIndex} failed:`,
        error,
      );
      fallback.push(...chunk);
      continue;
    }
    pending.push(...posted);
    if (posted.length < chunk.length) {
      const acceptedKeys = new Set(
        posted.map((t) => `${t.keywordId}:${t.device}`),
      );
      fallback.push(
        ...chunk.filter((t) => !acceptedKeys.has(`${t.keywordId}:${t.device}`)),
      );
    }
  }

  const stats: QueuedCheckStats = {
    queueTasks: pending.length,
    queueCollected: 0,
    fallbackTasks: 0,
    fallbackChecked: 0,
    liveCalls: 0,
  };

  // Poll until everything is collected or the ~15 minute window closes. A
  // collect failure (past its retries) leaves that round's tasks pending for
  // the next round — or the live fallback — instead of failing the run; the
  // posted tasks are already paid for.
  for (
    let round = 0;
    round < QUEUED_POLL_INTERVALS.length && pending.length > 0;
    round++
  ) {
    await step.sleep(`wait-${round}`, QUEUED_POLL_INTERVALS[round]);

    // Cap task_gets per round so one collect step stays well inside the
    // per-invocation subrequest limit at the 1000-keyword config ceiling.
    const batch = pending.slice(0, TASK_GETS_PER_COLLECT);
    const overflow = pending.slice(TASK_GETS_PER_COLLECT);

    let outcome: CollectRoundOutcome;
    try {
      outcome = await pgStep(
        step,
        `collect-${round}`,
        COLLECT_STEP_CONFIG,
        () => collectQueuedRound(ctx, batch),
      );
    } catch (error) {
      console.warn(`[rank-check] ${ctx.runId} collect-${round} failed:`, error);
      continue;
    }

    stats.queueCollected += outcome.collected;
    pending = [...outcome.stillPending, ...overflow];
    fallback.push(...outcome.failed);
  }

  // Live fallback: queued tasks that never finished, failed, or were rejected
  // at post time. A straggler is double-billed (customer was metered the
  // queued post cost and now the live call too — fractions of a cent).
  // Progress isn't updated here; finalize recounts keywordsChecked from the
  // DB.
  const stragglers: RankCheckTaskInput[] = [...fallback, ...pending];
  stats.fallbackTasks = stragglers.length;
  if (stragglers.length === 0) return stats;

  console.log(
    `[rank-check] ${ctx.runId} live fallback for ${stragglers.length} task(s)`,
  );

  for (let i = 0; i < stragglers.length; i += LIVE_KEYWORDS_PER_BATCH) {
    const batch = stragglers.slice(i, i + LIVE_KEYWORDS_PER_BATCH);
    const batchIndex = Math.floor(i / LIVE_KEYWORDS_PER_BATCH);

    const fallbackResult = await pgStep(
      step,
      `fallback-batch-${batchIndex}`,
      SINGLE_ATTEMPT_STEP_CONFIG,
      () => checkBatchLive(ctx, batch),
    );
    stats.fallbackChecked += fallbackResult.written;
    stats.liveCalls += fallbackResult.calls;
  }

  return stats;
}
