import { createClient } from "npm:@supabase/supabase-js@2.103.3";
import { callGemini } from "../_shared/gemini.ts";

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

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);

  const token = request.headers.get("authorization")?.match(/^Bearer\\s+(.+)$/i)?.[1]?.trim();
  if (!token) return json({ error: "Unauthorized" }, 401);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) return json({ error: "Runtime authentication is not configured." }, 503);

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: { user }, error: authError } = await supabase.auth.getUser(token);
  if (authError || !user) return json({ error: "Unauthorized" }, 401);

  // Fixed diagnostic prompt. The client cannot select prompts, models, or credentials.
  const result = await callGemini("Reply with exactly GEMINI_OK", {
    maxOutputTokens: 8,
    temperature: 0,
    timeoutMs: 7000,
    maxElapsedMs: 24000,
  });

  if (result.ok && result.text.trim() === "GEMINI_OK") {
    return json({
      status: "connected",
      provider: "gemini",
      model: result.model,
      latencyMs: result.latencyMs,
      authenticated: true,
      test: "minimal_text_generation",
    });
  }

  return json({
    status: result.reason === "not_configured" ? "not_configured" : "failed",
    provider: "gemini",
    reason: result.reason,
    providerStatus: result.ok ? undefined : result.providerStatus,
    latencyMs: result.latencyMs,
    authenticated: true,
  }, result.reason === "not_configured" ? 503 : 502);
});
