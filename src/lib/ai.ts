// Unified AI caller: bounded provider fallback chain with optional local Ollama inference.
// Local inference is available for desktop/dev builds; the zero-cost cloud chain remains the production fallback.
import { logAIUsage } from "@/lib/ai/tracker";
import { getVerifiedCurriculumPromptContext } from "@/lib/curriculum/ai-grounding";
import { createCircuitBreaker, type CircuitBreaker } from "@/lib/aiCircuitBreaker";

const CF_ACCOUNT = process.env.CLOUDFLARE_ACCOUNT_ID || "6a119f6052c02197d301e50f0d4a56cc";
// Workers AI retires models over time, so the model must be changeable without a deploy. Only plain @cf/... ids
// are accepted (the value goes into a URL path). The optional fallback is tried only if the first model fails
// (for example a smaller model that stretches the free daily allowance when the larger one is exhausted).
const CF_DEFAULT_MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
const CF_MODEL_ID = /^@cf\/[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/;
const cfModelFromEnv = (value: string | undefined) => (value && CF_MODEL_ID.test(value.trim()) ? value.trim() : "");
const CF_MODEL = cfModelFromEnv(process.env.CLOUDFLARE_AI_MODEL) || CF_DEFAULT_MODEL;
const CF_FALLBACK_MODEL = cfModelFromEnv(process.env.CLOUDFLARE_AI_FALLBACK_MODEL);

/** Cloudflare explains failures in the response body (e.g. daily free allocation used up); keep that reason. */
async function cloudflareErrorMessage(res: Response): Promise<string> {
  let detail = "";
  try {
    const body = (await res.json()) as { errors?: Array<{ code?: number | string; message?: string }> } | null;
    const first = body?.errors?.[0];
    if (first) detail = [first.code, String(first.message ?? "").slice(0, 160)].filter(Boolean).join(" ");
  } catch {
    // The body is optional; the status code alone is still reported.
  }
  return `Cloudflare HTTP ${res.status}${detail ? `: ${detail}` : ""}`;
}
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

// Per-provider memory. A provider that has failed several times in a row is skipped for a short time
// instead of costing every request its full budget, so working providers later in the chain are reached
// sooner. One probe request per provider tests recovery once the pause ends. State is per server instance.
const providerBreakers = new Map<string, CircuitBreaker>();

/** Parse the standard Retry-After header (delta-seconds or HTTP-date). */
export function parseRetryAfterMs(value: string | null, now = Date.now()): number | undefined {
  if (!value?.trim()) return undefined;
  const header = value.trim();
  if (/^\d+(?:\.\d+)?$/.test(header)) {
    const milliseconds = Number(header) * 1000;
    return Number.isFinite(milliseconds) && milliseconds > 0 ? Math.ceil(milliseconds) : undefined;
  }
  const timestamp = Date.parse(header);
  if (!Number.isFinite(timestamp)) return undefined;
  const milliseconds = timestamp - now;
  return milliseconds > 0 ? milliseconds : undefined;
}

class ProviderRequestError extends Error {
  readonly retryAfterMs?: number;

  constructor(message: string, retryAfterMs?: number) {
    super(message);
    this.name = "ProviderRequestError";
    this.retryAfterMs = retryAfterMs;
  }
}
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
   * For long generations: let each configured first-class provider (Gateway, Groq, OpenRouter, Cloudflare)
   * use a fair share of the remaining chain time, capped so one slow provider cannot consume the whole
   * chain. Gemini keeps the normal per-provider cap because recent lesson telemetry showed repeated
   * aborts and no successful lesson responses across many attempts. Every attempt is hard-bounded.
   */
  shareChainBudget?: boolean;
  /** Force remote providers only; prevents a server-local Ollama response being mislabelled as cloud. */
  remoteOnly?: boolean;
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
  const defaults = ["openai/gpt-oss-120b", "openai/gpt-oss-20b"];
  const first = override?.trim();
  return first ? [first, ...defaults.filter((model) => model !== first)] : defaults;
}

export async function callAI(prompt: string, maxTokens = 2000, options: CallAIOptions = {}): Promise<string | null> {
  const { userId, feature = "ai_assistant", subfeature = "generate", media = [] } = options;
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
  } else if (userId) {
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
  const shareable = new Set<string>();
  if (options.shareChainBudget && !media.length) {
    if (process.env.AI_GATEWAY_API_KEY) shareable.add("vercel-ai-gateway");
    if (process.env.GROQ_API_KEY) shareable.add("groq");
    if (process.env.OPENROUTER_API_KEY) shareable.add("openrouter");
    if (process.env.CLOUDFLARE_API_TOKEN) shareable.add("cloudflare");
    // Reserve a fair slice for direct Gemini too (it runs right after the Gateway), so leaving it
    // outside the shared pool lets earlier providers consume nearly the entire lesson budget before
    // the newly prioritized Flash-Lite model is reached. Keep each Gemini call hard-bounded; the
    // model/key circuit still skips unavailable models and the remaining chain can continue. 
    if (process.env.GEMINI_API_KEY || process.env.GEMINI_API_KEY_2 || process.env.GEMINI_API_KEY_3 || process.env.GEMINI_API_KEY_4) {
      shareable.add("gemini");
    }
  }
  const attempted = new Set<string>();
  const SHAREABLE_PROVIDER_MAX_MS = 10000;
  const HARD_TIMEOUT_GRACE_MS = 250;
  const providerTimeout = (provider: string) => {
    const fixed = Math.min(perProviderMaxMs, remaining());
    if (!shareable.has(provider)) return fixed;

    // Divide the *remaining* chain budget across every configured provider that
    // has not yet had its turn. Include a provider's repeat model/key attempt as
    // one slot too, so (for example) Cloudflare's fallback model cannot consume
    // the time reserved for Groq, OpenRouter, or Gemini.
    const waiting = [...shareable].filter(name => !attempted.has(name)).length;
    const slots = Math.max(1, waiting + (attempted.has(provider) ? 1 : 0));
    // tryProvider has an independent hard race at timeout + grace. Reserve that
    // grace inside the fair share so N slow providers cannot overrun the chain
    // budget by N * 250ms.
    const fairShare = Math.max(1000, Math.floor(remaining() / slots) - HARD_TIMEOUT_GRACE_MS);
    // Gemini is the provider that reliably answers (4-7s for a lesson section in production on
    // 2026-11-19), so an equal 1/N slice of a 16s chain (about 5s) aborted healthy calls and then
    // starved the repair attempt. Give it up to its phase share; the other providers keep the rest.
    const geminiPriorityShare = provider === "gemini" ? Math.floor(remaining() * GEMINI_PHASE_SHARE) - HARD_TIMEOUT_GRACE_MS : 0;
    return Math.min(remaining(), SHAREABLE_PROVIDER_MAX_MS, Math.max(fairShare, geminiPriorityShare));
  };
  const canTry = () => remaining() >= 1000;
  // Grace period is included in providerTimeout's fair-share calculation above.
  async function tryProvider(provider: string, model: string, request: (timeout: number) => Promise<string | null>, breakerScope = provider): Promise<string | null> {
    if (!canTry()) return null;
    const breaker = providerBreaker(breakerScope);
    if (!breaker.shouldAttempt()) { attempted.add(provider); return null; }
    const startTime = Date.now();
    const timeout = providerTimeout(provider);
    attempted.add(provider);
    // Hard race, independent of the request's own timeout/AbortController: some providers do not
    // reliably honor an AbortSignal once the response body starts streaming (observed in production
    // with OpenRouter: calls completed successfully after 30-49 seconds against a declared 6.5-9s
    // budget, pushing the whole chain past the route's maxDuration and getting the request killed by
    // the platform with no response to the user at all). This guarantees tryProvider itself always
    // settles within `timeout` plus a small grace period, whatever the underlying request does; an
    // abandoned request's eventual result, if any, is simply discarded.
    let hardTimedOut = false;
    let hardTimeoutTimer: ReturnType<typeof setTimeout> | undefined;
    const hardTimeout = new Promise<null>(resolve => {
      hardTimeoutTimer = setTimeout(() => {
        hardTimedOut = true;
        resolve(null);
      }, timeout + HARD_TIMEOUT_GRACE_MS);
    });
    try {
      const text = await Promise.race([request(timeout), hardTimeout]);
      if (hardTimedOut) {
        breaker.recordFailure();
        logResult({ provider, model, startTime, success: false, err: new Error(`Hard timeout: provider did not respond within its ${timeout}ms budget`) });
        return null;
      }
      if (text && text.trim().length > 20) { breaker.recordSuccess(); logResult({ provider, model, startTime, success: true, text }); return text; }
      breaker.recordFailure();
      logResult({ provider, model, startTime, success: false, err: "Empty or unusable AI response" });
    } catch (err) {
      const cooldownMs = err instanceof ProviderRequestError ? err.retryAfterMs : undefined;
      breaker.recordFailure(cooldownMs);
      logResult({ provider, model, startTime, success: false, err });
      console.error(`[AI] ${provider} failed:`, err);
    } finally {
      // Successful/failed provider calls should not leave their timeout scheduled.
      // Apart from wasting serverless work, many completed calls can otherwise keep
      // the event loop alive after the response has already been decided.
      if (hardTimeoutTimer) clearTimeout(hardTimeoutTimer);
    }
    return null;
  }

  // Optional local Ollama path. If Ollama is unavailable, fail fast and continue to cloud providers.
  if (!options.remoteOnly && !media.length && (options.preferLocal || OLLAMA_BASE_URL) && OLLAMA_BASE_URL && canTry()) {
    const text = await tryProvider("ollama", OLLAMA_MODEL, async timeout => {
      const res = await fetchWithTimeout(`${OLLAMA_BASE_URL}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: OLLAMA_MODEL, messages: [{ role: "user", content: groundedPrompt }], stream: false, format: "json", options: { temperature: 0.25, num_predict: maxTokens } }),
      }, Math.min(timeout, 3500));
      if (!res.ok) throw new Error(`Ollama HTTP ${res.status}`);
      const data = await res.json() as any;
      return typeof data?.message?.content === "string" ? data.message.content : null;
    });
    if (text) return text;
  }

  // Production text generation goes through Vercel AI Gateway first. This removes
  // provider-specific roulette from the application and lets the gateway fail over
  // when an inference provider is degraded.
  if (!media.length && process.env.AI_GATEWAY_API_KEY && canTry()) {
    // Pinning a single model ID has already broken twice in a few hours: google/gemini-3.8-flash
    // (original default, unconfirmed free) and openai/gpt-oss-120b (first fix, since vanished from
    // Vercel's live catalog entirely). Rather than keep guessing one name, use Gateway's own native
    // model-fallback feature (providerOptions.gateway.models), confirmed in Vercel's docs to work on
    // this exact Chat Completions REST endpoint: Gateway itself tries each model in order and only
    // the final one needs to fail for this whole attempt to fail. The fallback list is
    // env-overridable (comma-separated) so a future catalog shift needs an env var, not a deploy.
    //
    // Primary: inclusionai/ling-3.0-flash-free. Verified 2026-09-30 against vercel.com/ai-gateway/
    // models as genuinely $0/$0 priced (not just "covered by the monthly credit"), general-purpose
    // (unlike its similarly-named sibling ling-3.0-flash-sante-free, which is healthcare-specialized
    // and whose free period Vercel's changelog says ends 2026-10-04), and carrying the "-free" suffix
    // Vercel's own docs describe as a stable naming convention for a durable listing. Different
    // vendor from the Gemini calls later in this chain.
    //
    // Fallback: stealth/pixel-canary, the only other model confirmed $0/$0 on the live catalog at
    // verification time. Note: "stealth" models are unlabeled/anonymized (the underlying model can
    // change without notice) -- not ideal for student-facing content, so it is deliberately only a
    // last resort here, used by Gateway solely if the general-purpose primary above fails outright.
    // (Rejected: poolside/laguna-s-2.1-free -- a coding/agentic-terminal specialist model, a poor
    // fit for lesson generation across non-CS subjects, and per Vercel's own launch announcement
    // only "free for a limited time," not a durable listing like ling-3.0-flash-free.)
    const gatewayModel = process.env.AI_GATEWAY_MODEL?.trim() || "inclusionai/ling-3.0-flash-free";
    const gatewayFallbackModels = (process.env.AI_GATEWAY_FALLBACK_MODELS?.trim() || "stealth/pixel-canary")
      .split(",").map(model => model.trim()).filter(Boolean);
    const text = await tryProvider("vercel-ai-gateway", gatewayModel, async timeout => {
      const res = await fetchWithTimeout("https://ai-gateway.vercel.sh/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.AI_GATEWAY_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: gatewayModel,
          messages: [{ role: "user", content: groundedPrompt }],
          max_tokens: maxTokens,
          ...(gatewayFallbackModels.length ? { providerOptions: { gateway: { models: gatewayFallbackModels } } } : {}),
        }),
      }, timeout);
      if (!res.ok) {
        const detail = (await res.text().catch(() => "")).slice(0, 300);
        // Authentication/account-verification failures cannot be repaired by retrying
        // the same Gateway credentials. Open the instance-local breaker immediately
        // so subsequent requests skip this known-unavailable route and reach Gemini.
        if ([401, 402, 403].includes(res.status)) {
          const gatewayBreaker = providerBreaker("vercel-ai-gateway");
          for (let failure = 0; failure < 4; failure += 1) gatewayBreaker.recordFailure();
        }
        throw new Error(`AI Gateway HTTP ${res.status}: ${detail}`);
      }
      const data = await res.json() as any;
      return typeof data?.choices?.[0]?.message?.content === "string" ? data.choices[0].message.content : null;
    });
    if (text) return text;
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
      let res: Response;
      try {
        res = await fetchWithTimeout(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{
              parts: [
                { text: groundedPrompt },
                ...media.slice(0, 40).flatMap(part => [
                  ...(part.label ? [{ text: `SOURCE PAGE IMAGE: ${part.label}. Inspect this page image as part of the supplied paper.` }] : []),
                  { inlineData: { mimeType: part.mimeType, data: part.data } },
                ]),
              ],
            }],
            generationConfig: { maxOutputTokens: maxTokens, temperature: media.length ? 0.1 : 0.35, ...(media.length && options.jsonResponse ? { responseMimeType: "application/json" } : {}) },
          }),
        }, timeout);
      } catch (error) {
        // An aborted request is not proof the key is bad, but retrying the same slow model with
        // every backup key wastes this request's entire budget. Try a different model instead.
        if (error instanceof Error && (error.name === "AbortError" || /timeout|aborted/i.test(error.message))) {
          unavailableGeminiModels.add(model);
        }
        throw error;
      }
      if (!res.ok) {
        const detail = (await res.text().catch(() => "")).slice(0, 300);
        if (res.status === 503) unavailableGeminiModels.add(model);
        if (res.status === 503) {
          // Capacity failures affect the model, not an individual API key. Share the
          // breaker across keys and pause this model so every lesson section does not
          // spend several seconds rediscovering the same outage.
          throw new ProviderRequestError(
            `Gemini HTTP 503: ${detail}`,
            parseRetryAfterMs(res.headers?.get?.("retry-after") ?? null) ?? 90_000,
          );
        }
        throw new Error(`Gemini HTTP ${res.status}: ${detail}`);
      }
      const data = await res.json() as any;
      // Vision responses can contain more than one text part. Joining every textual
      // part avoids silently truncating OCR output to the first segment. A blocked
      // candidate is not a successful empty transcription and must fall through
      // to the next configured Gemini model/key.
      if (data?.promptFeedback?.blockReason) {
        throw new Error(`Gemini blocked the vision request: ${String(data.promptFeedback.blockReason).slice(0, 120)}`);
      }
      const candidate = data?.candidates?.[0];
      if (candidate?.finishReason === "SAFETY" || candidate?.finishReason === "RECITATION") {
        throw new Error(`Gemini vision response blocked: ${String(candidate.finishReason)}`);
      }
      const parts = Array.isArray(candidate?.content?.parts) ? candidate.content.parts : [];
      const textParts = parts
        .map((part: { text?: unknown }) => typeof part?.text === "string" ? part.text : "")
        .filter(Boolean);
      return textParts.length ? textParts.join("\n") : null;
    }, `gemini:${model}`);
  }

  // Gemini is the only provider with consistent production successes (2-3.5s per call in the
  // 2026-11-18 lesson logs), while OpenRouter and Cloudflare timed out for 6-10s on every section.
  // Run it right after the Gateway. When other text providers are configured, cap the Gemini phase
  // at a share of the chain so a Gemini outage cannot starve them; media requests have no
  // alternative provider, so they keep the full budget.
  async function runGeminiPhase(): Promise<string | null> {
    if (!geminiKeys.length) return null;
    const hasOtherTextProviders = !media.length && Boolean(
      process.env.GROQ_API_KEY || process.env.OPENROUTER_API_KEY || process.env.CLOUDFLARE_API_TOKEN,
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
    if (media.length || !process.env.GROQ_API_KEY || !canTry()) return null;
    for (const groqModel of groqModelChain()) {
      if (!canTry()) break;
      const text = await tryProvider("groq", groqModel, async timeout => {
        const res = await fetchWithTimeout("https://api.groq.com/openai/v1/chat/completions", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${process.env.GROQ_API_KEY}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model: groqModel,
            messages: [{ role: "user", content: groundedPrompt }],
            max_tokens: maxTokens,
            // gpt-oss models reason before answering; keep latency low for lesson sections.
            ...(groqModel.startsWith("openai/gpt-oss") ? { reasoning_effort: "low" } : {}),
          }),
        }, timeout);
        if (!res.ok) {
          const retryAfterMs = res.status === 429 ? parseRetryAfterMs(res.headers?.get?.("retry-after") ?? null) : undefined;
          throw new ProviderRequestError(`Groq HTTP ${res.status} (${groqModel})`, retryAfterMs);
        }
        const data = await res.json() as any;
        return typeof data?.choices?.[0]?.message?.content === "string" ? data.choices[0].message.content : null;
      });
      if (text) return text;
    }
    return null;
  }
  let groqPhase: Promise<string | null> | null = null;
  const startGroqPhase = () => (groqPhase ??= runGroqPhase());

  // Hedge: a slow (not failed) Gemini would otherwise burn most of the chain before Groq gets a turn.
  // Past GROQ_HEDGE_AFTER_MS, race Groq against it and take the first usable answer.
  const geminiRun = runGeminiPhase();
  let hedgeHandle: ReturnType<typeof setTimeout> | undefined;
  const hedgeTimer = new Promise<"hedge">((resolve) => { hedgeHandle = setTimeout(() => resolve("hedge"), GROQ_HEDGE_AFTER_MS); });
  const first = await Promise.race([geminiRun.then((text) => ({ text })), hedgeTimer]);
  if (hedgeHandle) clearTimeout(hedgeHandle);
  if (first !== "hedge" && first.text) return first.text;
  if (first === "hedge" && process.env.GROQ_API_KEY && !media.length) {
    const winner = await new Promise<string | null>((resolve) => {
      let pending = 2;
      const settle = (text: string | null) => {
        if (text) return resolve(text);
        if (--pending === 0) resolve(null);
      };
      geminiRun.then(settle, () => settle(null));
      startGroqPhase().then(settle, () => settle(null));
    });
    if (winner) return winner;
  } else if (first === "hedge") {
    const geminiLate = await geminiRun;
    if (geminiLate) return geminiLate;
  }

  // Groq: sequential path when Gemini failed fast (or the hedge already tried it, in which case this reuses that result).
  // Groq is a genuinely free (no card required), independent-vendor provider with typically sub-2s inference,
  // added 2026-09-23 after Gemini, OpenRouter and Cloudflare were all found failing simultaneously in production.
  {
    const groqText = await startGroqPhase();
    if (groqText) return groqText;
  }

  // OpenRouter's free tier is currently the only provider with a proven production success
  // rate (see ai_usage_logs 2026-09-19/20: ~64% vs Gemini's 0% and Cloudflare's 0% over the
  // same window). Keep it as a real fallback after the Gateway attempt, not just Cloudflare/
  // Gemini/OpenAI, until Gateway is confirmed working end-to-end in production.
  if (!media.length && process.env.OPENROUTER_API_KEY && canTry()) {
    const text = await tryProvider("openrouter", "openrouter/free", async timeout => {
      const res = await fetchWithTimeout("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`,
          "Content-Type": "application/json",
          "HTTP-Referer": "https://shadecodestudent.vercel.app",
          "X-Title": "Shadecode Student",
        },
        body: JSON.stringify({ model: "openrouter/free", messages: [{ role: "user", content: groundedPrompt }], max_tokens: maxTokens }),
      }, timeout);
      if (!res.ok) {
        const retryAfterMs = [429, 503].includes(res.status) ? parseRetryAfterMs(res.headers?.get?.("retry-after") ?? null) : undefined;
        const detail = (await res.text().catch(() => "")).slice(0, 240);
        throw new ProviderRequestError(`OpenRouter HTTP ${res.status}: ${detail}`, retryAfterMs);
      }
      const data = await res.json() as any;
      return typeof data?.choices?.[0]?.message?.content === "string" ? data.choices[0].message.content : null;
    });
    if (text) return text;
  }

  if (!media.length && process.env.CLOUDFLARE_API_TOKEN && canTry()) {
    const cloudflareModels = [CF_MODEL, CF_FALLBACK_MODEL].filter((model, index, all) => model && all.indexOf(model) === index);
    for (const cloudflareModel of cloudflareModels) {
      if (!canTry()) break;
      const text = await tryProvider("cloudflare", cloudflareModel.replace(/^@cf\/[^/]+\//, ""), async timeout => {
        const res = await fetchWithTimeout(`https://api.cloudflare.com/client/v4/accounts/${CF_ACCOUNT}/ai/run/${cloudflareModel}`, {
          method: "POST", headers: { Authorization: `Bearer ${process.env.CLOUDFLARE_API_TOKEN}`, "Content-Type": "application/json" },
          body: JSON.stringify({ messages: [{ role: "user", content: groundedPrompt }], max_tokens: maxTokens }),
        }, timeout);
        if (!res.ok) {
          const retryAfterMs = [429, 503].includes(res.status) ? parseRetryAfterMs(res.headers?.get?.("retry-after") ?? null) : undefined;
          throw new ProviderRequestError(await cloudflareErrorMessage(res), retryAfterMs);
        }
        const data = await res.json() as any;
        return typeof data?.result?.response === "string" ? data.result.response : null;
      });
      if (text) return text;
    }
  }



  if (!media.length && ALLOW_PAID_AI && process.env.OPENAI_API_KEY && canTry()) {
    const text = await tryProvider("openai", "gpt-5.5", async timeout => {
      const res = await fetchWithTimeout("https://api.openai.com/v1/chat/completions", {
        method: "POST", headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({ model: "gpt-5.5", messages: [{ role: "user", content: groundedPrompt }], max_tokens: maxTokens }),
      }, timeout);
      if (!res.ok) throw new Error(`OpenAI HTTP ${res.status}`);
      const data = await res.json() as any;
      return typeof data?.choices?.[0]?.message?.content === "string" ? data.choices[0].message.content : null;
    });
    if (text) return text;
  }

// Caimex is the competition-provided model gateway. It speaks OpenAI Chat Completions
  // and exposes its own model router, so Cortex can use the competition tool directly
  // without adding a second client stack or exposing credentials to the browser.
  if (!media.length && process.env.CAIMEX_API_KEY && canTry()) {
    const caimexModel = process.env.CAIMEX_MODEL?.trim() || "caimex/auto";
    const caimexFallbackModels = (process.env.CAIMEX_FALLBACK_MODELS?.trim() || "")
      .split(",").map(model => model.trim()).filter(Boolean);
    const text = await tryProvider("caimex", caimexModel, async timeout => {
      const res = await fetchWithTimeout("https://api.caimex.ai/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.CAIMEX_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: caimexModel,
          messages: [{ role: "user", content: groundedPrompt }],
          max_tokens: maxTokens,
          ...(caimexFallbackModels.length ? { fallback_models: caimexFallbackModels } : {}),
        }),
      }, timeout);
      if (!res.ok) {
        const retryAfterMs = [429, 503].includes(res.status) ? parseRetryAfterMs(res.headers?.get?.("retry-after") ?? null) : undefined;
        const detail = (await res.text().catch(() => "")).slice(0, 240);
        throw new ProviderRequestError(`Caimex HTTP ${res.status}: ${detail}`, retryAfterMs);
      }
      const data = await res.json() as any;
      const content = data?.choices?.[0]?.message?.content;
      if (typeof content === "string") return content;
      if (Array.isArray(content)) return content.map((part: any) => typeof part?.text === "string" ? part.text : "").filter(Boolean).join("\\n");
      return null;
    });
    if (text) return text;
  }

  console.error(`[AI] Provider chain exhausted within ${maxChainMs}ms.`);
  return null;
}
