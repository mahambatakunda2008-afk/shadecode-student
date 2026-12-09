import { NextResponse } from "next/server";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { applyRateLimit, aiEndpointLimiter } from "@/lib/rate-limit/limiter";
import { buildEngineQuiz } from "@/lib/exam/engine/quiz";
import { resolveBaselineGeneratorTopic } from "@/lib/learner/baseline/coverage";

export const dynamic = "force-dynamic";

const PILOT_SYLLABUS = "cambridge-9702";
const ASSESSMENT_VERSION = "baseline-cambridge-9702-v1";
const TOPICS = [
  "Kinematics",
  "Dynamics",
  "Work, energy and power",
  "Deformation of solids",
  "Waves",
  "Scalars and vectors",
  "Circular motion",
  "Temperature",
  "Radioactive decay",
  "Practical skills: uncertainty and measurements",
] as const;

function bearer(req: Request) {
  const value = req.headers.get("authorization");
  return value?.startsWith("Bearer ") ? value.slice(7).trim() || null : null;
}

function uuid(value: unknown): value is string {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function publicQuestion(item: Record<string, unknown>) {
  const { correctIndex: _correctIndex, explanation: _explanation, ...question } = item;
  return question;
}

export async function POST(req: Request) {
  try {
    const limited = await applyRateLimit(req, aiEndpointLimiter);
    if (limited) return limited;

    const token = bearer(req);
    if (!token) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !serviceKey) {
      return NextResponse.json({ error: "Assessment storage is unavailable." }, { status: 503 });
    }

    const admin = createClientAsAdmin(url, serviceKey);
    const { data: { user }, error: authError } = await admin.auth.getUser(token);
    if (authError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const body = await req.json().catch(() => null);
    const subjectId = body?.subjectId;
    const syllabusId = body?.syllabusId;
    if (!uuid(subjectId) || syllabusId !== PILOT_SYLLABUS) {
      return NextResponse.json({
        error: "This baseline pilot is not available for the selected subject or syllabus yet.",
        code: "BASELINE_COVERAGE_UNAVAILABLE",
      }, { status: 422 });
    }

    const { data: subject, error: subjectError } = await admin.from("subjects")
      .select("id,name")
      .eq("id", subjectId)
      .eq("user_id", user.id)
      .maybeSingle();
    if (subjectError) {
      console.error("Baseline subject lookup failed:", subjectError);
      return NextResponse.json({ error: "Could not verify this subject." }, { status: 503 });
    }
    if (!subject || subject.name.trim().toLowerCase() !== "physics") {
      return NextResponse.json({
        error: "The first baseline pilot currently supports Cambridge 9702 Physics only.",
        code: "BASELINE_COVERAGE_UNAVAILABLE",
      }, { status: 422 });
    }

    const { data: versions, error: versionError } = await admin.from("curriculum_versions")
      .select("id,syllabus_id,subject_id,status")
      .eq("syllabus_id", PILOT_SYLLABUS)
      .eq("syllabus_version", "2025-2027")
      .eq("board_id", "cambridge")
      .eq("qualification_id", "cambridge-as-a-level")
      .eq("subject_id", "physics")
      .eq("status", "verified")
      .limit(2);
    if (versionError) {
      console.error("Baseline curriculum lookup failed:", versionError);
      return NextResponse.json({ error: "Could not verify the syllabus version." }, { status: 503 });
    }
    if (!versions || versions.length !== 1) {
      return NextResponse.json({
        error: "The verified syllabus version is not available. No assessment was started.",
        code: "BASELINE_COVERAGE_UNAVAILABLE",
      }, { status: 422 });
    }
    const curriculumVersion = versions[0];

    const { data: records, error: knowledgeError } = await admin.from("curriculum_knowledge")
      .select("knowledge_key,title,status,provenance")
      .eq("curriculum_version_id", curriculumVersion.id)
      .eq("kind", "topic")
      .in("knowledge_key", [
        "topic|2", "topic|3", "topic|5", "topic|6", "topic|7",
        "topic|1.4", "topic|12", "topic|14", "topic|23.2", "topic|1.3",
      ]);
    if (knowledgeError) {
      console.error("Baseline knowledge lookup failed:", knowledgeError);
      return NextResponse.json({ error: "Could not verify diagnostic topic coverage." }, { status: 503 });
    }

    // A repeated start request resumes the current attempt instead of creating
    // a second copy and risking confusion or lost answers.
    const { data: existing, error: existingError } = await admin.from("learner_baseline_attempts")
      .select("id,item_set,responses,status,revision,created_at,updated_at")
      .eq("user_id", user.id)
      .eq("subject_id", subject.id)
      .eq("curriculum_version_id", curriculumVersion.id)
      .eq("status", "in_progress")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (existingError) {
      console.error("Existing baseline attempt lookup failed:", existingError);
      return NextResponse.json({ error: "Could not check for an unfinished assessment." }, { status: 503 });
    }
    if (existing) {
      const existingItems = Array.isArray(existing.item_set) ? existing.item_set as Array<Record<string, unknown>> : [];
      const grouped = new Map<string, { topic: string; knowledgeKey: string; questionCount: number }>();
      for (const item of existingItems) {
        const topic = typeof item.topic === "string" ? item.topic : "Unmapped";
        const knowledgeKey = typeof item.knowledgeKey === "string" ? item.knowledgeKey : "";
        const key = topic + "|" + knowledgeKey;
        const row = grouped.get(key) ?? { topic, knowledgeKey, questionCount: 0 };
        row.questionCount++;
        grouped.set(key, row);
      }
      return NextResponse.json({
        attemptId: existing.id,
        subjectId: subject.id,
        syllabusId: PILOT_SYLLABUS,
        assessmentVersion: ASSESSMENT_VERSION,
        status: existing.status,
        revision: existing.revision,
        createdAt: existing.created_at,
        updatedAt: existing.updated_at,
        responses: existing.responses,
        questions: existingItems.map(publicQuestion),
        coverage: [...grouped.values()],
        coverageNote: "This is a bounded topic snapshot, not a whole-subject grade. Topics not sampled remain unobserved.",
        resumed: true,
      }, { headers: { "Cache-Control": "private, no-store" } });
    }

    const seed = new DataView(crypto.getRandomValues(new Uint32Array(1)).buffer).getUint32(0);
    const itemSet: Array<Record<string, unknown>> = [];
    const coverage: Array<{ topic: string; knowledgeKey: string; questionCount: number }> = [];

    for (const [topicIndex, topic] of TOPICS.entries()) {
      const mapping = resolveBaselineGeneratorTopic(PILOT_SYLLABUS, topic, records ?? []);
      if (!mapping.available) continue;

      const generated = buildEngineQuiz({
        subject: "Physics",
        topic,
        count: 2,
        seed: (seed + (topicIndex + 1) * 7919) >>> 0,
        difficulty: "medium",
      });
      const exactTopicQuestions = (generated ?? []).filter((question) => question.topic === topic);
      if (!exactTopicQuestions.length) continue;

      const admitted = exactTopicQuestions.map((question, index) => ({
        id: `p9702-${topicIndex + 1}-${index + 1}`,
        question: question.question,
        options: question.options,
        correctIndex: question.correctIndex,
        explanation: question.explanation,
        topic: mapping.curriculumTopic,
        generatorTopic: topic,
        knowledgeKey: mapping.knowledgeKey,
        source: "deterministic_exam_engine",
      }));
      itemSet.push(...admitted);
      coverage.push({ topic: mapping.curriculumTopic, knowledgeKey: mapping.knowledgeKey, questionCount: admitted.length });
    }

    if (itemSet.length < 8) {
      return NextResponse.json({
        error: "There are not enough verified diagnostic questions available to start a useful baseline. No assessment was created.",
        code: "BASELINE_COVERAGE_INSUFFICIENT",
      }, { status: 422 });
    }

    const { data: attempt, error: insertError } = await admin.from("learner_baseline_attempts")
      .insert({
        user_id: user.id,
        subject_id: subject.id,
        curriculum_version_id: curriculumVersion.id,
        syllabus_id: PILOT_SYLLABUS,
        assessment_version: ASSESSMENT_VERSION,
        item_set: itemSet,
        responses: {},
      })
      .select("id,created_at")
      .single();

    if (insertError || !attempt) {
      console.error("Baseline attempt creation failed:", insertError);
      return NextResponse.json({ error: "Could not safely save this assessment. No questions were lost.", retryable: true }, { status: 503 });
    }

    return NextResponse.json({
      attemptId: attempt.id,
      subjectId: subject.id,
      syllabusId: PILOT_SYLLABUS,
      assessmentVersion: ASSESSMENT_VERSION,
      status: "in_progress",
      createdAt: attempt.created_at,
      questions: itemSet.map(publicQuestion),
      coverage,
      coverageNote: "This is a bounded topic snapshot, not a whole-subject grade. Topics not sampled remain unobserved.",
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("Baseline attempt creation failed:", error);
    return NextResponse.json({ error: "Could not start this assessment." }, { status: 500 });
  }
}

function createClientAsAdmin(url: string, serviceKey: string) {
  return createSupabaseClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
