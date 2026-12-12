import { NextResponse } from "next/server";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { applyRateLimit, aiEndpointLimiter, generalApiLimiter, offlineQuizLimiter } from "@/lib/rate-limit/limiter";
import { learnQuizSchema, validateRequestBody } from "@/lib/validation/schemas";
import { callAI } from "@/lib/ai";
import { buildEngineQuiz } from "@/lib/exam/engine/quiz";
import { buildArrayMemoryAddressQuiz, isArrayMemoryAddressLesson } from "@/lib/exam/engine/memoryAddressQuiz";
import { isQuizStructurallySound } from "./quizQuality";
import { fetchLearnerDifficulty } from "@/lib/exam/learnerLevel";
import { resolveLearnerSubject } from "@/lib/academic/subjectAccess";
import { buildLearnerBrainContext } from "@/lib/learn/learnerBrain";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
function getSupabaseAdmin() { const url = process.env.NEXT_PUBLIC_SUPABASE_URL; const key = process.env.SUPABASE_SERVICE_ROLE_KEY; if (!url || !key) throw new Error("Missing Supabase server credentials."); return createSupabaseClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } }); }
function getBearerToken(req: Request): string | null { const h = req.headers.get("authorization"); return h?.startsWith("Bearer ") ? h.slice(7).trim() || null : null; }
function extractJSONObject(raw: string): string | null { const text = raw.replace(/^\s*```(?:json)?\s*/i, "").replace(/\s*```\s*$/i, "").trim(); const start = text.indexOf("{"); if (start < 0) return null; let depth = 0; let inString = false; let escaped = false; for (let i = start; i < text.length; i++) { const ch = text[i]; if (inString) { if (escaped) escaped = false; else if (ch === "\\") escaped = true; else if (ch === '"') inString = false; continue; } if (ch === '"') { inString = true; continue; } if (ch === "{") depth++; else if (ch === "}") { depth--; if (depth === 0) return text.slice(start, i + 1); } } return null; }
function cleanJsonText(text: string) { return text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").replace(/\\(?!["\\/bfnrtu])/g, "\\\\"); }
interface QuizQuestion { id: number | string; question: string; options: string[]; correctIndex: number; explanation: string; }
function validateQuiz(value: unknown): { questions: QuizQuestion[] } | null { if (!value || typeof value !== "object") return null; const q = (value as { questions?: unknown }).questions; if (!Array.isArray(q)) return null; const questions = q.map((item, index) => { if (!item || typeof item !== "object") return null; const x = item as Partial<QuizQuestion>; if (typeof x.question !== "string" || !x.question.trim() || !Array.isArray(x.options) || x.options.length !== 4 || !x.options.every(o => typeof o === "string" && o.trim()) || typeof x.correctIndex !== "number" || !Number.isInteger(x.correctIndex) || x.correctIndex < 0 || x.correctIndex > 3) return null; return { id: x.id ?? index + 1, question: x.question.trim(), options: x.options.map(o => o.trim()), correctIndex: x.correctIndex, explanation: typeof x.explanation === "string" ? x.explanation.trim() : "" }; }).filter((x): x is QuizQuestion => x !== null); return questions.length ? { questions } : null; }
async function issueQuizAttempt(supabase: ReturnType<typeof getSupabaseAdmin>, userId: string, lessonId: string, questions: QuizQuestion[], includeAnswerKey = false) {
  const { data, error } = await supabase.from("lesson_quiz_attempts").insert({
    user_id: userId,
    lesson_id: lessonId,
    questions,
  }).select("id").single();
  if (error || !data?.id) {
    console.error("Quiz attempt persistence failed:", error);
    return NextResponse.json({ error: "Could not safely save this quiz. Please try again.", retryable: true }, { status: 503 });
  }
  return NextResponse.json({
    attemptId: data.id,
    questions: questions.map(({ correctIndex, ...question }) => includeAnswerKey ? { ...question, correctIndex } : question),
  });
}
function safeParseJSON(raw: string) { const candidates = [extractJSONObject(raw), extractJSONObject(cleanJsonText(raw)), extractJSONObject(raw.replace(/\\/g, ""))].filter((v): v is string => Boolean(v)); for (const candidate of candidates) { try { const parsed = validateQuiz(JSON.parse(candidate)); if (parsed) return parsed; } catch {} } return null; }
export async function POST(req: Request) { try { const token = getBearerToken(req); if (!token) return NextResponse.json({ error: "Unauthorized" }, { status: 401 }); const supabase = getSupabaseAdmin(); const { data: { user }, error } = await supabase.auth.getUser(token); if (error || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 }); const body = await req.json(); const includeAnswerKey = body?.offlinePackage === true; if (body?.deterministicOnly === true) { const offlineRateLimitCheck = await applyRateLimit(req, offlineQuizLimiter); if (offlineRateLimitCheck) return offlineRateLimitCheck; } else { const generalRateLimitCheck = await applyRateLimit(req, generalApiLimiter); if (generalRateLimitCheck) return generalRateLimitCheck; const aiRateLimitCheck = await applyRateLimit(req, aiEndpointLimiter); if (aiRateLimitCheck) return aiRateLimitCheck; } const validation = validateRequestBody(body, learnQuizSchema); if (!validation.success || !validation.data) return NextResponse.json({ error: "Validation failed", details: validation.details?.issues.map((e: any) => ({ field: e.path.join('.'), message: e.message })) }, { status: 400 }); const { lessonId } = validation.data; let lesson: { id: string; title: string; subject_id: string; blocks: unknown; difficulty: string };
    let subject: string;
    const { data: savedLesson, error: lessonErr } = await supabase
      .from("learn_lessons")
      .select("id, title, subject_id, blocks, difficulty")
      .eq("id", lessonId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (savedLesson && !lessonErr) {
      lesson = savedLesson;
      const { data: subjectRow } = await supabase
        .from("subjects")
        .select("name")
        .eq("id", lesson.subject_id)
        .eq("user_id", user.id)
        .maybeSingle();
      if (!subjectRow?.name) return NextResponse.json({ error: "Lesson subject not found", code: "SUBJECT_NOT_ALLOWED" }, { status: 403 });
      const subjectAccess = await resolveLearnerSubject(supabase, user.id, subjectRow.name, lesson.subject_id);
      if (!subjectAccess.ok) return NextResponse.json({ error: subjectAccess.error, code: "SUBJECT_NOT_ALLOWED" }, { status: subjectAccess.status });
      subject = subjectAccess.subject;
    } else if (includeAnswerKey) {
      // Published curriculum lessons use shared asset IDs, not learner-owned learn_lessons IDs.
      // This branch is limited to answer-key packages and never creates a quiz attempt.
      const { data: asset, error: assetError } = await supabase
        .from("published_learning_assets")
        .select("id, title, subject_id, content, asset_type, review_status, published_at")
        .eq("id", lessonId)
        .eq("asset_type", "lesson")
        .eq("review_status", "approved")
        .not("published_at", "is", null)
        .maybeSingle();
      if (assetError || !asset) return NextResponse.json({ error: "Lesson not found" }, { status: 404 });
      const subjectNames: Record<string, string> = {
        "computer-science": "Computer Science",
        mathematics: "Mathematics",
        physics: "Physics",
        biology: "Biology",
        chemistry: "Chemistry",
      };
      const requestedSubject = subjectNames[asset.subject_id] ?? asset.subject_id;
      const subjectAccess = await resolveLearnerSubject(supabase, user.id, requestedSubject);
      if (!subjectAccess.ok) return NextResponse.json({ error: subjectAccess.error, code: "SUBJECT_NOT_ALLOWED" }, { status: subjectAccess.status });
      const assetContent = asset.content as unknown;
      const assetBlocks = Array.isArray(assetContent)
        ? assetContent
        : assetContent && typeof assetContent === "object" && !Array.isArray(assetContent) &&
            Array.isArray((assetContent as { blocks?: unknown }).blocks)
          ? (assetContent as { blocks: unknown[] }).blocks
          : [];
      lesson = {
        id: asset.id,
        title: asset.title,
        subject_id: subjectAccess.subjectId,
        blocks: assetBlocks,
        difficulty: "medium",
      };
      subject = subjectAccess.subject;
    } else {
      return NextResponse.json({ error: "Lesson not found" }, { status: 404 });
    }
    const blocks = Array.isArray(lesson.blocks) ? lesson.blocks as { type: string; content: string }[] : []; const content = blocks.filter(b => b && typeof b.content === "string").map(b => `[${String(b.type).toUpperCase()}] ${b.content}`).join("\n\n"); if (!content.trim()) return NextResponse.json({ error: "This lesson has no content to quiz yet." }, { status: 422 }); // Use verified arithmetic for array-memory lessons; generated answer keys can contradict their own hexadecimal working.
    if (isArrayMemoryAddressLesson(subject, String(lesson.title ?? ""), content)) {
      const questions = buildArrayMemoryAddressQuiz(5);
      return includeAnswerKey ? NextResponse.json({ questions }) : issueQuizAttempt(supabase, user.id, lesson.id, questions);
    }
    // Deterministic engine quiz: exact, instant and offline. Used whenever AI is unavailable or returns nothing usable.
    const learnerLevel = (await fetchLearnerDifficulty(supabase, user.id)) ?? undefined; const engineQuiz = async () => { const questions = buildEngineQuiz({ subject, topic: String(lesson.title ?? ""), count: 5, difficulty: learnerLevel }); return questions ? (includeAnswerKey ? NextResponse.json({ questions }) : issueQuizAttempt(supabase, user.id, lesson.id, questions)) : null; }; // Prefer exact, deterministic subject generators whenever this lesson topic is covered. AI is reserved for topics without a verified engine bank.
    const deterministicQuiz = await engineQuiz();
    if (deterministicQuiz) return deterministicQuiz;
    if (body?.deterministicOnly === true) return NextResponse.json({ error: "No verified deterministic quiz is available for this lesson." }, { status: 422 });
    const learnerMemory = await buildLearnerBrainContext(supabase, user.id, subject, String(lesson.title ?? ""));
    const prompt = `You are a ${subject} teacher. Based only on this lesson, generate exactly 5 multiple-choice quiz questions. LESSON TITLE: ${lesson.title}\nLESSON CONTENT:\n${content.slice(0, 30000)}\n\nLEARNER ADAPTATION CONTEXT (tentative evidence, never diagnose):\n${learnerMemory || "No learner-specific evidence. Assess lesson content normally."}\nUse recurring-choice signals only to choose a fresh, discriminating question that tests the underlying concept. Do not copy prior question stems or treat signals as confirmed misconceptions. Keep the quiz balanced across lesson objectives.\n\nReturn ONLY valid JSON: {"questions":[{"id":1,"question":"Question?","options":["A) one","B) two","C) three","D) four"],"correctIndex":0,"explanation":"Brief explanation."}]} Rules: exactly 5 questions; exactly 4 options each; correctIndex 0-3; explanations 1-2 sentences; no LaTeX backslashes; output only JSON.`; let raw = await callAI(prompt, 2000, { userId: user.id, feature: "lesson_assistant", subfeature: "quiz", maxChainMs: 40000, perProviderMaxMs: 13000 }); if (!raw) return (await engineQuiz()) ?? NextResponse.json({ error: "Quiz generation is busy right now. Nothing was lost, please try again in a minute.", retryable: true }, { status: 503 }); let parsed = safeParseJSON(raw); if (!parsed || !isQuizStructurallySound(parsed.questions)) { const repairPrompt = `Repair this quiz response into ONLY valid JSON with exactly 5 distinct questions. Each question must have a clear question string, exactly 4 genuinely different option strings, a correctIndex from 0 to 3, and a substantive explanation of at least two sentences that explains the reasoning. Do not repeat question stems or options. Independently solve each question and ensure the selected correct option matches the explanation. Preserve useful lesson-specific content and output no markdown. RESPONSE:\n${raw.slice(0, 12000)}`; const repaired = await callAI(repairPrompt, 2600, { userId: user.id, feature: "lesson_assistant", subfeature: "repair_quiz_json", maxChainMs: 15000, perProviderMaxMs: 8000 }); if (repaired) parsed = safeParseJSON(repaired); } if (!parsed || !isQuizStructurallySound(parsed.questions)) return (await engineQuiz()) ?? NextResponse.json({ error: "This quiz did not pass its answer-key quality checks. Please try again.", retryable: true }, { status: 422 }); const questions = parsed.questions.slice(0, 5); return includeAnswerKey ? NextResponse.json({ questions }) : issueQuizAttempt(supabase, user.id, lesson.id, questions); } catch (err) { console.error("Quiz generation error:", err); return NextResponse.json({ error: "Something went wrong" }, { status: 500 }); } }
