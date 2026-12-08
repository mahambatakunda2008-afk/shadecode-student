import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getVerifiedUser } from "@/lib/supabase/auth-helpers";

export const dynamic = "force-dynamic";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(req) {
  try {
    const { user, error: authError } = await getVerifiedUser(req);
    if (!user) return NextResponse.json({ error: authError || "You need to be signed in." }, { status: 401 });

    const body = await req.json();
    const sessionId = typeof body?.sessionId === "string" ? body.sessionId : "";
    const durationMinutes = Math.max(1, Math.min(120, Math.round(Number(body?.durationMinutes) || 0)));
    const durationSeconds = Math.max(1, Math.min(7200, Math.round(Number(body?.durationSeconds) || durationMinutes * 60)));
    const mode = typeof body?.mode === "string" ? body.mode.slice(0, 40) : "Focus";
    const requestedXp = Math.max(0, Math.min(200, Math.round(Number(body?.xpEarned) || 0)));
    const startedAt = typeof body?.startedAt === "string" && Number.isFinite(Date.parse(body.startedAt))
      ? new Date(body.startedAt).toISOString()
      : null;
    if (!UUID_RE.test(sessionId)) return NextResponse.json({ error: "A valid session ID is required." }, { status: 400 });
    if (!durationMinutes || !durationSeconds) return NextResponse.json({ error: "Invalid duration." }, { status: 400 });

    const supabase = await createSupabaseServerClient();
    const xpEarned = mode === "Short Break" || mode === "Long Break" ? 0 : requestedXp;

    // A stable client-generated ID makes retries safe. Only the first insert
    // earns XP; duplicate completion requests return the existing session.
    const { data: inserted, error: sessionError } = await supabase.from("focus_sessions").upsert({
      user_id: user.id,
      client_session_id: sessionId,
      duration_minutes: durationMinutes,
      duration_seconds: durationSeconds,
      started_at: startedAt,
      completed_at: new Date().toISOString(),
      xp_earned: xpEarned,
      mode,
    }, { onConflict: "user_id,client_session_id", ignoreDuplicates: true })
      .select("id").maybeSingle();

    if (sessionError) return NextResponse.json({ error: sessionError.message }, { status: 500 });
    if (!inserted) return NextResponse.json({ ok: true, persisted: true, duplicate: true, xpAwarded: 0 });

    if (xpEarned > 0) {
      const { data: xpResult, error: xpError } = await supabase.rpc("increment_profile_xp", {
        p_user_id: user.id,
        p_amount: xpEarned,
      });
      if (xpError || !xpResult?.length) {
        console.error("[focus/complete] atomic XP update failed", xpError?.message);
        return NextResponse.json({ ok: true, persisted: true, xpAwarded: 0, warning: "Session saved; XP could not be updated." });
      }
    }

    return NextResponse.json({ ok: true, persisted: true, duplicate: false, xpAwarded: xpEarned });
  } catch (error) {
    console.error("[focus/complete]", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Unable to save focus session." }, { status: 500 });
  }
}
