// Unified AI caller: bounded provider fallback chain with optional local Ollama inference.
// Local inference is available for desktop/dev builds; the zero-cost cloud chain remains the production fallback.
import { logAIUsage } from "@/lib/ai/tracker";
import { getVerifiedCurriculumPromptContext } from "@/lib/curriculum/ai-grounding";
import { createCircuitBreaker, type CircuitBreaker } from "@/lib/ai-core/circuit-breaker";
import { buildGroqModelChain, parseRetryAfterMs } from "@/lib/ai-core/policy";
import { calculateProviderTimeout } from "@/lib/ai-core/budget";
import { buildProviderPlanFromConfig } from "@/lib/ai-core/provider-registry";
import { ProviderRequestError } from "@/lib/ai-core/provider-error";
import { runProviderCoordinator } from "@/lib/ai-core/provider-coordinator";
import { executeProviderAttempt } from "@/lib/ai-core/provider-attempt";
import { buildChatCompletionsBody } from "@/lib/ai-core/chat-completions";
import { requestChatCompletion } from "@/lib/ai-core/chat-completion-transport";
import { requestCloudflareAi } from "@/lib/ai-core/cloudflare-ai";
import { requestGeminiContent } from "@/lib/ai-core/gemini-transport";
import { requestOllamaChat } from "@/lib/ai-core/ollama-transport";
import type { ExecutionMode } from "@/lib/ai-core/execution-mode";

const CF_ACCOUNT = process.env.CLOUDFLARE_ACCOUNT_ID || "6a119f6052c02197d301e50f0d4a56cc";
// Workers AI retires models over time, so the model must be changeable without a deploy. Only plain @cf/... ids
// are accepted (the value goes into a URL path). The optional fallback is tried only if the first model fails
// (for example a smaller model that stretches the free daily allowance when the larger one is exhausted).
const CF_DEFAULT_MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
const CF_MODEL_ID = /^@cf\/[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/;
const cfModelFromEnv = (value: string | undefined) => (value && CF_MODEL_ID.test(value.trim()) ? value.trim() : "");
const CF_MODEL = cfModelFromEnv(process.env.CLOUDFLARE_AI_MODEL) || CF_DEFAULT_MODEL;
const CF_FALLBACK_MODEL = cfModelFromEnv(process.env.CLOUDFLARE_AI_FALLBACK_MODEL);

const DEFAULT_MAX_CHAIN_MS = 28000;
const DEFAULT_PER_PROVIDER_MAX_MS = 6500;
const TELEMETRY_BUDGET_MS = 500;
/** Fraction of the remaining chain Gemini may use before other configured text providers get a turn. */
const GEMINI_PHASE_SHARE = 0.55;
/** If Gemini has not answered after this long, Groq starts in parallel instead of waiting for Gemini to give up. */
const GROQ_HEDGE_AFTER_MS = 5000;
const ALLOW_PAID_AI = process.env.ALLOW_PAID_AI === "true";
const OLLAMA_BASE_URL = process.env.OLLAMA_BASE_URL?.replace(/\/$/, "") || "";
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || "qwen2.5:7b";

function isLoopbackOllamaUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (url.protocol === "http:" || url.protocol === "https:") &&
      ["localhost", "127.0.0.1", "[::1]", "::1"].includes(url.hostname.toLowerCase());
  } catch {
    return false;
  }
}

// Per-provider memory. A provider that has failed several times in a row is skipped for a short time
// instead of costing every request its full budget, so working providers later in the chain are reached
// sooner. One probe request per provider tests recovery once the pause ends. State is per server instance.
const providerBreakers = new Map<string, CircuitBreaker>();

export { parseRetryAfterMs } from "@/lib/ai-core/policy";

function providerBreaker(provider: string): CircuitBreaker {
  let breaker = providerBreakers.get(provider);
  if (!breaker) {
    breaker = createCircuitBreaker({ failureThreshold: 4, windowMs: 5 * 60_000, openMs: 90_000 });
    providerBreakers.set(provider, breaker);
  }
  return breaker;
}

export interface CallAIOptions {
  userId?: string;
  feature?: string;
  subfeature?: string;
  maxChainMs?: number;
  perProviderMaxMs?: number;
  preferLocal?: boolean;
  /** Pre-resolved verified curriculum context. Prevents a second DB lookup in the same request. */
  curriculumContext?: string;
  /** The caller has already resolved and embedded curriculum grounding in its prompt. */
  skipCurriculumGrounding?: boolean;
  /** Optional multimodal inputs. Only providers with verified media support receive these parts. */
  media?: Array<{ mimeType: string; data: string; label?: string }>;
  /** Ask a compatible multimodal provider for JSON output only when the caller validates JSON. */
  jsonResponse?: boolean;
  /**
   * For long generations: let each configured first-class provider (Groq, OpenRouter, Cloudflare)
   * use a fair share of the remaining chain time, capped so one slow provider cannot consume the whole
   * chain. Gemini keeps the normal per-provider cap because recent lesson telemetry showed repeated
   * aborts and no successful lesson responses across many attempts. Every attempt is hard-bounded.
   */
  shareChainBudget?: boolean;
  /** Force remote providers only; prevents a server-local Ollama response being mislabelled as cloud. */
  remoteOnly?: boolean;
  /**
   * Explicit execution boundary. local-only never uses hosted providers,
   * curriculum network lookups, or remote usage telemetry.
   */
  executionMode?: ExecutionMode;
}

function fetchWithTimeout(url: string, options: RequestInit, timeout: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(1000, timeout));
  return fetch(url, { ...options, signal: controller.signal }).finally(() => clearTimeout(timer));
}

/**
 * Groq retired llama-3.3-70b-versatile on 2026-08-16 (every call returned HTTP 404). Models are tried
 * in order; set GROQ_MODEL to put a specific model first when Groq retires another one.
 */
export function groqModelChain(override = process.env.GROQ_MODEL): string[] {
  return buildGroqModelChain(override);
}

export async function callAI(prompt: string, maxTokens = 2000, options: CallAIOptions = {}): Promise<string | null> {
  const { userId, feature = "ai_assistant", subfeature = "generate", media = [] } = options;
  const localOnly = options.executionMode === "local-only";
  const maxChainMs = Math.max(3000, Math.min(options.maxChainMs ?? DEFAULT_MAX_CHAIN_MS, 60000));
  const perProviderMaxMs = Math.max(1000, Math.min(options.perProviderMaxMs ?? DEFAULT_PER_PROVIDER_MAX_MS, maxChainMs));
  // Start the overall clock before curriculum lookup so grounding cannot silently consume
  // the generation window before the first provider is attempted.
  const startedAt = Date.now();
  const groundingBudgetMs = Math.min(2500, Math.max(1000, Math.floor(maxChainMs * 0.12)));
  let groundedPrompt = prompt;
  let curriculumGroundingAvailable = false;
  let curriculumGroundingReason = "not requested";

  if (options.skipCurriculumGrounding) {
    curriculumGroundingAvailable = options.curriculumContext?.trim().length ? true : prompt.includes("VERIFIED CURRICULUM CONTEXT:") && !prompt.includes("No verified curriculum context was returned");
    curriculumGroundingReason = curriculumGroundingAvailable ? "provided-in-prompt" : "skipped";
  } else if (options.curriculumContext !== undefined) {
    const curriculumContext = options.curriculumContext;
    const promptAlreadyGrounded = prompt.includes("VERIFIED CURRICULUM CONTEXT:");
    curriculumGroundingAvailable = curriculumContext.trim().length > 0 || (promptAlreadyGrounded && !prompt.includes("No verified curriculum context was returned"));
    curriculumGroundingReason = curriculumGroundingAvailable ? (promptAlreadyGrounded ? "provided-in-prompt" : "provided") : "unavailable";
    if (!promptAlreadyGrounded) {
      groundedPrompt = curriculumGroundingAvailable
        ? `${prompt}${curriculumContext}`
        : `${prompt}\n\n=== CURRICULUM SAFETY NOTE ===\nNo verified board-specific curriculum context was available. Do not claim board-specific syllabus alignment, required scope, terminology, or assessment style. Teach the requested topic as general educational material.\n=== END CURRICULUM SAFETY NOTE ===`;
    }
  } else if (userId && !localOnly) {
    let groundingTimer: ReturnType<typeof setTimeout> | undefined;
    try {
      const timeoutSentinel = Symbol("curriculum-grounding-timeout");
      const curriculumResult = await Promise.race([
        getVerifiedCurriculumPromptContext(userId, prompt),
        new Promise<typeof timeoutSentinel>((resolve) => {
          groundingTimer = setTimeout(() => resolve(timeoutSentinel), Math.min(groundingBudgetMs, Math.max(0, maxChainMs - (Date.now() - startedAt))));
        }),
      ]);
      if (curriculumResult === timeoutSentinel) {
        curriculumGroundingReason = "lookup_timeout";
        console.warn(`[AI] curriculum grounding exceeded its ${groundingBudgetMs}ms budget; continuing without verified context.`);
        groundedPrompt = `${prompt}\n\n=== CURRICULUM SAFETY NOTE ===\nVerified curriculum context could not be loaded within the request budget. Do not claim board-specific syllabus alignment or invent syllabus objectives. Teach the requested topic as general educational material.\n=== END CURRICULUM SAFETY NOTE ===`;
      } else {
        const curriculumContext = curriculumResult;
        curriculumGroundingAvailable = curriculumContext.trim().length > 0;
        curriculumGroundingReason = curriculumGroundingAvailable ? "resolved" : "unavailable";
        groundedPrompt = curriculumGroundingAvailable
          ? `${prompt}${curriculumContext}`
          : `${prompt}\n\n=== CURRICULUM SAFETY NOTE ===\nNo verified board-specific curriculum context was available. Do not claim board-specific syllabus alignment, required scope, terminology, or assessment style. Teach the requested topic as general educational material.\n=== END CURRICULUM SAFETY NOTE ===`;
      }
    } catch (error) {
      curriculumGroundingReason = "lookup_error";
      console.error("[AI] curriculum grounding failed:", error);
      groundedPrompt = `${prompt}\n\n=== CURRICULUM SAFETY NOTE ===\nVerified curriculum context could not be loaded. Do not claim board-specific syllabus alignment or invent syllabus objectives.\n=== END CURRICULUM SAFETY NOTE ===`;
    } finally {
      if (groundingTimer) clearTimeout(groundingTimer);
    }
  }

  const promptTokens = Math.ceil(groundedPrompt.length / 4);

  function logResult(params: { provider: string; model: string; startTime: number; success: boolean; text?: string; err?: unknown }) {
    // Strict local-only requests must not phone home for usage analytics.
    if (localOnly) return;
    const telemetry = logAIUsage({ userId, feature, subfeature, provider: params.provider, model: params.model, promptTokens, completionTokens: params.text ? Math.ceil(params.text.length / 4) : 0, latencyMs: Date.now() - params.startTime, success: params.success, errorMessage: params.err instanceof Error ? params.err.message : params.err ? String(params.err) : undefined, errorCode: params.err instanceof Error ? params.err.constructor.name : undefined, requestMetadata: { promptLength: groundedPrompt.length, maxTokens, maxChainMs, perProviderMaxMs, curriculumGrounding: curriculumGroundingAvailable, curriculumGroundingReason } }).catch(() => undefined);
    let telemetryTimer: ReturnType<typeof setTimeout> | undefined;
    const telemetryBudget = new Promise<void>(resolve => {
      telemetryTimer = setTimeout(resolve, TELEMETRY_BUDGET_MS);
    });
    void Promise.race([telemetry, telemetryBudget]).finally(() => {
      if (telemetryTimer) clearTimeout(telemetryTimer);
    });
  }

  const remaining = () => Math.max(0, maxChainMs - (Date.now() - startedAt));
  // Environment access stays in this application adapter. The portable registry
  // receives only availability flags, never secret values.
  const providerPlan = buildProviderPlanFromConfig({
    providers: {
      ollama: {
        enabled: Boolean(OLLAMA_BASE_URL),
        endpointAvailable: Boolean(OLLAMA_BASE_URL) &&
          (!localOnly || isLoopbackOllamaUrl(OLLAMA_BASE_URL)),
      },
      gemini: { enabled: true, credentialsAvailable: Boolean(process.env.GEMINI_API_KEY || process.env.GEMINI_API_KEY_2 || process.env.GEMINI_API_KEY_3 || process.env.GEMINI_API_KEY_4) },
      groq: { enabled: true, credentialsAvailable: Boolean(process.env.GROQ_API_KEY) },
      openrouter: { enabled: true, credentialsAvailable: Boolean(process.env.OPENROUTER_API_KEY) },
      cloudflare: { enabled: true, credentialsAvailable: Boolean(process.env.CLOUDFLARE_API_TOKEN) },
      openai: { enabled: true, credentialsAvailable: Boolean(process.env.OPENAI_API_KEY) },
      caimex: { enabled: true, credentialsAvailable: Boolean(process.env.CAIMEX_API_KEY) },
    },
    policy: {
      preferLocal: Boolean(options.preferLocal),
      remoteOnly: options.executionMode === "cloud-only" ||
        (options.executionMode !== "local-only" && Boolean(options.remoteOnly)),
      localOnly,
      allowPaidAI: ALLOW_PAID_AI,
      hasMedia: Boolean(media.length),
      shareChainBudget: Boolean(options.shareChainBudget),
    },
  });
  const providerEnabled = (provider: string) => (providerPlan.orderedProviders as string[]).includes(provider);
  const shareable = new Set<string>(providerPlan.shareableProviders);
  const attempted = new Set<string>();
  const SHAREABLE_PROVIDER_MAX_MS = 10000;
  const HARD_TIMEOUT_GRACE_MS = 250;
  const providerTimeout = (provider: string) => calculateProviderTimeout({
    provider,
    remainingMs: remaining(),
    perProviderMaxMs,
    shareableProviders: [...shareable],
    attemptedProviders: [...attempted],
    shareableProviderMaxMs: SHAREABLE_PROVIDER_MAX_MS,
    hardTimeoutGraceMs: HARD_TIMEOUT_GRACE_MS,
    geminiPhaseShare: GEMINI_PHASE_SHARE,
  });
  const canTry = () => remaining() >= 1000;
  // Grace period is included in providerTimeout's fair-share calculation above.
  async function tryProvider(provider: string, model: string, request: (timeout: number) => Promise<string | null>, breakerScope = provider): Promise<string | null> {
    const breaker = providerBreaker(breakerScope);
    return executeProviderAttempt({
      canAttempt: canTry,
      breaker,
      getTimeoutMs: () => {
        const timeout = providerTimeout(provider);
        attempted.add(provider);
        return timeout;
      },
      graceMs: HARD_TIMEOUT_GRACE_MS,
      request,
      isUsable: text => Boolean(text && text.trim().length > 20),
      getCooldownMs: error => error instanceof ProviderRequestError ? error.retryAfterMs : undefined,
      onSkipped: () => attempted.add(provider),
      onSuccess: (text, startTime) => logResult({ provider, model, startTime, success: true, text }),
      onFailure: (error, startTime) => {
        logResult({ provider, model, startTime, success: false, err: error });
        if (!(error instanceof Error && (error.message.startsWith("Hard timeout:") || error.message === "Empty or unusable AI response"))) {
          console.error(`[AI] ${provider} failed:`, error);
        }
      },
    });
  }

  // Direct Google Gemini. Model list is explicit and stable; secondary keys cover key-specific
  // quota buckets. Keyless installs skip this phase entirely.
  const geminiKeys = [process.env.GEMINI_API_KEY_4, process.env.GEMINI_API_KEY, process.env.GEMINI_API_KEY_2, process.env.GEMINI_API_KEY_3].filter(Boolean) as string[];
  // Prefer the official high-throughput Flash-Lite model first: production telemetry shows
  // repeated timeouts/503s for 3.8 Flash and timeouts for 3.6 Flash. Quality gates still
  // validate its output, and the larger stable models remain available as fallbacks.
  const geminiModels = ["gemini-3.5-flash-lite", "gemini-3.6-flash"];

  // A 503 is a model-capacity signal, not usually an API-key-specific failure.
  // Do not spend the remaining lesson budget retrying the same overloaded model with every key.
  const unavailableGeminiModels = new Set<string>();
  async function callGemini(key: string, model: string): Promise<string | null> {
    if (unavailableGeminiModels.has(model)) return null;
    return tryProvider("gemini", model, async timeout => {
      try {
        return await requestGeminiContent({
          model,
          apiKey: key,
          prompt: groundedPrompt,
          media,
          maxTokens,
          temperature: media.length ? 0.1 : 0.35,
          jsonResponse: options.jsonResponse,
          timeoutMs: timeout,
          fetchWithTimeout,
          parseRetryAfterMs,
        });
      } catch (error) {
        // An aborted request or model-capacity response is not proof the API key is bad.
        // Avoid retrying the same unavailable model with every backup key.
        if (error instanceof Error && (
          error.name === "AbortError" ||
          /timeout|aborted/i.test(error.message) ||
          error.message.startsWith("Gemini HTTP 503:")
        )) unavailableGeminiModels.add(model);
        throw error;
      }
    }, `gemini:${model}`);
  }

  // Gemini is the only provider with consistent production successes (2-3.5s per call in the
  // 2026-11-18 lesson logs), while OpenRouter and Cloudflare timed out for 6-10s on every section.
  // Run Gemini before sequential fallbacks. When other text providers are configured, cap the Gemini phase
  // at a share of the chain so a Gemini outage cannot starve them; media requests have no
  // alternative provider, so they keep the full budget.
  async function runGeminiPhase(): Promise<string | null> {
    if (!providerEnabled("gemini") || !geminiKeys.length) return null;
    const hasOtherTextProviders = !media.length && Boolean(
      providerEnabled("groq") || providerEnabled("openrouter") || providerEnabled("cloudflare"),
    );
    const phaseEndsAt = hasOtherTextProviders
      ? Date.now() + Math.floor(remaining() * GEMINI_PHASE_SHARE)
      : Number.POSITIVE_INFINITY;
    const canTryGemini = () => canTry() && Date.now() < phaseEndsAt;
    for (const model of geminiModels) {
      for (const key of geminiKeys) {
        if (!canTryGemini()) return null;
        const text = await callGemini(key, model);
        if (text) return text;
      }
    }
    return null;
  }


  // Groq: a genuinely free (no card required), independent-vendor provider with typically sub-2s
  // inference, added 2026-09-23 after Gemini, OpenRouter and Cloudflare were all found failing
  // simultaneously in production. Diversifying vendors reduces the chance every provider is down at
  // once; placed first among the text fallbacks since it's the fastest and, being free-tier stable
  // (unlike OpenRouter's free router, which recently returned empty responses), the most likely to
  // succeed. No-op until GROQ_API_KEY is set (free sign-up at console.groq.com, no card required).
  async function runGroqPhase(): Promise<string | null> {
    if (!providerEnabled("groq") || !canTry()) return null;
    for (const groqModel of groqModelChain()) {
      if (!canTry()) break;
      const text = await tryProvider("groq", groqModel, async timeout => {
        return requestChatCompletion({
          url: "https://api.groq.com/openai/v1/chat/completions",
          request: {
            method: "POST",
            headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY}`, "Content-Type": "application/json" },
            body: JSON.stringify(buildChatCompletionsBody({
              model: groqModel, prompt: groundedPrompt, maxTokens,
              ...(groqModel.startsWith("openai/gpt-oss") ? { reasoningEffort: "low" as const } : {}),
            })),
          },
          timeoutMs: timeout,
          fetchWithTimeout,
          errorPrefix: "Groq",
          errorSuffix: `(${groqModel})`,
          retryAfterStatuses: [429],
          parseRetryAfterMs,
        });
      });
      if (text) return text;
    }
    return null;
  }
  let groqPhase: Promise<string | null> | null = null;
  const startGroqPhase = () => (groqPhase ??= runGroqPhase());

  async function runOpenRouterPhase(): Promise<string | null> {
    if (!providerEnabled("openrouter") || !canTry()) return null;
    return tryProvider("openrouter", "openrouter/free", async timeout =>
      requestChatCompletion({
        url: "https://openrouter.ai/api/v1/chat/completions",
        request: {
          method: "POST",
          headers: {
            Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`,
            "Content-Type": "application/json",
            "HTTP-Referer": "https://shadecodestudent.vercel.app",
            "X-Title": "Shadecode Student",
          },
          body: JSON.stringify(buildChatCompletionsBody({ model: "openrouter/free", prompt: groundedPrompt, maxTokens })),
        },
        timeoutMs: timeout,
        fetchWithTimeout,
        errorPrefix: "OpenRouter",
        includeErrorDetail: true,
        errorDetailLimit: 240,
        retryAfterStatuses: [429, 503],
        parseRetryAfterMs,
      }),
    );
  }

  async function runCloudflarePhase(): Promise<string | null> {
    if (!providerEnabled("cloudflare") || !canTry()) return null;
    const cloudflareModels = [CF_MODEL, CF_FALLBACK_MODEL].filter((model, index, all) => model && all.indexOf(model) === index);
    for (const cloudflareModel of cloudflareModels) {
      if (!canTry()) break;
      const text = await tryProvider("cloudflare", cloudflareModel.replace(/^@cf\/[^/]+\//, ""), async timeout =>
        requestCloudflareAi({
          url: `https://api.cloudflare.com/client/v4/accounts/${CF_ACCOUNT}/ai/run/${cloudflareModel}`,
          apiToken: process.env.CLOUDFLARE_API_TOKEN!,
          prompt: groundedPrompt,
          maxTokens,
          timeoutMs: timeout,
          fetchWithTimeout,
          parseRetryAfterMs,
        }),
      );
      if (text) return text;
    }
    return null;
  }

  async function runOpenAIPhase(): Promise<string | null> {
    if (!providerEnabled("openai") || !canTry()) return null;
    return tryProvider("openai", "gpt-5.5", async timeout =>
      requestChatCompletion({
        url: "https://api.openai.com/v1/chat/completions",
        request: {
          method: "POST",
          headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}`, "Content-Type": "application/json" },
          body: JSON.stringify(buildChatCompletionsBody({ model: "gpt-5.5", prompt: groundedPrompt, maxTokens })),
        },
        timeoutMs: timeout,
        fetchWithTimeout,
        errorPrefix: "OpenAI",
      }),
    );
  }

  async function runCaimexPhase(): Promise<string | null> {
    if (!providerEnabled("caimex") || !canTry()) return null;
    const caimexModel = process.env.CAIMEX_MODEL?.trim() || "caimex/auto";
    const caimexFallbackModels = (process.env.CAIMEX_FALLBACK_MODELS?.trim() || "")
      .split(",").map(model => model.trim()).filter(Boolean);
    return tryProvider("caimex", caimexModel, async timeout =>
      requestChatCompletion({
        url: "https://api.caimex.ai/v1/chat/completions",
        request: {
          method: "POST",
          headers: { Authorization: `Bearer ${process.env.CAIMEX_API_KEY}`, "Content-Type": "application/json" },
          body: JSON.stringify(buildChatCompletionsBody({
            model: caimexModel, prompt: groundedPrompt, maxTokens, fallbackModels: caimexFallbackModels,
          })),
        },
        timeoutMs: timeout,
        fetchWithTimeout,
        errorPrefix: "Caimex",
        includeErrorDetail: true,
        errorDetailLimit: 240,
        retryAfterStatuses: [429, 503],
        parseRetryAfterMs,
      }),
    );
  }

  // One portable coordinator now consumes the complete provider plan. The app
  // adapter supplies provider-specific model retries and transports; the
  // coordinator owns provider ordering, the Gemini/Groq hedge and fallback.
  const coordinated = await runProviderCoordinator({
    orderedProviders: providerPlan.orderedProviders,
    hedgedProviders: providerPlan.hedgedProviders,
    hedgeDelayMs: GROQ_HEDGE_AFTER_MS,
    runProvider: provider => {
      switch (provider) {
        case "ollama":
          return tryProvider("ollama", OLLAMA_MODEL, timeout =>
            requestOllamaChat({
              url: `${OLLAMA_BASE_URL}/api/chat`,
              model: OLLAMA_MODEL,
              prompt: groundedPrompt,
              maxTokens,
              timeoutMs: Math.min(timeout, 3500),
              fetchWithTimeout,
            }),
          );
        case "gemini":
          return runGeminiPhase();
        case "groq":
          return startGroqPhase();
        case "openrouter":
          return runOpenRouterPhase();
        case "cloudflare":
          return runCloudflarePhase();
        case "openai":
          return runOpenAIPhase();
        case "caimex":
          return runCaimexPhase();
        default:
          return Promise.resolve(null);
      }
    },
  });
  if (coordinated?.value) return coordinated.value;

  console.error(`[AI] Provider chain exhausted within ${maxChainMs}ms.`);
  return null;
}
