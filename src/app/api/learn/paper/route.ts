import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { createClient as createSupabaseClient, type SupabaseClient, type User } from "@supabase/supabase-js";
import { callAI } from "@/lib/ai";
import { detectPaperScope } from "@/lib/topicMastery/paperScope";
import { buildSelfCheckPlan, type OutcomeInput } from "@/lib/learn/paperSelfCheck";
import { applyRateLimit, aiEndpointLimiter } from "@/lib/rate-limit/limiter";
import { awardXPBySource } from "@/lib/xp/manager";
import { applyQuestionCorrections, buildPaperSourceText, resolvePaperPageRange, pagesRequiringVisualInspection, selectPaperQuestions, validateQuestionTraceability, type PaperPage, type PaperQuestionCorrection } from "@/lib/learn/paperLearningCore";
import { validatePaperIngestionPayload } from "@/lib/learn/paperIngestionContract";
import { extractTopLevelQuestionsFromPages, hasContiguousCambridgeQuestionSequence, matchesDeclaredPaperMarkTotal } from "@/lib/exam/question-extraction";
import { resolveLearnerSubject } from "@/lib/academic/subjectAccess";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 90;

const MAX_PAGES = 40;

type AuthContext = { supabase: SupabaseClient; user: User };
type Interaction = { prompt?: string; evaluationMode?: string; expectedConcepts?: string[]; rubric?: string; modelAnswer?: string; hints?: string[] };
type Block = { id: string; type: string; title?: string; content: string; sourcePages?: number[]; questionNumbers?: string[]; interaction?: Interaction };
type VisualAnalysis = {
  page: number;
  visualType: string;
  elements: string[];
  labels: string[];
  relationships: string[];
  observations: string[];
  confidence: number;
};
type Plan = { title?: string; overview?: string; subject?: string; level?: string; board?: string; topics?: string[]; visualAnalysis?: VisualAnalysis[]; blocks?: Block[] };
type QuestionSelection = { questionNumber: string; sourcePageStart: number; sourcePageEnd: number; textQualityScore?: number; qualityFlags?: string[] };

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

async function loadOutcomes(supabase: AuthContext["supabase"], syllabusId: string | undefined): Promise<OutcomeInput[]> {
  if (!syllabusId) return [];
  try {
    const { data } = await supabase
      .from("curriculum_knowledge")
      .select("topic_key, title, content, level")
      .eq("syllabus_id", syllabusId)
      .eq("kind", "learning_outcome")
      .eq("status", "verified");
    return (data ?? []) as OutcomeInput[];
  } catch {
    return [];
  }
}

function extractObject(raw: string) {
  const text = raw.replace(/^\s*```(?:json)?\s*/i, "").replace(/\s*```\s*$/i, "").trim();
  const start = text.indexOf("{");
  if (start < 0) return null;
  let depth = 0;
  let string = false;
  let escaped = false;
  for (let i = start; i < text.length; i += 1) {
    const ch = text[i];
    if (string) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') string = false;
      continue;
    }
    if (ch === '"') string = true;
    else if (ch === "{") depth += 1;
    else if (ch === "}" && --depth === 0) return text.slice(start, i + 1);
  }
  return null;
}

function parsePlan(raw: string, validSourcePages: number[], requiredVisualPages: number[] = [], requiredQuestions: QuestionSelection[] = []) {
  const validPages = new Set(validSourcePages);
  const candidate = extractObject(raw);
  if (!candidate) return null;
  try {
    const value = JSON.parse(candidate) as { title?: unknown; overview?: unknown; subject?: unknown; level?: unknown; board?: unknown; topics?: unknown; visualAnalysis?: unknown; blocks?: unknown };
    if (typeof value.title !== "string" || !value.title.trim() || !Array.isArray(value.blocks)) return null;
    const rawVisuals = Array.isArray(value.visualAnalysis) ? value.visualAnalysis : [];
    const inspectedVisualPages = new Set(rawVisuals
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
      .filter(item => typeof item.page === "number" && Number.isInteger(item.page) && validPages.has(item.page))
      .filter(item => typeof item.visualType === "string" && item.visualType.trim().length > 0)
      .filter(item => Array.isArray(item.elements) && item.elements.some(element => typeof element === "string" && element.trim().length > 0))
      .filter(item => Array.isArray(item.observations) && item.observations.some(observation => typeof observation === "string" && observation.trim().length > 0))
      .filter(item => typeof item.confidence === "number" && item.confidence >= 0.6)
      .map(item => item.page as number));
    // If a page contains diagrams/graphs/circuits, text-only lesson generation is not
    // acceptable. Require page-specific visual evidence before accepting the plan.
    if (requiredVisualPages.some(page => !inspectedVisualPages.has(page))) return null;
    const blocks = value.blocks.filter((block): block is Block => {
      if (!block || typeof block !== "object") return false;
      const item = block as Record<string, unknown>;
      if (typeof item.type !== "string" || typeof item.content !== "string" || item.content.trim().length < 20) return false;
      const rawSourcePages = Array.isArray(item.sourcePages) ? item.sourcePages : [];
      const sourcePages = rawSourcePages.filter((page): page is number => typeof page === "number" && Number.isInteger(page) && validPages.has(page));
      if (!sourcePages.length || sourcePages.length !== rawSourcePages.length) return false;
      const interaction = item.interaction && typeof item.interaction === "object" ? item.interaction as Record<string, unknown> : undefined;
      if ((item.type === "checkpoint" || item.type === "mastery") && (!interaction || typeof interaction.prompt !== "string" || interaction.prompt.trim().length < 10 || typeof interaction.rubric !== "string" || interaction.rubric.trim().length < 10 || typeof interaction.modelAnswer !== "string" || interaction.modelAnswer.trim().length < 2)) return false;
      return true;
    }).slice(0, 24).map((item, index) => ({
      ...item,
      id: typeof item.id === "string" && item.id.trim() ? item.id.trim().slice(0, 80) : `block-${index + 1}`,
      sourcePages: Array.isArray(item.sourcePages) ? item.sourcePages.filter((n): n is number => typeof n === "number" && Number.isInteger(n) && n > 0).slice(0, 8) : [],
      questionNumbers: Array.isArray(item.questionNumbers) ? item.questionNumbers.filter((n): n is string => typeof n === "string" && n.trim().length > 0).map(n => n.trim()).slice(0, 40) : [],
      interaction: item.interaction && typeof item.interaction === "object" ? {
        ...(item.interaction as Interaction),
        expectedConcepts: Array.isArray((item.interaction as Interaction).expectedConcepts) ? (item.interaction as Interaction).expectedConcepts!.filter((x): x is string => typeof x === "string").slice(0, 8) : [],
        hints: Array.isArray((item.interaction as Interaction).hints) ? (item.interaction as Interaction).hints!.filter((x): x is string => typeof x === "string").slice(0, 3) : [],
      } : undefined,
    }));
    if (blocks.length < 4) return null;
    if (!validateQuestionTraceability(requiredQuestions, blocks)) return null;
    return {
      title: value.title.trim().slice(0, 255),
      overview: typeof value.overview === "string" ? value.overview.trim().slice(0, 2000) : "",
      subject: typeof value.subject === "string" ? value.subject.trim().slice(0, 120) : "",
      level: typeof value.level === "string" ? value.level.trim().slice(0, 120) : "",
      board: typeof value.board === "string" ? value.board.trim().slice(0, 120) : "",
      topics: Array.isArray(value.topics) ? value.topics.filter((x): x is string => typeof x === "string").map(x => x.trim()).filter(Boolean).slice(0, 20) : [],
      visualAnalysis: Array.isArray(value.visualAnalysis) ? value.visualAnalysis.filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object")).map(item => ({
        page: typeof item.page === "number" && Number.isInteger(item.page) ? item.page : 0,
        visualType: typeof item.visualType === "string" ? item.visualType.trim().slice(0, 120) : "",
        elements: Array.isArray(item.elements) ? item.elements.filter((x): x is string => typeof x === "string").map(x => x.trim()).filter(Boolean).slice(0, 20) : [],
        labels: Array.isArray(item.labels) ? item.labels.filter((x): x is string => typeof x === "string").map(x => x.trim()).filter(Boolean).slice(0, 20) : [],
        relationships: Array.isArray(item.relationships) ? item.relationships.filter((x): x is string => typeof x === "string").map(x => x.trim()).filter(Boolean).slice(0, 20) : [],
        observations: Array.isArray(item.observations) ? item.observations.filter((x): x is string => typeof x === "string").map(x => x.trim()).filter(Boolean).slice(0, 20) : [],
        confidence: typeof item.confidence === "number" ? Math.max(0, Math.min(1, item.confidence)) : 0,
      })).filter(item => item.page > 0 && item.visualType) : [],
      blocks,
    } satisfies Plan;
  } catch {
    return null;
  }
}

function visualInspectionPrompt(pages: PaperPage[], requiredPages: number[]) {
  const pageText = pages
    .filter(page => requiredPages.includes(page.pageNumber))
    .map(page => `=== PDF PAGE ${page.pageNumber} ===\n${page.text.slice(0, 1800) || "[No selectable text on this page.]"}`)
    .join("\n\n");
  return `You are Cortex's visual inspection stage. Inspect every supplied original PDF page image, not just its extracted text.

REQUIRED ORIGINAL PAGE NUMBERS: ${requiredPages.join(", ")}

PAGE TEXT FOR ORIENTATION (the image is authoritative):
${pageText}

For EACH required page, return exactly one visualAnalysis entry. Identify only visible elements, labels, spatial relationships and concrete observations. If the page is mostly text, say "text page; no meaningful diagram" with high confidence. If a figure is unclear, describe the uncertainty and lower confidence. Never infer unseen labels, values, graph shapes, circuit connections or measurements. Preserve original page numbers exactly.

Return ONLY JSON:
{"visualAnalysis":[{"page":1,"visualType":"diagram, graph, circuit, table, apparatus, text page, or other","elements":["visible element"],"labels":["visible label"],"relationships":["visible relationship"],"observations":["specific visual observation or explicit uncertainty"],"confidence":0.9}]}`;
}

function parseVisualAnalysis(raw: string, requiredPages: number[], validPages: number[]): VisualAnalysis[] | null {
  const candidate = extractObject(raw);
  if (!candidate) return null;
  try {
    const value = JSON.parse(candidate) as { visualAnalysis?: unknown };
    if (!Array.isArray(value.visualAnalysis)) return null;
    const valid = new Set(validPages);
    const byPage = new Map<number, VisualAnalysis>();
    for (const entry of value.visualAnalysis) {
      if (!entry || typeof entry !== "object") continue;
      const item = entry as Record<string, unknown>;
      if (typeof item.page !== "number" || !Number.isInteger(item.page) || !valid.has(item.page)) continue;
      if (typeof item.visualType !== "string" || !item.visualType.trim()) continue;
      const strings = (value: unknown) => Array.isArray(value)
        ? value.filter((part): part is string => typeof part === "string" && part.trim().length > 0).map(part => part.trim()).slice(0, 20)
        : [];
      const elements = strings(item.elements);
      const observations = strings(item.observations);
      const confidence = typeof item.confidence === "number" ? Math.max(0, Math.min(1, item.confidence)) : 0;
      // A page flagged for damaged text or a math transcription warning may
      // legitimately contain no diagram. Do not reject an honest, confident
      // "text page" assessment merely because there are no visual elements.
      const isTextPage = /\btext\s*page\b|no meaningful diagram/i.test(item.visualType);
      if ((!elements.length && !isTextPage) || !observations.length || confidence < 0.6) continue;
      byPage.set(item.page, {
        page: item.page,
        visualType: item.visualType.trim().slice(0, 120),
        elements,
        labels: strings(item.labels),
        relationships: strings(item.relationships),
        observations,
        confidence,
      });
    }
    if (requiredPages.some(page => !byPage.has(page))) return null;
    return requiredPages.map(page => byPage.get(page)!);
  } catch {
    return null;
  }
}

function safePlan(plan: Plan) {
  return {
    title: plan.title || "Learning from your paper",
    overview: plan.overview || "Cortex built this session from the selected source pages.",
    subject: plan.subject || "",
    level: plan.level || "",
    board: plan.board || "",
    topics: plan.topics ?? [],
    visualAnalysis: plan.visualAnalysis ?? [],
    blocks: (plan.blocks ?? []).map(({ interaction, ...block }) => ({
      ...block,
      interaction: interaction ? {
        prompt: interaction.prompt,
        evaluationMode: interaction.evaluationMode,
        expectedConcepts: interaction.expectedConcepts,
      } : undefined,
    })),
  };
}

function paperPrompt(pages: PaperPage[], questions: ReturnType<typeof extractTopLevelQuestionsFromPages>, selectedQuestionNumbers: string[], correctedQuestionNumbers: string[], visualAnalysis: VisualAnalysis[]) {
  const source = buildPaperSourceText(pages);
  const questionIndex = questions.length
    ? questions.map(q => `Q${q.questionNumber}: pages ${q.sourcePageStart}-${q.sourcePageEnd}; marks ${q.marks ?? "unknown"}; boundary confidence ${q.extractionConfidence}; text quality ${q.textQualityScore ?? "unrated"}; quality flags ${(q.qualityFlags ?? []).join(", ") || "none"}.\nExtracted or student-corrected wording:\n${q.questionText.slice(0, 6000)}`).join("\n\n")
    : "No reliable top-level question index was extracted. Do not invent one.";
  const corrections = correctedQuestionNumbers.length
    ? `USER-VERIFIED QUESTION CORRECTIONS: ${correctedQuestionNumbers.map(number => `Q${number}`).join(", ")}. Use the corrected wording below as the student-verified transcription, while preserving the original extraction in provenance.`
    : "NO USER-VERIFIED QUESTION CORRECTIONS WERE PROVIDED.";
  const selection = selectedQuestionNumbers.length
    ? `ONLY THESE QUESTIONS ARE IN SCOPE: ${selectedQuestionNumbers.map(number => `Q${number}`).join(", ")}. You may use surrounding source text for prerequisites/context, but do not teach or solve unrelated questions.`
    : questions.length
      ? "QUESTION SCOPE: all reliably extracted top-level questions in the selected pages."
      : "NO RELIABLE QUESTION INDEX: teach from the actual concepts, explanations, worked examples and visuals on the selected pages. Do not invent question numbers, question boundaries or marks.";

  return `You are Cortex, the learning engine inside Shadecode Student. Turn the student's actual source pages into a grounded learning session. This is NOT an answer dump and NOT a generic textbook lesson.

SELECTED SOURCE PAGES
${source}

LOCAL EXTRACTION + AI RECONCILIATION
The local PDF text extraction and question-boundary parser have already run. Treat them as the searchable first-pass transcription and structural index, not guaranteed-correct wording. A separate visual-inspection stage has already inspected the original rendered page images. Its page-specific findings are supplied below. Use local extraction for searchable wording, question numbering, marks and provenance; use visual findings to reconcile mathematical notation, superscripts, subscripts, symbols, labels, diagrams, graphs, tables, circuits and layout. When text and visual evidence disagree, prefer what is visibly supported by the page image, preserve uncertainty, and never silently invent a correction. Quality flags such as possible_math_formatting_loss request reconciliation against the supplied visual findings.\n\nVISUAL INSPECTION RESULTS (original PDF page numbers):\n${JSON.stringify(visualAnalysis)} Do not discard useful local extraction and do not treat image reading as a separate replacement pipeline.

EXTRACTED QUESTION INDEX
${questionIndex}

${corrections}

${selection}

RULES
1. Stay grounded in the supplied pages. Never invent missing question text, values, diagrams, marks, syllabus claims or provenance.
2. Preserve page and question references whenever discussing a question.
3. Identify the most defensible subject, level and exam board from the source. If uncertain, use an empty string rather than guessing.
4. Build a compact topic map of the concepts actually taught/tested in these pages. Do not manufacture syllabus topics.
5. First explain what the selected pages cover and what each question is testing.
6. Teach prerequisite concepts before the method when needed.
7. For worked reasoning, explain WHY each step is taken, not merely the algebra.
8. Highlight recognition patterns only when the source supports that classification.
9. Include 2-6 interactive checkpoints and finish with a mastery check. Checkpoints must make the student think, not merely recall a sentence.
10. For every checkpoint/mastery block, provide interaction.prompt, interaction.evaluationMode (conceptual|numeric|steps|mixed), interaction.expectedConcepts, interaction.rubric, interaction.modelAnswer, and 1-3 progressive interaction.hints. The rubric must describe what a correct, partial, and incorrect response would demonstrate. Keep modelAnswer and rubric server-side by treating them as tutor evaluation data.
11. Do not reveal the checkpoint answer in the block content. The modelAnswer is only for the evaluator.
12. Include common traps only when supported by the actual mathematics/question structure. Do not invent examiner claims.
13. Finish with NEW mastery questions based on the concepts encountered. Do not simply repeat source questions.
14. If a page has no selectable text, explicitly say that the page may require visual/OCR inspection. Do not hallucinate its contents.
15. Every block must include questionNumbers: an array of the exact top-level question numbers it teaches or references. Include sourcePages that overlap each referenced question original page span. A source-map block must account for every in-scope question. Never attach a question to a page outside its extracted page span.
16. When visual content is present, use the supplied PDF itself as the authoritative visual source. Describe only what is visibly established. Do not infer hidden components, values, labels, wiring, graph shapes, or measurements.
17. Return visualAnalysis for every selected page that contains meaningful diagrams, graphs, tables, circuits, apparatus, maps, geometry figures, screenshots, or other visual material. You have the rendered page images; do not claim a page was inspected based only on extracted text. Each entry must include the exact source page, visualType, visible elements, visible labels, relationships that are actually visible, concrete observations, and confidence from 0 to 1. If a visual is ambiguous, say so in observations and lower confidence.
18. A visual observation may be used in teaching only when its page is included in sourcePages. Never present visual interpretation as extracted text.
19. Use concise, scannable student-facing blocks. Every mathematical expression must be wrapped in single-dollar LaTeX delimiters.

Return ONLY JSON:
{"title":"specific learning-session title","overview":"what these pages cover","subject":"defensible subject or empty","level":"defensible level or empty","board":"defensible exam board or empty","topics":["concept actually covered"],"visualAnalysis":[{"page":1,"visualType":"circuit diagram","elements":["resistor"],"labels":["R1"],"relationships":["R1 is connected in series with the cell"],"observations":["A closed circuit is visibly drawn"],"confidence":0.9}],"blocks":[{"id":"b1","type":"source-map|concept|definition|method|example|checkpoint|mistake|pattern|application|mastery|summary","title":"short heading","content":"student-facing explanation","sourcePages":[1],"questionNumbers":["1"],"interaction":{"prompt":"question for the student","evaluationMode":"mixed","expectedConcepts":["concept"],"rubric":"evaluation rubric","modelAnswer":"answer or reasoning","hints":["small hint","stronger hint"]}}]}`;
}

export async function GET(req: Request) {
  const auth = await authenticate(req);
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const url = new URL(req.url);
  const id = url.searchParams.get("id");
  if (id) {
    const { data, error } = await auth.supabase.from("paper_learning_sessions").select("id,source_name,mime_type,source_size_bytes,page_count,selected_page_start,selected_page_end,status,source_metadata,pages,learning_plan,progress,created_at,updated_at").eq("id", id).eq("user_id", auth.user.id).maybeSingle();
    if (error) return NextResponse.json({ error: "Couldn't load the paper session." }, { status: 500 });
    if (!data) return NextResponse.json({ error: "Paper session not found." }, { status: 404 });
    const plan = (data.learning_plan ?? {}) as Plan;
    // Failed extraction sessions may not have a verified subject or a learning
    // plan yet. They still belong to this authenticated user and contain the
    // extracted source pages/question index needed to recover the work.
    // Allow the owner to inspect that preserved evidence without granting
    // access to a processed lesson for an unverified subject.
    if (data.status === "failed" && (typeof plan?.subject !== "string" || !plan.subject.trim())) {
      return NextResponse.json({ ...data, learning_plan: safePlan(plan) });
    }
    if (typeof plan?.subject !== "string" || !plan.subject.trim()) {
      return NextResponse.json({ error: "Paper session subject could not be verified.", code: "SUBJECT_NOT_ALLOWED" }, { status: 403 });
    }
    const access = await resolveLearnerSubject(auth.supabase, auth.user.id, plan.subject);
    if (!access.ok) return NextResponse.json({ error: access.error, code: "SUBJECT_NOT_ALLOWED" }, { status: access.status });
    return NextResponse.json({ ...data, learning_plan: safePlan({ ...plan, subject: access.subject }) });
  }
  const { data, error } = await auth.supabase.from("paper_learning_sessions").select("id,source_name,page_count,selected_page_start,selected_page_end,status,learning_plan,progress,created_at,updated_at").eq("user_id", auth.user.id).order("updated_at", { ascending: false }).limit(20);
  if (error) return NextResponse.json({ error: "Couldn't load paper sessions." }, { status: 500 });
  const sessions = [];
  for (const session of data ?? []) {
    const plan = (session.learning_plan ?? {}) as Plan;
    if (session.status === "failed" && (typeof plan?.subject !== "string" || !plan.subject.trim())) {
      sessions.push({ ...session, learning_plan: safePlan(plan) });
      continue;
    }
    if (typeof plan?.subject !== "string" || !plan.subject.trim()) continue;
    const access = await resolveLearnerSubject(auth.supabase, auth.user.id, plan.subject);
    if (!access.ok) continue;
    sessions.push({ ...session, learning_plan: safePlan({ ...plan, subject: access.subject }) });
  }
  return NextResponse.json({ sessions });
}

export async function POST(req: Request) {
  let auth: AuthContext | null = null;
  let processingSessionId: string | null = null;
  try {
    const limited = await applyRateLimit(req, aiEndpointLimiter);
    if (limited) return limited;
    auth = await authenticate(req);
    if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    // PDF engines run on the client platform: PDF.js in browsers and PDFBox +
    // PdfRenderer on Android. The Worker receives only validated, serializable
    // extraction data and never loads native canvas bindings.
    const contentType = req.headers.get("content-type") ?? "";
    if (!contentType.toLowerCase().includes("application/json")) {
      return NextResponse.json({ error: "This version requires client-side PDF extraction. Refresh Shadecode Student and select the paper again; your local draft remains untouched.", code: "CLIENT_PDF_EXTRACTION_REQUIRED" }, { status: 415 });
    }
    const requestBody = await req.json() as Record<string, unknown>;
    const validatedIngestion = validatePaperIngestionPayload(requestBody.ingestion);
    if (!validatedIngestion.ok) return NextResponse.json({ error: validatedIngestion.error, code: "INVALID_PDF_INGESTION" }, { status: 422 });
    const ingestion = validatedIngestion.payload;
    const file = { name: ingestion.source.name, size: ingestion.source.sizeBytes, type: ingestion.source.mimeType };
    const form = new FormData();
    for (const key of ["pageStart", "pageEnd", "inspect", "cloudConsent", "questionNumbers", "questionCorrections"]) {
      const value = requestBody[key];
      if (typeof value === "string") form.set(key, value);
    }
    const pages = ingestion.pages as PaperPage[];
    if (!pages.length) return NextResponse.json({ error: "No pages could be extracted from this PDF." }, { status: 422 });

    const rawPageStart = form.get("pageStart");
    const rawPageEnd = form.get("pageEnd");
    const range = resolvePaperPageRange(
      typeof rawPageStart === "string" ? rawPageStart : null,
      typeof rawPageEnd === "string" ? rawPageEnd : null,
      pages.length,
    );
    const selectedPages = pages.slice(range.start - 1, range.end);
    if (selectedPages.length > MAX_PAGES) {
      return NextResponse.json({ error: `The selected range contains ${selectedPages.length} pages. For now, process up to ${MAX_PAGES} pages at a time.` }, { status: 413 });
    }
    // Cambridge prints the syllabus code (e.g. 9702/22) on the cover page, so scan the whole document, not only the selection.
    const paperScope = detectPaperScope(pages.map(page => page.text));
    if (paperScope?.syllabusId) {
      const { data: syllabus, error: syllabusError } = await auth.supabase.from("syllabi").select("id,subject").eq("id", paperScope.syllabusId).maybeSingle();
      if (syllabusError) return NextResponse.json({ error: "Could not verify this paper syllabus." }, { status: 500 });
      // A recognised Cambridge code is useful provenance, but an incomplete
      // syllabi catalogue must not block reading an otherwise valid paper.
      // The generated plan's subject is independently checked against the
      // learner's enrolled subjects below before any session is persisted.
      if (syllabus?.subject) {
        const access = await resolveLearnerSubject(auth.supabase, auth.user.id, syllabus.subject);
        if (!access.ok) return NextResponse.json({ error: access.error, code: "SUBJECT_NOT_ALLOWED" }, { status: access.status });
      } else {
        console.warn("[learn/paper] recognised syllabus is not registered; deferring subject access check to extracted learning plan", { syllabusId: paperScope.syllabusId });
      }
    }
    const questions = extractTopLevelQuestionsFromPages(selectedPages);
    const inspectOnly = String(form.get("inspect") ?? "").toLowerCase() === "1" || String(form.get("inspect") ?? "").toLowerCase() === "true";
    if (inspectOnly) {
      const inspectQuestions: QuestionSelection[] = questions.map(question => ({
        questionNumber: question.questionNumber,
        sourcePageStart: question.sourcePageStart ?? range.start,
        sourcePageEnd: question.sourcePageEnd ?? range.end,
        questionText: question.questionText.slice(0, 1200),
        marks: question.marks,
        textQualityScore: question.textQualityScore,
        qualityFlags: question.qualityFlags,
        extractionConfidence: question.extractionConfidence,
        extractionMethod: question.extractionMethod,
      }));
      return NextResponse.json({ pageCount: pages.length, selectedPageStart: range.start, selectedPageEnd: range.end, questions: inspectQuestions });
    }
    const rawCorrections = form.get("questionCorrections");
    let requestedCorrections: PaperQuestionCorrection[] = [];
    if (typeof rawCorrections === "string" && rawCorrections.trim()) {
      try {
        const parsed = JSON.parse(rawCorrections);
        if (Array.isArray(parsed)) {
          requestedCorrections = parsed.filter((value): value is PaperQuestionCorrection => Boolean(value && typeof value === "object" && typeof (value as Record<string, unknown>).questionNumber === "string" && typeof (value as Record<string, unknown>).correctedText === "string"));
        }
      } catch {
        requestedCorrections = [];
      }
    }

    const rawQuestionSelection = form.get("questionNumbers");
    let requestedQuestionNumbers: string[] = [];
    if (typeof rawQuestionSelection === "string" && rawQuestionSelection.trim()) {
      try {
        const parsed = JSON.parse(rawQuestionSelection);
        if (Array.isArray(parsed)) requestedQuestionNumbers = parsed.filter((value): value is string => typeof value === "string").map(value => value.trim()).filter(Boolean);
      } catch {
        requestedQuestionNumbers = rawQuestionSelection.split(",").map(value => value.trim()).filter(Boolean);
      }
    }
    requestedQuestionNumbers = [...new Set(requestedQuestionNumbers)].slice(0, 40);
    const correctionResult = applyQuestionCorrections(questions, requestedCorrections.slice(0, 40));
    if (correctionResult.invalidNumbers.length) {
      return NextResponse.json({ error: `A correction referenced an unknown question: Q${correctionResult.invalidNumbers[0]}.` }, { status: 422 });
    }
    const correctedQuestionNumbers = correctionResult.appliedNumbers;
    const questionSelection = selectPaperQuestions(correctionResult.questions, requestedQuestionNumbers);
    const selectedQuestionNumbers = questionSelection.requestedNumbers.filter(number => !questionSelection.missingNumbers.includes(number));
    // Question numbering is a useful integrity check when a Cambridge-style
    // sequence is actually present. It must not block scanned, unnumbered or
    // prose-led papers from reaching the AI visual-reading path.
    if (questions.length > 0 && !hasContiguousCambridgeQuestionSequence(questions)) {
      return NextResponse.json({ error: "The paper text could not be divided into a complete, reliable sequence of Cambridge questions. Check the PDF pages or correct the question transcription before generating a lesson.", code: "QUESTION_EXTRACTION_INCOMPLETE" }, { status: 422 });
    }
    if (requestedQuestionNumbers.length > 0 && selectedQuestionNumbers.length === 0) {
      return NextResponse.json({ error: "None of the selected questions could be traced to the extracted paper." }, { status: 422 });
    }

    const declaredPaperTotal = pages.map(page => page.text).join("\n").match(/total mark for this paper is\s+(\d{1,3})/i);
    const declaredTotal = declaredPaperTotal ? Number(declaredPaperTotal[1]) : null;
    if (questions.length > 0 && !selectedQuestionNumbers.length && range.start === 1 && range.end === pages.length &&
        !matchesDeclaredPaperMarkTotal(questions, declaredTotal)) {
      return NextResponse.json({ error: "The extracted question marks do not add up to the paper's stated total. Check the extracted question boundaries before generating a lesson.", code: "QUESTION_MARK_TOTAL_MISMATCH" }, { status: 422 });
    }
    const scopedQuestions = questionSelection.selected;
    const cloudConsent = String(form.get("cloudConsent") ?? "") === "1";

    const { data: session, error: insertError } = await auth.supabase.from("paper_learning_sessions").insert({
      user_id: auth.user.id,
      source_name: file.name.slice(0, 255),
      mime_type: file.type || "application/pdf",
      source_size_bytes: file.size,
      page_count: pages.length,
      selected_page_start: range.start,
      selected_page_end: range.end,
      status: "processing",
      source_metadata: { extraction: ingestion.extraction.engine, extractionSchemaVersion: ingestion.schemaVersion, extractionWarnings: ingestion.extraction.warnings, cloudAiConsent: cloudConsent, processingMode: cloudConsent ? "local-plus-ai" : "local-only", extractedAt: new Date().toISOString(), paperScope, questionCount: questions.length, selectionMode: selectedQuestionNumbers.length ? "questions" : "pages", selectedQuestionNumbers, pageVisuals: selectedPages.map(page => ({ pageNumber: page.pageNumber, width: page.visual.width, height: page.visual.height, imageCount: page.visual.imageCount, vectorGraphicCount: page.visual.vectorGraphicCount, hasVisualContent: page.visual.hasVisualContent })), questionIndex: questions.map(question => ({ questionNumber: question.questionNumber, sourcePageStart: question.sourcePageStart, sourcePageEnd: question.sourcePageEnd, questionText: question.questionText.slice(0, 6000), originalQuestionText: question.questionText.slice(0, 6000), correctedQuestionText: null, correctionStatus: "extracted", extractionConfidence: question.extractionConfidence, extractionMethod: question.extractionMethod, textQualityScore: question.textQualityScore, qualityFlags: question.qualityFlags })) },
      pages: selectedPages,
      learning_plan: {},
      progress: {},
    }).select("id").single();
    if (insertError || !session?.id) return NextResponse.json({ error: "The paper was read but the learning session could not be created." }, { status: 500 });
    processingSessionId = session.id;

    const requiredVisualPages = pagesRequiringVisualInspection(selectedPages);
    const suppliedVisionPages = ingestion.visionPages
      .filter(page => requiredVisualPages.includes(page.page))
      .map(({ mimeType, data, label }) => ({ mimeType, data, label }));
    const visionRenderError = cloudConsent &&
      requiredVisualPages.some(page => !ingestion.visionPages.some(image => image.page === page));
    let visualAnalysis: VisualAnalysis[] = [];
    let visualAnalysisError = false;
    if (cloudConsent && requiredVisualPages.length > 0 && !visionRenderError) {
      const visualRaw = await callAI(visualInspectionPrompt(selectedPages, requiredVisualPages), 2600, {
        userId: auth.user.id,
        feature: "paper_learning",
        subfeature: "inspect_visuals",
        maxChainMs: 25000,
        perProviderMaxMs: 12000,
        media: suppliedVisionPages,
        jsonResponse: true,
      });
      const parsedVisuals = visualRaw
        ? parseVisualAnalysis(visualRaw, requiredVisualPages, selectedPages.map(page => page.pageNumber))
        : null;
      if (parsedVisuals) visualAnalysis = parsedVisuals;
      else visualAnalysisError = true;
    }
    const raw = cloudConsent && !visionRenderError && !visualAnalysisError
      ? await callAI(paperPrompt(selectedPages, scopedQuestions, selectedQuestionNumbers, correctedQuestionNumbers, visualAnalysis), 6500, {
          userId: auth.user.id,
          feature: "paper_learning",
          subfeature: "build_session",
          maxChainMs: 55000,
          perProviderMaxMs: 12000,
        })
      : null;
    let plan: Plan | null = raw ? parsePlan(raw, selectedPages.map(page => page.pageNumber), [], scopedQuestions.map(question => ({ ...question, sourcePageStart: question.sourcePageStart ?? range.start, sourcePageEnd: question.sourcePageEnd ?? range.end }))) : null;
    if (plan) plan.visualAnalysis = visualAnalysis;
    let degraded = false;
    if (!plan && !(cloudConsent && (requiredVisualPages.length > 0 || visionRenderError))) {
      // The AI could not build a session. The extracted questions still make a working, model-free
      // self-check session, so the student is never left with a dead upload.
      const fallback = buildSelfCheckPlan({ sourceName: file.name, questions: scopedQuestions, scope: paperScope, outcomes: await loadOutcomes(auth.supabase, paperScope?.syllabusId) });
      if (fallback) {
        plan = fallback as unknown as Plan;
        if (!cloudConsent) {
          plan.overview = "This session uses self-checking from the text extracted from your PDF. The PDF was not sent to an AI provider. Compare each attempt with your mark scheme; scanned pages and diagrams still need separate OCR or visual review.";
        }
        degraded = true;
      }
    }
    if (!plan) {
      const visualFailure = cloudConsent && (requiredVisualPages.length > 0 || visionRenderError || visualAnalysisError);
      await auth.supabase.from("paper_learning_sessions").update({ status: "failed", source_metadata: { extraction: ingestion.extraction.engine, extractionSchemaVersion: ingestion.schemaVersion, extractionWarnings: ingestion.extraction.warnings, questionCount: questions.length, selectedQuestionNumbers, requiredVisualPages, visualAnalysisError, visualAnalysis, pageVisuals: selectedPages.map(page => ({ pageNumber: page.pageNumber, width: page.visual.width, height: page.visual.height, imageCount: page.visual.imageCount, vectorGraphicCount: page.visual.vectorGraphicCount, hasVisualContent: page.visual.hasVisualContent })), questionIndex: questions.map(question => { const corrected = correctionResult.questions.find(item => item.questionNumber === question.questionNumber)?.questionText ?? question.questionText; return { questionNumber: question.questionNumber, sourcePageStart: question.sourcePageStart, sourcePageEnd: question.sourcePageEnd, questionText: corrected.slice(0, 6000), originalQuestionText: question.questionText.slice(0, 6000), correctedQuestionText: corrected !== question.questionText ? corrected.slice(0, 6000) : null, correctionStatus: corrected !== question.questionText ? "user-verified" : "extracted", extractionConfidence: question.extractionConfidence, extractionMethod: question.extractionMethod, textQualityScore: question.textQualityScore, qualityFlags: question.qualityFlags }; }), error: visualFailure ? "Visual source inspection was incomplete; no text-only lesson was generated." : "Cortex did not return a valid learning plan." } }).eq("id", session.id).eq("user_id", auth.user.id);
      return NextResponse.json({ error: visionRenderError ? "Cortex could not render every selected PDF page for visual inspection. No lesson was generated from incomplete evidence. Try a smaller page range or use a clearer copy." : visualFailure ? "Cortex could not confidently inspect every diagram, graph or visual on the selected pages. No lesson was generated from incomplete evidence. Try a smaller page range or a clearer PDF." : cloudConsent ? "Cortex couldn't turn these pages into a reliable learning session. The extracted paper is still preserved so you can retry." : "No reliable numbered questions could be extracted for a self-check. Enable Cortex AI if you want it to interpret the selected PDF pages." }, { status: 422 });
    }

    if (!plan.subject?.trim()) {
      await auth.supabase.from("paper_learning_sessions").update({ status: "failed" }).eq("id", session.id).eq("user_id", auth.user.id);
      return NextResponse.json({ error: cloudConsent ? "Cortex could not reliably identify this paper subject." : "Local self-check needs a recognized syllabus code so the session can be assigned to the right subject. Enable Cortex AI to let it identify the subject from the PDF." , code: "SUBJECT_NOT_ALLOWED" }, { status: 403 });
    }
    const planAccess = await resolveLearnerSubject(auth.supabase, auth.user.id, plan.subject);
    if (!planAccess.ok) {
      await auth.supabase.from("paper_learning_sessions").update({ status: "failed" }).eq("id", session.id).eq("user_id", auth.user.id);
      return NextResponse.json({ error: planAccess.error, code: "SUBJECT_NOT_ALLOWED" }, { status: planAccess.status });
    }
    plan.subject = planAccess.subject;

    const { error: updateError } = await auth.supabase.from("paper_learning_sessions").update({ status: "processed", learning_plan: plan, source_metadata: { extraction: ingestion.extraction.engine, extractionSchemaVersion: ingestion.schemaVersion, extractionWarnings: ingestion.extraction.warnings, cloudAiConsent: cloudConsent, processingMode: cloudConsent ? "local-plus-ai" : "local-only", extractedAt: new Date().toISOString(), paperScope, questionCount: questions.length, selectedPageCount: selectedPages.length, selectedPageStart: range.start, selectedPageEnd: range.end, selectionMode: selectedQuestionNumbers.length ? "questions" : "pages", selectedQuestionNumbers, pageVisuals: selectedPages.map(page => ({ pageNumber: page.pageNumber, width: page.visual.width, height: page.visual.height, imageCount: page.visual.imageCount, vectorGraphicCount: page.visual.vectorGraphicCount, hasVisualContent: page.visual.hasVisualContent })), questionIndex: questions.map(question => { const corrected = correctionResult.questions.find(item => item.questionNumber === question.questionNumber)?.questionText ?? question.questionText; return { questionNumber: question.questionNumber, sourcePageStart: question.sourcePageStart, sourcePageEnd: question.sourcePageEnd, questionText: corrected.slice(0, 6000), originalQuestionText: question.questionText.slice(0, 6000), correctedQuestionText: corrected !== question.questionText ? corrected.slice(0, 6000) : null, correctionStatus: corrected !== question.questionText ? "user-verified" : "extracted", extractionConfidence: question.extractionConfidence, extractionMethod: question.extractionMethod, textQualityScore: question.textQualityScore, qualityFlags: question.qualityFlags }; }), pageHashes: selectedPages.map(page => ({ pageNumber: page.pageNumber, textHash: page.textHash })), sourceFingerprint: selectedPages.map(page => page.textHash).join(":"), subject: plan.subject || null, level: plan.level || null, board: plan.board || null, topics: plan.topics ?? [], processedAt: new Date().toISOString() } }).eq("id", session.id).eq("user_id", auth.user.id);
    if (updateError) return NextResponse.json({ error: "The learning plan was generated but could not be saved." }, { status: 500 });

    if (!degraded) await awardXPBySource(auth.user.id, "lesson_generation", { difficulty: "medium" });
    return NextResponse.json({ id: session.id, degraded, ...safePlan(plan), pageCount: pages.length, selectedPageStart: range.start, selectedPageEnd: range.end, questionCount: questions.length, selectedQuestionNumbers });
  } catch (error) {
    if (auth && processingSessionId) {
      // An unexpected exception after session creation must not strand the
      // student's saved extraction in "processing". Only change status so
      // the already-persisted pages, question index and corrections survive.
      try {
        await auth.supabase.from("paper_learning_sessions")
          .update({ status: "failed" })
          .eq("id", processingSessionId)
          .eq("user_id", auth.user.id)
          .eq("status", "processing");
      } catch (recoveryError) {
        console.error("[learn/paper] failed to mark interrupted session recoverable:", recoveryError);
      }
    }
    return NextResponse.json({ error: error instanceof Error ? error.message : "Something went wrong while processing the paper." }, { status: 500 });
  }
}
