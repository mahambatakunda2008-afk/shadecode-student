export interface PendulumInput {
  lengthM: number;
  oscillations: number;
  gravityMs2?: number;
}

export interface PendulumResult {
  periodSeconds: number;
  totalTimeSeconds: number;
  theoreticalGravityMs2: number;
  valid: boolean;
}

/** Ideal small-angle simple pendulum model. Length is measured from pivot to bob centre. */
export function simulateSimplePendulum(input: PendulumInput): PendulumResult {
  const gravity = input.gravityMs2 ?? 9.81;
  const valid = Number.isFinite(input.lengthM) && input.lengthM > 0 &&
    Number.isInteger(input.oscillations) && input.oscillations > 0 &&
    Number.isFinite(gravity) && gravity > 0;
  if (!valid) return { periodSeconds: 0, totalTimeSeconds: 0, theoreticalGravityMs2: 0, valid: false };
  const periodSeconds = 2 * Math.PI * Math.sqrt(input.lengthM / gravity);
  return {
    periodSeconds,
    totalTimeSeconds: periodSeconds * input.oscillations,
    theoreticalGravityMs2: (4 * Math.PI ** 2 * input.lengthM) / periodSeconds ** 2,
    valid: true,
  };
}

/** Calculate g from a measured time for N complete oscillations. */
export function calculatePendulumGravity(lengthM: number, measuredTimeSeconds: number, oscillations: number): number | null {
  if (![lengthM, measuredTimeSeconds].every(Number.isFinite) || lengthM <= 0 ||
      measuredTimeSeconds <= 0 || !Number.isInteger(oscillations) || oscillations <= 0) return null;
  const period = measuredTimeSeconds / oscillations;
  return (4 * Math.PI ** 2 * lengthM) / period ** 2;
}
