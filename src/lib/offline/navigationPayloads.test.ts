import { describe, expect, it } from "vitest";
import { hasSavedNavigationPayload, navigationPathKey, savedNavigationPaths } from "./navigationPayloads";

const ORIGIN = "https://app.example";

describe("navigation payload lookup", () => {
  it("ignores Next's one-shot _rsc value and the cache's own params", () => {
    expect(navigationPathKey(new URL(`${ORIGIN}/learn?_rsc=abc`))).toBe("/learn");
    expect(navigationPathKey(new URL(`${ORIGIN}/learn?__rsc=full&v=%3E(app)`))).toBe("/learn");
  });

  it("keeps real query params, sorted, and drops a trailing slash", () => {
    expect(navigationPathKey(new URL(`${ORIGIN}/learn/?b=2&a=1&_rsc=z`))).toBe("/learn?a=1&b=2");
    expect(navigationPathKey(new URL(`${ORIGIN}/`))).toBe("/");
  });

  it("only counts full navigation payloads, never prefetch shells or legacy entries", () => {
    const saved = savedNavigationPaths(
      [
        `${ORIGIN}/learn?__rsc=full&v=%3E(app)`,
        `${ORIGIN}/tasks?__rsc=prefetch&v=-`,
        `${ORIGIN}/dashboard?_rsc=legacy`,
        `${ORIGIN}/exam-sim?__rsc=full&v=%3E(public)&level=a`,
        "https://other.example/learn?__rsc=full&v=x",
        "not a url \u0000",
      ],
      ORIGIN,
    );
    expect([...saved].sort()).toEqual(["/exam-sim?level=a", "/learn"]);
  });

  it("matches a click destination regardless of its _rsc and origin context", () => {
    const saved = savedNavigationPaths([`${ORIGIN}/learn?__rsc=full&v=%3E(app)`], ORIGIN);
    expect(hasSavedNavigationPayload(saved, new URL(`${ORIGIN}/learn`))).toBe(true);
    expect(hasSavedNavigationPayload(saved, new URL(`${ORIGIN}/learn?_rsc=1`))).toBe(true);
    expect(hasSavedNavigationPayload(saved, new URL(`${ORIGIN}/learn?subject=math`))).toBe(false);
    expect(hasSavedNavigationPayload(saved, new URL(`${ORIGIN}/tasks`))).toBe(false);
  });
});
