import { createClient } from "npm:@supabase/supabase-js@2.103.3";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const corsHeaders = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, apikey, content-type",
  "access-control-allow-methods": "POST, OPTIONS",
  "cache-control": "no-store",
  "content-type": "application/json; charset=utf-8",
};
function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}
const clean = (value: unknown, max: number) =>
  typeof value === "string" ? value.trim().replace(/[\u0000-\u001f]/g, "").slice(0, max) : "";

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);

  const token = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  if (!token) return json({ error: "Sign in to sync this practice activity." }, 401);

  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anonKey || !serviceKey) return json({ error: "Past-paper activity service is not configured." }, 503);

  const authClient = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: { user }, error: authError } = await authClient.auth.getUser(token);
  if (authError || !user) return json({ error: "Your session is invalid or expired." }, 401);

  const body = await request.json().catch(() => null);
  const eventId = clean(body?.eventId, 64);
  const paperId = clean(body?.paperId, 64);
  if (!UUID_RE.test(eventId) || !UUID_RE.test(paperId)) {
    return json({ error: "A valid event ID and catalogue paper ID are required." }, 400);
  }
  const durationSeconds = Math.max(0, Math.min(14_400, Math.round(Number(body?.durationSeconds) || 0)));

  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  try {
    const { data: paper, error: paperError } = await admin
      .from("past_papers")
      .select("id,syllabus_id,level,session,year,paper_number,variant,kind")
      .eq("id", paperId)
      .maybeSingle();
    if (paperError) throw paperError;
    if (!paper || !["qp", "question_paper", "question-paper"].includes(String(paper.kind).toLowerCase())) {
      return json({ error: "This catalogue item is not a verified question-paper record." }, 404);
    }
    const { data: syllabus, error: syllabusError } = await admin
      .from("syllabi")
      .select("subject,board")
      .eq("id", paper.syllabus_id)
      .maybeSingle();
    if (syllabusError) throw syllabusError;
    if (!syllabus) return json({ error: "The paper's syllabus record could not be verified." }, 409);

    const { error: insertError } = await admin.from("learner_brain_events").insert({
      user_id: user.id,
      subject: clean(syllabus.subject, 120),
      topic: "Full paper practice",
      topic_key: "past-paper:" + paper.id,
      event_type: "past_paper_completed",
      outcome: "completed_unmarked",
      difficulty: "medium",
      metadata: {
        event_id: eventId,
        paper_id: paper.id,
        syllabus_id: paper.syllabus_id,
        board: clean(syllabus.board, 80),
        level: clean(paper.level, 40),
        session: clean(paper.session, 40),
        year: Number(paper.year),
        paper_number: Number(paper.paper_number),
        variant: Number(paper.variant),
        duration_seconds: durationSeconds,
        score_status: "unmarked",
        evidence_class: "practice_activity",
      },
    });
    if (insertError?.code === "23505") {
      return json({ ok: true, persisted: true, duplicate: true, scored: false });
    }
    if (insertError) throw insertError;
    return json({ ok: true, persisted: true, duplicate: false, scored: false });
  } catch (error) {
    console.error("[native-past-paper-activity]", error);
    return json({ error: "Could not sync this practice activity. It remains saved on this device." }, 500);
  }
});
