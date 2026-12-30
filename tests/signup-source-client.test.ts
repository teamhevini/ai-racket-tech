import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { captureSignupSource, signupSourceForRequest } from "../client/src/lib/signup-source";

/** A tiny in-memory window.localStorage, so the browser helper runs under node. */
function fakeWindow() {
  const m = new Map<string, string>();
  (globalThis as any).window = {
    location: { search: "" },
    localStorage: {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, v),
      removeItem: (k: string) => void m.delete(k),
    },
  };
  return m;
}

describe("signup source in the browser", () => {
  beforeEach(() => fakeWindow());
  afterEach(() => {
    vi.useRealTimers();
    delete (globalThis as any).window;
  });

  it("remembers the first touch and ignores later UTMs", () => {
    expect(signupSourceForRequest()).toBeUndefined();
    captureSignupSource("?utm_source=Instagram&utm_medium=social&utm_campaign=launch&other=1");
    captureSignupSource("?utm_source=google&utm_medium=cpc");
    captureSignupSource("?q=no-utm");
    expect(signupSourceForRequest()).toEqual({ source: "instagram", medium: "social", campaign: "launch" });
  });

  it("forgets it after 30 days, then takes the next touch", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    captureSignupSource("?utm_source=old");
    vi.setSystemTime(new Date("2026-01-30T00:00:00Z"));
    expect(signupSourceForRequest()?.source).toBe("old");
    vi.setSystemTime(new Date("2026-02-01T00:00:00Z"));
    expect(signupSourceForRequest()).toBeUndefined();
    captureSignupSource("?utm_source=new");
    expect(signupSourceForRequest()?.source).toBe("new");
  });

  it("never stores personal-looking values, and survives blocked storage", () => {
    captureSignupSource("?utm_source=jane%40example.com");
    expect(signupSourceForRequest()).toBeUndefined();
    (globalThis as any).window.localStorage.getItem = () => {
      throw new Error("blocked");
    };
    (globalThis as any).window.localStorage.setItem = () => {
      throw new Error("blocked");
    };
    expect(() => captureSignupSource("?utm_source=google")).not.toThrow();
    expect(signupSourceForRequest()).toBeUndefined();
  });
});
