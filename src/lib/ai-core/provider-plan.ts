/**
 * Runtime-portable provider availability and ordering policy.
 *
 * This module accepts a configuration snapshot. It reads no environment,
 * imports no application services, and performs no network operations, so
 * Node and Deno runtimes can share the same provider plan.
 */

export type ProviderId =
  | "ollama"
  | "vercel-ai-gateway"
  | "gemini"
  | "groq"
  | "openrouter"
  | "cloudflare"
  | "openai"
  | "caimex";

export interface ProviderPlanInput {
  hasOllama: boolean;
  preferLocal: boolean;
  remoteOnly: boolean;
  hasGateway: boolean;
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

/** Preserve the existing execution order and media/local restrictions. */
export function buildProviderPlan(input: ProviderPlanInput): {
  orderedProviders: ProviderId[];
  shareableProviders: ProviderId[];
  hedgedProviders: ["gemini", "groq"];
} {
  const textOnly = !input.hasMedia;
  const orderedProviders: ProviderId[] = [];

  if (!input.remoteOnly && !input.hasMedia && (input.preferLocal || input.hasOllama) && input.hasOllama) {
    orderedProviders.push("ollama");
  }
  if (textOnly && input.hasGateway) orderedProviders.push("vercel-ai-gateway");
  if (input.hasGemini) orderedProviders.push("gemini");
  if (textOnly && input.hasGroq) orderedProviders.push("groq");
  if (textOnly && input.hasOpenRouter) orderedProviders.push("openrouter");
  if (textOnly && input.hasCloudflare) orderedProviders.push("cloudflare");
  if (textOnly && input.allowPaidAI && input.hasOpenAI) orderedProviders.push("openai");
  if (textOnly && input.hasCaimex) orderedProviders.push("caimex");

  const shareableProviders: ProviderId[] = [];
  if (input.shareChainBudget && textOnly) {
    if (input.hasGateway) shareableProviders.push("vercel-ai-gateway");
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
