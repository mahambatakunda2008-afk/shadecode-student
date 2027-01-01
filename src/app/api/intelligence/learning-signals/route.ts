import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { applyRateLimit, generalApiLimiter } from "@/lib/rate-limit/limiter";
import { analyseVerifiedLearningEvents } from "@/lib/intelligence/cortexLearningSignals";
import { readOwnCanonicalLearningEvents } from "@/lib/intelligence/canonicalLearningEventReader";

export const dynamic = "force-dynamic";
const MAX_EVENTS = 5000;

/**
 * Read-only, authenticated projection of the learner's own canonical evidence.
 * It returns no raw event payloads and never writes to topic_mastery.
 */
export async function GET(request: NextRequest) {
  const limited = await applyRateLimit(request, generalApiLimiter);
  if (limited) return limited;

  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return NextResponse.json({ error: "Sign in required" }, { status: 401 });

    const { data, error } = await supabase
      .from("cortex_events")
      .select("data")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(MAX_EVENTS);
    if (error) throw error;

    const events = readOwnCanonicalLearningEvents(data ?? [], user.id);
    const report = analyseVerifiedLearningEvents(events);
    return NextResponse.json({
      report,
      source: {
        canonicalEventsRead: events.length,
        verifiedAttemptsAnalysed: report.totalAttempts,
        truncatedAtLimit: (data?.length ?? 0) === MAX_EVENTS,
      },
    });
  } catch (error) {
    console.error("[api/intelligence/learning-signals]", error);
    return NextResponse.json({ error: "Could not analyse learning signals", retryable: true }, { status: 500 });
  }
}
