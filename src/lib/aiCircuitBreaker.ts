/**
 * Application-facing compatibility exports for the portable AI circuit-breaker
 * policy. Keep this path stable for existing features while new runtimes import
 * directly from ai-core.
 */
export {
  createCircuitBreaker,
  type CircuitBreaker,
  type CircuitBreakerOptions,
} from "@/lib/ai-core/circuit-breaker";

import { createCircuitBreaker } from "@/lib/ai-core/circuit-breaker";

/** Exam generation: three failures within ten minutes pauses the AI for three minutes. */
export const examAiBreaker = createCircuitBreaker({ failureThreshold: 3, windowMs: 10 * 60_000, openMs: 3 * 60_000 });
