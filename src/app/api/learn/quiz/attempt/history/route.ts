import { NextResponse } from "next/server";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { applyRateLimit, aiEndpointLimiter } from "@/lib/rate-limit/limiter";
import { isUuid } from "@/lib/validation/uuid";

export const dynamic = "force-dynamic";

function adminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Missing server database credentials.");
  return createSupabaseClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
}

function bearer(req: Request) {
  const value = req.headers.get("authorization");
  return value?.startsWith("Bearer ") ? value.slice(7).trim() || null : null;
}

/** Return only completed attempts owned by the authenticated learner. */
export async function GET(req: Request) {
  try {
    const limited = await applyRateLimit(req, aiEndpointLimiter);
    if (limited) return limited;

    const token = bearer(req);
    if (!token) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const admin = adminClient();
    const { data: { user }, error: authError } = await admin.auth.getUser(token);
    if (authError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const lessonId = new URL(req.url).searchParams.get("lessonId");
    if (!isUuid(lessonId)) {
      return NextResponse.json({ error: "A valid lessonId is required." }, { status: 400 });
    }

    const { data, error } = await admin.from("lesson_quiz_attempts")
      .select("id,lesson_id,result,completed_at")
      .eq("user_id", user.id)
      .eq("lesson_id", lessonId)
      .eq("status", "completed")
      .not("result", "is", null)
      .order("completed_at", { ascending: false })
      .limit(50);

    if (error) {
      console.error("Completed quiz history lookup failed:", error);
      return NextResponse.json({ error: "Could not load completed quiz attempts." }, { status: 503 });
    }

    const attempts = (data ?? []).flatMap((row) => {
      const result = row.result && typeof row.result === "object" && !Array.isArray(row.result)
        ? row.result as Record<string, unknown>
        : null;
      if (!result) return [];
      const correct = Number(result.correctCount);
      const total = Number(result.questionCount);
      const score = Number(result.score);
      if (!Number.isInteger(correct) || !Number.isInteger(total) || total < 1 ||
          correct < 0 || correct > total || !Number.isFinite(score) || score < 0 || score > 100) return [];
      return [{
        attemptId: row.id,
        lessonId: row.lesson_id,
        correct,
        total,
        percentage: Math.round(score),
        completedAt: row.completed_at ?? null,
        offlinePractice: false as const,
        verified: true as const,
      }];
    });

    return NextResponse.json({ attempts });
  } catch (error) {
    console.error("Completed quiz history error:", error);
    return NextResponse.json({ error: "Something went wrong loading quiz history." }, { status: 500 });
  }
}
