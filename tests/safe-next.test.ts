import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// Where someone goes after logging in comes from the address bar, so it must never lead to another site.
let safeNext: (search: string, fallback?: string) => string;
beforeAll(async () => {
  vi.stubGlobal("window", { location: { origin: "https://10is.app" } });
  ({ safeNext } = await import("../client/src/lib/safe-next"));
});
afterAll(() => vi.unstubAllGlobals());

describe("where logging in leads", () => {
  it("keeps pages on 10IS", () => {
    expect(safeNext("next=%2Fpricing%3Fbuy%3Dpro")).toBe("/pricing?buy=pro");
    expect(safeNext("next=%2Frecommendation%2F12%3Fsave%3D1")).toBe("/recommendation/12?save=1");
  });
  it("refuses everything else", () => {
    for (const bad of ["https://evil.com", "//evil.com", "/\\evil.com", "/\t/evil.com", "javascript:alert(1)", "evil"])
      expect(safeNext(`next=${encodeURIComponent(bad)}`, "/bag")).toBe("/bag");
    expect(safeNext("")).toBe("/");
  });
});
