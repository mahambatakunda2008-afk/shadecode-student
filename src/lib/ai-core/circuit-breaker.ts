/**
 * Runtime-portable circuit-breaker policy.
 *
 * No Node, Next.js, Supabase, environment, or application imports. The same
 * deterministic state machine can run in Node and Deno service runtimes.
 *
 * closed    -> attempts allowed; failures are counted inside a rolling window.
 * open      -> after the threshold, attempts are paused for openMs.
 * half-open -> after the pause, exactly one request probes recovery.
 */

export interface CircuitBreakerOptions {
  failureThreshold: number;
  windowMs: number;
  openMs: number;
  now?: () => number;
}

export interface CircuitBreaker {
  shouldAttempt(): boolean;
  recordSuccess(): void;
  recordFailure(cooldownMs?: number): void;
  state(): "closed" | "open" | "half-open";
}

export function createCircuitBreaker(options: CircuitBreakerOptions): CircuitBreaker {
  const now = options.now ?? Date.now;
  let failures: number[] = [];
  let openUntil = 0;
  let probing = false;

  const isOpenWindow = () => openUntil > 0 && now() < openUntil;

  return {
    shouldAttempt() {
      if (openUntil === 0) return true;
      if (isOpenWindow()) return false;
      if (probing) return false;
      probing = true;
      return true;
    },
    recordSuccess() {
      failures = [];
      openUntil = 0;
      probing = false;
    },
    recordFailure(cooldownMs = 0) {
      const current = now();
      probing = false;
      failures = failures.filter((time) => current - time < options.windowMs);
      failures.push(current);
      const providerCooldown = Number.isFinite(cooldownMs) ? Math.max(0, cooldownMs) : 0;
      if (providerCooldown > 0 || openUntil > 0 || failures.length >= options.failureThreshold) {
        openUntil = Math.max(openUntil, current + Math.max(options.openMs, providerCooldown));
        failures = [];
      }
    },
    state() {
      if (openUntil === 0) return "closed";
      return isOpenWindow() ? "open" : "half-open";
    },
  };
}
