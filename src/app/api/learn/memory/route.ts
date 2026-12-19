import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { buildLearnerBrainContext, normalizeLearnerTopic, rememberLearnerSignalWithResult } from "@/lib/learn/learnerBrain";
import { resolveLearnerSubject } from "@/lib/academic/subjectAccess";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim();
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!token || !url || !key) {
      return NextResponse.json({ context: "", available: false }, { status: token ? 503 : 401 });
    }

    const supabase = createClient(url, key, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data: { user }, error } = await supabase.auth.getUser(token);
    if (error || !user) return NextResponse.json({ context: "", available: false }, { status: 401 });

    const params = new URL(req.url).searchParams;
    const subject = (params.get("subject") ?? "").slice(0, 120);
    const topic = (params.get("topic") ?? "").slice(0, 240);
    if (!subject || !topic) {
      return NextResponse.json({ error: "Subject and topic are required." }, { status: 400 });
    }

    const subjectAccess = await resolveLearnerSubject(supabase, user.id, subject);
    if (!subjectAccess.ok) {
      return NextResponse.json({ error: subjectAccess.error, code: "SUBJECT_NOT_ALLOWED" }, { status: subjectAccess.status });
    }

    const context = await buildLearnerBrainContext(supabase, user.id, subjectAccess.subject, topic);
    return NextResponse.json({ context, available: Boolean(context) }, {
      headers: { "Cache-Control": "private, no-store, max-age=0" },
    });
  } catch {
    return NextResponse.json({ context: "", available: false }, { status: 503 });
  }
}


export async function POST(req: Request) {
  try {
    const sessionClient = await createSupabaseServerClient();
    const { data: { user }, error: authError } = await sessionClient.auth.getUser();
    if (authError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const allowedTypes = new Set(["lesson_opened", "lesson_checkin", "lesson_section_viewed", "lesson_reading_time"]);
    if (!body || typeof body.eventType !== "string" || !allowedTypes.has(body.eventType)) {
      return NextResponse.json({ error: "Unsupported learner memory event." }, { status: 400 });
    }
    const subject = typeof body.subject === "string" ? body.subject.trim().slice(0, 120) : "";
    const topic = typeof body.topic === "string" ? body.topic.trim().slice(0, 240) : "";
    const eventId = typeof body.eventId === "string" && /^le_[a-f0-9]{32}$/.test(body.eventId) ? body.eventId : "";
    const metadata = body.metadata && typeof body.metadata === "object" && !Array.isArray(body.metadata) ? body.metadata as Record<string, unknown> : {};
    if (body.eventType !== "lesson_opened" && !eventId) return NextResponse.json({ error: "A canonical event identity is required." }, { status: 400 });
    if (!subject || !topic) return NextResponse.json({ error: "Subject and topic are required." }, { status: 400 });

    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) return NextResponse.json({ accepted: false }, { status: 503 });
    const admin = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
    const subjectAccess = await resolveLearnerSubject(admin, user.id, subject);
    if (!subjectAccess.ok) {
      return NextResponse.json({ error: subjectAccess.error, code: "SUBJECT_NOT_ALLOWED" }, { status: subjectAccess.status });
    }
    const accepted = await rememberLearnerSignalWithResult(admin, user.id, {
      subject: subjectAccess.subject,
      topic,
      topic_key: normalizeLearnerTopic(subjectAccess.subject, topic),
      event_type: body.eventType,
      outcome: body.eventType === "lesson_checkin" ? "self_reported:" + String(metadata.understanding ?? "unspecified").slice(0, 30) : body.eventType === "lesson_section_viewed" ? "section_viewed" : body.eventType === "lesson_reading_time" ? "active_reading" : "opened",
      metadata: {
        source: "lesson_activity",
        ...(eventId ? { eventId } : {}),
        ...(body.eventType === "lesson_checkin" && ["explain", "apply", "review"].includes(String(metadata.understanding)) ? { understanding: metadata.understanding, selfReported: true } : {}),
        ...(body.eventType === "lesson_section_viewed" && typeof metadata.sectionId === "string" ? { sectionId: metadata.sectionId.slice(0, 160) } : {}),
        ...(body.eventType === "lesson_reading_time" && typeof metadata.durationSeconds === "number" && Number.isFinite(metadata.durationSeconds) ? { durationSeconds: Math.max(0, Math.min(300, Math.round(metadata.durationSeconds))) } : {}),
      },
    });
    return NextResponse.json({ accepted }, { status: accepted ? 202 : 503 });
  } catch {
    return NextResponse.json({ accepted: false }, { status: 503 });
  }
}
