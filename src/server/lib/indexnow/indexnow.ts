/**
 * IndexNow push primitives.
 *
 * Ported from the standalone indexnow-console project, reshaped for the
 * Workers runtime: no axios, no local files — the site configuration lives
 * in D1 and every HTTP call goes through `fetch`. MD5 comes from
 * node:crypto, which the Workers runtime provides under nodejs_compat.
 */
import { createHash } from "node:crypto";

/**
 * Where a push is delivered.
 *
 * `api.indexnow.org` is the shared endpoint and notifies every
 * IndexNow participant (Bing, Yandex, Baidu, Naver, ...). `bing.com`
 * notifies Bing alone — useful when the site only wants Bing to know.
 */
export const INDEXNOW_ENDPOINTS = {
  all: "https://api.indexnow.org/indexnow",
  bing: "https://www.bing.com/indexnow",
} as const;

export type IndexNowTarget = keyof typeof INDEXNOW_ENDPOINTS;

/** IndexNow accepts at most 10 000 URLs per request. */
export const MAX_BATCH_SIZE = 10_000;

/** How deep a sitemap index may nest before the walk is cut off. */
const MAX_SITEMAP_DEPTH = 3;

export type SitemapEntry = {
  url: string;
  lastmod: string;
};

/** The IndexNow spec: 8-128 characters, a-z A-Z 0-9 and "-". */
export function isValidIndexNowKey(key: string | null | undefined): boolean {
  if (!key) return false;
  return /^[a-zA-Z0-9-]{8,128}$/.test(key);
}

/**
 * Generates a 64-character hex key.
 *
 * The spec allows 8-128 characters; 32 random bytes rendered as hex is
 * what the official tooling produces.
 */
export function generateIndexNowKey(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Strips the XML entities that show up in sitemap URLs. */
function unescapeXml(value: string): string {
  return value
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCharCode(Number(code)))
    .replace(/&amp;/g, "&");
}

/**
 * Fetches a sitemap and returns its URLs.
 *
 * A `<sitemapindex>` is walked recursively (each child sitemap is fetched);
 * a plain `<urlset>` yields the URLs it lists. A child that fails to load
 * is skipped rather than failing the whole sitemap — one broken locale
 * should not stop the push for the others.
 */
export async function fetchSitemapEntries(
  url: string,
  depth = 0,
): Promise<SitemapEntry[]> {
  if (depth > MAX_SITEMAP_DEPTH) return [];

  const response = await fetch(url, {
    headers: { "User-Agent": "OpenSEO IndexNow (+https://github.com/every-app/open-seo)" },
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} for ${url}`);
  }
  const xml = await response.text();

  if (/<sitemapindex[\s>]/i.test(xml)) {
    const entries: SitemapEntry[] = [];
    const blockRe = /<sitemap>([\s\S]*?)<\/sitemap>/g;
    let block: RegExpExecArray | null;
    while ((block = blockRe.exec(xml)) !== null) {
      const loc = /<loc>([\s\S]*?)<\/loc>/.exec(block[1] ?? "");
      if (!loc?.[1]) continue;
      const childUrl = unescapeXml(loc[1].trim());
      try {
        entries.push(...(await fetchSitemapEntries(childUrl, depth + 1)));
      } catch {
        // A broken child sitemap (a locale that 404s, say) must not sink the
        // whole walk — the rest of the URLs are still worth pushing.
      }
    }
    return entries;
  }

  const entries: SitemapEntry[] = [];
  const urlRe = /<url>([\s\S]*?)<\/url>/g;
  let block: RegExpExecArray | null;
  while ((block = urlRe.exec(xml)) !== null) {
    const body = block[1] ?? "";
    const loc = /<loc>([\s\S]*?)<\/loc>/.exec(body);
    if (!loc?.[1]) continue;
    const lastmod = /<lastmod>([\s\S]*?)<\/lastmod>/.exec(body);
    entries.push({
      url: unescapeXml(loc[1].trim()),
      lastmod: lastmod?.[1] ? unescapeXml(lastmod[1].trim()) : "",
    });
  }
  return entries;
}

/** Sitemap paths worth trying when the site has no configured sitemap. */
export function sitemapCandidates(
  host: string,
  configured?: string | null,
): string[] {
  const list: string[] = [];
  if (configured) list.push(configured);
  const origin = `https://${host}`;
  for (const path of [
    "/sitemap.xml",
    "/sitemap_index.xml",
    "/sitemap-index.xml",
    "/wp-sitemap.xml",
    "/sitemap1.xml",
  ]) {
    const candidate = origin + path;
    if (!list.includes(candidate)) list.push(candidate);
  }
  return list;
}

/**
 * Finds the first sitemap that actually parses, and returns its entries.
 *
 * Sites disagree about where the sitemap lives, so a wrong guess must
 * fall through to the next candidate instead of failing.
 */
export async function loadSitemapEntries(input: {
  host: string;
  configuredSitemapUrl?: string | null;
}): Promise<{ sitemapUrl: string; entries: SitemapEntry[] }> {
  let lastError: unknown = null;
  for (const candidate of sitemapCandidates(input.host, input.configuredSitemapUrl)) {
    try {
      const entries = await fetchSitemapEntries(candidate);
      if (entries.length > 0) return { sitemapUrl: candidate, entries };
      lastError = new Error("该 sitemap 未解析到 URL");
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("未找到可用的 sitemap");
}

/**
 * Stable fingerprint of a URL's `lastmod`.
 *
 * The incremental push compares this against the stored one to decide
 * whether a URL changed, so it has to be stable across runs and cheap to
 * store. The digest is MD5 of `url|lastmod` — the same formula the
 * standalone indexnow-console tool used, so state imported from that tool
 * still matches after the move.
 */
export function hashUrlChange(url: string, lastmod: string): string {
  return createHash("md5").update(`${url}|${lastmod}`).digest("hex");
}

export type IndexNowPushOutcome = {
  success: boolean;
  pushed: number;
  httpCode: number;
  error?: string;
};

/**
 * Pushes URLs to the IndexNow endpoint.
 *
 * URLs are sent in batches (the endpoint caps at 10 000) and a failed batch
 * is retried. A 403 "SiteVerificationNotCompleted" means the engine is
 * still checking the key file — that is a temporary state, so it gets a
 * longer wait than a plain 5xx.
 */
export async function pushUrlsToIndexNow(input: {
  host: string;
  key: string;
  urls: string[];
  /** Who to notify. Defaults to every IndexNow participant. */
  target?: IndexNowTarget;
}): Promise<IndexNowPushOutcome> {
  if (!isValidIndexNowKey(input.key)) {
    return {
      success: false,
      pushed: 0,
      httpCode: 0,
      error: "IndexNow key 未配置或格式不正确（8-128 位字母/数字/短横线）",
    };
  }
  if (input.urls.length === 0) {
    return { success: true, pushed: 0, httpCode: 0 };
  }

  const keyLocation = `https://${input.host}/${input.key}.txt`;
  const endpoint = INDEXNOW_ENDPOINTS[input.target ?? "all"];
  let pushed = 0;
  let lastStatus = 0;

  for (let offset = 0; offset < input.urls.length; offset += MAX_BATCH_SIZE) {
    const batch = input.urls.slice(offset, offset + MAX_BATCH_SIZE);
    const body = JSON.stringify({
      host: input.host,
      key: input.key,
      keyLocation,
      urlList: batch,
    });

    let ok = false;
    let lastError = "";
    let attempt = 0;
    let maxAttempts = 3;

    while (attempt < maxAttempts) {
      attempt += 1;
      try {
        const response = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json; charset=utf-8" },
          body,
        });
        lastStatus = response.status;
        if (response.ok) {
          ok = true;
          pushed += batch.length;
          break;
        }
        const text = await response.text().catch(() => "");
        lastError = `HTTP ${response.status} ${text.slice(0, 200)}`;
        // The engine verifies the key file asynchronously, so this is worth
        // waiting out rather than failing on the first try.
        if (response.status === 403 && text.includes("SiteVerificationNotCompleted")) {
          maxAttempts = 4;
          await sleep(20_000 * attempt);
          continue;
        }
        if (response.status === 429 || response.status >= 500) {
          await sleep(3_000 * attempt);
          continue;
        }
        break;
      } catch (error) {
        lastError = error instanceof Error ? error.message : String(error);
        await sleep(3_000 * attempt);
      }
    }

    if (!ok) {
      return { success: false, pushed, httpCode: lastStatus, error: lastError };
    }
  }

  return { success: true, pushed, httpCode: lastStatus || 200 };
}

/**
 * Checks that the key file is published at the site's root and contains
 * exactly the key.
 */
export async function verifyIndexNowKey(input: {
  host: string;
  key: string;
}): Promise<{ valid: boolean; keyUrl: string; message: string }> {
  const keyUrl = `https://${input.host}/${input.key}.txt`;
  if (!input.key) {
    return { valid: false, keyUrl, message: "未填写 IndexNow Key" };
  }
  try {
    const response = await fetch(keyUrl, {
      headers: { "User-Agent": "OpenSEO IndexNow" },
    });
    if (!response.ok) {
      return {
        valid: false,
        keyUrl,
        message: `HTTP ${response.status}，请确认该地址可访问`,
      };
    }
    const body = (await response.text()).trim();
    if (body === input.key) {
      return { valid: true, keyUrl, message: "密钥文件校验通过" };
    }
    return { valid: false, keyUrl, message: "密钥文件内容与填写的 key 不一致" };
  } catch (error) {
    return {
      valid: false,
      keyUrl,
      message: error instanceof Error ? error.message : String(error),
    };
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
