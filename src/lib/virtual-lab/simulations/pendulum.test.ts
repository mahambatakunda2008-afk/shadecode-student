import { describe, expect, it } from "vitest";
import { calculatePendulumGravity, simulateSimplePendulum } from "./pendulum";

describe("simple pendulum model", () => {
  it("calculates the period for a one metre pendulum", () => {
    const result = simulateSimplePendulum({ lengthM: 1, oscillations: 10 });
    expect(result.valid).toBe(true);
    expect(result.periodSeconds).toBeCloseTo(2.006, 2);
    expect(result.totalTimeSeconds).toBeCloseTo(20.06, 1);
  });

  it("returns the input gravitational field strength when using theoretical time", () => {
    const result = simulateSimplePendulum({ lengthM: 0.75, oscillations: 20 });
    expect(calculatePendulumGravity(0.75, result.totalTimeSeconds, 20)).toBeCloseTo(9.81, 8);
  });

  it("rejects invalid values", () => {
    expect(simulateSimplePendulum({ lengthM: 0, oscillations: 10 }).valid).toBe(false);
    expect(calculatePendulumGravity(1, 0, 10)).toBeNull();
  });
});
