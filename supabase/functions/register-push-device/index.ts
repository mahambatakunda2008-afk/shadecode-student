import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

function json(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json(405, { error: "Method not allowed." });

  const authorization = req.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) {
    return json(401, { error: "Authentication required." });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return json(503, { error: "Push registration is not configured." });
  }

  const caller = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: { user }, error: authError } = await caller.auth.getUser();
  if (authError || !user) return json(401, { error: "Invalid session." });

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json(400, { error: "Invalid JSON body." });
  }

  const action = body.action;
  const installationId = typeof body.installation_id === "string" ? body.installation_id : "";
  if (installationId.length < 16 || installationId.length > 128) {
    return json(400, { error: "Invalid installation identifier." });
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  if (action === "unregister") {
    const { error } = await admin
      .from("push_device_tokens")
      .delete()
      .eq("user_id", user.id)
      .eq("installation_id", installationId);
    if (error) return json(500, { error: "Could not unregister this device." });
    return json(200, { success: true });
  }

  if (action !== "register") return json(400, { error: "Unsupported action." });
  const token = typeof body.fcm_token === "string" ? body.fcm_token : "";
  if (token.length < 32 || token.length > 4096) {
    return json(400, { error: "Invalid FCM registration token." });
  }

  const { error } = await admin.from("push_device_tokens").upsert({
    user_id: user.id,
    installation_id: installationId,
    platform: "android",
    fcm_token: token,
    updated_at: new Date().toISOString(),
  }, { onConflict: "installation_id" });

  if (error) {
    // Never return or log the raw token or database error, which may contain it.
    return json(409, { error: "Device registration could not be saved. Retry token sync." });
  }

  return json(200, { success: true });
});
