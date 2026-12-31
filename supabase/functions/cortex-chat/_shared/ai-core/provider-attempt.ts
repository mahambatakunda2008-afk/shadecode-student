import { runWithHardTimeout } from "./attempt.ts";

export interface ProviderAttemptBreaker {
  shouldAttempt(): boolean;
  recordSuccess(): void;
  recordFailure(cooldownMs?: number): void;
}

export interface ProviderAttemptInput<T> {
  canAttempt: () => boolean;
  breaker: ProviderAttemptBreaker;
  getTimeoutMs: () => number;
  graceMs?: number;
  request: (timeoutMs: number, signal: AbortSignal) => Promise<T | null>;
  isUsable: (value: T) => boolean;
  signal?: AbortSignal;
  getCooldownMs?: (error: unknown) => number | undefined;
  onSkipped?: () => void;
  onCancelled?: () => void;
  onSuccess?: (value: T, startedAt: number) => void;
  onFailure?: (error: unknown, startedAt: number) => void;
  now?: () => number;
}

/** Executes one bounded provider attempt with transport-visible cancellation. */
export async function executeProviderAttempt<T>(
  input: ProviderAttemptInput<T>,
): Promise<T | null> {
  if (!input.canAttempt()) return null;
  if (!input.breaker.shouldAttempt()) {
    input.onSkipped?.();
    return null;
  }

  const now = input.now ?? Date.now;
  const startedAt = now();
  const timeoutMs = input.getTimeoutMs();

  try {
    const attempt = await runWithHardTimeout(
      signal => input.request(timeoutMs, signal),
      timeoutMs,
      input.graceMs ?? 250,
      input.signal,
    );
    if ("cancelled" in attempt) {
      input.onCancelled?.();
      return null;
    }
    if (attempt.timedOut) {
      const error = new Error(`Hard timeout: provider did not respond within its ${timeoutMs}ms budget`);
      input.breaker.recordFailure();
      input.onFailure?.(error, startedAt);
      return null;
    }

    const value = attempt.value;
    if (value !== null && input.isUsable(value)) {
      input.breaker.recordSuccess();
      input.onSuccess?.(value, startedAt);
      return value;
    }

    const error = "Empty or unusable AI response";
    input.breaker.recordFailure();
    input.onFailure?.(error, startedAt);
    return null;
  } catch (error) {
    input.breaker.recordFailure(input.getCooldownMs?.(error));
    input.onFailure?.(error, startedAt);
    return null;
  }
}
