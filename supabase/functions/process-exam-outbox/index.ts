import { createClient } from "npm:@supabase/supabase-js@2";
import { acknowledgeFailedOutboxJob } from "./failure-acknowledgement.ts";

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

function normalizeLearningContextLabel(value: string): string {
  return value.normalize("NFKC").toLocaleLowerCase("en")
    .replace(/[^\p{L}\p{N}]+/gu, " ").replace(/\s+/g, " ").trim().slice(0, 180);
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

async function persistCortexExamEvent(
  supabase: ReturnType<typeof createClient>,
  userId: string,
  payload: OutboxPayload,
): Promise<void> {
  const event = {
    id: payload.eventId,
    user_id: userId,
    type: "exam.completed",
    source: "exam",
    data: {
      subject: payload.subject,
      score: payload.score,
      maxScore: payload.maxScore,
      percentage: Math.round((payload.score / payload.maxScore) * 100),
    },
    created_at: new Date().toISOString(),
  };

  const { error } = await supabase.from("cortex_events").insert(event);
  if (!error) return;

  // Match the existing durable event writer's replay behavior.
  const { data: existing, error: lookupError } = await supabase.from("cortex_events")
    .select("id,user_id,type,source")
    .eq("id", payload.eventId).eq("user_id", userId).maybeSingle();
  if (!lookupError && existing) return;
  throw new Error(`Cortex event persistence failed: ${error.message}`);
}

async function processJob(
  supabase: ReturnType<typeof createClient>,
  job: { id: string; user_id: string; attempt_id: string; payload: unknown; claim_token: string },
): Promise<void> {
  if (!validatePayload(job.payload)) throw new Error("Outbox payload failed validation");
  const payload = job.payload;

  await persistCortexExamEvent(supabase, job.user_id, payload);

  const scoreIdentity = `attempt:${job.attempt_id}`;
  const { error: memoryError } = await supabase.rpc("record_exam_score", {
    p_user_id: job.user_id,
    p_score: {
      examId: payload.examId,
      submissionIdentity: scoreIdentity,
      subject: payload.subject,
      score: payload.score,
      totalMarks: payload.maxScore,
      percentage: payload.percentage,
      grade: payload.grade,
      weakAreas: payload.weakAreas ?? [],
      strongAreas: payload.strongAreas ?? [],
      date: new Date().toISOString(),
    },
  });
  if (memoryError) throw new Error(`Cortex score memory: ${memoryError.message}`);

  for (const topicScore of payload.topicScores ?? []) {
    const { error } = await supabase.rpc("project_exam_topic_mastery", {
      p_user_id: job.user_id,
      p_attempt_id: job.attempt_id,
      p_subject: normalizeLearningContextLabel(payload.subject),
      p_topic: normalizeLearningContextLabel(topicScore.topic),
      p_percentage: topicScore.percentage,
      p_observed_at: new Date().toISOString(),
      p_syllabus_id: payload.syllabusId ?? null,
      p_curriculum_topic_key: topicScore.curriculumTopicKey ?? null,
    });
    if (error) throw new Error(`Topic mastery projection (${topicScore.topic}): ${error.message}`);
  }

  const { error: analyticsError } = await supabase.rpc("record_exam_completion_analytics", {
    p_user_id: job.user_id,
    p_event_id: payload.eventId,
    p_attempt_id: job.attempt_id,
    p_subject: payload.subject,
    p_percentage: payload.percentage,
    p_time_spent: Math.max(0, Math.floor(payload.timeTaken)),
    p_metadata: {
      examId: payload.examId,
      difficulty: payload.difficulty ?? null,
      score: payload.score,
      maxScore: payload.maxScore,
      grade: payload.grade,
      weakAreas: payload.weakAreas ?? [],
      strongAreas: payload.strongAreas ?? [],
      topicCount: payload.topicScores?.length ?? 0,
    },
  });
  if (analyticsError) throw new Error(`Exam analytics persistence: ${analyticsError.message}`);

  const { error: invalidationError } = await supabase.rpc("invalidate_recommendation_cache", {
    p_user_id: job.user_id,
    p_event_id: payload.eventId,
  });
  if (invalidationError) throw new Error(`Recommendation cache invalidation: ${invalidationError.message}`);

  const { error: notificationError } = await supabase
    .from("app_notifications")
    .upsert({
      user_id: job.user_id,
      type: "exam_result",
      priority: payload.percentage < 50 ? "high" : "normal",
      title: `Your ${payload.subject.slice(0, 70)} result is ready`,
      body: `You scored ${payload.score}/${payload.maxScore} (${Math.round(payload.percentage)}%). Review your result and use the feedback to guide your next study session.`,
      href: "/past-papers",
      dedupe_key: `exam-result:${jobAttemptIdentity(payload.examId, payload.eventId)}`,
      metadata: {
        examId: payload.examId,
        percentage: Math.round(payload.percentage),
        grade: payload.grade,
      },
    }, { onConflict: "dedupe_key", ignoreDuplicates: true });
  if (notificationError) throw new Error(`Exam result notification: ${notificationError.message}`);
}

function jobAttemptIdentity(examId: string, eventId: string): string {
  return `${examId}:${eventId}`.slice(0, 180);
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
    let acknowledgementFailed = 0;
    for (const job of jobs ?? []) {
      try {
        await processJob(supabase, job);
        const { data: finished, error } = await supabase.rpc("finish_exam_completion_outbox", {
          p_id: job.id, p_claim_token: job.claim_token, p_error: null,
        });
        if (error || finished !== true) throw new Error(error?.message || "Outbox completion lease was lost");
        completed += 1;
      } catch (error) {
        const message = error instanceof Error ? error.message : "Unknown outbox processing error";
        console.error("[exam-outbox] Job failed:", job.id, message);
        const acknowledged = await acknowledgeFailedOutboxJob({
          finish: () => supabase.rpc("finish_exam_completion_outbox", {
            p_id: job.id, p_claim_token: job.claim_token, p_error: message,
          }),
        });
        if (!acknowledged) acknowledgementFailed += 1;
        failed += 1;
      }
    }
    return json({ claimed: jobs?.length ?? 0, completed, failed, acknowledgementFailed });
  } catch (error) {
    console.error("[exam-outbox] Worker failed:", error);
    return json({ error: "Outbox processing failed." }, 500);
  }
});
