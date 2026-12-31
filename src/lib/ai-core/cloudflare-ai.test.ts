import { describe, expect, it, vi } from "vitest";
import { requestCloudflareAi } from "./cloudflare-ai";

function response(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers });
}

describe("requestCloudflareAi", () => {
  it("sends the expected authenticated request and returns generated text", async () => {
    const fetchWithTimeout = vi.fn(async () => response(200, { result: { response: "A Cloudflare answer" } }));
    await expect(requestCloudflareAi({
      url: "https://api.cloudflare.com/ai/run/model",
      apiToken: "test-token",
      prompt: "Explain",
      maxTokens: 240,
      timeoutMs: 1200,
      fetchWithTimeout,
    })).resolves.toBe("A Cloudflare answer");
    expect(fetchWithTimeout).toHaveBeenCalledWith("https://api.cloudflare.com/ai/run/model", expect.objectContaining({
      method: "POST",
      headers: { Authorization: "Bearer test-token", "Content-Type": "application/json" },
    }), 1200);
  });

  it("retains Cloudflare error detail and Retry-After", async () => {
    await expect(requestCloudflareAi({
      url: "https://api.cloudflare.com/ai/run/model",
      apiToken: "test-token",
      prompt: "Explain",
      maxTokens: 240,
      timeoutMs: 1200,
      fetchWithTimeout: async () => response(429, { errors: [{ code: 123, message: "Daily allocation exhausted" }] }, { "retry-after": "3" }),
      parseRetryAfterMs: value => Number(value) * 1000,
    })).rejects.toMatchObject({
      message: "Cloudflare HTTP 429: 123 Daily allocation exhausted",
      retryAfterMs: 3000,
    });
  });

  it("returns null for a successful but malformed response", async () => {
    await expect(requestCloudflareAi({
      url: "https://api.cloudflare.com/ai/run/model",
      apiToken: "test-token",
      prompt: "Explain",
      maxTokens: 240,
      timeoutMs: 1200,
      fetchWithTimeout: async () => response(200, {}),
    })).resolves.toBeNull();
  });
  it("forwards the provider-attempt abort signal to fetch", async () => {
    const controller = new AbortController();
    const fetchWithTimeout = vi.fn(async (_url: string, request: RequestInit) => {
      expect(request.signal).toBe(controller.signal);
      return response(200, { result: { response: "ok" } });
    });
    await requestCloudflareAi({
      url: "https://api.cloudflare.com/ai/run/model", apiToken: "test-token",
      prompt: "Explain", maxTokens: 100, timeoutMs: 100,
      signal: controller.signal, fetchWithTimeout,
    });
  });
});