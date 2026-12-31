import { ProviderRequestError } from "./provider-error.ts";
import { buildGeminiGenerateContentBody, readGeminiGenerateContent, type GeminiMediaPart } from "./gemini-content.ts";

export interface GeminiHttpRequestOptions {
  model: string;
  apiKey: string;
  prompt: string;
  media?: GeminiMediaPart[];
  maxTokens: number;
  temperature: number;
  jsonResponse?: boolean;
  timeoutMs: number;
  signal?: AbortSignal;
  fetchWithTimeout: (url: string, request: RequestInit, timeoutMs: number) => Promise<Response>;
  parseRetryAfterMs?: (value: string | null) => number | undefined;
}

/** Gemini generateContent adapter. Key/model rotation and model-outage tracking stay with the caller. */
export async function requestGeminiContent(options: GeminiHttpRequestOptions): Promise<string | null> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${options.model}:generateContent?key=${options.apiKey}`;
  const response = await options.fetchWithTimeout(url, {
    method: "POST",
    signal: options.signal,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(buildGeminiGenerateContentBody({
      prompt: options.prompt,
      media: options.media,
      maxTokens: options.maxTokens,
      temperature: options.temperature,
      jsonResponse: options.jsonResponse,
    })),
  }, options.timeoutMs);
  if (!response.ok) {
    const detail = (await response.text().catch(() => "")).slice(0, 300);
    if (response.status === 503) {
      throw new ProviderRequestError(
        `Gemini HTTP 503: ${detail}`,
        options.parseRetryAfterMs?.(response.headers?.get("retry-after") ?? null) ?? 90_000,
      );
    }
    throw new Error(`Gemini HTTP ${response.status}: ${detail}`);
  }
  const parsed = readGeminiGenerateContent(await response.json());
  if (parsed.kind === "blocked") throw new Error(`Gemini vision response blocked: ${parsed.reason}`);
  return parsed.text;
}
