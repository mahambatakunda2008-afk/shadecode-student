import { describe, expect, it, vi } from "vitest";
import { requestGeminiContent } from "./gemini-transport";

function response(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers });
}

describe("requestGeminiContent", () => {
  it("builds the keyed request and returns all text parts", async () => {
    const fetchWithTimeout = vi.fn(async () => response(200, {
      candidates: [{ content: { parts: [{ text: "Part one" }, { text: "Part two" }] } }],
    }));
    await expect(requestGeminiContent({
      model: "gemini-test",
      apiKey: "secret",
      prompt: "Explain",
      maxTokens: 300,
      temperature: 0.2,
      timeoutMs: 1500,
      fetchWithTimeout,
    })).resolves.toBe("Part one\nPart two");
    expect(fetchWithTimeout).toHaveBeenCalledWith(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-test:generateContent?key=secret",
      expect.objectContaining({ method: "POST" }),
      1500,
    );
  });

  it("marks 503 as a model-capacity failure with a default cooldown", async () => {
    await expect(requestGeminiContent({
      model: "gemini-test", apiKey: "secret", prompt: "Explain", maxTokens: 300,
      temperature: 0.2, timeoutMs: 100, fetchWithTimeout: async () => response(503, { error: "busy" }),
    })).rejects.toMatchObject({ name: "ProviderRequestError", retryAfterMs: 90000 });
  });

  it("uses Retry-After when Gemini supplies it", async () => {
    await expect(requestGeminiContent({
      model: "gemini-test", apiKey: "secret", prompt: "Explain", maxTokens: 300,
      temperature: 0.2, timeoutMs: 100,
      fetchWithTimeout: async () => response(503, {}, { "retry-after": "5" }),
      parseRetryAfterMs: value => Number(value) * 1000,
    })).rejects.toMatchObject({ retryAfterMs: 5000 });
  });

  it("treats blocked candidate content as an error", async () => {
    await expect(requestGeminiContent({
      model: "gemini-test", apiKey: "secret", prompt: "Explain", maxTokens: 300,
      temperature: 0.2, timeoutMs: 100,
      fetchWithTimeout: async () => response(200, { candidates: [{ finishReason: "SAFETY" }] }),
    })).rejects.toThrow("Gemini vision response blocked: SAFETY");
  });
  it("forwards the provider-attempt abort signal to fetch", async () => {
    const controller = new AbortController();
    const fetchWithTimeout = vi.fn(async (_url: string, request: RequestInit) => {
      expect(request.signal).toBe(controller.signal);
      return response(200, { candidates: [{ content: { parts: [{ text: "ok" }] } }] });
    });
    await requestGeminiContent({
      model: "gemini-test", apiKey: "secret", prompt: "Explain", maxTokens: 100,
      temperature: 0, timeoutMs: 100, signal: controller.signal, fetchWithTimeout,
    });
  });
});