import { withSupabase } from "npm:@supabase/server@1";

const corsHeaders = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, apikey, content-type",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "cache-control": "private, no-store, max-age=0",
  "content-type": "application/json; charset=utf-8",
};
const EVENT_TYPES = new Set([
  "lesson_opened",
  "lesson_checkin",
  "lesson_section_viewed",
  "lesson_reading_time",
]);
const UUID_EVENT_RE = /^le_[a-f0-9]{32}$/;
const clean = (value: unknown, max: number) =>
  typeof value === "string" ? value.replace(/\u0000/g, "").trim().slice(0, max) : "";
const normalize = (value: string) => value.normalize("NFKC").toLocaleLowerCase("en")
  .replace(/[^\p{L}\p{N}]+/gu, " ").replace(/\s+/g, " ").trim();
const aliases: Record<string, string> = {
  maths: "mathematics", math: "mathematics", computing: "computer science",
  computers: "computer science", cs: "computer science", programming: "computer science",
};
const subjectKey = (value: string) => aliases[normalize(value)] ?? normalize(value);
async function readBody(request: Request): Promise<Record<string, unknown> | null> {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > 12_000) return null;
  if (!request.body) return null;
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > 12_000) { await reader.cancel(); return null; }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  const parsed = JSON.parse(new TextDecoder().decode(bytes));
  return parsed && typeof parsed === "object" && !Array.isArray(parsed)
    ? parsed as Record<string, unknown> : null;
}
function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}
async function resolveSubject(admin: any, userId: string, requested: string) {
  const { data: profile, error: profileError } = await admin.from("profiles")
    .select("subjects,onboarding_completed").eq("id", userId).maybeSingle();
  if (profileError) throw new Error("subject_access_unavailable");
  const allowed = Array.isArray(profile?.subjects)
    ? profile.subjects.filter((item: unknown): item is string => typeof item === "string")
    : [];
  if (!allowed.length) return { ok: false as const, status: 409, error: "Choose your academic subjects in onboarding first." };
  const match = allowed.find((item: string) => subjectKey(item) === subjectKey(requested));
  if (!match || subjectKey(match) === "general") {
    return { ok: false as const, status: 403, error: "This subject is not configured for your learner account." };
  }
  const { data: rows, error } = await admin.from("subjects").select("id,name").eq("user_id", userId);
  if (error) throw new Error("subject_lookup_unavailable");
  const row = (rows ?? []).find((item: any) => subjectKey(String(item.name ?? "")) === subjectKey(match));
  if (!row) return { ok: false as const, status: 403, error: "The selected subject is unavailable for this learner." };
  return { ok: true as const, subject: match, subjectId: row.id };
}
function buildContext(rows: any[], topicRows: any[], subject: string, topic: string) {
  const current = topicRows.length ? topicRows : rows.filter((row) =>
    normalize(String(row.subject ?? "")) === normalize(subject) &&
    normalize(String(row.topic ?? "")) === normalize(topic));
  if (!rows.length && !current.length) return "";
  const history = current.filter((row) =>
    !["lesson_section_viewed", "lesson_reading_time", "lesson_checkin"].includes(String(row.event_type)))
    .slice(0, 8);
  const recentTopics = [...new Map(rows.filter((row) => row.event_type === "request")
    .map((row) => [normalize(String(row.subject)) + "|" + normalize(String(row.topic)), row])).values()].slice(0, 8);
  const checkpoints = current.filter((row) => row.event_type === "checkpoint_answered");
  const seen = new Set<string>();
  const attempts = checkpoints.flatMap((row) => {
    const meta = row.metadata && typeof row.metadata === "object" ? row.metadata : {};
    const id = typeof meta.attemptId === "string" ? meta.attemptId : "";
    const score = meta.score;
    if (!id || seen.has(id) || typeof score !== "number" || !Number.isFinite(score) || score < 0 || score > 100) return [];
    seen.add(id); return [{ id, score, at: String(row.created_at ?? "") }];
  }).sort((a, b) => a.at.localeCompare(b.at));
  const recent = attempts.slice(-3);
  const average = recent.length ? Math.round(recent.reduce((sum, item) => sum + item.score, 0) / recent.length) : 0;
  const directive = attempts.length < 3 ? "collect_evidence" : average < 60 ? "reteach_and_scaffold" : average < 80 ? "targeted_practice" : "spaced_recheck";
  const checkin = current.find((row) => row.event_type === "lesson_checkin");
  const viewed = new Set(current.filter((row) => row.event_type === "lesson_section_viewed")
    .map((row) => String(row.metadata?.sectionId ?? ""))).size;
  const readingSeconds = current.filter((row) => row.event_type === "lesson_reading_time")
    .reduce((sum, row) => sum + (typeof row.metadata?.durationSeconds === "number"
      ? Math.max(0, Math.min(300, row.metadata.durationSeconds)) : 0), 0);
  return [
    "LEARNER MEMORY (private to this signed-in learner; signals from their other devices):",
    history.length ? "Recent topic history: " + history.map((row) => row.event_type + (row.outcome ? " (" + row.outcome + ")" : "")).join("; ") + "." : "No other recent topic events are recorded.",
    attempts.length ? `Longitudinal quiz signal across ${attempts.length} distinct attempts: ${average}% recent average. This is provisional evidence, not proof of mastery.` : "",
    checkin ? `Latest learner self-check: ${String(checkin.metadata?.understanding ?? checkin.outcome ?? "unspecified")}. Self-reported; use for support, not mastery.` : "",
    viewed || readingSeconds ? `Lesson engagement: ${viewed} distinct sections viewed; ${Math.round(readingSeconds / 60)} minutes of active reading. Exposure is not understanding.` : "",
    recentTopics.length ? "Recently requested topics: " + recentTopics.map((row: any) => `${row.subject}: ${row.topic}`).join(" | ") + "." : "",
    `Deterministic next teaching action: ${directive}. Apply the corresponding teaching structure.`,
    "Personalization rules: use verified quiz outcomes to choose explanation depth and practice; self-checks and engagement are not mastery evidence; revisit weak evidence with a fresh question; never let memory override factual accuracy or the requested syllabus.",
  ].filter(Boolean).join("\n").slice(0, 1800);
}

const handler = withSupabase({ auth: "user" }, async (request, ctx) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const { data: { user }, error: authError } = await ctx.supabase.auth.getUser();
  if (authError || !user || user.is_anonymous) return json({ error: "Unauthorized", context: "", available: false }, 401);
  const admin = ctx.supabaseAdmin;
  try {
    if (request.method === "GET") {
      const params = new URL(request.url).searchParams;
      const subject = clean(params.get("subject"), 120);
      const topic = clean(params.get("topic"), 240);
      if (!subject || !topic) return json({ error: "Subject and topic are required.", context: "", available: false }, 400);
      const access = await resolveSubject(admin, user.id, subject);
      if (!access.ok) return json({ error: access.error, code: "SUBJECT_NOT_ALLOWED", context: "", available: false }, access.status);
      const topicKey = `${normalize(access.subject)}|${normalize(topic)}`.slice(0, 240);
      const [recent, targeted] = await Promise.all([
        admin.from("learner_brain_events").select("subject,topic,event_type,outcome,difficulty,metadata,created_at")
          .eq("user_id", user.id).order("created_at", { ascending: false }).limit(40),
        admin.from("learner_brain_events").select("subject,topic,event_type,outcome,difficulty,metadata,created_at")
          .eq("user_id", user.id).eq("topic_key", topicKey).order("created_at", { ascending: false }).limit(100),
      ]);
      if (recent.error || targeted.error) throw new Error("learner_memory_read_failed");
      const context = buildContext(recent.data ?? [], targeted.data ?? [], access.subject, topic);
      return json({ context, available: Boolean(context) });
    }
    if (request.method === "POST") {
      let body: Record<string, unknown> | null;\n      try { body = await readBody(request); } catch { return json({ error: "Request body must be valid JSON." }, 400); }\n      if (!body) return json({ error: "Request body is missing or too large." }, 413);
      if (!body || typeof body.eventType !== "string" || !EVENT_TYPES.has(body.eventType)) {
        return json({ error: "Unsupported learner memory event." }, 400);
      }
      const subject = clean(body.subject, 120);
      const topic = clean(body.topic, 240);
      const eventId = typeof body.eventId === "string" && UUID_EVENT_RE.test(body.eventId) ? body.eventId : "";
      const metadata = body.metadata && typeof body.metadata === "object" && !Array.isArray(body.metadata)
        ? body.metadata as Record<string, unknown> : {};
      if (body.eventType !== "lesson_opened" && !eventId) return json({ error: "A canonical event identity is required." }, 400);
      if (!subject || !topic) return json({ error: "Subject and topic are required." }, 400);
      const access = await resolveSubject(admin, user.id, subject);
      if (!access.ok) return json({ error: access.error, code: "SUBJECT_NOT_ALLOWED" }, access.status);
      if (eventId) {
        const { data: existing, error } = await admin.from("learner_brain_events")
          .select("id").eq("user_id", user.id).contains("metadata", { eventId }).limit(1).maybeSingle();
        if (error) throw new Error("learner_memory_idempotency_check_failed");
        if (existing?.id) return json({ accepted: true, duplicate: true }, 202);
      }
      const understanding = ["explain", "apply", "review"].includes(String(metadata.understanding))
        ? String(metadata.understanding) : "unspecified";
      const outcome = body.eventType === "lesson_checkin" ? "self_reported:" + understanding
        : body.eventType === "lesson_section_viewed" ? "section_viewed"
        : body.eventType === "lesson_reading_time" ? "active_reading" : "opened";
      const safeMetadata: Record<string, unknown> = { source: "lesson_activity", ...(eventId ? { eventId } : {}) };
      if (body.eventType === "lesson_checkin" && understanding !== "unspecified") {
        safeMetadata.understanding = understanding; safeMetadata.selfReported = true;
      }
      if (body.eventType === "lesson_section_viewed" && typeof metadata.sectionId === "string") {
        safeMetadata.sectionId = clean(metadata.sectionId, 160);
      }
      if (body.eventType === "lesson_reading_time" && typeof metadata.durationSeconds === "number" && Number.isFinite(metadata.durationSeconds)) {
        safeMetadata.durationSeconds = Math.max(0, Math.min(300, Math.round(metadata.durationSeconds)));
      }
      const { error } = await admin.from("learner_brain_events").insert({
        user_id: user.id, subject: access.subject, topic,
        topic_key: `${normalize(access.subject)}|${normalize(topic)}`.slice(0, 240),
        event_type: body.eventType, outcome, difficulty: "medium", metadata: safeMetadata,
      });
      if (error) throw new Error("learner_memory_write_failed");
      return json({ accepted: true }, 202);
    }
    return json({ error: "Method not allowed." }, 405);
  } catch (error) {
    console.error("[native-learn-memory]", error instanceof Error ? error.message : "unknown");
    return json({ error: "Learner memory is temporarily unavailable.", context: "", available: false }, 503);
  }
});

Deno.serve((request) => request.method === "OPTIONS"\n  ? new Response("ok", { headers: corsHeaders })\n  : handler(request));
