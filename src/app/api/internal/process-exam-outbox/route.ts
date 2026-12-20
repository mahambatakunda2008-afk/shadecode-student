import { NextResponse } from "next/server";
import { createClient as createSupabaseServiceClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type OutboxPayload = {
  eventId: string;
  examId: string;
  subject: string;
  syllabusId?: string | null;
  difficulty?: string;
  score: number;
  maxScore: number;
  percentage: number;
  grade: string;
  weakAreas: string[];
  strongAreas: string[];
  timeTaken: number;
  topicScores: Array<{ topic: string; percentage: number; curriculumTopicKey?: string | null }>;
};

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
  let cancelled = 0;

  for (const job of jobs ?? []) {
    const payload = job.payload as OutboxPayload;
    try {
      if (
        !payload?.eventId ||
        !payload.subject ||
        !Number.isFinite(payload.score) ||
        !Number.isFinite(payload.maxScore) ||
        payload.maxScore <= 0
      ) {
        throw new Error("Outbox payload failed validation");
      }

      const { data: processed, error: processError } = await svc.rpc("process_exam_completion_outbox", {
        p_id: job.id,
        p_claim_token: job.claim_token,
      });
      if (processError) throw new Error(processError.message);
      if (processed !== true) {
        cancelled += 1;
        continue;
      }
      completed += 1;
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown outbox processing error";
      console.error("[exam-outbox] Job failed:", job.id, message);
      await svc.rpc("finish_exam_completion_outbox", {
        p_id: job.id,
        p_claim_token: job.claim_token,
        p_error: message,
      });
      failed += 1;
    }
  }

  return NextResponse.json({
    claimed: jobs?.length ?? 0,
    completed,
    failed,
    cancelled,
  });
}

export async function GET(req: Request) {
  return processOutbox(req);
}

export async function POST(req: Request) {
  return processOutbox(req);
}
