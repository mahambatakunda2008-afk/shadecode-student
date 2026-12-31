import { ProviderRequestError } from "./provider-error.ts";

export interface RetryPolicyOptions {
  maxAttempts: number;
  baseDelayMs: number;
  maxDelayMs: number;
  jitterRatio?: number;
  totalBudgetMs: number;
  minAttemptMs?: number;
  signal?: AbortSignal;
  now?: () => number;
  random?: () => number;
  sleep?: (delayMs: number, signal?: AbortSignal) => Promise<void>;
  shouldRetry?: (error: unknown) => boolean;
}

export interface RetryAttemptContext { attempt: number; signal?: AbortSignal; }

const RETRYABLE_HTTP_STATUSES = new Set([408, 425, 429, 500, 502, 503, 504]);

/** Classifies known transient provider failures without retrying arbitrary application errors. */
export function isRetryableProviderFailure(error: unknown): boolean {
  if (error instanceof ProviderRequestError) return true;
  if (!error || typeof error !== "object" || !("status" in error)) return false;
  const status = Number((error as { status?: unknown }).status);
  return Number.isInteger(status) && RETRYABLE_HTTP_STATUSES.has(status);
}

/** Parse Retry-After as delta-seconds or an HTTP date. */
export function parseRetryAfterMs(value: string | null, now = Date.now()): number | undefined {
  if (!value?.trim()) return undefined;
  const trimmed = value.trim();
  if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
    const seconds = Number(trimmed);
    return Number.isFinite(seconds) ? Math.max(0, Math.ceil(seconds * 1000)) : undefined;
  }
  const timestamp = Date.parse(trimmed);
  return Number.isFinite(timestamp) ? Math.max(0, timestamp - now) : undefined;
}

function abortError(signal?: AbortSignal): Error {
  if (signal?.reason instanceof Error) return signal.reason;
  const error = new Error("Provider retry cancelled");
  error.name = "AbortError";
  return error;
}

function defaultSleep(delayMs: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return Promise.reject(abortError(signal));
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      reject(abortError(signal));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, delayMs);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

function retryAfterFrom(error: unknown): number | undefined {
  if (!error || typeof error !== "object" || !("retryAfterMs" in error)) return undefined;
  const value = Number((error as { retryAfterMs?: unknown }).retryAfterMs);
  return Number.isFinite(value) && value >= 0 ? Math.ceil(value) : undefined;
}

/** Run an operation with bounded exponential backoff and a total wall-clock budget. */
export async function runWithRetry<T>(
  operation: (context: RetryAttemptContext) => Promise<T>,
  options: RetryPolicyOptions,
): Promise<T> {
  const now = options.now ?? Date.now;
  const random = options.random ?? Math.random;
  const sleep = options.sleep ?? defaultSleep;
  const maxAttempts = Math.max(1, Math.floor(Number.isFinite(options.maxAttempts) ? options.maxAttempts : 1));
  const baseDelayMs = Math.max(0, Number.isFinite(options.baseDelayMs) ? options.baseDelayMs : 0);
  const maxDelayMs = Math.max(0, Number.isFinite(options.maxDelayMs) ? options.maxDelayMs : 0);
  const jitterRatio = Math.min(1, Math.max(0, Number.isFinite(options.jitterRatio) ? options.jitterRatio ?? 0 : 0));
  const minAttemptMs = Math.max(0, Number.isFinite(options.minAttemptMs) ? options.minAttemptMs ?? 0 : 0);
  const totalBudgetMs = Math.max(0, Number.isFinite(options.totalBudgetMs) ? options.totalBudgetMs : 0);
  const startedAt = now();

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    if (options.signal?.aborted) throw abortError(options.signal);
    if (attempt > 1 && now() - startedAt + minAttemptMs > totalBudgetMs) {
      throw new Error("Provider retry budget exhausted");
    }
    try {
      return await operation({ attempt, signal: options.signal });
    } catch (error) {
      if (options.signal?.aborted) throw abortError(options.signal);
      if (attempt >= maxAttempts || !(options.shouldRetry ?? isRetryableProviderFailure)(error)) throw error;
      const elapsedMs = Math.max(0, now() - startedAt);
      const exponential = Math.min(maxDelayMs, baseDelayMs * (2 ** (attempt - 1)));
      const jitter = exponential * jitterRatio * ((Math.min(1, Math.max(0, random())) * 2) - 1);
      const delayMs = retryAfterFrom(error) ?? Math.max(0, Math.ceil(exponential + jitter));
      if (elapsedMs + delayMs + minAttemptMs > totalBudgetMs) {
        throw new Error("Provider retry budget exhausted", { cause: error });
      }
      await sleep(delayMs, options.signal);
    }
  }
  throw new Error("Provider retry attempts exhausted");
}
