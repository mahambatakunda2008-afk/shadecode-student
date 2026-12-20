/** Portable Ollama chat transport. Endpoint and timeout policy are supplied by the caller. */
export interface OllamaChatRequestOptions {
  url: string;
  model: string;
  prompt: string;
  maxTokens: number;
  timeoutMs: number;
  fetchWithTimeout: (url: string, request: RequestInit, timeoutMs: number) => Promise<Response>;
}

export async function requestOllamaChat(options: OllamaChatRequestOptions): Promise<string | null> {
  const response = await options.fetchWithTimeout(options.url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: options.model,
      messages: [{ role: "user", content: options.prompt }],
      stream: false,
      format: "json",
      options: { temperature: 0.25, num_predict: options.maxTokens },
    }),
  }, options.timeoutMs);
  if (!response.ok) throw new Error(`Ollama HTTP ${response.status}`);
  const payload = await response.json() as { message?: { content?: unknown } };
  return typeof payload?.message?.content === "string" ? payload.message.content : null;
}
