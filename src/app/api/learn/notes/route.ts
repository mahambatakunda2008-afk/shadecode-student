import { NextResponse } from "next/server";
import { createClient as createSupabaseClient, type SupabaseClient, type User } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_NOTE_BYTES = 200_000;

function getAdmin(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Missing Supabase server credentials.");
  return createSupabaseClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
}

async function authenticate(req: Request): Promise<{ supabase: SupabaseClient; user: User } | null> {
  const header = req.headers.get("authorization");
  const token = header?.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) return null;
  const supabase = getAdmin();
  const { data: { user }, error } = await supabase.auth.getUser(token);
  return error || !user ? null : { supabase, user };
}

async function ownedLesson(supabase: SupabaseClient, userId: string, lessonId: string): Promise<boolean> {
  const { data, error } = await supabase.from("learn_lessons")
    .select("id").eq("id", lessonId).eq("user_id", userId).maybeSingle();
  return !error && Boolean(data?.id);
}

function validLessonId(value: unknown): value is string {
  return typeof value === "string" && UUID_RE.test(value);
}

export async function GET(req: Request) {
  try {
    const auth = await authenticate(req);
    if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const lessonId = new URL(req.url).searchParams.get("lessonId");
    if (!validLessonId(lessonId)) return NextResponse.json({ error: "Invalid lessonId" }, { status: 400 });
    if (!await ownedLesson(auth.supabase, auth.user.id, lessonId)) {
      return NextResponse.json({ error: "Lesson not found" }, { status: 404 });
    }
    const { data, error } = await auth.supabase.from("lesson_notes")
      .select("content,updated_at").eq("user_id", auth.user.id).eq("lesson_id", lessonId).maybeSingle();
    if (error) {
      console.error("[LearnNotes] Read failed:", error.message);
      return NextResponse.json({ error: "Could not load lesson notes" }, { status: 503 });
    }
    return NextResponse.json({
      note: data ? { content: data.content, savedAt: data.updated_at } : null,
    });
  } catch (error) {
    console.error("[LearnNotes] Read failed:", error);
    return NextResponse.json({ error: "Could not load lesson notes" }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  try {
    const auth = await authenticate(req);
    if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const body = await req.json().catch(() => null);
    const lessonId = body?.lessonId;
    const content = body?.content;
    const savedAt = body?.savedAt;
    if (!validLessonId(lessonId) || typeof content !== "string" ||
        new TextEncoder().encode(content).byteLength > MAX_NOTE_BYTES ||
        typeof savedAt !== "string" || !Number.isFinite(Date.parse(savedAt))) {
      return NextResponse.json({ error: "Invalid lesson notes payload" }, { status: 400 });
    }
    if (!await ownedLesson(auth.supabase, auth.user.id, lessonId)) {
      return NextResponse.json({ error: "Lesson not found" }, { status: 404 });
    }

    const { data: existing, error: readError } = await auth.supabase.from("lesson_notes")
      .select("content,updated_at").eq("user_id", auth.user.id).eq("lesson_id", lessonId).maybeSingle();
    if (readError) {
      console.error("[LearnNotes] Conflict check failed:", readError.message);
      return NextResponse.json({ error: "Could not save lesson notes" }, { status: 503 });
    }
    if (existing && Date.parse(existing.updated_at) >= Date.parse(savedAt)) {
      return NextResponse.json({ note: { content: existing.content, savedAt: existing.updated_at }, staleWrite: true });
    }

    const { data, error } = await auth.supabase.from("lesson_notes").upsert({
      user_id: auth.user.id,
      lesson_id: lessonId,
      content,
      updated_at: savedAt,
    }, { onConflict: "user_id,lesson_id" }).select("content,updated_at").single();
    if (error || !data) {
      console.error("[LearnNotes] Save failed:", error?.message);
      return NextResponse.json({ error: "Could not save lesson notes" }, { status: 503 });
    }
    return NextResponse.json({ note: { content: data.content, savedAt: data.updated_at } });
  } catch (error) {
    console.error("[LearnNotes] Save failed:", error);
    return NextResponse.json({ error: "Could not save lesson notes" }, { status: 500 });
  }
}
