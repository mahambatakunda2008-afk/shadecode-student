import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.length <= 10000 && value.every((item) => typeof item === "string" && item.length > 0 && item.length <= 200);
}

function isJsonObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

export async function GET(request: NextRequest) {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const planId = request.nextUrl.searchParams.get("planId")?.trim();
    if (!planId || planId.length > 200) return NextResponse.json({ error: "A valid planId is required" }, { status: 400 });

    const { data, error } = await supabase
      .from("study_plan_progress")
      .select("plan_id, completed_session_ids, actual_duration_minutes_by_session, completed_at_by_session, updated_at")
      .eq("user_id", user.id)
      .eq("plan_id", planId)
      .maybeSingle();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({
      progress: data ? {
        planId: data.plan_id,
        completedSessionIds: data.completed_session_ids,
        actualDurationMinutesBySession: data.actual_duration_minutes_by_session,
        completedAtBySession: data.completed_at_by_session,
        updatedAt: data.updated_at,
      } : null,
    });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Failed to load study progress" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const body = await request.json().catch(() => ({}));
    const planId = typeof body.planId === "string" ? body.planId.trim() : "";
    const completedSessionIds = body.completedSessionIds;
    const actualDurations = body.actualDurationMinutesBySession ?? {};
    const completedAt = body.completedAtBySession ?? {};

    if (!planId || planId.length > 200 || !isStringArray(completedSessionIds)
      || !isJsonObject(actualDurations) || !isJsonObject(completedAt)
      || Object.keys(actualDurations).length > 10000 || Object.keys(completedAt).length > 10000) {
      return NextResponse.json({ error: "Invalid study progress payload" }, { status: 400 });
    }

    for (const [sessionId, duration] of Object.entries(actualDurations)) {
      if (!sessionId || sessionId.length > 200 || typeof duration !== "number" || !Number.isFinite(duration) || duration <= 0 || duration > 1440) {
        return NextResponse.json({ error: "Invalid actual session duration" }, { status: 400 });
      }
    }
    for (const [sessionId, timestamp] of Object.entries(completedAt)) {
      if (!sessionId || sessionId.length > 200 || typeof timestamp !== "string" || !Number.isFinite(Date.parse(timestamp))) {
        return NextResponse.json({ error: "Invalid session completion timestamp" }, { status: 400 });
      }
    }

    const { data, error } = await supabase.rpc("merge_study_plan_progress", {
      p_plan_id: planId,
      p_completed_session_ids: completedSessionIds,
      p_actual_duration_minutes_by_session: actualDurations,
      p_completed_at_by_session: completedAt,
    });

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ progress: data }, { status: 200 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Failed to sync study progress" }, { status: 500 });
  }
}
