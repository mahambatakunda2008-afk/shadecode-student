/**
 * Runtime-portable provider-attempt timeout primitive.
 *
 * Provider transports must also use AbortController where supported. This outer
 * race is the final guarantee: a transport that ignores aborts cannot hold the
 * orchestration chain open indefinitely.
 */

export type HardTimeoutResult<T> =
  | { timedOut: false; value: T }
  | { timedOut: true };

export async function runWithHardTimeout<T>(
  operation: () => Promise<T>,
  timeoutMs: number,
  graceMs = 250,
): Promise<HardTimeoutResult<T>> {
  const boundedTimeout = Math.max(0, Number.isFinite(timeoutMs) ? timeoutMs : 0);
  const boundedGrace = Math.max(0, Number.isFinite(graceMs) ? graceMs : 0);
  let timer: ReturnType<typeof setTimeout> | undefined;

  const timeout = new Promise<HardTimeoutResult<T>>(resolve => {
    timer = setTimeout(() => {
      resolve({ timedOut: true });
    }, boundedTimeout + boundedGrace);
  });

  try {
    const result = await Promise.race([
      Promise.resolve().then(operation).then(value => ({ timedOut: false as const, value })),
      timeout,
    ]);
    return result;
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}
