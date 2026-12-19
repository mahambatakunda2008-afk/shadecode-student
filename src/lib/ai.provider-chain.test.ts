import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Regression coverage for the callAI provider fallback chain (src/lib/ai.ts).
//
// Context: commit a3dedf4 ("route production generation through stable gateway") deleted the
// OpenRouter fallback and replaced it with a Vercel AI Gateway call gated on AI_GATEWAY_API_KEY.
// In production that env var was unset, so the Gateway branch never ran (zero logged calls,
// success or failure), and OpenRouter — the only provider with any real success rate that week —
// was gone. With Cloudflare and Gemini both failing, lesson generation had effectively no working
// fallback for ~22 hours. These tests pin: OpenRouter is present and reachable, it is skipped
// cleanly when its key is absent (never throws), and the chain order is Gateway -> Gemini -> Groq ->
// OpenRouter -> Cloudflare -> OpenAI, so no provider silently drops out of the chain again.

vi.mock("@/lib/ai/tracker", () => ({ logAIUsage: vi.fn().mockResolvedValue({}) }));
vi.mock("@/lib/curriculum/ai-grounding", () => ({ getVerifiedCurriculumPromptContext: vi.fn().mockResolvedValue("") }));

const fetchMock = vi.fn();

function jsonResponse(body: unknown, ok = true, status = 200) {
  return { ok, status, headers: { get: () => null }, json: async () => body, text: async () => JSON.stringify(body) } as unknown as Response;
}

describe("callAI provider fallback chain", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    vi.stubGlobal("fetch", fetchMock);
    vi.unstubAllEnvs();
    // Skip-friendly baseline: no provider configured. Each test opts in the ones it needs.
    for (const key of ["OLLAMA_BASE_URL", "AI_GATEWAY_API_KEY", "OPENROUTER_API_KEY", "CLOUDFLARE_API_TOKEN", "GEMINI_API_KEY", "GEMINI_API_KEY_2", "GEMINI_API_KEY_3", "OPENAI_API_KEY", "ALLOW_PAID_AI"]) {
      vi.stubEnv(key, "");
    }
  });
  afterEach(() => vi.unstubAllEnvs());

  it("calls Groq and returns its text when it is the only configured provider", async () => {
    vi.stubEnv("GROQ_API_KEY", "test-key");
    fetchMock.mockResolvedValue(jsonResponse({ choices: [{ message: { content: "a full lesson from groq" } }] }));
    const { callAI } = await import("./ai");
    const result = await callAI("teach me quadratics", 500, { skipCurriculumGrounding: true, curriculumContext: "" });
    expect(result).toBe("a full lesson from groq");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.groq.com/openai/v1/chat/completions");
    expect(JSON.parse((init as RequestInit).body as string).model).toBe("openai/gpt-oss-120b");
  });

  it("hedges to Groq in parallel when Gemini is slow instead of waiting for it to give up", async () => {
    vi.useFakeTimers();
    try {
      vi.stubEnv("GEMINI_API_KEY", "gemini-key");
      vi.stubEnv("GROQ_API_KEY", "groq-key");
      fetchMock.mockImplementation((url: string) =>
        String(url).includes("generativelanguage.googleapis.com")
          ? new Promise(() => undefined) // Gemini hangs (overloaded)
          : Promise.resolve(jsonResponse({ choices: [{ message: { content: "answer from groq while gemini hung" } }] })),
      );
      const { callAI } = await import("./ai");
      const pending = callAI("teach me waves", 500, { skipCurriculumGrounding: true, curriculumContext: "" });
      await vi.advanceTimersByTimeAsync(5200);
      await expect(pending).resolves.toBe("answer from groq while gemini hung");
      const urls = fetchMock.mock.calls.map(([url]) => String(url));
      expect(urls.some((url) => url.includes("generativelanguage.googleapis.com"))).toBe(true);
      expect(urls).toContain("https://api.groq.com/openai/v1/chat/completions");
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not start Groq early when Gemini answers quickly", async () => {
    vi.stubEnv("GEMINI_API_KEY", "gemini-key");
    vi.stubEnv("GROQ_API_KEY", "groq-key");
    fetchMock.mockImplementation((url: string) =>
      Promise.resolve(String(url).includes("generativelanguage.googleapis.com")
        ? jsonResponse({ candidates: [{ content: { parts: [{ text: "a complete answer from gemini for this prompt" }] } }] })
        : jsonResponse({ choices: [{ message: { content: "groq answer" } }] })),
    );
    const { callAI } = await import("./ai");
    const result = await callAI("teach me waves", 500, { skipCurriculumGrounding: true, curriculumContext: "" });
    expect(result).toBe("a complete answer from gemini for this prompt");
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes("api.groq.com"))).toBe(false);
  });

  it("uses the measured Gemini fallback and skips the model with no recorded successes", async () => {
    vi.stubEnv("GEMINI_API_KEY", "gemini-key");
    fetchMock.mockImplementation(async (url: string) => {
      if (String(url).includes("/models/gemini-3.5-flash-lite:")) {
        return jsonResponse({ error: { message: "model overloaded" } }, false, 503);
      }
      if (String(url).includes("/models/gemini-3.6-flash:")) {
        return jsonResponse({ candidates: [{ content: { parts: [{ text: "fallback answer from gemini" }] } }] });
      }
      throw new Error(`unexpected provider call: ${url}`);
    });
    const { callAI } = await import("./ai");
    const result = await callAI("teach me waves", 500, { skipCurriculumGrounding: true, curriculumContext: "" });
    expect(result).toBe("fallback answer from gemini");
    const urls = fetchMock.mock.calls.map(([url]) => String(url));
    expect(urls).toHaveLength(2);
    expect(urls[0]).toContain("/models/gemini-3.5-flash-lite:");
    expect(urls[1]).toContain("/models/gemini-3.6-flash:");
    expect(urls.some(url => String(url).includes("gemini-3.8-flash"))).toBe(false);
  });

  it("tries Groq before OpenRouter, falling through to OpenRouter on failure", async () => {
    vi.stubEnv("GROQ_API_KEY", "groq-key");
    vi.stubEnv("OPENROUTER_API_KEY", "or-key");
    fetchMock.mockImplementation(async (url: string) => {
      if (url.includes("groq.com")) return jsonResponse(null, false, 503);
      if (url.includes("openrouter.ai")) return jsonResponse({ choices: [{ message: { content: "a lesson from openrouter" } }] });
      throw new Error(`unexpected url: ${url}`);
    });
    const { callAI } = await import("./ai");
    const result = await callAI("teach me quadratics", 500, { skipCurriculumGrounding: true, curriculumContext: "" });
    expect(result).toBe("a lesson from openrouter");
    // Both Groq models are tried (gpt-oss-120b, then gpt-oss-20b) before falling through.
    expect(fetchMock.mock.calls.map(([url]) => String(url))).toEqual([
      "https://api.groq.com/openai/v1/chat/completions",
      "https://api.groq.com/openai/v1/chat/completions",
      "https://openrouter.ai/api/v1/chat/completions",
    ]);
  });

  it("honours OpenRouter Retry-After and temporarily skips it while continuing to Cloudflare", async () => {
    vi.stubEnv("OPENROUTER_API_KEY", "or-key");
    vi.stubEnv("CLOUDFLARE_API_TOKEN", "cf-key");
    let openRouterCalls = 0;
    let cloudflareCalls = 0;
    fetchMock.mockImplementation(async (url: string) => {
      if (String(url).includes("openrouter.ai")) {
        openRouterCalls += 1;
        return {
          ok: false, status: 429, headers: { get: (name: string) => name.toLowerCase() === "retry-after" ? "3600" : null },
          json: async () => ({ error: "rate limited" }), text: async () => "rate limited",
        } as unknown as Response;
      }
      if (String(url).includes("cloudflare.com")) {
        cloudflareCalls += 1;
        return jsonResponse({ result: { response: "a complete lesson from cloudflare" } });
      }
      throw new Error(`unexpected url: ${url}`);
    });
    const { callAI } = await import("./ai");
    const options = { skipCurriculumGrounding: true, curriculumContext: "" };
    await expect(callAI("teach me quadratics", 500, options)).resolves.toBe("a complete lesson from cloudflare");
    await expect(callAI("continue quadratics", 500, options)).resolves.toBe("a complete lesson from cloudflare");
    expect(openRouterCalls).toBe(1);
    expect(cloudflareCalls).toBe(2);
  });

  it("honours Cloudflare Retry-After instead of repeatedly hitting a rate-limited account", async () => {
    vi.stubEnv("CLOUDFLARE_API_TOKEN", "cf-key");
    let cloudflareCalls = 0;
    fetchMock.mockImplementation(async () => {
      cloudflareCalls += 1;
      return {
        ok: false, status: 429, headers: { get: (name: string) => name.toLowerCase() === "retry-after" ? "3600" : null },
        json: async () => ({ errors: [{ code: 4290, message: "rate limited" }] }), text: async () => "rate limited",
      } as unknown as Response;
    });
    const { callAI } = await import("./ai");
    const options = { skipCurriculumGrounding: true, curriculumContext: "" };
    await expect(callAI("teach me waves", 500, options)).resolves.toBeNull();
    await expect(callAI("continue waves", 500, options)).resolves.toBeNull();
    expect(cloudflareCalls).toBe(1);
  });

  it("calls OpenRouter and returns its text when it is the only configured provider", async () => {
    vi.stubEnv("OPENROUTER_API_KEY", "test-key");
    fetchMock.mockResolvedValue(jsonResponse({ choices: [{ message: { content: "a lesson from openrouter" } }] }));
    const { callAI } = await import("./ai");
    const result = await callAI("teach me quadratics", 500, { skipCurriculumGrounding: true, curriculumContext: "" });
    expect(result).toBe("a lesson from openrouter");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://openrouter.ai/api/v1/chat/completions");
    expect(JSON.parse((init as RequestInit).body as string).model).toBe("openrouter/free");
  });

  it("does not throw and returns null when no provider is configured (OpenRouter absent)", async () => {
    const { callAI } = await import("./ai");
    await expect(callAI("teach me quadratics", 500, { skipCurriculumGrounding: true, curriculumContext: "" })).resolves.toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sends Gateway's native model-fallback list, not just a single pinned model", async () => {
    // Regression, corrected multiple times: pinning one model ID broke twice within hours
    // (google/gemini-3.8-flash was unconfirmed free and the same vendor as the Gemini calls later
    // in the chain; the replacement, openai/gpt-oss-120b, vanished from Vercel's live catalog
    // entirely). A third candidate, poolside/laguna-s-2.1-free, was rejected before shipping: it's a
    // coding/agentic-terminal specialist model (poor fit for non-CS lesson generation) and, per
    // Vercel's own launch announcement, only "free for a limited time," not a durable listing. Rather
    // than keep guessing one name, use Gateway's own providerOptions.gateway.models fallback
    // (confirmed in Vercel's docs to work on this REST endpoint) so Gateway's own infrastructure
    // absorbs a model being retired. Primary verified 2026-09-30 against vercel.com/ai-gateway/
    // models as genuinely $0/$0 priced, general-purpose, and carrying the "-free" suffix Vercel's
    // docs describe as a durable-listing convention -- unlike the similarly-named
    // ling-3.0-flash-sante-free, a healthcare-specialized model whose free period ends 2026-10-04.
    vi.stubEnv("AI_GATEWAY_API_KEY", "gw-key");
    fetchMock.mockResolvedValue(jsonResponse({ choices: [{ message: { content: "a lesson from the gateway" } }] }));
    const { callAI } = await import("./ai");
    await callAI("teach me quadratics", 500, { skipCurriculumGrounding: true, curriculumContext: "" });
    const [, init] = fetchMock.mock.calls[0];
    const body = JSON.parse((init as RequestInit).body as string);
    expect(body.model).toBe("inclusionai/ling-3.0-flash-free");
    expect(body.model).not.toMatch(/gemini/i);
    expect(body.model).not.toContain("sante");
    expect(body.providerOptions.gateway.models).toEqual(["stealth/pixel-canary"]);
    expect(body.providerOptions.gateway.models).not.toContain("poolside/laguna-s-2.1-free");
    // Each listed model is independently not a Gemini/time-limited/coding-specialist listing.
    for (const model of body.providerOptions.gateway.models) {
      expect(model).not.toMatch(/gemini/i);
      expect(model).not.toContain("sante");
      expect(model).not.toContain("laguna");
    }
  });

  it("lets AI_GATEWAY_FALLBACK_MODELS override the default fallback list (comma-separated)", async () => {
    vi.stubEnv("AI_GATEWAY_API_KEY", "gw-key");
    vi.stubEnv("AI_GATEWAY_FALLBACK_MODELS", "vendor-a/model-one, vendor-b/model-two");
    fetchMock.mockResolvedValue(jsonResponse({ choices: [{ message: { content: "a lesson from the gateway" } }] }));
    const { callAI } = await import("./ai");
    await callAI("teach me quadratics", 500, { skipCurriculumGrounding: true, curriculumContext: "" });
    const body = JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string);
    expect(body.providerOptions.gateway.models).toEqual(["vendor-a/model-one", "vendor-b/model-two"]);
  });


  it("tries OpenRouter after the Gateway and before Cloudflare, falling through on failure", async () => {
    vi.stubEnv("AI_GATEWAY_API_KEY", "gw-key");
    vi.stubEnv("OPENROUTER_API_KEY", "or-key");
    vi.stubEnv("CLOUDFLARE_API_TOKEN", "cf-key");
    fetchMock.mockImplementation(async (url: string) => {
      if (url.includes("ai-gateway.vercel.sh")) return jsonResponse(null, false, 503);
      if (url.includes("openrouter.ai")) return jsonResponse(null, false, 429);
      if (url.includes("cloudflare.com")) return jsonResponse({ result: { response: "a lesson from cloudflare" } });
      throw new Error(`unexpected url: ${url}`);
    });
    const { callAI } = await import("./ai");
    const result = await callAI("teach me quadratics", 500, { skipCurriculumGrounding: true, curriculumContext: "" });
    expect(result).toBe("a lesson from cloudflare");
    const calledUrls = fetchMock.mock.calls.map(([url]) => String(url));
    expect(calledUrls).toEqual([
      "https://ai-gateway.vercel.sh/v1/chat/completions",
      "https://openrouter.ai/api/v1/chat/completions",
      expect.stringContaining("cloudflare.com"),
    ]);
  });

  it("abandons a provider that hangs past its budget instead of waiting forever (hard timeout)", async () => {
    // Regression for the 2026-09-21 outage: OpenRouter's fetch() sometimes resolved successfully only
    // after 30-49 real seconds despite a 6.5-9s declared budget (AbortSignal not honored for the
    // response-body phase), so the whole chain blew past the route's maxDuration and got killed by the
    // platform with no response to the user. tryProvider must now abandon a hung request and move on
    // within its declared timeout, whatever the request itself does.
    vi.stubEnv("OPENROUTER_API_KEY", "or-key");
    vi.stubEnv("CLOUDFLARE_API_TOKEN", "cf-key");
    let openRouterCalls = 0;
    fetchMock.mockImplementation(async (url: string) => {
      if (url.includes("openrouter.ai")) {
        openRouterCalls++;
        return new Promise<Response>(() => {}); // never resolves, never rejects
      }
      if (url.includes("cloudflare.com")) return jsonResponse({ result: { response: "a lesson from cloudflare" } });
      throw new Error(`unexpected url: ${url}`);
    });
    const { callAI } = await import("./ai");
    const startedAt = Date.now();
    const result = await callAI("teach me quadratics", 500, {
      skipCurriculumGrounding: true,
      curriculumContext: "",
      maxChainMs: 5000,
      perProviderMaxMs: 200,
    });
    const elapsedMs = Date.now() - startedAt;
    expect(result).toBe("a lesson from cloudflare");
    expect(openRouterCalls).toBe(1);
    // Should move on well within (budget + grace + a generous test margin), never hang until maxChainMs.
    expect(elapsedMs, `took ${elapsedMs}ms`).toBeLessThan(2000);
  }, 10000);

  it("skips Groq and OpenRouter for multimodal requests (media-aware providers only)", async () => {
    vi.stubEnv("GROQ_API_KEY", "groq-key");
    vi.stubEnv("OPENROUTER_API_KEY", "or-key");
    vi.stubEnv("GEMINI_API_KEY", "g-key");
    fetchMock.mockImplementation(async (url: string) => {
      if (url.includes("generativelanguage.googleapis.com")) return jsonResponse({ candidates: [{ content: { parts: [{ text: "a lesson from gemini with the image" }] } }] });
      throw new Error(`unexpected url for multimodal request: ${url}`);
    });
    const { callAI } = await import("./ai");
    const result = await callAI("describe this diagram", 500, {
      skipCurriculumGrounding: true,
      curriculumContext: "",
      media: [{ mimeType: "image/png", data: "AAAA" }],
    });
    expect(result).toBe("a lesson from gemini with the image");
    const calledUrls = fetchMock.mock.calls.map(([url]) => String(url));
    expect(calledUrls).not.toContain("https://api.groq.com/openai/v1/chat/completions");
    expect(calledUrls).not.toContain("https://openrouter.ai/api/v1/chat/completions");
  });

  describe("per-provider circuit breaker", () => {
    const call = async (callAI: (p: string, n: number, o: object) => Promise<string | null>) =>
      callAI("teach me quadratics", 500, { skipCurriculumGrounding: true, curriculumContext: "" });

    it("stops calling a provider that keeps failing and still reaches the next one", async () => {
      vi.stubEnv("GROQ_API_KEY", "groq-key");
      vi.stubEnv("OPENROUTER_API_KEY", "or-key");
      fetchMock.mockImplementation(async (url: string) => {
        if (url.includes("groq.com")) return jsonResponse(null, false, 503);
        return jsonResponse({ choices: [{ message: { content: "a lesson from openrouter" } }] });
      });
      const { callAI } = await import("./ai");
      for (let i = 0; i < 4; i++) expect(await call(callAI)).toBe("a lesson from openrouter");
      const groqCallsBefore = fetchMock.mock.calls.filter(([url]) => String(url).includes("groq.com")).length;
      expect(groqCallsBefore).toBe(4);

      expect(await call(callAI)).toBe("a lesson from openrouter");
      const groqCallsAfter = fetchMock.mock.calls.filter(([url]) => String(url).includes("groq.com")).length;
      expect(groqCallsAfter).toBe(4); // the dead provider was skipped without spending any time on it
    });

    it("lets a recovered provider back in after the pause", async () => {
      vi.useFakeTimers();
      try {
        vi.setSystemTime(new Date("2026-10-09T10:00:00Z"));
        vi.stubEnv("GROQ_API_KEY", "groq-key");
        let groqHealthy = false;
        fetchMock.mockImplementation(async () => (groqHealthy ? jsonResponse({ choices: [{ message: { content: "a lesson from groq again" } }] }) : jsonResponse(null, false, 503)));
        const { callAI } = await import("./ai");
        for (let i = 0; i < 4; i++) expect(await call(callAI)).toBeNull();
        expect(await call(callAI)).toBeNull(); // open: skipped
        expect(fetchMock).toHaveBeenCalledTimes(4);

        vi.setSystemTime(new Date("2026-10-09T10:02:00Z")); // past the 90 s pause
        groqHealthy = true;
        expect(await call(callAI)).toBe("a lesson from groq again"); // the probe succeeds and closes the breaker
        expect(await call(callAI)).toBe("a lesson from groq again");
      } finally {
        vi.useRealTimers();
      }
    });
  });
});

// Evidence (ai_usage_logs, 30 days): Cloudflare's successful calls were short (~289 tokens, 3.5-5.9s) while 273
// failures were "This operation was aborted" at ~6s. A fixed per-provider cap cut healthy providers off mid-answer
// for lesson-sized outputs. shareChainBudget is the opt-in fix; defaults must stay exactly as they were.
describe("callAI shareChainBudget and Cloudflare diagnostics", () => {
  const OPTIONS = { skipCurriculumGrounding: true, curriculumContext: "", maxChainMs: 4000, perProviderMaxMs: 1000 };
  const slow = (ms: number, body: unknown) => new Promise<Response>(resolve => setTimeout(() => resolve(jsonResponse(body)), ms));

  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    vi.stubGlobal("fetch", fetchMock);
    vi.unstubAllEnvs();
    for (const key of ["OLLAMA_BASE_URL", "AI_GATEWAY_API_KEY", "GROQ_API_KEY", "OPENROUTER_API_KEY", "CLOUDFLARE_API_TOKEN", "CLOUDFLARE_AI_MODEL", "CLOUDFLARE_AI_FALLBACK_MODEL", "GEMINI_API_KEY", "GEMINI_API_KEY_2", "GEMINI_API_KEY_3", "OPENAI_API_KEY", "ALLOW_PAID_AI"]) {
      vi.stubEnv(key, "");
    }
  });
  afterEach(() => vi.unstubAllEnvs());

  const cfOk = (text: string) => ({ result: { response: text } });
  const cfError = (status: number, code: number, message: string) => ({ ok: false, status, json: async () => ({ success: false, errors: [{ code, message }] }), text: async () => "" } as unknown as Response);

  it("by default a slow provider is still cut off at its fixed cap (unchanged behaviour)", async () => {
    vi.stubEnv("CLOUDFLARE_API_TOKEN", "cf-key");
    fetchMock.mockImplementation(() => slow(1500, cfOk("a complete lesson section from cloudflare")));
    const { callAI } = await import("./ai");
    expect(await callAI("teach me waves", 500, OPTIONS)).toBeNull();
  }, 10000);

  it("with shareChainBudget a healthy but slow provider gets the time it needs", async () => {
    vi.stubEnv("CLOUDFLARE_API_TOKEN", "cf-key");
    fetchMock.mockImplementation(() => slow(1500, cfOk("a complete lesson section from cloudflare")));
    const { callAI } = await import("./ai");
    expect(await callAI("teach me waves", 500, { ...OPTIONS, shareChainBudget: true })).toBe("a complete lesson section from cloudflare");
  }, 10000);

  it("shares the remaining time between configured providers and still reaches the next one", async () => {
    vi.stubEnv("OPENROUTER_API_KEY", "or-key");
    vi.stubEnv("CLOUDFLARE_API_TOKEN", "cf-key");
    fetchMock.mockImplementation(async (url: string) => {
      if (url.includes("openrouter.ai")) return new Promise<Response>(() => {}); // hangs forever
      if (url.includes("cloudflare.com")) return jsonResponse(cfOk("a lesson from cloudflare"));
      throw new Error(`unexpected url: ${url}`);
    });
    const { callAI } = await import("./ai");
    const startedAt = Date.now();
    const result = await callAI("teach me waves", 500, { ...OPTIONS, shareChainBudget: true });
    const elapsedMs = Date.now() - startedAt;
    expect(result).toBe("a lesson from cloudflare");
    // OpenRouter got an equal share (~2s of the 4s chain), not the fixed 1s, and the chain still finished in time.
    expect(elapsedMs, `took ${elapsedMs}ms`).toBeGreaterThan(1800);
    expect(elapsedMs, `took ${elapsedMs}ms`).toBeLessThan(3800);
  }, 10000);

  it("reserves a bounded turn for every configured shareable provider", async () => {
    vi.stubEnv("AI_GATEWAY_API_KEY", "gw-key");
    vi.stubEnv("GROQ_API_KEY", "groq-key");
    vi.stubEnv("OPENROUTER_API_KEY", "or-key");
    vi.stubEnv("CLOUDFLARE_API_TOKEN", "cf-key");
    vi.stubEnv("GEMINI_API_KEY", "gemini-key");

    fetchMock.mockImplementation(async (url: string) => {
      if (url.includes("generativelanguage.googleapis.com")) {
        return jsonResponse({ candidates: [{ content: { parts: [{ text: "a complete lesson from gemini" }] } }] });
      }
      // Simulate providers that ignore AbortSignal while the independent hard
      // timeout safely ends their turn. The next configured provider must still run.
      return new Promise<Response>(() => {});
    });

    const { callAI } = await import("./ai");
    const result = await callAI("teach me waves", 500, {
      skipCurriculumGrounding: true,
      curriculumContext: "",
      maxChainMs: 8000,
      perProviderMaxMs: 8000,
      shareChainBudget: true,
    });

    expect(result).toBe("a complete lesson from gemini");
    const calledUrls = fetchMock.mock.calls.map(([url]) => String(url));
    expect(calledUrls).toHaveLength(2);
    expect(calledUrls[0]).toContain("ai-gateway.vercel.sh");
    expect(calledUrls[1]).toContain("generativelanguage.googleapis.com");
  }, 12000);

  it("records Cloudflare's own reason for a failure, not just the status code", async () => {
    vi.stubEnv("CLOUDFLARE_API_TOKEN", "cf-key");
    fetchMock.mockResolvedValue(cfError(429, 4006, "you have used up your daily free allocation of 10,000 neurons"));
    const { callAI } = await import("./ai");
    expect(await callAI("teach me waves", 500, OPTIONS)).toBeNull();
    const { logAIUsage } = await import("@/lib/ai/tracker");
    const logged = (logAIUsage as unknown as { mock: { calls: Array<[{ provider: string; errorMessage?: string }]> } }).mock.calls.map(([entry]) => entry).find(entry => entry.provider === "cloudflare");
    expect(logged?.errorMessage).toMatch(/Cloudflare HTTP 429/);
    expect(logged?.errorMessage).toMatch(/4006/);
    expect(logged?.errorMessage).toMatch(/daily free allocation/);
  });

  it("still reports the status when Cloudflare returns no readable body", async () => {
    vi.stubEnv("CLOUDFLARE_API_TOKEN", "cf-key");
    fetchMock.mockResolvedValue({ ok: false, status: 503, json: async () => { throw new Error("not json"); }, text: async () => "" } as unknown as Response);
    const { callAI } = await import("./ai");
    expect(await callAI("teach me waves", 500, OPTIONS)).toBeNull();
    const { logAIUsage } = await import("@/lib/ai/tracker");
    const entry = (logAIUsage as unknown as { mock: { calls: Array<[{ provider: string; errorMessage?: string }]> } }).mock.calls.map(([e]) => e).find(e => e.provider === "cloudflare");
    expect(entry?.errorMessage).toBe("Cloudflare HTTP 503");
  });

  it("uses the default Cloudflare model unless one is configured", async () => {
    vi.stubEnv("CLOUDFLARE_API_TOKEN", "cf-key");
    fetchMock.mockResolvedValue(jsonResponse(cfOk("a lesson from cloudflare")));
    const { callAI } = await import("./ai");
    await callAI("teach me waves", 500, OPTIONS);
    expect(String(fetchMock.mock.calls[0][0])).toMatch(/\/ai\/run\/@cf\/meta\/llama-3\.3-70b-instruct-fp8-fast$/);
  });

  it("lets CLOUDFLARE_AI_MODEL pick a different model without a deploy", async () => {
    vi.stubEnv("CLOUDFLARE_API_TOKEN", "cf-key");
    vi.stubEnv("CLOUDFLARE_AI_MODEL", "@cf/meta/llama-4-scout-17b-16e-instruct");
    fetchMock.mockResolvedValue(jsonResponse(cfOk("a lesson from cloudflare")));
    const { callAI } = await import("./ai");
    await callAI("teach me waves", 500, OPTIONS);
    expect(String(fetchMock.mock.calls[0][0])).toMatch(/\/ai\/run\/@cf\/meta\/llama-4-scout-17b-16e-instruct$/);
  });

  it("ignores a malformed CLOUDFLARE_AI_MODEL instead of putting it into the URL", async () => {
    vi.stubEnv("CLOUDFLARE_API_TOKEN", "cf-key");
    vi.stubEnv("CLOUDFLARE_AI_MODEL", "../../other/endpoint?x=1");
    fetchMock.mockResolvedValue(jsonResponse(cfOk("a lesson from cloudflare")));
    const { callAI } = await import("./ai");
    await callAI("teach me waves", 500, OPTIONS);
    const url = String(fetchMock.mock.calls[0][0]);
    expect(url).not.toMatch(/other\/endpoint|\.\.|\?/);
    expect(url).toMatch(/llama-3\.3-70b-instruct-fp8-fast$/);
  });

  it("tries CLOUDFLARE_AI_FALLBACK_MODEL only after the first model fails", async () => {
    vi.stubEnv("CLOUDFLARE_API_TOKEN", "cf-key");
    vi.stubEnv("CLOUDFLARE_AI_FALLBACK_MODEL", "@cf/meta/llama-3.2-3b-instruct");
    fetchMock.mockImplementation(async (url: string) => (String(url).endsWith("llama-3.2-3b-instruct") ? jsonResponse(cfOk("a lesson from the smaller model")) : cfError(429, 4006, "daily free allocation used")));
    const { callAI } = await import("./ai");
    expect(await callAI("teach me waves", 500, OPTIONS)).toBe("a lesson from the smaller model");
    expect(fetchMock.mock.calls.map(([url]) => String(url).split("/ai/run/")[1])).toEqual(["@cf/meta/llama-3.3-70b-instruct-fp8-fast", "@cf/meta/llama-3.2-3b-instruct"]);
  });

  it("does not call the fallback model when the first one succeeds, and makes one call when none is configured", async () => {
    vi.stubEnv("CLOUDFLARE_API_TOKEN", "cf-key");
    vi.stubEnv("CLOUDFLARE_AI_FALLBACK_MODEL", "@cf/meta/llama-3.2-3b-instruct");
    fetchMock.mockResolvedValue(jsonResponse(cfOk("a lesson from the first model")));
    const { callAI } = await import("./ai");
    expect(await callAI("teach me waves", 500, OPTIONS)).toBe("a lesson from the first model");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  describe("Gemini priority", () => {
    const ALL_KEYS: Record<string, string> = { AI_GATEWAY_API_KEY: "gw-key", GROQ_API_KEY: "groq-key", OPENROUTER_API_KEY: "or-key", CLOUDFLARE_API_TOKEN: "cf-key", GEMINI_API_KEY: "gemini-key" };
    const geminiOk = () => jsonResponse({ candidates: [{ content: { parts: [{ text: "a complete lesson from gemini" }] } }] });

    it("reaches Gemini right after a failing Gateway and never calls the slower providers", async () => {
      for (const [k, v] of Object.entries(ALL_KEYS)) vi.stubEnv(k, v);
      fetchMock.mockImplementation(async (url: string) => (String(url).includes("generativelanguage") ? geminiOk() : jsonResponse({ error: "card required" }, false, 403)));
      const { callAI } = await import("./ai");
      expect(await callAI("teach me waves", 500, { skipCurriculumGrounding: true, curriculumContext: "" })).toBe("a complete lesson from gemini");
      const urls = fetchMock.mock.calls.map(([url]) => String(url));
      expect(urls).toHaveLength(2);
      expect(urls[0]).toContain("ai-gateway.vercel.sh");
      expect(urls[1]).toContain("generativelanguage");
    });

    it("still reaches the other providers when Gemini hangs (Gemini phase is budget-capped)", async () => {
      for (const [k, v] of Object.entries(ALL_KEYS)) vi.stubEnv(k, v);
      fetchMock.mockImplementation(async (url: string) => {
        const u = String(url);
        if (u.includes("groq.com")) return jsonResponse({ choices: [{ message: { content: "a complete lesson from groq" } }] });
        return new Promise<Response>(() => {});
      });
      const { callAI } = await import("./ai");
      const result = await callAI("teach me waves", 500, { skipCurriculumGrounding: true, curriculumContext: "", maxChainMs: 8000, perProviderMaxMs: 2000 });
      expect(result).toBe("a complete lesson from groq");
    }, 15000);

    it("lets a healthy but slower Gemini call (6.5s) finish instead of aborting it at an equal slice", async () => {
      for (const [k, v] of Object.entries(ALL_KEYS)) vi.stubEnv(k, v);
      fetchMock.mockImplementation(async (url: string) => {
        if (String(url).includes("generativelanguage")) {
          await new Promise((resolve) => setTimeout(resolve, 6500));
          return geminiOk();
        }
        return jsonResponse({ error: "unavailable" }, false, 503);
      });
      const { callAI } = await import("./ai");
      const result = await callAI("teach me waves", 500, { skipCurriculumGrounding: true, curriculumContext: "", maxChainMs: 16000, shareChainBudget: true });
      expect(result).toBe("a complete lesson from gemini");
    }, 20000);

    it("skips Gemini cleanly when no Gemini key is configured", async () => {
      vi.stubEnv("OPENROUTER_API_KEY", "or-key");
      fetchMock.mockResolvedValue(jsonResponse({ choices: [{ message: { content: "a complete lesson from openrouter" } }] }));
      const { callAI } = await import("./ai");
      expect(await callAI("teach me waves", 500, { skipCurriculumGrounding: true, curriculumContext: "" })).toBe("a complete lesson from openrouter");
      expect(fetchMock.mock.calls.some(([url]) => String(url).includes("generativelanguage"))).toBe(false);
    });
  });
  it("pauses a Gemini model after HTTP 503 across lesson-section requests", async () => {
    vi.stubEnv("GEMINI_API_KEY", "gemini-key");
    vi.stubEnv("GROQ_API_KEY", "groq-key");
    fetchMock.mockImplementation((url: string) =>
      String(url).includes("generativelanguage.googleapis.com")
        ? Promise.resolve(jsonResponse({ error: { message: "model at capacity" } }, false, 503))
        : Promise.resolve(jsonResponse({ choices: [{ message: { content: "a complete fallback answer from groq" } }] })),
    );
    const { callAI } = await import("./ai");
    const options = { skipCurriculumGrounding: true, curriculumContext: "" };
    await expect(callAI("teach me thermodynamics", 500, options)).resolves.toBe("a complete fallback answer from groq");
    const firstCallGeminiAttempts = fetchMock.mock.calls.filter(([url]) => String(url).includes("generativelanguage.googleapis.com")).length;
    expect(firstCallGeminiAttempts).toBe(2);

    await expect(callAI("continue thermodynamics", 500, options)).resolves.toBe("a complete fallback answer from groq");
    const totalGeminiAttempts = fetchMock.mock.calls.filter(([url]) => String(url).includes("generativelanguage.googleapis.com")).length;
    expect(totalGeminiAttempts).toBe(firstCallGeminiAttempts);
  });
});
