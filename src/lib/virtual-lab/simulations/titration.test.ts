import { describe, expect, it } from "vitest";
import { simulateStrongAcidBaseTitration } from "./titration";

const base = {
  acidVolumeMl: 25,
  acidConcentrationMolDm3: 0.1,
  baseConcentrationMolDm3: 0.1,
};

describe("simulateStrongAcidBaseTitration", () => {
  it("calculates the equivalence volume for a 1:1 strong acid/base titration", () => {
    const result = simulateStrongAcidBaseTitration({ ...base, baseAddedMl: 25 });
    expect(result.equivalenceVolumeMl).toBeCloseTo(25, 8);
    expect(result.pH).toBe(7);
    expect(result.excess).toBe("none");
    expect(result.endpointReached).toBe(false);
  });

  it("shows acidic solution before equivalence", () => {
    const result = simulateStrongAcidBaseTitration({ ...base, baseAddedMl: 20 });
    expect(result.excess).toBe("acid");
    expect(result.pH).toBeLessThan(7);
    expect(result.indicator).toBe("colourless");
  });

  it("shows the first phenolphthalein endpoint after a slight excess of base", () => {
    const result = simulateStrongAcidBaseTitration({ ...base, baseAddedMl: 25.01 });
    expect(result.excess).toBe("base");
    expect(result.endpointReached).toBe(true);
    expect(["faint_pink", "pink"]).toContain(result.indicator);
  });

  it("rejects invalid experimental conditions", () => {
    expect(() => simulateStrongAcidBaseTitration({ ...base, baseAddedMl: -1 })).toThrow();
    expect(() => simulateStrongAcidBaseTitration({ ...base, acidVolumeMl: 0, baseAddedMl: 0 })).toThrow();
  });
});
