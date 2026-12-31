import { describe, expect, it } from "vitest";
import { buildProviderPlan } from "./provider-plan";

const empty = {
  hasOllama: false,
  preferLocal: false,
  remoteOnly: false,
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
      hasGemini: true,
      hasGroq: true,
      hasOpenRouter: true,
      hasCloudflare: true,
      hasOpenAI: true,
      allowPaidAI: true,
      hasCaimex: true,
    }).orderedProviders).toEqual([
      "gemini", "groq", "openrouter",
      "cloudflare", "openai", "caimex",
    ]);
  });

  it("allows only Gemini for media requests", () => {
    expect(buildProviderPlan({
      ...empty,
      hasMedia: true,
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
      hasGemini: true,
      hasGroq: true,
      hasOpenRouter: true,
      hasCloudflare: true,
      hasOpenAI: true,
      allowPaidAI: true,
      hasCaimex: true,
    }).shareableProviders).toEqual([
      "groq", "openrouter", "cloudflare", "gemini",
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

  it("strictly excludes every remote provider in local-only mode", () => {
    expect(buildProviderPlan({
      ...empty,
      localOnly: true,
      hasOllama: true,
      preferLocal: false,
      hasGemini: true,
      hasGroq: true,
      hasOpenRouter: true,
      hasCloudflare: true,
      hasOpenAI: true,
      allowPaidAI: true,
      hasCaimex: true,
    }).orderedProviders).toEqual(["ollama"]);
  });

  it("returns no provider rather than escaping to cloud when local-only runtime is unavailable", () => {
    expect(buildProviderPlan({
      ...empty,
      localOnly: true,
      hasGemini: true,
      hasGroq: true,
      hasOpenRouter: true,
    }).orderedProviders).toEqual([]);
  });

  it("does not route media to text-only local inference in local-only mode", () => {
    expect(buildProviderPlan({
      ...empty,
      localOnly: true,
      hasOllama: true,
      hasMedia: true,
      hasGemini: true,
    }).orderedProviders).toEqual([]);
  });

  it("keeps the Gemini/Groq hedge explicit", () => {
    expect(buildProviderPlan(empty).hedgedProviders).toEqual(["gemini", "groq"]);
  });
});
