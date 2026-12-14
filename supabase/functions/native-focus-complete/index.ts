import { createClient } from "npm:@supabase/supabase-js@2";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

Deno.serve(async (request: Request) => {
  if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);

  const authorization = request.headers.get("authorization") ?? "";
  const token = authorization.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  if (!token) return json({ error: "You need to be signed in." }, 401);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!supabaseUrl || !anonKey) return json({ error: "Focus service is not configured." }, 503);

  const supabase = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });

  try {
    const { data: { user }, error: authError } = await supabase.auth.getUser(token);
    if (authError || !user) return json({ error: "Invalid or expired session." }, 401);

    const body = await request.json().catch(() => null);
    const sessionId = typeof body?.sessionId === "string" ? body.sessionId : "";
    if (!UUID_RE.test(sessionId)) return json({ error: "A valid focus session ID is required." }, 400);

    const durationMinutes = Math.max(1, Math.min(120, Math.round(Number(body?.durationMinutes) || 0)));
    const durationSeconds = Math.max(1, Math.min(7200, Math.round(Number(body?.durationSeconds) || durationMinutes * 60)));
    if (!durationMinutes || !durationSeconds) return json({ error: "Invalid duration." }, 400);

    const mode = typeof body?.mode === "string" ? body.mode.slice(0, 40) : "Focus";
    const requestedXp = Math.max(0, Math.min(200, Math.round(Number(body?.xpEarned) || 0)));
    const startedAt = typeof body?.startedAt === "string" && Number.isFinite(Date.parse(body.startedAt))
      ? new Date(body.startedAt).toISOString()
      : null;
    const xpEarned = mode === "Short Break" || mode === "Long Break" ? 0 : requestedXp;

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

    if (sessionError) {
      console.error("[native-focus-complete] session insert failed:", sessionError);
      return json({ error: "Could not save this focus session." }, 500);
    }
    if (!inserted) return json({ ok: true, persisted: true, duplicate: true, xpAwarded: 0 });

    if (xpEarned > 0) {
      const { data: xpResult, error: xpError } = await supabase.rpc("increment_profile_xp", {
        p_user_id: user.id,
        p_amount: xpEarned,
      });
      if (xpError || !xpResult?.length) {
        console.error("[native-focus-complete] atomic XP update failed:", xpError);
        return json({ ok: true, persisted: true, duplicate: false, xpAwarded: 0, warning: "Session saved; XP could not be updated." });
      }
    }

    return json({ ok: true, persisted: true, duplicate: false, xpAwarded: xpEarned });
  } catch (error) {
    console.error("[native-focus-complete]", error);
    return json({ error: error instanceof Error ? error.message : "Unable to save focus session." }, 500);
  }
});
