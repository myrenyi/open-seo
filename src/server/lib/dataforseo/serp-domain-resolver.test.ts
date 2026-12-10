import { describe, expect, it, vi } from "vitest";

import {
  findTargetDomainByResolving,
  hostMatchesDomain,
  isOpaqueGoogleRedirect,
  resolveOpaqueRedirect,
} from "./serp-domain-resolver";

vi.mock("@/server/features/google/google-endpoints", () => ({
  googleApiUrl: (host: string, path: string) => `https://${host}${path}`,
}));

const OPAQUE = (token: string) =>
  `https://google.com/goto?url=${token}&gsessionid=abc`;

describe("isOpaqueGoogleRedirect", () => {
  it("recognises Google's result links", () => {
    expect(isOpaqueGoogleRedirect(OPAQUE("CAES"))).toBe(true);
    expect(
      isOpaqueGoogleRedirect("https://www.google.com/goto?url=CAES"),
    ).toBe(true);
  });

  it("leaves normal URLs alone", () => {
    expect(isOpaqueGoogleRedirect("https://example.com/page")).toBe(false);
    expect(isOpaqueGoogleRedirect("https://www.google.com/search?q=x")).toBe(
      false,
    );
    expect(isOpaqueGoogleRedirect(null)).toBe(false);
  });
});

describe("hostMatchesDomain", () => {
  it("matches the domain itself and its subdomains", () => {
    expect(hostMatchesDomain("falsecar-rigid.com", "falsecar-rigid.com")).toBe(
      true,
    );
    expect(
      hostMatchesDomain("www.falsecar-rigid.com", "falsecar-rigid.com"),
    ).toBe(true);
  });

  it("does not match a different domain", () => {
    expect(hostMatchesDomain("wfalsecar.com", "falsecar-rigid.com")).toBe(
      false,
    );
    expect(
      hostMatchesDomain("notfalsecar-rigid.com", "falsecar-rigid.com"),
    ).toBe(false);
  });

  it("does not count a sister site of the same network", () => {
    // The network runs rigid-falsecar.com / wfalsecar.com /
    // chinafalsecar.com next to falsecar-rigid.com. A tracker must only
    // ever report the domain it was configured with.
    expect(
      hostMatchesDomain("it.rigid-falsecar.com", "falsecar-rigid.com"),
    ).toBe(false);
    expect(
      hostMatchesDomain("jp.wfalsecar.com", "falsecar-rigid.com"),
    ).toBe(false);
    expect(
      hostMatchesDomain("www.chinafalsecar.com", "falsecar-rigid.com"),
    ).toBe(false);
  });

  it("still counts a subdomain of the tracked domain", () => {
    expect(
      hostMatchesDomain("www.falsecar-rigid.com", "falsecar-rigid.com"),
    ).toBe(true);
    expect(
      hostMatchesDomain("de.falsecar-rigid.com", "falsecar-rigid.com"),
    ).toBe(true);
  });
});

describe("resolveOpaqueRedirect", () => {
  it("follows the google.com -> www.google.com hop to the real page", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(null, {
          status: 301,
          headers: { location: "https://www.google.com/goto?url=TOKEN2" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(null, {
          status: 302,
          headers: { location: "https://www.example.com/landing" },
        }),
      );
    vi.stubGlobal("fetch", fetchMock);

    const result = await resolveOpaqueRedirect(OPAQUE("TOKEN1"));

    expect(result).toBe("https://www.example.com/landing");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("returns null when the redirect cannot be followed", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockRejectedValue(new Error("boom"));
    vi.stubGlobal("fetch", fetchMock);

    // One attempt: the retry backoff is measured in seconds and the real
    // resolver waits for Google's block to lift.
    expect(await resolveOpaqueRedirect(OPAQUE("TOKEN1"), fetchMock, 1)).toBeNull();
  });
});

describe("findTargetDomainByResolving", () => {
  const candidates = [
    { rankGroup: 1, url: OPAQUE("tok-a") },
    { rankGroup: 2, url: OPAQUE("tok-b") },
    { rankGroup: 3, url: OPAQUE("tok-c") },
  ];

  it("returns the first matching rank and its real URL", async () => {
    const resolve = vi.fn(async (url: string) => {
      if (url.includes("tok-b")) return "https://de.falsecar-rigid.com/page";
      return "https://other.example/page";
    });

    const match = await findTargetDomainByResolving(
      candidates,
      "falsecar-rigid.com",
      { resolve, concurrency: 1 },
    );

    expect(match).toEqual({
      position: 2,
      url: "https://de.falsecar-rigid.com/page",
    });
    // The walk stops at the hit — the third candidate is never resolved.
    expect(resolve).toHaveBeenCalledTimes(2);
  });

  it("picks the best rank even when a later batch resolves first", async () => {
    const resolve = vi.fn(async (url: string) => {
      if (url.includes("tok-a") || url.includes("tok-b")) {
        return "https://de.falsecar-rigid.com/page";
      }
      return "https://other.example/page";
    });

    const match = await findTargetDomainByResolving(
      candidates,
      "falsecar-rigid.com",
      { resolve, concurrency: 3 },
    );

    expect(match?.position).toBe(1);
  });

  it("returns null when no candidate belongs to the domain", async () => {
    const resolve = vi.fn(async () => "https://other.example/page");

    const match = await findTargetDomainByResolving(
      candidates,
      "falsecar-rigid.com",
      { resolve },
    );

    expect(match).toBeNull();
  });

  it("ignores candidates that are not opaque redirects", async () => {
    const resolve = vi.fn(async () => "https://www.example.com/page");

    const match = await findTargetDomainByResolving(
      [{ rankGroup: 1, url: "https://www.example.com/page" }],
      "example.com",
      { resolve },
    );

    expect(match).toBeNull();
    expect(resolve).not.toHaveBeenCalled();
  });
});
