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
  const topicKey = `${normalize(subject)}|${normalize(topic)}`.slice(0, 240);
  const current = (topicRows.length ? topicRows : rows.filter((row) =>
    `${normalize(String(row.subject ?? ""))}|${normalize(String(row.topic ?? ""))}` === topicKey,
  )).slice(0, 100);
  if (rows.length === 0 && current.length === 0) return "";
  const recentTopics = [...new Map(rows.filter((row) => row.event_type === "request")
    .map((row) => [`${normalize(String(row.subject))}|${normalize(String(row.topic))}`, row])).values()].slice(0, 8);
  const checkpoints = current.filter((row) => row.event_type === "checkpoint_answered");
  const attemptsSeen = new Set<string>();
  const attempts = checkpoints.flatMap((row) => {
    const meta = row.metadata && typeof row.metadata === "object" ? row.metadata : {};
    const id = typeof meta.attemptId === "string" ? meta.attemptId : "";
    const score = meta.score;
    if (!id || attemptsSeen.has(id) || typeof score !== "number" || !Number.isFinite(score) || score < 0 || score > 100) return [];
    attemptsSeen.add(id);
    return [{ id, score, createdAt: String(row.created_at ?? "") }];
  }).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const average = (values: typeof attempts) => values.length
    ? values.reduce((sum, item) => sum + item.score, 0) / values.length : 0;
  const trendRecent = attempts.slice(-3);
  const recentAverage = Math.round(average(trendRecent));
  const change = attempts.length >= 3 ? Math.round(average(trendRecent) - average(attempts.slice(0, 2))) : null;
  const trend = attempts.length < 3 ? "insufficient"
    : (change ?? 0) >= 12 ? "improving"
    : recentAverage < 60 ? "persistent_support_needed"
    : recentAverage >= 80 ? "consistently_strong" : "mixed";
  const directive = attempts.length < 3 ? "collect_evidence"
    : recentAverage < 60 ? "reteach_and_scaffold"
    : recentAverage < 80 || trend === "mixed" ? "targeted_practice" : "spaced_recheck";
  const wrongGroups = new Map<string, { attempts: Set<string>; stems: Set<string>; option: string; examples: string[] }>();
  for (const row of checkpoints) {
    const meta = row.metadata && typeof row.metadata === "object" ? row.metadata : {};
    const attemptId = typeof meta.attemptId === "string" ? meta.attemptId : "";
    const choices = Array.isArray(meta.wrongChoices) ? meta.wrongChoices : [];
    if (!attemptId) continue;
    for (const raw of choices) {
      if (!raw || typeof raw !== "object") continue;
      const choice = raw as Record<string, unknown>;
      const option = typeof choice.selectedOption === "string" ? choice.selectedOption.trim() : "";
      const stem = typeof choice.question === "string" ? choice.question.trim() : "";
      const key = normalize(option);
      const stemKey = normalize(stem);
      if (!key || !stemKey || key.length < 3 || stemKey.length < 8) continue;
      const group = wrongGroups.get(key) ?? { attempts: new Set<string>(), stems: new Set<string>(), option, examples: [] };
      group.attempts.add(attemptId); group.stems.add(stemKey);
      if (group.examples.length < 2 && !group.examples.includes(stem)) group.examples.push(stem.slice(0, 120));
      wrongGroups.set(key, group);
    }
  }
  const repeatedWrong = [...wrongGroups.values()]
    .filter((group) => group.attempts.size >= 2 && group.stems.size >= 2)
    .map((group) => ({ option: group.option.slice(0, 100), attempts: group.attempts.size, examples: group.examples }))
    .sort((a, b) => b.attempts - a.attempts).slice(0, 2);
  const latestCheckIn = current.find((row) => row.event_type === "lesson_checkin");
  const baseline = current.filter((row) => row.event_type === "baseline_topic_snapshot").slice(0, 2);
  const history = current.filter((row) =>
    !["lesson_section_viewed", "lesson_reading_time", "lesson_checkin"].includes(String(row.event_type))).slice(0, 8);
  const viewed = new Set(current.filter((row) => row.event_type === "lesson_section_viewed")
    .map((row) => String(row.metadata?.sectionId ?? ""))).size;
  const readingSeconds = current.filter((row) => row.event_type === "lesson_reading_time")
    .reduce((sum, row) => sum + (typeof row.metadata?.durationSeconds === "number"
      ? Math.max(0, Math.min(300, row.metadata.durationSeconds)) : 0), 0);
  const demonstrated = checkpoints.slice(0, 3);
  return [
    "LEARNER MEMORY (private to this signed-in learner; signals from their other devices):",
    history.length ? "Recent topic history: " + history.map((row) => row.event_type + (row.outcome ? " (" + row.outcome + ")" : "")).join("; ") + "." : "No other recent topic events are recorded.",
    baseline.length ? `Baseline topic snapshot: ${baseline.map((row) => {
      const score = typeof row.metadata?.score === "number" && Number.isFinite(row.metadata.score) ? Math.round(row.metadata.score) : null;
      return score === null ? "score unavailable" : `${score}%`;
    }).join("; ")}. This is initial evidence from one bounded diagnostic, not a trend or proof of mastery. Verify with a fresh independent question.` : "",
    demonstrated.length ? `Recent demonstrated quiz evidence: ${demonstrated.map((row) => {
      const score = typeof row.metadata?.score === "number" && Number.isFinite(row.metadata.score) ? `, score ${Math.round(row.metadata.score)}%` : "";
      return `${row.outcome || "recorded"}${score}`;
    }).join("; ")}. Treat each as evidence from one quiz, not proof of lasting mastery.` : "",
    trend !== "insufficient" ? `Longitudinal quiz signal across ${attempts.length} distinct attempts: ${trend.replaceAll("_", " ")}; recent average ${recentAverage}%${change === null ? "" : `, change ${change >= 0 ? "+" : ""}${change} percentage points versus the first two attempts`}. This is a provisional performance trend, not proof of retention or mastery.` : "",
    repeatedWrong.length ? `Repeated wrong-choice signal (not a confirmed misconception): ${repeatedWrong.map((item) => `selected “${item.option}” in ${item.attempts} separate attempts; example question stems: ${item.examples.join(" / ")}`).join("; ")}. Verify the learner’s reasoning with a fresh diagnostic question before assigning a cause.` : "",
    latestCheckIn ? `Latest learner self-check: ${String(latestCheckIn.metadata?.understanding ?? latestCheckIn.outcome ?? "unspecified")}. This is self-reported and should guide support or a follow-up question, never mastery.` : "",
    viewed > 0 || readingSeconds > 0 ? `Lesson engagement: ${viewed} distinct sections viewed; ${Math.round(readingSeconds / 60)} minutes of active reading recorded. Use this only as exposure/engagement context, not proof of understanding.` : "",
    recentTopics.length ? `Recently requested topics: ${recentTopics.map((row: any) => `${String(row.subject)}: ${String(row.topic)}`).join(" | ")}.` : "",
    `Deterministic next teaching action: ${directive}. Apply the corresponding structure below, not just tone.`,
    "Personalization rules: use verified checkpoint outcomes to choose explanation depth and practice; self-checks and engagement may guide support but are not mastery evidence; revisit weak evidence with a fresh question; treat strong results as provisional until reinforced across sessions; never infer mastery from requests or lesson opens; do not reveal or invent personal details; never let memory override factual accuracy or the requested syllabus.",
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
      let body: Record<string, unknown> | null;
      try { body = await readBody(request); } catch { return json({ error: "Request body must be valid JSON." }, 400); }
      if (!body) return json({ error: "Request body is missing or too large." }, 413);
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
      if (error?.code === "23505" && eventId) return json({ accepted: true, duplicate: true }, 202);
      if (error) throw new Error("learner_memory_write_failed");
      return json({ accepted: true }, 202);
    }
    return json({ error: "Method not allowed." }, 405);
  } catch (error) {
    console.error("[native-learn-memory]", error instanceof Error ? error.message : "unknown");
    return json({ error: "Learner memory is temporarily unavailable.", context: "", available: false }, 503);
  }
});

Deno.serve((request) => request.method === "OPTIONS"
  ? new Response("ok", { headers: corsHeaders })
  : handler(request));
