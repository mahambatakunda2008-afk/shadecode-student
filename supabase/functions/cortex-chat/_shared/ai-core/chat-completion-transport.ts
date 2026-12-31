import { ProviderRequestError } from "./provider-error.ts";
import { readChatCompletionText } from "./chat-completions.ts";

export interface ChatCompletionTransportOptions {
  url: string;
  request: RequestInit;
  timeoutMs: number;
  signal?: AbortSignal;
  fetchWithTimeout: (url: string, request: RequestInit, timeoutMs: number) => Promise<Response>;
  errorPrefix: string;
  errorSuffix?: string;
  includeErrorDetail?: boolean;
  errorDetailLimit?: number;
  retryAfterStatuses?: number[];
  parseRetryAfterMs?: (value: string | null) => number | undefined;
}

/** Execute an OpenAI-compatible HTTP request while leaving auth, timeout policy and provider policy injectable. */
export async function requestChatCompletion(options: ChatCompletionTransportOptions): Promise<string | null> {
  const request: RequestInit = options.signal
    ? { ...options.request, signal: options.signal }
    : options.request;
  const response = await options.fetchWithTimeout(options.url, request, options.timeoutMs);
  if (!response.ok) {
    const retryAfterMs = options.retryAfterStatuses?.includes(response.status)
      ? options.parseRetryAfterMs?.(response.headers?.get("retry-after") ?? null)
      : undefined;
    const detail = options.includeErrorDetail
      ? (await response.text().catch(() => "")).slice(0, options.errorDetailLimit ?? 240)
      : "";
    const suffix = options.errorSuffix ? ` ${options.errorSuffix}` : "";
    const message = `${options.errorPrefix} HTTP ${response.status}${suffix}${detail ? `: ${detail}` : ""}`;
    if (options.retryAfterStatuses?.includes(response.status)) throw new ProviderRequestError(message, retryAfterMs);
    throw new Error(message);
  }
  const payload = await response.json() as unknown;
  return readChatCompletionText(payload);
}
