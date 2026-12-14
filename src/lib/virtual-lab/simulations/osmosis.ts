export interface OsmosisReadingInput {
  concentrationMolDm3: number;
  initialMassG: number;
  finalMassG: number;
}
export interface OsmosisReading extends OsmosisReadingInput {
  massChangeG: number;
  percentageChange: number;
}
export interface IsotonicEstimate {
  concentrationMolDm3: number;
  method: "exact-zero" | "linear-interpolation";
  lowerReading: OsmosisReading;
  upperReading: OsmosisReading;
}
/** Analyse measured potato-cylinder masses. This does not simulate osmosis. */
export function calculateOsmosisReading(input: OsmosisReadingInput): OsmosisReading {
  const { concentrationMolDm3, initialMassG, finalMassG } = input;
  if (!Number.isFinite(concentrationMolDm3) || concentrationMolDm3 < 0) throw new Error("Concentration must be finite and non-negative.");
  if (!Number.isFinite(initialMassG) || initialMassG <= 0) throw new Error("Initial mass must be greater than zero.");
  if (!Number.isFinite(finalMassG) || finalMassG < 0) throw new Error("Final mass must be finite and non-negative.");
  const massChangeG = finalMassG - initialMassG;
  return { ...input, massChangeG, percentageChange: (massChangeG / initialMassG) * 100 };
}
/** Estimate the isotonic concentration by linear interpolation around 0% mass change. */
export function estimateIsotonicConcentration(readings: OsmosisReading[]): IsotonicEstimate | null {
  if (readings.length < 2) return null;
  const grouped = new Map<number, OsmosisReading[]>();
  for (const reading of readings) {
    const group = grouped.get(reading.concentrationMolDm3) ?? [];
    group.push(reading);
    grouped.set(reading.concentrationMolDm3, group);
  }
  const sorted = [...grouped.entries()].map(([concentrationMolDm3, group]) => ({
    ...group[0],
    concentrationMolDm3,
    massChangeG: group.reduce((sum, item) => sum + item.massChangeG, 0) / group.length,
    percentageChange: group.reduce((sum, item) => sum + item.percentageChange, 0) / group.length,
  })).sort((a, b) => a.concentrationMolDm3 - b.concentrationMolDm3);
  for (const reading of sorted) {
    if (Math.abs(reading.percentageChange) < 1e-10) return {
      concentrationMolDm3: reading.concentrationMolDm3, method: "exact-zero",
      lowerReading: reading, upperReading: reading,
    };
  }
  for (let index = 0; index < sorted.length - 1; index += 1) {
    const lower = sorted[index], upper = sorted[index + 1];
    if (lower.percentageChange * upper.percentageChange < 0) {
      const fraction = -lower.percentageChange / (upper.percentageChange - lower.percentageChange);
      return {
        concentrationMolDm3: lower.concentrationMolDm3 + fraction * (upper.concentrationMolDm3 - lower.concentrationMolDm3),
        method: "linear-interpolation", lowerReading: lower, upperReading: upper,
      };
    }
  }
  return null;
}
