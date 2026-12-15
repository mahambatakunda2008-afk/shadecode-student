import { createClient } from "npm:@supabase/supabase-js@2.103.3";

const corsHeaders = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, apikey, content-type",
  "access-control-allow-methods": "GET, OPTIONS",
  "cache-control": "no-store",
  "content-type": "application/json; charset=utf-8",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

function configured(name: string): boolean {
  return Boolean(Deno.env.get(name)?.trim());
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "GET") return json({ error: "Method not allowed." }, 405);

  const token = request.headers.get("authorization")?.match(/^Bearer\\s+(.+)$/i)?.[1]?.trim();
  if (!token) return json({ error: "Unauthorized" }, 401);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) return json({ error: "Runtime authentication is not configured." }, 503);

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: { user }, error } = await supabase.auth.getUser(token);
  if (error || !user) return json({ error: "Unauthorized" }, 401);

  const geminiKeys = [
    "GEMINI_API_KEY_4",
    "GEMINI_API_KEY",
    "GEMINI_API_KEY_2",
    "GEMINI_API_KEY_3",
  ].filter(configured);

  const providers = {
    gemini: { configured: geminiKeys.length > 0, keySlots: geminiKeys.length, multimodal: true },
    groq: { configured: configured("GROQ_API_KEY"), multimodal: false },
    openrouter: { configured: configured("OPENROUTER_API_KEY"), multimodal: false },
  };
  const configuredProviders = Object.entries(providers)
    .filter(([, value]) => value.configured)
    .map(([name]) => name);

  return json({
    status: configuredProviders.length ? "ready_for_provider_runtime" : "no_provider_configured",
    authenticated: true,
    userId: user.id,
    providerOrder: ["gemini", "groq", "openrouter"],
    providers,
    vercelAIGateway: { configured: false, excluded: true },
    runtime: {
      maxProviderChainMs: 19000,
      maxRequestProviderBudgetMs: 38000,
      maxRepairAttempts: 1,
      boundedRequests: true,
      databaseRateLimit: "4 generations per user per rolling minute",
      circuitBreakers: "not_implemented_in_edge_runtime",
      curriculumGrounding: "verified_database_context",
      learnerAdaptation: "saved_topic_mastery_and_brain_events",
      usageTelemetry: "not_migrated",
    },
    nextMigrationGate: "native_verify_and_exam_sim_routes",
  });
});
