import { describe, expect, it } from "vitest";
import { restoreExamSeconds } from "./remainingTime";

describe("exam timer recovery", () => {
  it("subtracts time spent while the browser or app was closed", () => {
    const startedAt = 1_000_000;
    expect(restoreExamSeconds(300, 600, startedAt, startedAt + 120_000)).toBe(300);
    expect(restoreExamSeconds(500, 600, startedAt, startedAt + 120_000)).toBe(480);
  });

  it("never restores more than the last confirmed remaining time", () => {
    const startedAt = 1_000_000;
    expect(restoreExamSeconds(120, 600, startedAt, startedAt + 10_000)).toBe(120);
  });

  it("restores zero after the original deadline", () => {
    const startedAt = 1_000_000;
    expect(restoreExamSeconds(30, 600, startedAt, startedAt + 700_000)).toBe(0);
  });

  it("falls back safely when legacy timestamps are unavailable", () => {
    expect(restoreExamSeconds(42, 600, 0, 2_000_000)).toBe(42);
  });
});
