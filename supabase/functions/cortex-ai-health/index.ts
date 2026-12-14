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

  const authorization = request.headers.get("authorization") ?? "";
  const token = authorization.match(/^Bearer\s+(.+)$/i)?.[1];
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

  // AI Gateway is deliberately excluded: it is a Vercel-hosted dependency.
  const providers = {
    gemini: { configured: geminiKeys.length > 0, keySlots: geminiKeys.length, multimodal: true },
    groq: { configured: configured("GROQ_API_KEY"), multimodal: false },
    openrouter: { configured: configured("OPENROUTER_API_KEY"), multimodal: false },
    cloudflare: { configured: configured("CLOUDFLARE_API_TOKEN"), multimodal: false },
    caimex: { configured: configured("CAIMEX_API_KEY"), multimodal: false },
    openai: {
      configured: configured("ALLOW_PAID_AI") && Deno.env.get("ALLOW_PAID_AI") === "true" && configured("OPENAI_API_KEY"),
      multimodal: false,
      paid: true,
    },
  };

  const configuredProviders = Object.entries(providers)
    .filter(([, value]) => value.configured)
    .map(([name]) => name);

  return json({
    status: configuredProviders.length ? "ready_for_provider_runtime" : "no_provider_configured",
    authenticated: true,
    userId: user.id,
    providerOrder: ["gemini", "groq", "openrouter", "cloudflare", "caimex", "openai"],
    providers,
    vercelAIGateway: { configured: false, excluded: true },
    runtime: {
      maxChainMs: 28000,
      perProviderMaxMs: 6500,
      boundedRequests: true,
      circuitBreakers: "planned_in_portable_runtime",
      curriculumGrounding: "not_yet_migrated",
      usageTelemetry: "not_yet_migrated",
    },
    nextMigrationGate: "portable_provider_runtime_and_curriculum_grounding",
  });
});
