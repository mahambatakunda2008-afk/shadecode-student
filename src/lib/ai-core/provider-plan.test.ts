import { describe, expect, it } from "vitest";
import { buildProviderPlan } from "./provider-plan";

const empty = {
  hasOllama: false,
  preferLocal: false,
  remoteOnly: false,
  hasGateway: false,
  hasGemini: false,
  hasGroq: false,
  hasOpenRouter: false,
  hasCloudflare: false,
  hasOpenAI: false,
  allowPaidAI: false,
  hasCaimex: false,
  hasMedia: false,
  shareChainBudget: false,
};

describe("buildProviderPlan", () => {
  it("preserves the configured remote provider order", () => {
    expect(buildProviderPlan({
      ...empty,
      hasGateway: true,
      hasGemini: true,
      hasGroq: true,
      hasOpenRouter: true,
      hasCloudflare: true,
      hasOpenAI: true,
      allowPaidAI: true,
      hasCaimex: true,
    }).orderedProviders).toEqual([
      "vercel-ai-gateway", "gemini", "groq", "openrouter",
      "cloudflare", "openai", "caimex",
    ]);
  });

  it("allows only Gemini for media requests", () => {
    expect(buildProviderPlan({
      ...empty,
      hasMedia: true,
      hasGateway: true,
      hasGemini: true,
      hasGroq: true,
      hasOpenRouter: true,
      hasCloudflare: true,
      hasOpenAI: true,
      allowPaidAI: true,
      hasCaimex: true,
      hasOllama: true,
      preferLocal: true,
    }).orderedProviders).toEqual(["gemini"]);
  });

  it("never selects local inference for remote-only requests", () => {
    expect(buildProviderPlan({
      ...empty,
      hasOllama: true,
      preferLocal: true,
      remoteOnly: true,
      hasGemini: true,
    }).orderedProviders).toEqual(["gemini"]);
  });

  it("shares the chain budget only across the existing eligible providers", () => {
    expect(buildProviderPlan({
      ...empty,
      shareChainBudget: true,
      hasGateway: true,
      hasGemini: true,
      hasGroq: true,
      hasOpenRouter: true,
      hasCloudflare: true,
      hasOpenAI: true,
      allowPaidAI: true,
      hasCaimex: true,
    }).shareableProviders).toEqual([
      "vercel-ai-gateway", "groq", "openrouter", "cloudflare", "gemini",
    ]);
  });

  it("does not create a text-provider budget for media requests", () => {
    expect(buildProviderPlan({
      ...empty,
      hasMedia: true,
      shareChainBudget: true,
      hasGemini: true,
      hasGroq: true,
    }).shareableProviders).toEqual([]);
  });

  it("keeps the Gemini/Groq hedge explicit", () => {
    expect(buildProviderPlan(empty).hedgedProviders).toEqual(["gemini", "groq"]);
  });
});
