import { describe, expect, it } from "vitest";

import { getGscCountryCode } from "./gsc-country-codes";

describe("getGscCountryCode", () => {
  it("maps the markets the trackers use", () => {
    // Search Console speaks ISO 3166-1 alpha-3 and silently ignores an
    // unknown code, so these have to be exact.
    expect(getGscCountryCode(2840, "US")).toBe("usa");
    expect(getGscCountryCode(2344, "HK")).toBe("hkg");
    expect(getGscCountryCode(2702, "SG")).toBe("sgp");
    expect(getGscCountryCode(2276, "DE")).toBe("deu");
    expect(getGscCountryCode(2826, "UK")).toBe("gbr");
  });

  it("returns undefined for an unknown market", () => {
    expect(getGscCountryCode(1, "ZZ")).toBeUndefined();
  });
});
