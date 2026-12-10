import { googleApiUrl } from "@/server/features/google/google-endpoints";

/**
 * Google hides the destination of some organic results behind an opaque
 * redirect: `https://google.com/goto?url=<encrypted token>`. DataForSEO
 * reports those results with `domain: "google.com"` because the display URL
 * is not available any more, so a domain match against that payload never
 * succeeds and the keyword is recorded as "not ranking" even when the site
 * does rank.
 *
 * The destination is still reachable — following the redirect returns the
 * real landing page. This module resolves those redirects and hands the real
 * hostnames back so the rank check can match on them.
 *
 * When DataForSEO returns normal URLs again the resolver is never called:
 * the rank check matches on `domain` directly and returns.
 */

/** Google's opaque result link. */
const OPAQUE_REDIRECT = /^https?:\/\/(www\.)?google\.[a-z.]+\/goto\?/i;

/** How many redirects to follow before giving up. */
const MAX_REDIRECT_HOPS = 3;

/**
 * Backoff between retries of a bot-checked redirect.
 *
 * Google answers a blocked lookup with the bot-check page in under a second
 * and lets the same link through again about 20 seconds later. A backoff
 * that stays inside that window only burns attempts, so the first retries
 * are quick and the later ones wait long enough for the block to lift.
 */
const RETRY_BACKOFF_MS = [2000, 4000, 8000, 15000, 25000];

/**
 * A browser user agent — Google serves the redirect target differently to
 * unknown clients.
 */
const BROWSER_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

/** Whether `url` is one of Google's opaque result links. */
export function isOpaqueGoogleRedirect(
  url: string | null | undefined,
): boolean {
  return typeof url === "string" && OPAQUE_REDIRECT.test(url);
}

/**
 * Whether `hostname` is the tracked domain itself or one of its
 * subdomains.
 */
export function hostMatchesDomain(
  hostname: string,
  targetDomain: string,
): boolean {
  const host = hostname.trim().toLowerCase();
  const target = targetDomain.trim().toLowerCase();
  if (!host || !target) return false;
  return host === target || host.endsWith(`.${target}`);
}

/** Routes a Google URL through the configured reverse proxy, if any. */
async function routeThroughProxy(url: string): Promise<string> {
  const parsed = new URL(url);
  return googleApiUrl(parsed.host, parsed.pathname + parsed.search);
}

/**
 * Follows Google's opaque result redirect to the real landing page.
 * Returns the final URL, or null when it cannot be resolved.
 */
export async function resolveOpaqueRedirect(
  url: string,
  fetchImpl: typeof fetch = fetch,
  attempts = 6,
): Promise<string | null> {
  for (let attempt = 0; attempt < Math.max(1, attempts); attempt += 1) {
    const resolved = await followOpaqueRedirect(url, fetchImpl);
    if (resolved) return resolved;
    // Google answers the first attempt of a fresh link with a bot-check
    // page instead of the redirect; a retry a moment later gets the real
    // destination.
    if (attempt < attempts - 1) {
      const wait =
        RETRY_BACKOFF_MS[Math.min(attempt, RETRY_BACKOFF_MS.length - 1)];
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
  }
  return null;
}

/** One pass over the redirect chain. */
async function followOpaqueRedirect(
  url: string,
  fetchImpl: typeof fetch,
): Promise<string | null> {
  // The chain has to start at google.com: it answers with a 301 to the very
  // same link on www.google.com, and only that second request carries the
  // session Google needs before it hands out the destination. Asking for
  // www.google.com straight away returns the bot-check page instead.
  let current = url;
  for (let hop = 0; hop < MAX_REDIRECT_HOPS; hop += 1) {
    let response: Response;
    try {
      response = await fetchImpl(await routeThroughProxy(current), {
        redirect: "manual",
        headers: {
          "User-Agent": BROWSER_USER_AGENT,
          Accept: "text/html,application/xhtml+xml",
        },
      });
    } catch {
      return null;
    }

    const location = response.headers.get("location");
    if (!location) return null;

    let next: string;
    try {
      next = new URL(location, current).href;
    } catch {
      return null;
    }
    // The first hop only canonicalises google.com -> www.google.com; the
    // second one carries the real destination.
    if (!isOpaqueGoogleRedirect(next)) return next;
    current = next;
  }
  return null;
}

/** An organic result that may need its domain resolved. */
export type OpaqueSerpCandidate = {
  rankGroup?: number | null;
  url?: string | null;
};

export type ResolvedTarget = {
  /** 1-based position among organic results. */
  position: number | null;
  /** The real landing page URL. */
  url: string;
};

/** How much of the result set could be resolved. */
export type ResolutionCoverage = {
  /** Candidates whose real destination was recovered. */
  resolved: number;
  /** Candidates that were looked at in total. */
  total: number;
};

/**
 * Finds the tracked domain among opaque results by resolving their real
 * destinations.
 *
 * Candidates are walked in rank order and resolved in small batches so the
 * walk stops as soon as the domain shows up — a site ranked at position 3
 * costs three lookups, not fifty.
 */
export async function findTargetDomainByResolving(
  candidates: OpaqueSerpCandidate[],
  targetDomain: string,
  options: {
    resolve: (url: string) => Promise<string | null>;
    concurrency?: number;
    /** How many candidates to look at at most. */
    limit?: number;
    /** Reports how many candidates were resolved. */
    onCoverage?: (coverage: ResolutionCoverage) => void;
  },
): Promise<ResolvedTarget | null> {
  const concurrency = Math.max(1, options.concurrency ?? 2);
  const limit = options.limit ?? Number.POSITIVE_INFINITY;

  const usable = candidates
    .filter((candidate) => isOpaqueGoogleRedirect(candidate.url))
    .sort((a, b) => (a.rankGroup ?? Number.MAX_SAFE_INTEGER) - (b.rankGroup ?? Number.MAX_SAFE_INTEGER))
    .slice(0, limit);

  let resolvedCount = 0;
  for (let index = 0; index < usable.length; index += concurrency) {
    const batch = usable.slice(index, index + concurrency);
    const resolved = await Promise.all(
      batch.map(async (candidate) => {
        const finalUrl = await options.resolve(candidate.url as string);
        if (!finalUrl) return null;
        let hostname: string;
        try {
          hostname = new URL(finalUrl).hostname;
        } catch {
          return null;
        }
        return {
          rankGroup: candidate.rankGroup ?? null,
          url: finalUrl,
          hostname,
        };
      }),
    );

    resolvedCount += resolved.filter((entry) => entry !== null).length;
    options.onCoverage?.({
      resolved: resolvedCount,
      total: usable.length,
    });

    const hit = resolved
      .filter(
        (entry): entry is {
          rankGroup: number | null;
          url: string;
          hostname: string;
        } => entry !== null && hostMatchesDomain(entry.hostname, targetDomain),
      )
      .sort(
        (a, b) =>
          (a.rankGroup ?? Number.MAX_SAFE_INTEGER) -
          (b.rankGroup ?? Number.MAX_SAFE_INTEGER),
      )[0];

    if (hit) return { position: hit.rankGroup, url: hit.url };
  }

  return null;
}
