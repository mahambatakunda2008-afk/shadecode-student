import { describe, expect, it } from "vitest";
import { transitionMastery } from "./masteryTransition";

describe("shared mastery transition precision", () => {
  it("preserves two decimal places for the first observation", () => {
    expect(transitionMastery(null, 42.567)).toBe(42.57);
  });

  it("uses the same two-decimal EMA precision as the database projection", () => {
    expect(transitionMastery(50.25, 70.5)).toBe(56.33);
  });

  it("clamps evidence before applying the transition", () => {
    expect(transitionMastery(null, 120)).toBe(100);
    expect(transitionMastery(90, -20)).toBe(57);
  });
});
