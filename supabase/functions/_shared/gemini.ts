export type GeminiMediaPart = { mimeType: string; data: string; label?: string };

export type GeminiCallOptions = {
  keys?: string[];
  models?: string[];
  maxOutputTokens?: number;
  temperature?: number;
  timeoutMs?: number;
  maxElapsedMs?: number;
  media?: GeminiMediaPart[];
  jsonResponse?: boolean;
  fetcher?: typeof fetch;
};

export type GeminiCallResult =
  | { ok: true; text: string; model: string; latencyMs: number }
  | { ok: false; reason: string; providerStatus?: number; latencyMs: number };

const DEFAULT_MODELS = ["gemini-3.5-flash-lite", "gemini-3.6-flash"];

/** Portable Gemini REST adapter for Supabase Edge Functions and other Fetch-compatible runtimes. */
export async function callGemini(prompt: string, options: GeminiCallOptions = {}): Promise<GeminiCallResult> {
  const startedAt = Date.now();
  const keys = (options.keys ?? [
    Deno.env.get("GEMINI_API_KEY_4"),
    Deno.env.get("GEMINI_API_KEY"),
    Deno.env.get("GEMINI_API_KEY_2"),
    Deno.env.get("GEMINI_API_KEY_3"),
  ]).filter((key): key is string => Boolean(key?.trim()));
  const models = options.models?.length ? options.models : DEFAULT_MODELS;
  const timeoutMs = Math.max(1000, Math.min(options.timeoutMs ?? 6500, 20000));
  const maxElapsedMs = Math.max(timeoutMs, Math.min(options.maxElapsedMs ?? 24000, 60000));
  const media = (options.media ?? []).slice(0, 40);
  const fetcher = options.fetcher ?? fetch;

  if (!keys.length) return { ok: false, reason: "not_configured", latencyMs: 0 };

  let reason = "provider_request_failed";
  let providerStatus: number | undefined;
  const unavailableModels = new Set<string>();

  for (const model of models) {
    if (Date.now() - startedAt >= maxElapsedMs) break;
    if (unavailableModels.has(model)) continue;

    for (const key of keys) {
      if (Date.now() - startedAt >= maxElapsedMs) break;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), Math.min(timeoutMs, maxElapsedMs - (Date.now() - startedAt)));
      try {
        const parts: Array<Record<string, unknown>> = [
          { text: prompt },
          ...media.flatMap((part) => [
            ...(part.label ? [{ text: `SOURCE PAGE IMAGE: ${part.label}. Inspect this page image as part of the supplied paper.` }] : []),
            { inlineData: { mimeType: part.mimeType, data: part.data } },
          ]),
        ];
        const response = await fetcher(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
          method: "POST",
          headers: { "content-type": "application/json", "x-goog-api-key": key },
          body: JSON.stringify({
            contents: [{ role: "user", parts }],
            generationConfig: {
              maxOutputTokens: options.maxOutputTokens ?? 2000,
              temperature: options.temperature ?? (media.length ? 0.1 : 0.35),
              ...(media.length && options.jsonResponse ? { responseMimeType: "application/json" } : {}),
            },
          }),
          signal: controller.signal,
        });

        if (!response.ok) {
          providerStatus = response.status;
          reason = response.status === 401 || response.status === 403 ? "credential_rejected"
            : response.status === 429 ? "provider_rate_limited"
            : response.status === 404 ? "model_unavailable"
            : response.status >= 500 ? "provider_temporarily_unavailable"
            : "provider_request_failed";
          if (response.status === 404 || response.status === 503) unavailableModels.add(model);
          // Authentication and quota failures belong to this key, so try the next key.
          if ([400, 401, 403, 429].includes(response.status)) continue;
          break;
        }

        const payload = await response.json() as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: unknown }> }; finishReason?: string }>;
          promptFeedback?: { blockReason?: string };
        };
        if (payload.promptFeedback?.blockReason) {
          reason = "provider_blocked_response";
          continue;
        }
        const candidate = payload.candidates?.[0];
        if (candidate?.finishReason === "SAFETY" || candidate?.finishReason === "RECITATION") {
          reason = "provider_blocked_response";
          continue;
        }
        const text = (candidate?.content?.parts ?? [])
          .map((part) => typeof part.text === "string" ? part.text : "")
          .filter(Boolean).join("\n").trim();
        if (text) return { ok: true, text, model, latencyMs: Date.now() - startedAt };
        reason = "empty_provider_response";
      } catch (error) {
        reason = error instanceof Error && (error.name === "AbortError" || /timeout|aborted/i.test(error.message))
          ? "provider_timeout" : "provider_network_error";
        if (reason === "provider_timeout") unavailableModels.add(model);
        break;
      } finally {
        clearTimeout(timer);
      }
    }
  }

  return { ok: false, reason, ...(providerStatus ? { providerStatus } : {}), latencyMs: Date.now() - startedAt };
}
