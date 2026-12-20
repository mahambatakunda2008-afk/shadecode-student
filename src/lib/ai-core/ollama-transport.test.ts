import { describe, expect, it, vi } from "vitest";
import { requestOllamaChat } from "./ollama-transport";

function response(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status });
}

describe("requestOllamaChat", () => {
  it("sends a bounded non-streaming JSON chat request and returns its content", async () => {
    const fetchWithTimeout = vi.fn(async () => response(200, { message: { content: "A local answer." } }));
    await expect(requestOllamaChat({
      url: "http://127.0.0.1:11434/api/chat", model: "qwen2.5:7b", prompt: "Explain",
      maxTokens: 240, timeoutMs: 3000, fetchWithTimeout,
    })).resolves.toBe("A local answer.");
    expect(fetchWithTimeout).toHaveBeenCalledWith(
      "http://127.0.0.1:11434/api/chat",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          model: "qwen2.5:7b", messages: [{ role: "user", content: "Explain" }],
          stream: false, format: "json", options: { temperature: 0.25, num_predict: 240 },
        }),
      }),
      3000,
    );
  });

  it("surfaces HTTP failures with the original status", async () => {
    await expect(requestOllamaChat({
      url: "http://localhost/api/chat", model: "test", prompt: "x", maxTokens: 10,
      timeoutMs: 100, fetchWithTimeout: async () => response(503, {}),
    })).rejects.toThrow("Ollama HTTP 503");
  });

  it("returns null for a successful response without string content", async () => {
    await expect(requestOllamaChat({
      url: "http://localhost/api/chat", model: "test", prompt: "x", maxTokens: 10,
      timeoutMs: 100, fetchWithTimeout: async () => response(200, { message: { content: 42 } }),
    })).resolves.toBeNull();
  });
});
