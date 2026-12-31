import { ProviderRequestError } from "./provider-error.ts";

export interface CloudflareAiRequestOptions {
  url: string;
  apiToken: string;
  prompt: string;
  maxTokens: number;
  timeoutMs: number;
  signal?: AbortSignal;
  fetchWithTimeout: (url: string, request: RequestInit, timeoutMs: number) => Promise<Response>;
  parseRetryAfterMs?: (value: string | null) => number | undefined;
}

async function cloudflareErrorMessage(response: Response): Promise<string> {
  let detail = "";
  try {
    const body = await response.json() as { errors?: Array<{ code?: number | string; message?: string }> } | null;
    const first = body?.errors?.[0];
    if (first) detail = [first.code, String(first.message ?? "").slice(0, 160)].filter(Boolean).join(" ");
  } catch {
    // Status remains useful when the upstream body is absent or malformed.
  }
  return `Cloudflare HTTP ${response.status}${detail ? `: ${detail}` : ""}`;
}

/** Cloudflare Workers AI adapter. It receives credentials explicitly and never reads environment state. */
export async function requestCloudflareAi(options: CloudflareAiRequestOptions): Promise<string | null> {
  const response = await options.fetchWithTimeout(options.url, {
    method: "POST",
    signal: options.signal,
    headers: { Authorization: `Bearer ${options.apiToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      messages: [{ role: "user", content: options.prompt }],
      max_tokens: options.maxTokens,
    }),
  }, options.timeoutMs);
  if (!response.ok) {
    const retryAfterMs = [429, 503].includes(response.status)
      ? options.parseRetryAfterMs?.(response.headers?.get("retry-after") ?? null)
      : undefined;
    throw new ProviderRequestError(await cloudflareErrorMessage(response), retryAfterMs);
  }
  const payload = await response.json() as { result?: { response?: unknown } };
  return typeof payload?.result?.response === "string" ? payload.result.response : null;
}
