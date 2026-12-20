/**
 * Runtime-portable provider time-budget policy.
 *
 * Inputs are snapshots supplied by the application orchestrator. This module
 * owns no clock, environment, provider registry, or mutable attempt state.
 */

export interface ProviderBudgetInput {
  provider: string;
  remainingMs: number;
  perProviderMaxMs: number;
  shareableProviders: readonly string[];
  attemptedProviders: readonly string[];
  shareableProviderMaxMs: number;
  hardTimeoutGraceMs: number;
  geminiPhaseShare: number;
}

export function calculateProviderTimeout(input: ProviderBudgetInput): number {
  const remaining = Math.max(0, Number.isFinite(input.remainingMs) ? input.remainingMs : 0);
  const perProviderMax = Math.max(0, Number.isFinite(input.perProviderMaxMs) ? input.perProviderMaxMs : 0);
  const fixed = Math.min(perProviderMax, remaining);
  if (!input.shareableProviders.includes(input.provider)) return fixed;

  const attempted = new Set(input.attemptedProviders);
  const waiting = input.shareableProviders.filter(name => !attempted.has(name)).length;
  const slots = Math.max(1, waiting + (attempted.has(input.provider) ? 1 : 0));
  const grace = Math.max(0, Number.isFinite(input.hardTimeoutGraceMs) ? input.hardTimeoutGraceMs : 0);
  const fairShare = Math.max(1000, Math.floor(remaining / slots) - grace);
  const phaseShare = Number.isFinite(input.geminiPhaseShare) ? input.geminiPhaseShare : 0;
  const priorityShare = input.provider === "gemini" ? Math.floor(remaining * phaseShare) - grace : 0;
  const shareableMax = Math.max(0, Number.isFinite(input.shareableProviderMaxMs) ? input.shareableProviderMaxMs : 0);

  return Math.min(remaining, shareableMax, Math.max(fairShare, priorityShare));
}
