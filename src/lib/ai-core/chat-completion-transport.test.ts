import { describe, expect, it, vi } from "vitest";
import { requestChatCompletion } from "./chat-completion-transport";

function response(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers });
}

describe("requestChatCompletion", () => {
  it("uses the injected timeout transport and parses the common response", async () => {
    const fetchWithTimeout = vi.fn(async () => response(200, { choices: [{ message: { content: "A useful answer" } }] }));
    await expect(requestChatCompletion({
      url: "https://provider.example/v1/chat/completions",
      request: { method: "POST" },
      timeoutMs: 1234,
      fetchWithTimeout,
      errorPrefix: "Provider",
    })).resolves.toBe("A useful answer");
    expect(fetchWithTimeout).toHaveBeenCalledWith("https://provider.example/v1/chat/completions", { method: "POST" }, 1234);
  });

  it("keeps provider error labels and bounded response details", async () => {
    await expect(requestChatCompletion({
      url: "https://provider.example",
      request: {},
      timeoutMs: 100,
      fetchWithTimeout: async () => response(502, "upstream detail"),
      errorPrefix: "Caimex",
      errorSuffix: "(model-x)",
      includeErrorDetail: true,
    })).rejects.toThrow("Caimex HTTP 502 (model-x):");
  });

  it("normalizes configured rate-limit failures with Retry-After", async () => {
    await expect(requestChatCompletion({
      url: "https://provider.example",
      request: {},
      timeoutMs: 100,
      fetchWithTimeout: async () => response(429, { error: "limit" }, { "retry-after": "2" }),
      errorPrefix: "Groq",
      retryAfterStatuses: [429],
      parseRetryAfterMs: value => Number(value) * 1000,
    })).rejects.toMatchObject({ name: "ProviderRequestError", retryAfterMs: 2000 });
  });

  it("does not parse a success response with non-success status or fabricate content", async () => {
    await expect(requestChatCompletion({
      url: "https://provider.example",
      request: {},
      timeoutMs: 100,
      fetchWithTimeout: async () => response(200, { choices: [] }),
      errorPrefix: "Provider",
    })).resolves.toBeNull();
  });
  it("forwards the provider-attempt abort signal without mutating the input request", async () => {
    const controller = new AbortController();
    const originalRequest: RequestInit = { method: "POST" };
    const fetchWithTimeout = vi.fn(async (_url: string, request: RequestInit) => {
      expect(request.signal).toBe(controller.signal);
      return response(200, { choices: [{ message: { content: "ok" } }] });
    });
    await requestChatCompletion({
      url: "https://provider.example/v1/chat/completions",
      request: originalRequest, timeoutMs: 100, signal: controller.signal,
      fetchWithTimeout, errorPrefix: "Provider",
    });
    expect(originalRequest.signal).toBeUndefined();
  });
});