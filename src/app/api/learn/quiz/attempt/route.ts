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

function publicQuestions(value: unknown) {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object" && !Array.isArray(item)))
    .map(({ correctIndex: _correctIndex, ...question }) => question);
}

// Recover the latest unfinished attempt when the device-local checkpoint is
// unavailable. Only the authenticated learner's own attempt is ever returned.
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

    // A locked processing attempt takes priority over a newer issued attempt:
    // its answer set is already committed and must be finalized idempotently.
    const lookup = (status: "processing" | "issued") => admin.from("lesson_quiz_attempts")
      .select("id,lesson_id,questions,status,answers,created_at")
      .eq("lesson_id", lessonId)
      .eq("user_id", user.id)
      .eq("status", status)
      .order("created_at", { ascending: false })
      .limit(1);
    let { data: processingRows, error } = await lookup("processing");
    let attempt = processingRows?.[0] ?? null;
    if (!error && !attempt) {
      const { data: issuedRows, error: issuedError } = await lookup("issued");
      error = issuedError;
      attempt = issuedRows?.[0] ?? null;
    }

    if (error) {
      console.error("Unfinished quiz lookup failed:", error);
      return NextResponse.json({ error: "Could not look for an unfinished quiz attempt." }, { status: 503 });
    }
    if (!attempt) return NextResponse.json({ attempt: null });

    return NextResponse.json({
      attempt: {
        attemptId: attempt.id,
        lessonId: attempt.lesson_id,
        status: attempt.status,
        questions: publicQuestions(attempt.questions),
        // The answer set is revealed only for a server-locked processing attempt.
        answers: attempt.status === "processing" && Array.isArray(attempt.answers) ? attempt.answers : null,
        createdAt: attempt.created_at,
      },
    });
  } catch (error) {
    console.error("Unfinished quiz lookup error:", error);
    return NextResponse.json({ error: "Something went wrong recovering your quiz." }, { status: 500 });
  }
}
