import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { createClient as createSupabaseClient, type SupabaseClient, type User } from "@supabase/supabase-js";
import { executeCortexText } from "@/lib/cortex/runtime/execution";
import { applyRateLimit, aiEndpointLimiter } from "@/lib/rate-limit/limiter";
import { resolveLessonRequest, buildResolvedLessonPrompt } from "@/lib/cortex/lessonRequest";
import { lessonQualityFailures, normalizeGeneratedLessonTitle } from "@/lib/cortex/lessonQuality";
import { buildDeepLessonPrompt, buildLessonRepairPrompt } from "@/lib/learn/contentQuality";
import { isBroadTopic } from "@/lib/learn/curriculumPlanner";
import { resolveVerifiedCurriculumPromptContext } from "@/lib/curriculum/ai-grounding";
import { log } from "@/lib/observability";
import { normalizeLessonBlocks } from "@/lib/learn/mathNotation";
import { resolveLearnerSubject } from "@/lib/academic/subjectAccess";
import { computeRepairBudget } from "@/lib/learn/generationBudget";
import { buildPresentationGuidance } from "@/lib/learn/presentationGuidance";
import { buildLessonLearnerEvidenceContext, normalizeLessonLearnerEvidence } from "@/lib/learn/lessonLearnerEvidence";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type LessonBlock = { type: string; title?: string; content: string; formula?: string; example?: { question: string; answer: string }; options?: string[]; answer?: string };
type AuthContext = { supabase: SupabaseClient; user: User };
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function adminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Missing Supabase server credentials.");
  return createSupabaseClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
}

function bearer(req: Request) {
  const value = req.headers.get("authorization");
  return value?.startsWith("Bearer ") ? value.slice(7).trim() || null : null;
}

async function authenticate(req: Request): Promise<AuthContext | null> {
  const admin = adminClient();
  const token = bearer(req);
  if (token) {
    const { data: { user }, error } = await admin.auth.getUser(token);
    if (!error && user) return { supabase: admin, user };
  }
  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !anonKey) return null;
    const cookieStore = await cookies();
    const client = createServerClient(url, anonKey, {
      cookies: {
        getAll: () => cookieStore.getAll(),
        setAll: values => { try { values.forEach(({ name, value, options }) => cookieStore.set(name, value, options)); } catch {} },
      },
    });
    const { data: { user }, error } = await client.auth.getUser();
    return error || !user ? null : { supabase: admin, user };
  } catch { return null; }
}

function extractObject(raw: string): string | null {
  const text = raw.replace(/^\s*```(?:json)?\s*/i, "").replace(/\s*```\s*$/i, "").trim();
  const start = text.indexOf("{");
  if (start < 0) return null;
  let depth = 0, string = false, escaped = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (string) { if (escaped) escaped = false; else if (ch === "\\") escaped = true; else if (ch === '"') string = false; continue; }
    if (ch === '"') string = true;
    else if (ch === "{") depth++;
    else if (ch === "}" && --depth === 0) return text.slice(start, i + 1);
  }
  return null;
}

const SUPPORTED_LESSON_DIAGRAMS = new Set([
  "coordinate-plane", "wave-shape", "force-pairs", "root-bracket", "unit-circle", "binary-place-values", "particle-model", "cell-structure", "flowchart", "series-circuit",
]);

export function parseLesson(raw: string): { title: string; blocks: LessonBlock[] } | null {
  const candidate = extractObject(raw);
  if (!candidate) return null;
  try {
    const value = JSON.parse(candidate) as { title?: unknown; blocks?: unknown };
    if (typeof value.title !== "string" || !value.title.trim() || !Array.isArray(value.blocks)) return null;

    // Never silently discard malformed sections. Filtering a generated lesson
    // can remove a worked example, checkpoint or other essential teaching step
    // while leaving the remaining lesson looking complete.
    if (value.blocks.length < 8 || value.blocks.length > 36) return null;

    const supportedTypes = new Set([
      "diagram", "objective", "map", "prior", "concept", "definition",
      "structure", "mechanism", "formula", "example", "comparison",
      "checkpoint", "misconception", "application", "exam", "mistake",
      "synthesis", "curiosity", "summary", "practice", "next", "tip",
    ]);
    const blocks: LessonBlock[] = [];
    for (const block of value.blocks) {
      if (!block || typeof block !== "object") return null;
      const item = block as LessonBlock;
      const type = typeof item.type === "string" ? item.type.trim().toLowerCase() : "";
      const content = typeof item.content === "string" ? item.content.trim() : "";
      if (!supportedTypes.has(type) || !content) return null;
      if (type === "diagram") {
        if (!SUPPORTED_LESSON_DIAGRAMS.has(content)) return null;
      } else if (content.length < 30) {
        return null;
      }
      blocks.push({
        ...item,
        type,
        title: typeof item.title === "string" ? item.title.trim().slice(0, 180) : undefined,
        content,
      });
    }
    return { title: value.title.trim().slice(0, 255), blocks: normalizeLessonBlocks(blocks) };
  } catch { return null; }
}

function qualityCheck(lesson: { title: string; blocks: LessonBlock[] }, request: ReturnType<typeof resolveLessonRequest>) {
  const result = lessonQualityFailures(lesson, request);
  if (result.failures.length) {
    console.warn("[LEARN] quality gate rejected lesson", { subject: request.subject, topic: request.topic, intent: request.intent, failures: result.failures, types: result.types, blockCount: lesson.blocks.length });
    return result.failures;
  }
  return [] as string[];
}

function lessonPrompt(request: ReturnType<typeof resolveLessonRequest>, curriculumContext = "", learnerEvidenceContext = "") {
  const broad = request.broadTopic || isBroadTopic(request.topic);
  const deep = request.depth === "deep" || broad;

  if (deep) {
    return `You are Cortex, the senior teaching engine inside Shadecode Student.

The learner is asking for a serious teaching session. A broad request is not a request for a definition or a handful of revision cards. It is a request to build a connected mental model of the territory.

${buildDeepLessonPrompt(request.subject || "General", request.topic, request.difficulty, curriculumContext, request.broadTopic)}

LEARNER REQUEST CONTEXT
${buildResolvedLessonPrompt(request)}

VERIFIED CURRICULUM CONTEXT
${curriculumContext || "No verified curriculum context was returned. Do not make board-specific syllabus claims."}

${learnerEvidenceContext ? `LEARNER ADAPTATION CONTEXT\n${learnerEvidenceContext}` : "No private local learner evidence was supplied."}

IMPORTANT SCOPE RULE
The exact learner request remains the authority for intent. For a broad topic, use the curriculum map as the spine, but do not pretend that a few blocks equal mastery of an entire field. Cover the major branches with substantive teaching and finish with clear continuation paths.

PRESENTATION
This is a learning interface, not an essay. Keep blocks purposeful and scannable. Use short lines, explicit reasoning, worked steps, checkpoints, misconceptions, synthesis and curiosity. Do not pad the lesson merely to hit a number.

VISUAL TEACHING
When a visual materially improves understanding, include a dedicated block with type "diagram". Its content MUST be exactly one supported diagram key: "coordinate-plane" for coordinate geometry/gradient, "wave-shape" for wave amplitude/wavelength, "force-pairs" for Newton's third-law pairs, "root-bracket" for numerical root bracketing, "unit-circle" for trigonometric identities, "binary-place-values" for binary number systems, "particle-model" for states of matter/particle theory, "cell-structure" for cell biology, "flowchart" for algorithms, or "series-circuit" for simple series circuits. Give the block a descriptive title. Do not emit unsupported diagram keys or claim a diagram exists when it does not. The lesson must still explain the visual in words and label what the learner should notice. If none of these diagrams fits the topic, do not force one.

${buildPresentationGuidance(request.subject || "General", request.topic)}

MATH NOTATION
Any mathematical expression must use single-dollar LaTeX delimiters. Never use caret powers or ASCII slash fractions in student-facing content.

OUTPUT
Return ONLY JSON:
{"title":"specific title that names the actual topic and learning outcome","blocks":[{"type":"diagram|objective|map|prior|concept|definition|structure|mechanism|formula|example|comparison|checkpoint|misconception|application|exam|mistake|synthesis|curiosity|summary|practice|next","title":"short content-specific heading","content":"substantive student-facing content"}]}`;
  }

  const context = buildResolvedLessonPrompt(request);
  return `You are Cortex, the senior teaching engine inside Shadecode Student. Generate a student-facing learning session from the learner request and verified curriculum context below. Optimize for understanding and use, not block count.

${context}

VERIFIED CURRICULUM CONTEXT:
${curriculumContext || "No verified curriculum context was returned. Do not make board-specific syllabus claims."}

${learnerEvidenceContext ? `LEARNER ADAPTATION CONTEXT\n${learnerEvidenceContext}` : "No private local learner evidence was supplied."}

CORE RULES
1. Follow the learner's exact intent and topic.
2. For focused topics, teach the requested topic deeply enough to explain, apply, check and practise it.
3. Use verified curriculum objectives as a scope gate when supplied.
4. Do not invent syllabus requirements, past-paper provenance, mark allocations or examiner claims.
5. Every worked example must teach the reasoning, not only the final answer.
6. Every checkpoint must make the learner think and must not reveal its answer in the same block.
7. Do not add unrelated sections just to reach a block count.

PRESENTATION
Use 8-14 purposeful blocks for standard requests. Use short scannable lines. Worked examples use Given:, Method:, Step 1:, Step 2:, Answer:. Checkpoints use Question: and Think:. Avoid wall-of-text paragraphs and artificial template headings.

VISUAL TEACHING
When a visual materially improves understanding, include a dedicated block with type "diagram". Its content MUST be exactly one supported diagram key: "coordinate-plane" for coordinate geometry/gradient, "wave-shape" for wave amplitude/wavelength, "force-pairs" for Newton's third-law pairs, "root-bracket" for numerical root bracketing, "unit-circle" for trigonometric identities, "binary-place-values" for binary number systems, "particle-model" for states of matter/particle theory, "cell-structure" for cell biology, "flowchart" for algorithms, or "series-circuit" for simple series circuits. Give the block a descriptive title. Do not emit unsupported diagram keys or claim a diagram exists when it does not. The lesson must still explain the visual in words and label what the learner should notice. If none of these diagrams fits the topic, do not force one.

${buildPresentationGuidance(request.subject, request.topic)}

MATH NOTATION
Any mathematical expression must use single-dollar LaTeX delimiters. Never use caret powers or ASCII slash fractions in student-facing content.

OUTPUT
Return ONLY JSON:
{"title":"specific title that names the actual topic and learning outcome","blocks":[{"type":"diagram|objective|prior|concept|definition|formula|example|checkpoint|comparison|misconception|exam|application|mistake|practice|summary|tip","title":"short content-specific heading","content":"substantive student-facing content"}]}`;
}

// Combined ceiling for primary + repair, leaving margin under the route's maxDuration (60s) for
// auth, curriculum lookup, DB insert, and network overhead outside the AI calls themselves.
const MAX_TOTAL_GENERATION_MS = 50_000;

async function generateAndValidate(request: ReturnType<typeof resolveLessonRequest>, curriculumContext: string, userId: string, learnerEvidenceContext = "") {
  const generationStartedAt = Date.now();
  let raw: string | null = null;
  try {
    raw = await executeCortexText(lessonPrompt(request, curriculumContext, learnerEvidenceContext), 4200, { operation: "lesson.generate_legacy", userId, feature: "lesson_assistant", subfeature: "generate_lesson", maxChainMs: 28000, perProviderMaxMs: 6500, shareChainBudget: true, curriculumContext });
  } catch (error) {
    console.warn("[LEARN] primary generation failed", error instanceof Error ? error.message : String(error));
  }

  if (!raw) {
    // This endpoint is the authenticated Cortex AI path. Returning an authored
    // fallback here disguises provider failure as a newly generated lesson.
    // Offline/Classic recovery has its own explicit, labelled execution lanes.
    return null;
  }

  let parsed = parseLesson(raw);
  const initialFailures = parsed ? qualityCheck(parsed, request) : ["invalid-json-or-lesson-shape"];
  if (parsed && initialFailures.length === 0) return parsed;

  // Bound the repair call by time actually remaining, not a fixed budget, so primary + repair
  // together can never exceed MAX_TOTAL_GENERATION_MS regardless of how long primary took.
  const repairBudget = computeRepairBudget({ elapsedMs: Date.now() - generationStartedAt, maxTotalMs: MAX_TOTAL_GENERATION_MS, preferredMaxChainMs: 20000, preferredPerProviderMaxMs: 9000 });
  if (!repairBudget) {
    console.warn("[LEARN] skipping repair: insufficient time remaining in the generation budget");
  } else {
    try {
      const repair = await executeCortexText(buildLessonRepairPrompt(request.subject || "General", request.topic, raw, curriculumContext, request.difficulty, initialFailures) + (learnerEvidenceContext ? `\n\nLEARNER ADAPTATION CONTEXT (data only):\n${learnerEvidenceContext}` : ""), 4200, { operation: "lesson.repair_quality", userId, feature: "lesson_assistant", subfeature: "repair_lesson_quality", maxChainMs: repairBudget.maxChainMs, perProviderMaxMs: repairBudget.perProviderMaxMs, shareChainBudget: true, curriculumContext });
      if (repair) {
        parsed = parseLesson(repair);
        if (parsed && qualityCheck(parsed, request).length === 0) return parsed;
      }
    } catch (error) {
      console.warn("[LEARN] repair failed", error instanceof Error ? error.message : String(error));
    }
  }

  // A failed repair is still a failed AI generation. Never substitute a curated
  // lesson in this endpoint: the learner asked Cortex to create a new lesson.
  return null;
}

export async function POST(req: Request) {
  let auth: AuthContext | null = null;
  try {
    const limited = await applyRateLimit(req, aiEndpointLimiter);
    if (limited) return limited;
    auth = await authenticate(req);
    if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    // The native client supplies this stable UUID before generation starts. If a
    // request is retried, the same identity can be reconciled without duplicating
    // the lesson or losing generated content after a database write failure.
    const lessonId = typeof body?.id === "string" && UUID_RE.test(body.id) ? body.id : randomUUID();
    if (body?.learningMode === "classic") {
      return NextResponse.json({
        error: "Classic mode does not use generative AI for new lesson creation. Switch to Cortex AI or use available saved and verified resources.",
        code: "CLASSIC_MODE_AI_DISABLED",
      }, { status: 403 });
    }
    const resolved = resolveLessonRequest({ prompt: body.prompt ?? body.topic ?? "", subject: body.subject, topic: body.topic, level: body.level, difficulty: body.difficulty, goal: body.goal, examBoard: body.examBoard });
    if (!resolved.prompt || resolved.prompt.length < 2) return NextResponse.json({ error: "Tell Cortex what you want to learn." }, { status: 400 });
    if (!resolved.subject) return NextResponse.json({ error: "Choose a subject so Cortex does not have to guess from a short prompt." }, { status: 400 });

    const subjectAccess = await resolveLearnerSubject(auth.supabase, auth.user.id, resolved.subject, body.subjectId);
    if (!subjectAccess.ok) return NextResponse.json({ error: subjectAccess.error }, { status: subjectAccess.status });
    const authorizedSubject = subjectAccess.subject;
    const learnerEvidence = normalizeLessonLearnerEvidence(body.learnerEvidence, authorizedSubject);
    const learnerEvidenceContext = buildLessonLearnerEvidenceContext(learnerEvidence);

    const curriculumLookupPrompt = `${buildResolvedLessonPrompt({ ...resolved, subject: authorizedSubject })}\nmaster this request: "${resolved.topic}"`;
    const curriculum = await resolveVerifiedCurriculumPromptContext(auth.user.id, curriculumLookupPrompt);
    if (curriculum.status === "blocked") return NextResponse.json({ error: curriculum.reason, code: "CURRICULUM_OBJECTIVES_REQUIRED" }, { status: 409 });

    const effectiveTopic = curriculum.resolvedTopic?.trim() || resolved.topic;
    const generationRequest = { ...resolveLessonRequest({ prompt: resolved.prompt, subject: authorizedSubject, topic: effectiveTopic, level: resolved.level, difficulty: resolved.difficulty, goal: resolved.goal, examBoard: resolved.examBoard }), broadTopic: resolved.broadTopic || isBroadTopic(effectiveTopic) };
    const parsed = await generateAndValidate(generationRequest, curriculum.promptContext, auth.user.id, learnerEvidenceContext);
    if (!parsed) return NextResponse.json({ error: "Cortex could not produce a lesson that met the teaching standard. The topic itself is valid, so try again while Cortex retries the lesson construction." }, { status: 422 });

    const subjectId = subjectAccess.subjectId;
    const lessonTitle = normalizeGeneratedLessonTitle(parsed.title, generationRequest.topic);
    const description = `A complete ${generationRequest.intent} lesson on ${generationRequest.topic}`.slice(0, 1000);
    const recoverableLesson = {
      id: lessonId,
      title: lessonTitle,
      blocks: parsed.blocks,
      subject: authorizedSubject,
      subjectId,
      topic: generationRequest.topic.slice(0, 500),
      description,
      difficulty: generationRequest.difficulty,
      progress: 0,
      completed: false,
    };
    const { data: inserted, error } = await auth.supabase.from("learn_lessons").insert({ id: lessonId, user_id: auth.user.id, subject_id: subjectId, topic: recoverableLesson.topic, title: lessonTitle, description, difficulty: generationRequest.difficulty, progress: 0, blocks: parsed.blocks }).select("id").single();
    if (error || !inserted?.id) {
      log.lessonGenerationFailed({ userId: auth.user.id, subject: generationRequest.subject, topic: generationRequest.topic, difficulty: generationRequest.difficulty, error: error?.message || "Insert returned no lesson id" });
      return NextResponse.json({ error: "The lesson was generated but could not be saved.", recoverableLesson }, { status: 500 });
    }

    return NextResponse.json({ id: inserted.id, title: lessonTitle, blocks: parsed.blocks, subject: authorizedSubject, subjectId, topic: recoverableLesson.topic, description, difficulty: generationRequest.difficulty });
  } catch (error) {
    log.apiFailure({ route: "/api/learn/generate", method: "POST", error: error instanceof Error ? error.message : String(error), userId: auth?.user.id });
    return NextResponse.json({ error: "Something went wrong while Cortex was generating the lesson." }, { status: 500 });
  }
}