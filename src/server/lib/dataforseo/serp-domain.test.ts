import { describe, expect, it } from "vitest";

import { extractResultHost } from "./serp";

describe("extractResultHost", () => {
  it("reads the real host out of the breadcrumb", () => {
    // Google hides the destination behind an opaque redirect, but the
    // breadcrumb still starts with the real URL.
    expect(
      extractResultHost({
        type: "organic",
        domain: "google.com",
        url: "https://google.com/goto?url=CAES...",
        breadcrumb: "https://www.chinafalsecar.com › Knowledges",
      }),
    ).toEqual({
      host: "www.chinafalsecar.com",
      url: "https://www.chinafalsecar.com/",
    });
  });

  it("falls back to the site name when the breadcrumb is not a URL", () => {
    expect(
      extractResultHost({
        type: "organic",
        domain: "google.com",
        url: "https://google.com/goto?url=CAES...",
        breadcrumb: "https://fr.wfalsecar.com",
        website_name: "wild elevator tech.",
      }),
    ).toEqual({ host: "fr.wfalsecar.com", url: "https://fr.wfalsecar.com/" });
  });

  it("uses the site name when it is a bare domain", () => {
    expect(
      extractResultHost({
        type: "organic",
        domain: "google.com",
        url: "https://google.com/goto?url=CAES...",
        website_name: "chinafalsecar.com",
      }),
    ).toEqual({ host: "chinafalsecar.com", url: null });
  });

  it("gives up on social results that have neither", () => {
    expect(
      extractResultHost({
        type: "organic",
        domain: "google.com",
        url: "https://google.com/goto?url=CAES...",
        breadcrumb: "3 reactions · 4 months ago",
        website_name: "Facebook · Some Page",
      }),
    ).toEqual({ host: null, url: null });
  });
});
