import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = { "Content-Type": "application/json", "Cache-Control": "no-store" };
function json(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}
async function sha256Hex(value: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json(405, { error: "Method not allowed." });
  const supplied = req.headers.get("x-push-dispatch-secret") || "";
  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) return json(503, { error: "Push dispatcher is not configured." });

  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: authRecord, error: authError } = await admin
    .from("push_dispatch_auth").select("secret_hash").eq("id", true).maybeSingle();
  if (authError || !authRecord?.secret_hash || !supplied ||
      (await sha256Hex(supplied)) !== authRecord.secret_hash) {
    return json(401, { error: "Unauthorized." });
  }
  const { data: settings, error: settingsError } = await admin
    .from("push_delivery_settings").select("enabled").eq("id", true).maybeSingle();
  if (settingsError) {
    console.error("[push-dispatch] settings lookup failed:", settingsError.message);
    return json(503, { error: "Could not read push delivery settings." });
  }
  if (settings?.enabled !== true) return json(200, { active: false, claimed: 0, reason: "push_delivery_not_activated" });

  const { data: jobs, error: claimError } = await admin.rpc("claim_push_delivery_outbox", { p_limit: 25 });
  if (claimError) {
    console.error("[push-dispatch] claim failed:", claimError.message);
    return json(503, { error: "Could not claim push jobs." });
  }

  let sent = 0, skipped = 0, retried = 0, dead = 0;
  for (const job of jobs ?? []) {
    let success = false;
    let errorMessage = "Push sender unavailable.";
    try {
      const response = await fetch(`${url}/functions/v1/send-push-notification`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${serviceKey}`,
          apikey: serviceKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ notification_id: job.notification_id }),
      });
      const payload = await response.json().catch(() => ({}));
      if (response.ok && payload.success === true) {
        success = true;
        if (payload.sent === 0) skipped += 1;
        else sent += Number(payload.sent) || 0;
      } else {
        errorMessage = typeof payload.error === "string" ? payload.error.slice(0, 300) : `Sender returned HTTP ${response.status}`;
      }
    } catch (error) {
      errorMessage = error instanceof Error ? error.message.slice(0, 300) : "Network error";
    }

    const { data: finished, error: finishError } = await admin.rpc("finish_push_delivery_outbox", {
      p_id: job.id,
      p_claim_token: job.claim_token,
      p_success: success,
      p_error: success ? null : errorMessage,
    });
    if (finishError || finished !== true) {
      console.error("[push-dispatch] finish failed:", job.id, finishError?.message || "lease lost");
      retried += 1;
    } else if (!success) {
      if (Number(job.attempts) >= 8) dead += 1;
      else retried += 1;
    }
  }

  return json(200, { claimed: jobs?.length ?? 0, sent, skipped, retried, dead });
});
