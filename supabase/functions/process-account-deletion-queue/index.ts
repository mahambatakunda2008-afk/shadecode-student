import { createClient } from "npm:@supabase/supabase-js@2";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}

function constantTimeEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index++) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return difference === 0;
}

Deno.serve(async (request: Request) => {
  if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);

  const expectedSecret = Deno.env.get("ACCOUNT_DELETION_WORKER_SECRET");
  const suppliedSecret = request.headers.get("x-account-deletion-worker-secret") ?? "";
  if (!expectedSecret || !constantTimeEqual(suppliedSecret, expectedSecret)) {
    return json({ error: "Unauthorized." }, 401);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) {
    return json({ error: "Worker is not configured." }, 503);
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data: claimed, error: claimError } = await supabase.rpc(
    "claim_account_deletion_requests",
    { p_limit: 10 },
  );
  if (claimError) {
    console.error("[account-deletion-worker] Claim failed:", claimError.message);
    return json({ error: "Could not claim deletion requests." }, 503);
  }

  let heldForReview = 0;
  let leaseLost = 0;
  for (const item of (claimed ?? []) as Array<{
    request_id: string;
    claim_token: string;
  }>) {
    // Destructive execution is intentionally disabled. Until the ownership
    // manifest, retention rules, storage inventory and release approval are
    // complete, the only safe worker outcome is an auditable manual-review hold.
    const { data, error } = await supabase.rpc("hold_account_deletion_for_review", {
      p_request_id: item.request_id,
      p_claim_token: item.claim_token,
      p_reason: "Deletion execution is not enabled. Awaiting complete ownership manifest, retention review, and explicit release approval.",
    });

    if (error) {
      console.error("[account-deletion-worker] Review transition failed:", error.message);
      leaseLost++;
    } else if (data === true) {
      heldForReview++;
    } else {
      leaseLost++;
    }
  }

  return json({
    claimed: (claimed ?? []).length,
    held_for_review: heldForReview,
    lease_lost: leaseLost,
    deletion_executed: false,
  });
});
