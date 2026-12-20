import { describe, expect, it } from "vitest";
import { calculateProviderTimeout } from "./budget";

const defaults = {
  remainingMs: 12_000,
  perProviderMaxMs: 6_500,
  shareableProviders: ["groq", "openrouter", "cloudflare"],
  attemptedProviders: [],
  shareableProviderMaxMs: 10_000,
  hardTimeoutGraceMs: 250,
  geminiPhaseShare: 0.55,
};

describe("portable provider budget policy", () => {
  it("keeps non-shareable providers under the normal per-provider cap", () => {
    expect(calculateProviderTimeout({ ...defaults, provider: "ollama" })).toBe(6_500);
  });

  it("divides remaining time fairly among configured providers", () => {
    expect(calculateProviderTimeout({ ...defaults, provider: "groq" })).toBe(3_750);
  });

  it("reserves a new slot when a provider is making a repeat model attempt", () => {
    expect(calculateProviderTimeout({
      ...defaults,
      provider: "cloudflare",
      attemptedProviders: ["cloudflare", "groq"],
    })).toBe(5_750);
  });

  it("gives Gemini its configured priority share without exceeding remaining time", () => {
    expect(calculateProviderTimeout({
      ...defaults,
      provider: "gemini",
      shareableProviders: ["groq", "openrouter", "cloudflare", "gemini"],
    })).toBe(6_350);
  });

  it("never returns more than the remaining chain budget", () => {
    expect(calculateProviderTimeout({
      ...defaults,
      provider: "gemini",
      remainingMs: 800,
      shareableProviders: ["gemini"],
    })).toBe(800);
  });

  it("returns zero when no chain time remains", () => {
    expect(calculateProviderTimeout({ ...defaults, provider: "groq", remainingMs: 0 })).toBe(0);
  });
});
