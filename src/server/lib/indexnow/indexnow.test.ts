import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  INDEXNOW_ENDPOINTS,
  fetchSitemapEntries,
  generateIndexNowKey,
  hashUrlChange,
  isValidIndexNowKey,
  pushUrlsToIndexNow,
  sitemapCandidates,
} from "@/server/lib/indexnow/indexnow";

describe("isValidIndexNowKey", () => {
  it("accepts 8-128 characters of a-z A-Z 0-9 and dashes", () => {
    expect(isValidIndexNowKey("abcdefgh")).toBe(true);
    expect(isValidIndexNowKey("a-B-9".repeat(20))).toBe(true);
    expect(isValidIndexNowKey("a".repeat(128))).toBe(true);
  });

  it("rejects keys that are too short, too long or use other characters", () => {
    expect(isValidIndexNowKey("short")).toBe(false);
    expect(isValidIndexNowKey("a".repeat(129))).toBe(false);
    expect(isValidIndexNowKey("has space")).toBe(false);
    expect(isValidIndexNowKey("has_underscore")).toBe(false);
    expect(isValidIndexNowKey(null)).toBe(false);
    expect(isValidIndexNowKey("")).toBe(false);
  });
});

describe("generateIndexNowKey", () => {
  it("produces a valid 64-character hex key", () => {
    const key = generateIndexNowKey();
    expect(key).toHaveLength(64);
    expect(isValidIndexNowKey(key)).toBe(true);
  });

  it("produces a different key every time", () => {
    expect(generateIndexNowKey()).not.toBe(generateIndexNowKey());
  });
});

describe("hashUrlChange", () => {
  it("is stable for the same url and lastmod", () => {
    expect(hashUrlChange("https://a.com/x", "2026-01-01")).toBe(
      hashUrlChange("https://a.com/x", "2026-01-01"),
    );
  });

  it("changes when the lastmod changes", () => {
    expect(hashUrlChange("https://a.com/x", "2026-01-01")).not.toBe(
      hashUrlChange("https://a.com/x", "2026-01-02"),
    );
  });

  it("changes when the url changes", () => {
    expect(hashUrlChange("https://a.com/x", "2026-01-01")).not.toBe(
      hashUrlChange("https://a.com/y", "2026-01-01"),
    );
  });

  it("matches the md5 digest the standalone indexnow-console tool stored", () => {
    // The import from that tool brings its hashes along; they have to be
    // the same formula or every URL looks changed.
    expect(hashUrlChange("https://a.com/x", "2026-01-01")).toBe(
      "33c7ce1ee52e1795bf11249b35f2a9bd",
    );
  });
});

describe("pushUrlsToIndexNow", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("posts to the shared endpoint by default", async () => {
    const fetchMock = vi.fn(
      async (_input: RequestInfo | URL, _init?: RequestInit) =>
        new Response("{}", { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await pushUrlsToIndexNow({
      host: "example.com",
      key: "abcdefgh12345678",
      urls: ["https://example.com/a"],
    });

    expect(result.success).toBe(true);
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe(INDEXNOW_ENDPOINTS.all);
  });

  it("posts to Bing alone when the target says so", async () => {
    const fetchMock = vi.fn(
      async (_input: RequestInfo | URL, _init?: RequestInit) =>
        new Response("{}", { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await pushUrlsToIndexNow({
      host: "example.com",
      key: "abcdefgh12345678",
      urls: ["https://example.com/a"],
      target: "bing",
    });

    expect(String(fetchMock.mock.calls[0]?.[0])).toBe(INDEXNOW_ENDPOINTS.bing);
    expect(INDEXNOW_ENDPOINTS.bing).toBe("https://www.bing.com/indexnow");
  });

  it("refuses to push without a usable key", async () => {
    const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await pushUrlsToIndexNow({
      host: "example.com",
      key: "bad key",
      urls: ["https://example.com/a"],
    });

    expect(result.success).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("sitemapCandidates", () => {
  it("puts the configured sitemap first and keeps the common paths", () => {
    const list = sitemapCandidates("example.com", "https://example.com/custom.xml");
    expect(list[0]).toBe("https://example.com/custom.xml");
    expect(list).toContain("https://example.com/sitemap.xml");
    expect(list).toContain("https://example.com/wp-sitemap.xml");
  });

  it("never lists the same url twice", () => {
    const list = sitemapCandidates("example.com", "https://example.com/sitemap.xml");
    expect(new Set(list).size).toBe(list.length);
  });
});

describe("fetchSitemapEntries", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("reads urls and lastmod out of a urlset", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json(
          `<?xml version="1.0"?>
           <urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
             <url><loc>https://example.com/a</loc><lastmod>2026-01-02</lastmod></url>
             <url><loc>https://example.com/b</loc></url>
           </urlset>`,
          { headers: { "Content-Type": "application/xml" } },
        ),
      ),
    );

    const entries = await fetchSitemapEntries("https://example.com/sitemap.xml");
    expect(entries).toEqual([
      { url: "https://example.com/a", lastmod: "2026-01-02" },
      { url: "https://example.com/b", lastmod: "" },
    ]);
  });

  it("walks a sitemap index and merges the children", async () => {
    const bodies: Record<string, string> = {
      "https://example.com/sitemap.xml": `<?xml version="1.0"?>
        <sitemapindex>
          <sitemap><loc>https://example.com/sitemap-en.xml</loc></sitemap>
          <sitemap><loc>https://example.com/sitemap-de.xml</loc></sitemap>
        </sitemapindex>`,
      "https://example.com/sitemap-en.xml": `<?xml version="1.0"?>
        <urlset><url><loc>https://example.com/en</loc></url></urlset>`,
      "https://example.com/sitemap-de.xml": `<?xml version="1.0"?>
        <urlset><url><loc>https://example.com/de</loc></url></urlset>`,
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        const body = bodies[url];
        if (!body) return new Response("not found", { status: 404 });
        return new Response(body, {
          headers: { "Content-Type": "application/xml" },
        });
      }),
    );

    const entries = await fetchSitemapEntries("https://example.com/sitemap.xml");
    expect(entries.map((e) => e.url)).toEqual([
      "https://example.com/en",
      "https://example.com/de",
    ]);
  });

  it("skips a child sitemap that fails instead of failing the whole walk", async () => {
    const bodies: Record<string, string> = {
      "https://example.com/sitemap.xml": `<?xml version="1.0"?>
        <sitemapindex>
          <sitemap><loc>https://example.com/broken.xml</loc></sitemap>
          <sitemap><loc>https://example.com/ok.xml</loc></sitemap>
        </sitemapindex>`,
      "https://example.com/ok.xml": `<?xml version="1.0"?>
        <urlset><url><loc>https://example.com/ok</loc></url></urlset>`,
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        const body = bodies[url];
        if (!body) return new Response("not found", { status: 404 });
        return new Response(body, {
          headers: { "Content-Type": "application/xml" },
        });
      }),
    );

    const entries = await fetchSitemapEntries("https://example.com/sitemap.xml");
    expect(entries.map((e) => e.url)).toEqual(["https://example.com/ok"]);
  });

  it("unescapes XML entities in urls", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          `<?xml version="1.0"?>
           <urlset><url><loc>https://example.com/a?x=1&amp;y=2</loc></url></urlset>`,
          { headers: { "Content-Type": "application/xml" } },
        ),
      ),
    );

    const entries = await fetchSitemapEntries("https://example.com/sitemap.xml");
    expect(entries[0]?.url).toBe("https://example.com/a?x=1&y=2");
  });

  it("throws when the sitemap cannot be fetched", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("nope", { status: 404 })),
    );
    await expect(
      fetchSitemapEntries("https://example.com/sitemap.xml"),
    ).rejects.toThrow("HTTP 404");
  });
});
