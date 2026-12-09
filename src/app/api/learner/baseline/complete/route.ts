import { NextResponse } from "next/server";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { applyRateLimit, aiEndpointLimiter } from "@/lib/rate-limit/limiter";
import { normalizeLearnerTopic, rememberLearnerSignal } from "@/lib/learn/learnerBrain";

export const dynamic = "force-dynamic";

function bearer(req: Request) {
  const value = req.headers.get("authorization");
  return value?.startsWith("Bearer ") ? value.slice(7).trim() || null : null;
}

function uuid(value: unknown): value is string {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export async function POST(req: Request) {
  try {
    const limited = await applyRateLimit(req, aiEndpointLimiter);
    if (limited) return limited;

    const token = bearer(req);
    if (!token) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !anonKey) {
      return NextResponse.json({ error: "Assessment completion is unavailable." }, { status: 503 });
    }

    const body = await req.json().catch(() => null);
    if (!uuid(body?.attemptId)) {
      return NextResponse.json({ error: "A valid assessment attempt is required." }, { status: 400 });
    }

    const learner = createSupabaseClient(url, anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
    const { data: { user }, error: authError } = await learner.auth.getUser(token);
    if (authError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { data, error } = await learner.rpc("complete_learner_baseline_attempt", {
      p_attempt_id: body.attemptId,
    });
    if (error || !data) {
      const missing = /not found/i.test(error?.message ?? "");
      const incomplete = /every baseline question|invalid baseline|verified curriculum mapping/i.test(error?.message ?? "");
      return NextResponse.json({
        error: missing ? "Assessment not found." :
          incomplete ? "This assessment is not ready to be completed. Your saved answers are still there." :
          "Could not complete this assessment. Your saved answers are still there.",
        retryable: !missing,
      }, { status: missing ? 404 : incomplete ? 409 : 503 });
    }

    // Mirror verified topic snapshots into private learner memory. The
    // atomic completion RPC remains authoritative for grading and mastery projection.
    try {
      const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
      if (serviceKey && Array.isArray(data.topics)) {
        const admin = createSupabaseClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
        const { data: attempt } = await admin.from("learner_baseline_attempts")
          .select("subject_id").eq("id", body.attemptId).eq("user_id", user.id).maybeSingle();
        const subjectResult = attempt?.subject_id
          ? await admin.from("subjects").select("name").eq("id", attempt.subject_id).eq("user_id", user.id).maybeSingle()
          : { data: null };
        const subject = subjectResult.data;
        // Never attach baseline evidence to an assumed subject. If ownership or
        // subject resolution is unavailable, keep the atomic assessment result
        // authoritative and skip only this optional memory projection.
        const subjectName = typeof subject?.name === "string" ? subject.name.trim() : "";
        if (!subjectName) return NextResponse.json(data, { headers: { "Cache-Control": "private, no-store" } });
        await Promise.all(data.topics.map((topic: Record<string, unknown>) => {
          const knowledgeKey = typeof topic.knowledgeKey === "string" ? topic.knowledgeKey : "";
          const topicName = typeof topic.topic === "string" ? topic.topic : "";
          const score = typeof topic.score === "number" && Number.isFinite(topic.score) ? topic.score : null;
          if (!knowledgeKey || !topicName || score === null) return Promise.resolve();
          return rememberLearnerSignal(admin, user.id, {
            subject: subjectName, topic: topicName, topic_key: normalizeLearnerTopic(subjectName, topicName),
            event_type: "baseline_topic_snapshot", outcome: `baseline_snapshot:${Math.round(score)}%`,
            metadata: { eventId: `baseline_${String(data.attemptId)}_${knowledgeKey}`, attemptId: String(data.attemptId), knowledgeKey, score, correctCount: topic.correctCount, questionCount: topic.questionCount, evidenceScope: "bounded_baseline_snapshot" },
          });
        }));
      }
    } catch (memoryError) {
      console.warn("[BASELINE] learner memory projection skipped", memoryError);
    }

    return NextResponse.json(data, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("Baseline completion failed:", error);
    return NextResponse.json({ error: "Could not complete this assessment. Your saved answers are still there.", retryable: true }, { status: 500 });
  }
}
