import { describe, expect, it } from "vitest";
import {
  buildProviderPlanFromConfig,
  isProviderConfigured,
  parseProviderConfiguration,
  PROVIDER_REGISTRY,
  type ProviderConfiguration,
} from "./provider-registry";

const base = (): ProviderConfiguration => ({
  providers: {},
  policy: {
    preferLocal: false,
    remoteOnly: false,
    localOnly: false,
    allowPaidAI: false,
    hasMedia: false,
    shareChainBudget: false,
  },
});

describe("portable provider registry and configuration contract", () => {
  it("describes each provider without embedding credential values", () => {
    expect(PROVIDER_REGISTRY.map(provider => provider.id)).toEqual([
      "ollama", "gemini", "groq", "openrouter", "cloudflare", "openai", "caimex",
    ]);
    expect(PROVIDER_REGISTRY.every(provider => provider.credentialNames.every(name => !name.includes("=")))).toBe(true);
  });

  it("requires both an endpoint and enablement for local Ollama", () => {
    const ollama = PROVIDER_REGISTRY.find(provider => provider.id === "ollama")!;
    expect(isProviderConfigured(ollama, { enabled: true })).toBe(false);
    expect(isProviderConfigured(ollama, { enabled: true, endpointAvailable: true })).toBe(true);
    expect(isProviderConfigured(ollama, { enabled: false, endpointAvailable: true })).toBe(false);
  });

  it("requires credentials for remote providers", () => {
    const gemini = PROVIDER_REGISTRY.find(provider => provider.id === "gemini")!;
    expect(isProviderConfigured(gemini, { enabled: true })).toBe(false);
    expect(isProviderConfigured(gemini, { enabled: true, credentialsAvailable: true })).toBe(true);
  });

  it("keeps paid-provider permission separate from credential availability", () => {
    const config = base();
    config.providers.openai = { enabled: true, credentialsAvailable: true };
    expect(buildProviderPlanFromConfig(config).orderedProviders).not.toContain("openai");
    config.policy.allowPaidAI = true;
    expect(buildProviderPlanFromConfig(config).orderedProviders).toContain("openai");
  });

  it("preserves the existing order and text/media/local restrictions", () => {
    const config = base();
    config.providers = {
      ollama: { enabled: true, endpointAvailable: true },
      gemini: { enabled: true, credentialsAvailable: true },
      groq: { enabled: true, credentialsAvailable: true },
      openrouter: { enabled: true, credentialsAvailable: true },
      cloudflare: { enabled: true, credentialsAvailable: true },
      caimex: { enabled: true, credentialsAvailable: true },
    };
    config.policy.preferLocal = true;
    expect(buildProviderPlanFromConfig(config).orderedProviders).toEqual([
      "ollama", "gemini", "groq", "openrouter", "cloudflare", "caimex",
    ]);
    config.policy.remoteOnly = true;
    expect(buildProviderPlanFromConfig(config).orderedProviders).toEqual([
      "gemini", "groq", "openrouter", "cloudflare", "caimex",
    ]);
    config.policy.hasMedia = true;
    expect(buildProviderPlanFromConfig(config).orderedProviders).toEqual(["gemini"]);
  });

  it("makes local-only a strict provider boundary in the portable registry", () => {
    const config = base();
    config.providers = {
      ollama: { enabled: true, endpointAvailable: true },
      gemini: { enabled: true, credentialsAvailable: true },
      groq: { enabled: true, credentialsAvailable: true },
    };
    config.policy.localOnly = true;
    expect(buildProviderPlanFromConfig(config).orderedProviders).toEqual(["ollama"]);
    config.providers.ollama = { enabled: true, endpointAvailable: false };
    expect(buildProviderPlanFromConfig(config).orderedProviders).toEqual([]);
  });

  it("shares budgets only with the configured eligible text providers", () => {
    const config = base();
    config.providers = {
      gemini: { enabled: true, credentialsAvailable: true },
      groq: { enabled: true, credentialsAvailable: true },
      openrouter: { enabled: true, credentialsAvailable: true },
      cloudflare: { enabled: true, credentialsAvailable: true },
      openai: { enabled: true, credentialsAvailable: true },
    };
    config.policy.allowPaidAI = true;
    config.policy.shareChainBudget = true;
    expect(buildProviderPlanFromConfig(config).shareableProviders).toEqual([
      "groq", "openrouter", "cloudflare", "gemini",
    ]);
  });

  it("parses a valid configuration and rejects unknown providers or malformed flags", () => {
    const valid = {
      providers: { gemini: { enabled: true, credentialsAvailable: true } },
      policy: {
        preferLocal: false, remoteOnly: true, localOnly: false, allowPaidAI: false,
        hasMedia: false, shareChainBudget: true,
      },
    };
    const parsed = parseProviderConfiguration(valid);
    expect(buildProviderPlanFromConfig(parsed).orderedProviders).toEqual(["gemini"]);
    expect(() => parseProviderConfiguration({
      ...valid, providers: { mystery: { enabled: true } },
    })).toThrow("Unknown provider configuration");
    expect(() => parseProviderConfiguration({
      ...valid, policy: { ...valid.policy, remoteOnly: "false" },
    })).toThrow("Invalid provider policy flag");
  });
});
