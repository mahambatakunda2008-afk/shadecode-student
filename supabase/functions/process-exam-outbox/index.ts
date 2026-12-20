import { createClient } from "npm:@supabase/supabase-js@2";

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

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function validatePayload(value: unknown): value is OutboxPayload {
  if (!isRecord(value) || typeof value.eventId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value.eventId) ||
      typeof value.examId !== "string" || typeof value.subject !== "string" || !value.subject.trim() ||
      !Number.isFinite(value.score) || !Number.isFinite(value.maxScore) || Number(value.maxScore) <= 0 ||
      !Number.isFinite(value.percentage) || Number(value.percentage) < 0 || Number(value.percentage) > 100 ||
      !Number.isFinite(value.timeTaken) || !Array.isArray(value.topicScores)) return false;
  return value.topicScores.every((item) => isRecord(item) &&
    typeof item.topic === "string" && Boolean(item.topic.trim()) &&
    Number.isFinite(item.percentage) && Number(item.percentage) >= 0 && Number(item.percentage) <= 100);
}

Deno.serve(async (request: Request) => {
  if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);
  const cronSecret = Deno.env.get("CRON_SECRET");
  if (!(await matchesCronSecret(request.headers.get("x-cron-secret"), cronSecret))) {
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
    let failed = 0;
    let cancelled = 0;
    for (const job of jobs ?? []) {
      try {
        const { data: processed, error } = await supabase.rpc("process_exam_completion_outbox", {
          p_id: job.id,
          p_claim_token: job.claim_token,
        });
        if (error) throw new Error(error.message);
        if (processed !== true) {
          cancelled += 1;
          continue;
        }
        completed += 1;
      } catch (error) {
        const message = error instanceof Error ? error.message : "Unknown outbox processing error";
        console.error("[exam-outbox] Job failed:", job.id, message);
        await supabase.rpc("finish_exam_completion_outbox", {
          p_id: job.id, p_claim_token: job.claim_token, p_error: message,
        });
        failed += 1;
      }
    }
    return json({ claimed: jobs?.length ?? 0, completed, failed, cancelled });
  } catch (error) {
    console.error("[exam-outbox] Worker failed:", error);
    return json({ error: "Outbox processing failed." }, 500);
  }
});
