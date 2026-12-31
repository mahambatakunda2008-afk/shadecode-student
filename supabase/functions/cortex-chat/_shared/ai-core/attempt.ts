/**
 * Runtime-portable provider-attempt timeout primitive.
 *
 * The operation receives an AbortSignal so transports can stop underlying work.
 * The outer race remains the final bound when a transport ignores cancellation.
 */
export type HardTimeoutResult<T> =
  | { timedOut: false; cancelled: false; value: T }
  | { timedOut: true; cancelled: false }
  | { timedOut: false; cancelled: true };

export async function runWithHardTimeout<T>(
  operation: (signal: AbortSignal) => Promise<T>,
  timeoutMs: number,
  graceMs = 250,
  externalSignal?: AbortSignal,
): Promise<HardTimeoutResult<T>> {
  const boundedTimeout = Math.max(0, Number.isFinite(timeoutMs) ? timeoutMs : 0);
  const boundedGrace = Math.max(0, Number.isFinite(graceMs) ? graceMs : 0);
  if (externalSignal?.aborted) return { timedOut: false, cancelled: true };

  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let onExternalAbort: (() => void) | undefined;
  let timedOut = false;

  const timeout = new Promise<HardTimeoutResult<T>>(resolve => {
    timer = setTimeout(() => {
      timedOut = true;
      controller.abort(new Error("Provider attempt timed out"));
      resolve({ timedOut: true, cancelled: false });
    }, boundedTimeout + boundedGrace);
  });
  const cancelled = new Promise<HardTimeoutResult<T>>(resolve => {
    if (!externalSignal) return;
    onExternalAbort = () => {
      controller.abort(externalSignal.reason);
      resolve({ timedOut: false, cancelled: true });
    };
    externalSignal.addEventListener("abort", onExternalAbort, { once: true });
  });

  try {
    const operationResult = Promise.resolve()
      .then(() => operation(controller.signal))
      .then(value => ({ timedOut: false as const, cancelled: false as const, value }));
    return await Promise.race([operationResult, timeout, cancelled]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
    if (onExternalAbort && externalSignal) {
      externalSignal.removeEventListener("abort", onExternalAbort);
    }
    if (!controller.signal.aborted && (timedOut || externalSignal?.aborted)) {
      controller.abort(externalSignal?.reason);
    }
  }
}
