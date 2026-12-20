import { describe, expect, it, vi } from "vitest";
import { runProviderCoordinator } from "./provider-coordinator";

describe("runProviderCoordinator", () => {
  it("runs providers sequentially when no complete hedge pair is configured", async () => {
    const order: string[] = [];
    const result = await runProviderCoordinator({
      orderedProviders: ["ollama", "gemini", "openrouter"],
      runProvider: async provider => {
        order.push(provider);
        return provider === "openrouter" ? "answer" : null;
      },
    });
    expect(order).toEqual(["ollama", "gemini", "openrouter"]);
    expect(result).toEqual({
      provider: "openrouter",
      value: "answer",
      attemptedProviders: ["ollama", "gemini", "openrouter"],
    });
  });

  it("runs providers before the hedge pair first, then falls back in plan order", async () => {
    const order: string[] = [];
    const result = await runProviderCoordinator({
      orderedProviders: ["ollama", "gemini", "groq", "openrouter"],
      hedgedProviders: ["gemini", "groq"],
      hedgeDelayMs: 1,
      runProvider: async provider => {
        order.push(provider);
        return provider === "openrouter" ? "fallback" : null;
      },
    });
    expect(order[0]).toBe("ollama");
    expect(order).toContain("gemini");
    expect(order).toContain("groq");
    expect(order.at(-1)).toBe("openrouter");
    expect(result?.provider).toBe("openrouter");
  });

  it("returns the first successful member of the hedge pair", async () => {
    const result = await runProviderCoordinator({
      orderedProviders: ["gemini", "groq", "openrouter"],
      hedgedProviders: ["gemini", "groq"],
      hedgeDelayMs: 0,
      runProvider: async provider => provider === "groq" ? "fast answer" : null,
    });
    expect(result?.provider).toBe("groq");
    expect(result?.value).toBe("fast answer");
    expect(result?.attemptedProviders).toContain("gemini");
    expect(result?.attemptedProviders).toContain("groq");
  });

  it("does not run fallback providers after a successful local provider", async () => {
    const runProvider = vi.fn(async provider => provider === "ollama" ? "local answer" : null);
    const result = await runProviderCoordinator({
      orderedProviders: ["ollama", "gemini", "groq"],
      hedgedProviders: ["gemini", "groq"],
      runProvider,
    });
    expect(result?.provider).toBe("ollama");
    expect(runProvider).toHaveBeenCalledTimes(1);
  });

  it("continues after a provider callback rejects", async () => {
    const result = await runProviderCoordinator({
      orderedProviders: ["gemini", "groq", "openrouter"],
      hedgedProviders: ["gemini", "groq"],
      hedgeDelayMs: 0,
      runProvider: async provider => {
        if (provider === "gemini") throw new Error("provider down");
        return provider === "openrouter" ? "recovered" : null;
      },
    });
    expect(result?.provider).toBe("openrouter");
    expect(result?.value).toBe("recovered");
  });


  it("gives the secondary its sequential fallback turn when primary fails before hedge delay", async () => {
    const order: string[] = [];
    const result = await runProviderCoordinator({
      orderedProviders: ["gemini", "groq", "openrouter"],
      hedgedProviders: ["gemini", "groq"],
      hedgeDelayMs: 1000,
      runProvider: async provider => {
        order.push(provider);
        return provider === "groq" ? "groq fallback" : null;
      },
    });
    expect(order).toEqual(["gemini", "groq"]);
    expect(result?.provider).toBe("groq");
    expect(result?.value).toBe("groq fallback");
  });

  it("returns null after exhausting the ordered providers", async () => {
    const result = await runProviderCoordinator({
      orderedProviders: ["gemini", "groq"],
      hedgedProviders: ["gemini", "groq"],
      hedgeDelayMs: 0,
      runProvider: async () => null,
    });
    expect(result).toBeNull();
  });
});
