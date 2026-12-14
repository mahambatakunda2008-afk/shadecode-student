import { createClient } from "npm:@supabase/supabase-js@2.103.3";

const corsHeaders = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, apikey, content-type",
  "access-control-allow-methods": "POST, OPTIONS",
  "cache-control": "no-store",
  "content-type": "application/json; charset=utf-8",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

function timeoutSignal(ms: number): AbortSignal {
  return AbortSignal.timeout(ms);
}

function safeFailure(status: number, message: string): string {
  if (status === 401 || status === 403) return "credential_rejected";
  if (status === 429) return "provider_rate_limited";
  if (status === 404) return "model_unavailable";
  if (status >= 500) return "provider_temporarily_unavailable";
  return message === "timeout" ? "provider_timeout" : "provider_request_failed";
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);

  const authorization = request.headers.get("authorization") ?? "";
  const token = authorization.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return json({ error: "Unauthorized" }, 401);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) {
    return json({ error: "Runtime authentication is not configured." }, 503);
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: { user }, error: authError } = await supabase.auth.getUser(token);
  if (authError || !user) return json({ error: "Unauthorized" }, 401);

  // Never accept caller-supplied prompts, model IDs, or provider credentials.
  const keys = [
    Deno.env.get("GEMINI_API_KEY_4"),
    Deno.env.get("GEMINI_API_KEY"),
    Deno.env.get("GEMINI_API_KEY_2"),
    Deno.env.get("GEMINI_API_KEY_3"),
  ].filter((value): value is string => Boolean(value?.trim()));

  if (!keys.length) {
    return json({ status: "not_configured", provider: "gemini" }, 503);
  }

  const models = ["gemini-3.5-flash-lite", "gemini-3.6-flash"];
  const startedAt = Date.now();
  let lastFailure = "provider_request_failed";
  let lastStatus = 0;

  for (const key of keys) {
    for (const model of models) {
      if (Date.now() - startedAt > 24000) break;
      let response: Response;
      try {
        response = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
          {
            method: "POST",
            headers: {
              "content-type": "application/json",
              "x-goog-api-key": key,
            },
            body: JSON.stringify({
              contents: [{ role: "user", parts: [{ text: "Reply with exactly GEMINI_OK" }] }],
              generationConfig: { maxOutputTokens: 8, temperature: 0 },
            }),
            signal: timeoutSignal(7000),
          },
        );
      } catch (error) {
        lastFailure = error instanceof DOMException && error.name === "TimeoutError"
          ? "provider_timeout"
          : "provider_network_error";
        lastStatus = 0;
        continue;
      }

      if (!response.ok) {
        lastStatus = response.status;
        lastFailure = safeFailure(response.status, "");
        // A missing model may be an alias/availability issue; try the fallback model.
        if (response.status === 404 || response.status === 400) continue;
        // Credentials and quota are key-specific; try the next configured key.
        if (response.status === 401 || response.status === 403 || response.status === 429) break;
        continue;
      }

      let payload: {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> }; finishReason?: string }>;
        promptFeedback?: { blockReason?: string };
      };
      try {
        payload = await response.json();
      } catch {
        lastFailure = "invalid_provider_response";
        continue;
      }

      const output = (payload.candidates ?? [])
        .flatMap((candidate) => candidate.content?.parts ?? [])
        .map((part) => part.text ?? "")
        .join("")
        .trim();

      if (output === "GEMINI_OK") {
        return json({
          status: "connected",
          provider: "gemini",
          model,
          latencyMs: Date.now() - startedAt,
          authenticated: true,
          test: "minimal_text_generation",
        });
      }

      lastFailure = payload.promptFeedback?.blockReason
        ? "provider_blocked_test"
        : "unexpected_provider_response";
      lastStatus = response.status;
    }
  }

  return json({
    status: "failed",
    provider: "gemini",
    reason: lastFailure,
    providerStatus: lastStatus || undefined,
    latencyMs: Date.now() - startedAt,
    authenticated: true,
  }, 502);
});
