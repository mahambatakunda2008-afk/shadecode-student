export interface TitrationModelInput {
  acidVolumeMl: number;
  acidConcentrationMolDm3: number;
  baseConcentrationMolDm3: number;
  baseAddedMl: number;
  temperatureC?: number;
}

export interface TitrationModelResult {
  pH: number;
  equivalenceVolumeMl: number;
  excess: "acid" | "none" | "base";
  indicator: "colourless" | "faint_pink" | "pink";
  endpointReached: boolean;
}

/**
 * Quantitative model for a strong monoprotic acid / strong monobasic base
 * titration at approximately 25 °C. It intentionally excludes activity
 * coefficients, indicator error, heat effects and non-ideal behaviour.
 */
export function simulateStrongAcidBaseTitration(input: TitrationModelInput): TitrationModelResult {
  const {
    acidVolumeMl,
    acidConcentrationMolDm3,
    baseConcentrationMolDm3,
    baseAddedMl,
    temperatureC = 25,
  } = input;

  const values = [acidVolumeMl, acidConcentrationMolDm3, baseConcentrationMolDm3, baseAddedMl, temperatureC];
  if (values.some(value => !Number.isFinite(value)) ||
      acidVolumeMl <= 0 || acidConcentrationMolDm3 <= 0 ||
      baseConcentrationMolDm3 <= 0 || baseAddedMl < 0 || temperatureC < 0 || temperatureC > 100) {
    throw new Error("Titration inputs must be finite, physically valid values.");
  }

  const acidMoles = acidConcentrationMolDm3 * acidVolumeMl / 1000;
  const baseMoles = baseConcentrationMolDm3 * baseAddedMl / 1000;
  const totalVolumeL = (acidVolumeMl + baseAddedMl) / 1000;
  const equivalenceVolumeMl = acidMoles / baseConcentrationMolDm3 * 1000;
  const difference = acidMoles - baseMoles;
  const neutralPH = 7; // The reference model is specified at 25 °C.

  let pH: number;
  let excess: TitrationModelResult["excess"];
  if (Math.abs(difference) < 1e-12) {
    pH = neutralPH;
    excess = "none";
  } else if (difference > 0) {
    pH = -Math.log10(difference / totalVolumeL);
    excess = "acid";
  } else {
    const hydroxideConcentration = -difference / totalVolumeL;
    pH = 14 + Math.log10(hydroxideConcentration);
    excess = "base";
  }

  const indicator = pH >= 10 ? "pink" : pH >= 8.2 ? "faint_pink" : "colourless";
  return {
    pH: Math.max(0, Math.min(14, pH)),
    equivalenceVolumeMl,
    excess,
    indicator,
    endpointReached: pH >= 8.2,
  };
}
