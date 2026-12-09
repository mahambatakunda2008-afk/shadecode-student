import { NextResponse } from "next/server";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { applyRateLimit, aiEndpointLimiter } from "@/lib/rate-limit/limiter";

export const dynamic = "force-dynamic";

function bearer(req: Request) {
  const value = req.headers.get("authorization");
  return value?.startsWith("Bearer ") ? value.slice(7).trim() || null : null;
}

function publicItemSet(value: unknown) {
  if (!Array.isArray(value)) return [];
  const privateKeys = new Set([
    "correctIndex", "correctAnswer", "answer", "answerKey", "explanation",
    "markingGuide", "rubric", "workedSolution",
  ]);
  return value.map((item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return null;
    return Object.fromEntries(
      Object.entries(item as Record<string, unknown>)
        .filter(([key]) => !privateKeys.has(key)),
    );
  }).filter(Boolean);
}

export async function GET(
  req: Request,
  context: { params: Promise<{ attemptId: string }> },
) {
  try {
    const limited = await applyRateLimit(req, aiEndpointLimiter);
    if (limited) return limited;

    const token = bearer(req);
    if (!token) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { attemptId } = await context.params;
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(attemptId)) {
      return NextResponse.json({ error: "Assessment not found." }, { status: 404 });
    }

    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !serviceKey) {
      return NextResponse.json({ error: "Assessment storage is unavailable." }, { status: 503 });
    }
    const admin = createSupabaseClient(url, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data: { user }, error: authError } = await admin.auth.getUser(token);
    if (authError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { data: attempt, error } = await admin.from("learner_baseline_attempts")
      .select("id,subject_id,syllabus_id,assessment_version,item_set,responses,status,revision,created_at,updated_at,completed_at,result")
      .eq("id", attemptId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (error) {
      console.error("Baseline attempt recovery failed:", error);
      return NextResponse.json({ error: "Could not recover this assessment." }, { status: 503 });
    }
    if (!attempt) return NextResponse.json({ error: "Assessment not found." }, { status: 404 });

    return NextResponse.json({
      attempt: {
        attemptId: attempt.id,
        subjectId: attempt.subject_id,
        syllabusId: attempt.syllabus_id,
        assessmentVersion: attempt.assessment_version,
        questions: publicItemSet(attempt.item_set),
        responses: attempt.responses,
        status: attempt.status,
        revision: attempt.revision,
        createdAt: attempt.created_at,
        updatedAt: attempt.updated_at,
        completedAt: attempt.completed_at,
        result: attempt.status === "completed" ? attempt.result : null,
      },
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("Baseline attempt recovery error:", error);
    return NextResponse.json({ error: "Could not recover this assessment." }, { status: 500 });
  }
}
