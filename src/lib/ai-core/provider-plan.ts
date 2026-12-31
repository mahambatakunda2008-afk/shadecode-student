/**
 * Runtime-portable provider availability and ordering policy.
 *
 * This module accepts a configuration snapshot. It reads no environment,
 * imports no application services, and performs no network operations, so
 * Node and Deno runtimes can share the same provider plan.
 */
import type { ProviderId } from "./provider-registry";

export interface ProviderPlanInput {
  hasOllama: boolean;
  preferLocal: boolean;
  remoteOnly: boolean;
  /** Strict mode: only a configured local runtime may execute; no hosted fallback. */
  localOnly?: boolean;
  hasGemini: boolean;
  hasGroq: boolean;
  hasOpenRouter: boolean;
  hasCloudflare: boolean;
  hasOpenAI: boolean;
  allowPaidAI: boolean;
  hasCaimex: boolean;
  hasMedia: boolean;
  shareChainBudget: boolean;
}

export interface ProviderPlan {
  orderedProviders: ProviderId[];
  shareableProviders: ProviderId[];
  hedgedProviders: ["gemini", "groq"];
}

/** Preserve the existing execution order and media/local restrictions. */
export function buildProviderPlan(input: ProviderPlanInput): ProviderPlan {
  // Strict local-only is an execution boundary, not a preference. It never
  // includes a remote provider, even when local inference is unavailable.
  if (input.localOnly) {
    return {
      orderedProviders: input.hasOllama && !input.hasMedia ? ["ollama"] : [],
      shareableProviders: [],
      hedgedProviders: ["gemini", "groq"],
    };
  }

  const textOnly = !input.hasMedia;
  const orderedProviders: ProviderId[] = [];

  if (!input.remoteOnly && !input.hasMedia && (input.preferLocal || input.hasOllama) && input.hasOllama) {
    orderedProviders.push("ollama");
  }
  if (input.hasGemini) orderedProviders.push("gemini");
  if (textOnly && input.hasGroq) orderedProviders.push("groq");
  if (textOnly && input.hasOpenRouter) orderedProviders.push("openrouter");
  if (textOnly && input.hasCloudflare) orderedProviders.push("cloudflare");
  if (textOnly && input.allowPaidAI && input.hasOpenAI) orderedProviders.push("openai");
  if (textOnly && input.hasCaimex) orderedProviders.push("caimex");

  const shareableProviders: ProviderId[] = [];
  if (input.shareChainBudget && textOnly) {
    if (input.hasGroq) shareableProviders.push("groq");
    if (input.hasOpenRouter) shareableProviders.push("openrouter");
    if (input.hasCloudflare) shareableProviders.push("cloudflare");
    if (input.hasGemini) shareableProviders.push("gemini");
  }

  return {
    orderedProviders,
    shareableProviders,
    hedgedProviders: ["gemini", "groq"],
  };
}
