import { runHedgedAttempts } from "./hedge.ts";

export interface ProviderCoordinatorResult<T> {
  value: T;
  provider: string;
  attemptedProviders: string[];
}

export interface ProviderCoordinatorInput<T> {
  orderedProviders: readonly string[];
  hedgedProviders?: readonly [string, string];
  hedgeDelayMs?: number;
  runProvider: (provider: string) => Promise<T | null>;
}

/**
 * Executes the portable provider plan.
 *
 * Providers before the configured hedge pair run sequentially (for example,
 * a preferred local runtime). The pair then races with a delayed secondary.
 * Remaining providers run sequentially in plan order. Provider-specific model
 * retries, deadlines, breakers and transport remain inside runProvider.
 */
export async function runProviderCoordinator<T>(
  input: ProviderCoordinatorInput<T>,
): Promise<ProviderCoordinatorResult<T> | null> {
  const attemptedProviders: string[] = [];
  const run = async (provider: string): Promise<{ provider: string; value: T } | null> => {
    attemptedProviders.push(provider);
    try {
      const value = await input.runProvider(provider);
      return value === null ? null : { provider, value };
    } catch {
      return null;
    }
  };

  const pair = input.hedgedProviders;
  const firstPairIndex = pair
    ? input.orderedProviders.findIndex(provider => (pair as readonly string[]).includes(provider))
    : -1;
  const hasCompletePair = Boolean(
    pair &&
    firstPairIndex >= 0 &&
    input.orderedProviders.includes(pair[0]) &&
    input.orderedProviders.includes(pair[1]),
  );

  if (!pair || !hasCompletePair) {
    for (const provider of input.orderedProviders) {
      const result = await run(provider);
      if (result) return { ...result, attemptedProviders };
    }
    return null;
  }

  const pairProviders = new Set(pair);
  for (const provider of input.orderedProviders.slice(0, firstPairIndex)) {
    const result = await run(provider);
    if (result) return { ...result, attemptedProviders };
  }

  const primary = pair[0];
  const secondary = pair[1];
  let secondaryStarted = false;
  const hedge = await runHedgedAttempts(
    run(primary),
    () => {
      secondaryStarted = true;
      return run(secondary);
    },
    input.hedgeDelayMs ?? 0,
  );
  if (hedge.value) {
    return { ...hedge.value, attemptedProviders };
  }

  // A fast, unusable primary can finish before the hedge delay. In that case
  // the generic hedge helper correctly avoids parallel work; the coordinator
  // must still give the secondary its ordinary sequential fallback turn.
  if (!secondaryStarted) {
    const secondaryResult = await run(secondary);
    if (secondaryResult) return { ...secondaryResult, attemptedProviders };
  }

  for (const provider of input.orderedProviders) {
    if (pairProviders.has(provider) || provider === primary || provider === secondary) continue;
    const result = await run(provider);
    if (result) return { ...result, attemptedProviders };
  }
  return null;
}
