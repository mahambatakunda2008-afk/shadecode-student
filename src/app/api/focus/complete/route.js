import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getVerifiedUser } from "@/lib/supabase/auth-helpers";

export const dynamic = "force-dynamic";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VALID_MODES = new Set(["25 min", "5 min", "15 min", "45 min", "Custom", "Focus", "Short Break", "Long Break"]);

export async function POST(req) {
  try {
    const { user, error: authError } = await getVerifiedUser(req);
    if (!user) {
      return NextResponse.json({ error: authError || "You need to be signed in." }, { status: 401 });
    }

    const body = await req.json();
    const sessionId = typeof body?.sessionId === "string" ? body.sessionId : "";
    const durationMinutes = Number(body?.durationMinutes);
    const durationSeconds = Number(body?.durationSeconds);
    const mode = typeof body?.mode === "string" ? body.mode.trim() : "Focus";
    const startedAt = typeof body?.startedAt === "string" && Number.isFinite(Date.parse(body.startedAt))
      ? new Date(body.startedAt).toISOString()
      : null;

    if (!UUID_RE.test(sessionId)) {
      return NextResponse.json({ error: "A valid session ID is required." }, { status: 400 });
    }
    if (!Number.isInteger(durationMinutes) || durationMinutes < 1 || durationMinutes > 120) {
      return NextResponse.json({ error: "Duration must be between 1 and 120 minutes." }, { status: 400 });
    }
    if (!Number.isInteger(durationSeconds) || durationSeconds < 1 || durationSeconds > 7200) {
      return NextResponse.json({ error: "Duration must be between 1 and 7200 seconds." }, { status: 400 });
    }
    if (!VALID_MODES.has(mode)) {
      return NextResponse.json({ error: "Invalid focus session mode." }, { status: 400 });
    }

    if (!startedAt) {
      return NextResponse.json({ error: "A valid session start time is required." }, { status: 400 });
    }

    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.rpc("complete_focus_session", {
      p_client_session_id: sessionId,
      p_duration_minutes: durationMinutes,
      p_duration_seconds: durationSeconds,
      p_started_at: startedAt,
      p_mode: mode,
    });

    if (error) {
      if (error.message === "Account is frozen") {
        return NextResponse.json({ error: "Account is frozen.", code: "ACCOUNT_FROZEN" }, { status: 423 });
      }
      console.error("[focus/complete] atomic completion failed", error.message);
      return NextResponse.json({ error: "Unable to save focus session. It remains queued for retry." }, { status: 500 });
    }

    return NextResponse.json(data);
  } catch (error) {
    console.error("[focus/complete]", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Unable to save focus session." },
      { status: 500 },
    );
  }
}
