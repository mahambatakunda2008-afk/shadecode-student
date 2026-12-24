import { createClient } from "npm:@supabase/supabase-js@2";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

async function matchesCronSecret(provided: string | null, expected: string | undefined): Promise<boolean> {
  if (!provided || !expected) return false;
  const encoder = new TextEncoder();
  const [providedDigest, expectedDigest] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(provided)),
    crypto.subtle.digest("SHA-256", encoder.encode(expected)),
  ]);
  const left = new Uint8Array(providedDigest);
  const right = new Uint8Array(expectedDigest);
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) difference |= left[index] ^ right[index];
  return difference === 0;
}

Deno.serve(async (request: Request) => {
  if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);
  if (!(await matchesCronSecret(request.headers.get("x-cron-secret"), Deno.env.get("CRON_SECRET")))) {
    return json({ error: "Unauthorized" }, 401);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) return json({ error: "Outbox worker is not configured." }, 503);

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  try {
    const { data: jobs, error: claimError } = await supabase.rpc("claim_exam_completion_outbox", { p_limit: 10 });
    if (claimError) {
      console.error("[exam-outbox] Claim failed:", claimError.message);
      return json({ error: "Could not claim outbox jobs." }, 503);
    }

    let completed = 0;
    let cancelled = 0;
    let failed = 0;
    for (const job of jobs ?? []) {
      try {
        const { data: processed, error } = await supabase.rpc("process_exam_completion_outbox", {
          p_id: job.id,
          p_claim_token: job.claim_token,
        });
        if (error) throw new Error(error.message);
        if (processed === true) completed += 1;
        else cancelled += 1;
      } catch (error) {
        const message = error instanceof Error ? error.message : "Unknown outbox processing error";
        console.error("[exam-outbox] Atomic processing failed:", job.id, message);
        const { data: retried, error: retryError } = await supabase.rpc("finish_exam_completion_outbox", {
          p_id: job.id,
          p_claim_token: job.claim_token,
          p_error: message,
        });
        if (retryError) console.error("[exam-outbox] Retry scheduling failed:", job.id, retryError.message);
        if (retried === true) failed += 1;
        else cancelled += 1;
      }
    }
    return json({ claimed: jobs?.length ?? 0, completed, cancelled, failed });
  } catch (error) {
    console.error("[exam-outbox] Worker failed:", error);
    return json({ error: "Outbox processing failed." }, 500);
  }
});
