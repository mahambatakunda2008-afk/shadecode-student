import { NextResponse } from "next/server";
import { createClient, type SupabaseClient, type User } from "@supabase/supabase-js";
import { normalizeLearnerTopic, rememberLearnerSignal } from "@/lib/learn/learnerBrain";

export const dynamic = "force-dynamic";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function admin(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Missing server credentials");
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
}
async function authenticate(request: Request): Promise<{ db: SupabaseClient; user: User } | null> {
  const header = request.headers.get("authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) return null;
  const db = admin();
  const { data: { user }, error } = await db.auth.getUser(token);
  return error || !user ? null : { db, user };
}
async function ownedLesson(db: SupabaseClient, userId: string, lessonId: string) {
  const { data, error } = await db.from("learn_lessons")
    .select("id,subject_id,topic,title").eq("id", lessonId).eq("user_id", userId).maybeSingle();
  return error ? null : data;
}

export async function GET(request: Request) {
  try {
    const auth = await authenticate(request);
    if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const lessonId = new URL(request.url).searchParams.get("lessonId");
    if (!lessonId || !UUID.test(lessonId)) return NextResponse.json({ error: "Invalid lessonId" }, { status: 400 });
    if (!await ownedLesson(auth.db, auth.user.id, lessonId)) return NextResponse.json({ error: "Lesson not found" }, { status: 404 });
    const { data, error } = await auth.db.from("lesson_activity_events")
      .select("event_type,section_id,duration_seconds")
      .eq("user_id", auth.user.id).eq("lesson_id", lessonId);
    if (error) throw error;
    const viewedSections = Array.from(new Set((data || []).filter(row => row.event_type === "section_view" && row.section_id).map(row => row.section_id as string)));
    const timeSpentSeconds = (data || []).reduce((sum, row) => sum + (row.event_type === "reading_time" ? row.duration_seconds || 0 : 0), 0);
    return NextResponse.json({ viewedSections, timeSpentSeconds });
  } catch (error) {
    console.error("[LearnActivity] Read failed:", error);
    return NextResponse.json({ error: "Could not load lesson activity" }, { status: 503 });
  }
}

export async function POST(request: Request) {
  try {
    const auth = await authenticate(request);
    if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const body = await request.json().catch(() => null);
    const lessonId = body?.lessonId;
    const events = Array.isArray(body?.events) ? body.events.slice(0, 40) : [];
    if (!lessonId || !UUID.test(lessonId) || !events.length) return NextResponse.json({ error: "Invalid activity batch" }, { status: 400 });
    const lesson = await ownedLesson(auth.db, auth.user.id, lessonId);
    if (!lesson) return NextResponse.json({ error: "Lesson not found" }, { status: 404 });
    const rows = [];
    for (const event of events) {
      if (!event || !UUID.test(event.clientEventId || "") || !["section_view", "reading_time"].includes(event.type)) continue;
      const occurredAt = typeof event.occurredAt === "string" && Number.isFinite(Date.parse(event.occurredAt)) ? event.occurredAt : new Date().toISOString();
      if (event.type === "section_view") {
        if (typeof event.sectionId !== "string" || !event.sectionId.trim() || event.sectionId.length > 160) continue;
        rows.push({ user_id: auth.user.id, lesson_id: lessonId, client_event_id: event.clientEventId, event_type: "section_view", section_id: event.sectionId, duration_seconds: null, occurred_at: occurredAt });
      } else {
        const seconds = Number(event.durationSeconds);
        if (!Number.isInteger(seconds) || seconds < 1 || seconds > 300) continue;
        rows.push({ user_id: auth.user.id, lesson_id: lessonId, client_event_id: event.clientEventId, event_type: "reading_time", section_id: null, duration_seconds: seconds, occurred_at: occurredAt });
      }
    }
    if (!rows.length) return NextResponse.json({ error: "No valid activity events" }, { status: 400 });
    const { error } = await auth.db.from("lesson_activity_events").upsert(rows, { onConflict: "user_id,client_event_id", ignoreDuplicates: true });
    if (error) throw error;

    // Feed durable activity into the topic-scoped Cortex memory used during
    // lesson generation. The activity ledger remains the source of truth;
    // this projection is best-effort and idempotent per client event.
    try {
      const { data: subject } = await auth.db.from("subjects").select("name")
        .eq("id", lesson.subject_id).eq("user_id", auth.user.id).maybeSingle();
      const subjectName = typeof subject?.name === "string" ? subject.name.trim() : "";
      const topicName = String(lesson.topic ?? lesson.title ?? "").trim();
      if (subjectName && topicName) {
        await Promise.all(rows.map(row => rememberLearnerSignal(auth.db, auth.user.id, {
          subject: subjectName,
          topic: topicName,
          topic_key: normalizeLearnerTopic(subjectName, topicName),
          event_type: row.event_type === "section_view" ? "lesson_section_viewed" : "lesson_reading_time",
          outcome: row.event_type === "section_view" ? "section_viewed" : "reading_" + (row.duration_seconds ?? 0) + "_seconds",
          metadata: {
            eventId: "lesson_activity_" + row.client_event_id,
            lessonId,
            clientEventId: row.client_event_id,
            ...(row.section_id ? { sectionId: row.section_id } : {}),
            ...(row.duration_seconds ? { durationSeconds: row.duration_seconds } : {}),
          },
        })));
      }
    } catch (memoryError) {
      console.warn("[LearnActivity] Cortex memory projection skipped:", memoryError);
    }
    return NextResponse.json({ ok: true, accepted: rows.length });
  } catch (error) {
    console.error("[LearnActivity] Write failed:", error);
    return NextResponse.json({ error: "Could not save lesson activity", retryable: true }, { status: 503 });
  }
}
