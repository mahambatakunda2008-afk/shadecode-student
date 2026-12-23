import { NextResponse } from "next/server";
import { createClient as createSupabaseServiceClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function serviceClient() {
  return createSupabaseServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } },
  );
}

function authorized(req: Request) {
  const secret = process.env.CRON_SECRET;
  return Boolean(secret && req.headers.get("authorization") === `Bearer ${secret}`);
}

async function processOutbox(req: Request) {
  if (!authorized(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json({ error: "Outbox worker is not configured" }, { status: 503 });
  }

  const svc = serviceClient();
  const { data: jobs, error: claimError } = await svc.rpc("claim_exam_completion_outbox", {
    p_limit: 10,
  });

  if (claimError) {
    console.error("[exam-outbox] Claim failed:", claimError.message);
    return NextResponse.json({ error: "Could not claim outbox jobs" }, { status: 503 });
  }

  let completed = 0;
  let failed = 0;
  let skipped = 0;

  for (const job of jobs ?? []) {
    // Keep all side effects and the terminal outbox transition inside one
    // database transaction guarded by the same account lock as deletion.
    const { data: processed, error: processError } = await svc.rpc("process_exam_completion_outbox", {
      p_id: job.id,
      p_claim_token: job.claim_token,
    });

    if (!processError && processed === true) {
      completed += 1;
      continue;
    }

    if (!processError && processed === false) {
      skipped += 1;
      continue;
    }

    const message = processError?.message || "Atomic exam completion processor returned an invalid result";
    console.error("[exam-outbox] Atomic processing failed:", job.id, message);
    const { error: retryError } = await svc.rpc("finish_exam_completion_outbox", {
      p_id: job.id,
      p_claim_token: job.claim_token,
      p_error: message,
    });
    if (retryError) console.error("[exam-outbox] Retry scheduling failed:", job.id, retryError.message);
    failed += 1;
  }

  return NextResponse.json({ claimed: jobs?.length ?? 0, completed, failed, skipped });
}

export async function GET(req: Request) {
  return processOutbox(req);
}

export async function POST(req: Request) {
  return processOutbox(req);
}
