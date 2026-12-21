import { createClient } from "npm:@supabase/supabase-js@2.103.3";
import { parseCortexChatRequest, buildCortexChatPrompt } from "./_shared/ai-core/cortex-chat-contract.ts";
import { buildProviderPlanFromConfig, type ProviderId } from "./_shared/ai-core/provider-registry.ts";
import { runProviderCoordinator } from "./_shared/ai-core/provider-coordinator.ts";
import { executeProviderAttempt } from "./_shared/ai-core/provider-attempt.ts";
import { createCircuitBreaker } from "./_shared/ai-core/circuit-breaker.ts";
import { calculateProviderTimeout } from "./_shared/ai-core/budget.ts";
import { requestGeminiContent } from "./_shared/ai-core/gemini-transport.ts";
import { requestChatCompletion } from "./_shared/ai-core/chat-completion-transport.ts";
import { buildChatCompletionsBody } from "./_shared/ai-core/chat-completions.ts";
import { requestCloudflareAi } from "./_shared/ai-core/cloudflare-ai.ts";

const MAX_BODY_BYTES = 24_000;
const MAX_OUTPUT_TOKENS = 1_200;
const MAX_CHAIN_MS = 26_000;
const providerBreakers = new Map<ProviderId, ReturnType<typeof createCircuitBreaker>>();
function breakerFor(provider: ProviderId) {
  let breaker = providerBreakers.get(provider);
  if (!breaker) {
    breaker = createCircuitBreaker({ failureThreshold: 3, windowMs: 60_000, openMs: 20_000 });
    providerBreakers.set(provider, breaker);
  }
  return breaker;
}
const PER_PROVIDER_MAX_MS = 6_500;
const corsHeaders = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, apikey, content-type, x-client-info, x-request-id",
  "access-control-allow-methods": "POST, OPTIONS",
  "cache-control": "no-store",
  "content-type": "application/json; charset=utf-8",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

function retryAfterMs(value: string | null): number | undefined {
  if (!value) return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds > 0) return Math.ceil(seconds * 1000);
  const date = Date.parse(value);
  return Number.isFinite(date) ? Math.max(0, date - Date.now()) : undefined;
}

async function fetchWithTimeout(url: string, request: RequestInit, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(1, timeoutMs));
  try {
    return await fetch(url, { ...request, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function providerConfiguration() {
  const geminiKeys = ["GEMINI_API_KEY", "GEMINI_API_KEY_2", "GEMINI_API_KEY_3", "GEMINI_API_KEY_4"]
    .map(name => Deno.env.get(name)?.trim())
    .filter((value): value is string => Boolean(value));
  const groqKey = Deno.env.get("GROQ_API_KEY")?.trim();
  const openRouterKey = Deno.env.get("OPENROUTER_API_KEY")?.trim();
  const cloudflareToken = Deno.env.get("CLOUDFLARE_API_TOKEN")?.trim();
  const cloudflareAccount = Deno.env.get("CLOUDFLARE_ACCOUNT_ID")?.trim();
  const openAiKey = Deno.env.get("OPENAI_API_KEY")?.trim();
  const caimexKey = Deno.env.get("CAIMEX_API_KEY")?.trim();
  return {
    secrets: { geminiKeys, groqKey, openRouterKey, cloudflareToken, cloudflareAccount, openAiKey, caimexKey },
    config: {
      providers: {
        gemini: { enabled: geminiKeys.length > 0, credentialsAvailable: geminiKeys.length > 0 },
        groq: { enabled: Boolean(groqKey), credentialsAvailable: Boolean(groqKey) },
        openrouter: { enabled: Boolean(openRouterKey), credentialsAvailable: Boolean(openRouterKey) },
        cloudflare: { enabled: Boolean(cloudflareToken && cloudflareAccount), credentialsAvailable: Boolean(cloudflareToken), endpointAvailable: Boolean(cloudflareAccount) },
        openai: { enabled: Boolean(openAiKey), credentialsAvailable: Boolean(openAiKey) },
        caimex: { enabled: Boolean(caimexKey), credentialsAvailable: Boolean(caimexKey) },
      },
      policy: {
        preferLocal: false,
        remoteOnly: true,
        allowPaidAI: Deno.env.get("ALLOW_PAID_AI") === "true",
        hasMedia: false,
        shareChainBudget: true,
      },
    },
  };
}

async function requestProvider(
  provider: ProviderId,
  prompt: string,
  timeoutMs: number,
  secrets: ReturnType<typeof providerConfiguration>["secrets"],
): Promise<string | null> {
  if (provider === "gemini") {
    const model = Deno.env.get("GEMINI_MODEL")?.trim() || "gemini-2.5-flash";
    for (const apiKey of secrets.geminiKeys) {
      try {
        const text = await requestGeminiContent({
          model, apiKey, prompt, maxTokens: MAX_OUTPUT_TOKENS, temperature: 0.35,
          timeoutMs, fetchWithTimeout, parseRetryAfterMs: retryAfterMs,
        });
        if (text?.trim()) return text.trim();
      } catch {
        // Rotate to the next configured Gemini key; provider failure stays private.
      }
    }
    return null;
  }

  if (provider === "groq" && secrets.groqKey) {
    const model = Deno.env.get("GROQ_MODEL")?.trim() || "openai/gpt-oss-120b";
    return requestChatCompletion({
      url: "https://api.groq.com/openai/v1/chat/completions",
      request: {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${secrets.groqKey}` },
        body: JSON.stringify(buildChatCompletionsBody({ model, prompt, maxTokens: MAX_OUTPUT_TOKENS })),
      },
      timeoutMs, fetchWithTimeout, errorPrefix: "Groq", includeErrorDetail: false,
    });
  }

  if (provider === "openrouter" && secrets.openRouterKey) {
    const model = Deno.env.get("OPENROUTER_MODEL")?.trim() || "openrouter/free";
    return requestChatCompletion({
      url: "https://openrouter.ai/api/v1/chat/completions",
      request: {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${secrets.openRouterKey}`,
          "HTTP-Referer": "https://shadecode.com",
          "X-Title": "ShadeCode Cortex",
        },
        body: JSON.stringify(buildChatCompletionsBody({ model, prompt, maxTokens: MAX_OUTPUT_TOKENS })),
      },
      timeoutMs, fetchWithTimeout, errorPrefix: "OpenRouter", includeErrorDetail: false,
      retryAfterStatuses: [429, 503], parseRetryAfterMs: retryAfterMs,
    });
  }

  if (provider === "cloudflare" && secrets.cloudflareToken && secrets.cloudflareAccount) {
    const model = Deno.env.get("CLOUDFLARE_AI_MODEL")?.trim() || "@cf/meta/llama-3.1-8b-instruct";
    return requestCloudflareAi({
      url: `https://api.cloudflare.com/client/v4/accounts/${secrets.cloudflareAccount}/ai/run/${model}`,
      apiToken: secrets.cloudflareToken, prompt, maxTokens: MAX_OUTPUT_TOKENS,
      timeoutMs, fetchWithTimeout, parseRetryAfterMs: retryAfterMs,
    });
  }

  if (provider === "openai" && secrets.openAiKey) {
    const model = Deno.env.get("OPENAI_MODEL")?.trim() || "gpt-4.1-mini";
    return requestChatCompletion({
      url: "https://api.openai.com/v1/chat/completions",
      request: {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${secrets.openAiKey}` },
        body: JSON.stringify(buildChatCompletionsBody({ model, prompt, maxTokens: MAX_OUTPUT_TOKENS })),
      },
      timeoutMs, fetchWithTimeout, errorPrefix: "OpenAI", includeErrorDetail: false,
    });
  }

  if (provider === "caimex" && secrets.caimexKey) {
    const model = Deno.env.get("CAIMEX_MODEL")?.trim() || "caimex/auto";
    const fallbackModels = (Deno.env.get("CAIMEX_FALLBACK_MODELS")?.trim() || "")
      .split(",").map(value => value.trim()).filter(Boolean);
    return requestChatCompletion({
      url: "https://api.caimex.ai/v1/chat/completions",
      request: {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${secrets.caimexKey}` },
        body: JSON.stringify(buildChatCompletionsBody({
          model, prompt, maxTokens: MAX_OUTPUT_TOKENS, fallbackModels,
        })),
      },
      timeoutMs, fetchWithTimeout, errorPrefix: "Caimex", includeErrorDetail: true,
      errorDetailLimit: 240, retryAfterStatuses: [429, 503], parseRetryAfterMs: retryAfterMs,
    });
  }
  return null;
}

async function readBoundedRequestBody(
  request: Request,
  maxBytes: number,
): Promise<{ raw: string; tooLarge: boolean; prefix: string }> {
  const reader = request.body?.getReader();
  if (!reader) return { raw: "", tooLarge: false, prefix: "" };
  const decoder = new TextDecoder();
  let bytesRead = 0;
  let raw = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytesRead += value.byteLength;
      if (bytesRead > maxBytes) {
        await reader.cancel();
        // Keep a small prefix for request-ID correlation without buffering the oversized body.
        const prefix = (raw + new TextDecoder().decode(value.slice(0, Math.max(0, 2_048 - raw.length)))).slice(0, 2_048);
        return { raw: "", tooLarge: true, prefix };
      }
      raw += decoder.decode(value, { stream: true });
    }
    raw += decoder.decode();
    return { raw, tooLarge: false, prefix: raw.slice(0, 2_048) };
  } finally {
    reader.releaseLock();
  }
}

const REQUEST_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function contractError(requestId: string, code: "unauthorized" | "invalid_request" | "rate_limited" | "provider_unavailable" | "timeout" | "internal_error", message: string, retryable: boolean, status: number): Response {
  return json({
    contractVersion: 1,
    requestId,
    error: { code, message, retryable },
  }, status);
}

Deno.serve(async (req: Request) => {
  let requestId: string = crypto.randomUUID();
  const headerRequestId = req.headers.get("x-request-id");
  if (headerRequestId && REQUEST_ID_PATTERN.test(headerRequestId)) requestId = headerRequestId;
  try {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") {
    return contractError(requestId, "invalid_request", "Method not allowed.", false, 405);
  }

  // Read the bounded envelope first so even authentication/configuration errors
  // can echo the caller's request ID and satisfy the same v1 contract as success.
  const declaredLength = Number(req.headers.get("content-length") || 0);
  if (declaredLength > MAX_BODY_BYTES) {
    return contractError(requestId, "invalid_request", "Request is too large.", false, 413);
  }

  let raw: string;
  try {
    const bounded = await readBoundedRequestBody(req, MAX_BODY_BYTES);
    if (bounded.tooLarge) {
      const prefixMatch = bounded.prefix.match(/"requestId"\s*:\s*"([0-9a-f-]{36})"/i);
      if (prefixMatch && REQUEST_ID_PATTERN.test(prefixMatch[1])) requestId = prefixMatch[1];
      return contractError(requestId, "invalid_request", "Request is too large.", false, 413);
    }
    raw = bounded.raw;
  } catch {
    return contractError(requestId, "invalid_request", "Expected a valid JSON request.", false, 400);
  }

  let parsedBody: unknown;
  try {
    parsedBody = JSON.parse(raw);
  } catch {
    return contractError(requestId, "invalid_request", "Expected a valid JSON request.", false, 400);
  }
  if (parsedBody && typeof parsedBody === "object" && !Array.isArray(parsedBody)) {
    const candidate = (parsedBody as Record<string, unknown>).requestId;
    if (typeof candidate === "string" && REQUEST_ID_PATTERN.test(candidate)) requestId = candidate;
  }

  const authorization = req.headers.get("authorization") ?? "";
  const token = authorization.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  if (!token) {
    return contractError(requestId, "unauthorized", "Sign in to use Cortex.", false, 401);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) {
    return contractError(requestId, "provider_unavailable", "Cortex is temporarily unavailable.", true, 503);
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: authData, error: authError } = await supabase.auth.getUser(token);
  if (authError || !authData.user) {
    return contractError(requestId, "unauthorized", "Your session is invalid or expired.", false, 401);
  }

  const parsed = parseCortexChatRequest(parsedBody);
  if (!parsed.ok) {
    return contractError(requestId, "invalid_request", "The Cortex chat request is invalid.", false, 400);
  }
  requestId = parsed.value.requestId;

  const { data: allowed, error: limitError } = await supabase.rpc("consume_native_ai_generation_slot", { p_user_id: authData.user.id });
  if (limitError || allowed !== true) {
    return contractError(requestId, "rate_limited", "Cortex request limit reached. Please wait before trying again.", true, 429);
  }

  const { config, secrets } = providerConfiguration();
  const providerConfig = {
    ...config,
    providers: {
      ...config.providers,
      // The paid-provider flag is an explicit server policy, never a client capability.
    },
  };
  const plan = buildProviderPlanFromConfig(providerConfig);
  const prompt = buildCortexChatPrompt(parsed.value.messages, parsed.value.style);
  const startedAt = Date.now();
  const attempted: ProviderId[] = [];

  const result = await runProviderCoordinator({
    orderedProviders: plan.orderedProviders,
    hedgedProviders: plan.hedgedProviders,
    hedgeDelayMs: 700,
    runProvider: async (providerName) => {
      const provider = providerName as ProviderId;
      attempted.push(provider);
      const timeoutMs = calculateProviderTimeout({
        provider,
        remainingMs: Math.max(0, MAX_CHAIN_MS - (Date.now() - startedAt)),
        perProviderMaxMs: PER_PROVIDER_MAX_MS,
        shareableProviders: plan.shareableProviders,
        attemptedProviders: attempted.slice(0, -1),
        shareableProviderMaxMs: PER_PROVIDER_MAX_MS,
        hardTimeoutGraceMs: 250,
        geminiPhaseShare: 0.6,
      });
      if (timeoutMs <= 0) return null;
      const breaker = breakerFor(provider);
      return executeProviderAttempt({
        canAttempt: () => Date.now() - startedAt < MAX_CHAIN_MS,
        breaker,
        getTimeoutMs: () => timeoutMs,
        request: () => requestProvider(provider, prompt, timeoutMs, secrets),
        isUsable: (value): value is string => typeof value === "string" && value.trim().length > 0,
        getCooldownMs: (error) => {
          const delay = error && typeof error === "object" ? (error as { retryAfterMs?: unknown }).retryAfterMs : undefined;
          return typeof delay === "number" && Number.isFinite(delay) ? delay : undefined;
        },
      });
    },
  });

  if (!result?.value?.trim()) {
    return json({
      contractVersion: 1,
      requestId: parsed.value.requestId,
      error: { code: "provider_unavailable", message: "Cortex could not reach an available AI provider. Please try again shortly.", retryable: true },
    }, 503);
  }

  return json({
    contractVersion: 1,
    requestId: parsed.value.requestId,
    reply: result.value.trim().slice(0, 30_000),
    execution: {
      mode: "cloud",
      offline: false,
      provider: result.provider,
    },
  });
  } catch {
    return contractError(requestId, "internal_error", "Cortex could not complete this request.", true, 500);
  }
});
