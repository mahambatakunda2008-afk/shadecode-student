import { describe, expect, it } from "vitest";
import { calculateOsmosisReading, estimateIsotonicConcentration } from "./osmosis";
describe("calculateOsmosisReading", () => {
  it("calculates mass and percentage changes", () => {
    const reading = calculateOsmosisReading({ concentrationMolDm3: 0.2, initialMassG: 2, finalMassG: 2.3 });
    expect(reading.massChangeG).toBeCloseTo(0.3);
    expect(reading.percentageChange).toBeCloseTo(15);
  });
  it("supports mass loss and rejects invalid measurements", () => {
    expect(calculateOsmosisReading({ concentrationMolDm3: 0.4, initialMassG: 2, finalMassG: 1.8 }).percentageChange).toBeCloseTo(-10);
    expect(() => calculateOsmosisReading({ concentrationMolDm3: 0.2, initialMassG: 0, finalMassG: 1 })).toThrow();
  });
});
describe("estimateIsotonicConcentration", () => {
  it("interpolates where percentage mass change crosses zero", () => {
    const readings = [
      calculateOsmosisReading({ concentrationMolDm3: 0.4, initialMassG: 2, finalMassG: 1.8 }),
      calculateOsmosisReading({ concentrationMolDm3: 0.2, initialMassG: 2, finalMassG: 2.2 }),
    ];
    const estimate = estimateIsotonicConcentration(readings);
    expect(estimate?.method).toBe("linear-interpolation");
    expect(estimate?.concentrationMolDm3).toBeCloseTo(0.3);
  });
  it("uses the mean percentage change for repeat measurements at a concentration", () => {
    const repeated = [
      calculateOsmosisReading({ concentrationMolDm3: 0.2, initialMassG: 2, finalMassG: 2.2 }),
      calculateOsmosisReading({ concentrationMolDm3: 0.2, initialMassG: 2, finalMassG: 2.0 }),
      calculateOsmosisReading({ concentrationMolDm3: 0.4, initialMassG: 2, finalMassG: 1.8 }),
    ];
    expect(estimateIsotonicConcentration(repeated)?.concentrationMolDm3).toBeCloseTo(0.3);
  });
  it("returns null when readings do not cross zero", () => {
    const readings = [
      calculateOsmosisReading({ concentrationMolDm3: 0.1, initialMassG: 2, finalMassG: 2.1 }),
      calculateOsmosisReading({ concentrationMolDm3: 0.2, initialMassG: 2, finalMassG: 2.2 }),
    ];
    expect(estimateIsotonicConcentration(readings)).toBeNull();
  });
});
