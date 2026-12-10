import { NextResponse } from "next/server";
import { callAI } from "@/lib/ai";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createClient } from "@supabase/supabase-js";
import { applyRateLimit, aiEndpointLimiter } from "@/lib/rate-limit/limiter";
import { resolveLearnerSubject } from "@/lib/academic/subjectAccess";
import { resolveUserSystemCurriculum } from "@/lib/curriculum/user-resolution";
import { resolveAuthenticatedCortexStudentContext } from "@/lib/cortex/student-context";
import { buildSharedVerifyLearnerContext, selectSharedVerifyIntervention, selectSharedVerifyTeachingStrategy } from "@/lib/cortex/verify/shared-learner-context";
import { parseCortexJson, validateCortexObject } from "@/lib/cortex/outputContract";
import { hasCompleteMathematicalMarkup, isCleanMathematicalAudit, isValidHelpResult, selectHelpResult, type VerifyHelpLevel } from "@/lib/cortex/verify/help-level";
import { isValidVerifyMarkResult } from "@/lib/cortex/verify/result-contract";
import { resolveVerifyHelpLevel } from "@/lib/cortex/verify/intervention-selector";
import { formatVerifyTeachingStrategy, recommendVerifyTeachingStrategy, type VerifyTeachingStrategyResult } from "@/lib/cortex/verify/teaching-strategy";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const PROVIDER_TIMEOUT_MS = 20_000;
const GEMINI_KEYS = [process.env.GEMINI_API_KEY, process.env.GEMINI_API_KEY_2, process.env.GEMINI_API_KEY_3].filter(Boolean) as string[];
const GEMINI_MODELS = ["gemini-3.8-flash", "gemini-3-flash-preview"];

const CHECK_SCHEMA = `Return ONLY valid JSON with this shape:
{
  "confidence": 0.0,
  "needsRetake": false,
  "retakeReason": "",
  "problem": "",
  "score": 0,
  "correct": false,
  "cortexInsight": "",
  "steps": [{"description":"","status":"correct|incorrect|partial","note":""}],
  "feedback": "",
  "marksBreakdown": [{"criterion":"","marksLost":0,"note":""}]
}`;

function extractJson(text: string): Record<string, unknown> {
  const parsed = parseCortexJson(text);
  const validation = validateCortexObject(parsed, {
    minTextLength: 3,
    maxTextLength: 20000,
    allowEmptyStringPaths: [
      "retakeReason",
      "problem",
      /^steps\\[\\d+\\]\\.note$/,
      /^marksBreakdown\\[\\d+\\]\\.note$/,
      "level",
      "hint",
      "method",
      "solution",
      "finalAnswer",
      "content",
    ],
  });
  if (!validation.ok) throw new Error("Cortex Verify output failed shared QA.");
  return parsed as Record<string, unknown>;
}

function validCheck(value: unknown) {
  return isValidVerifyMarkResult(value);
}

function checkPrompt(subject: string, question: string, studentAnswer: string, learnerContext = "") {
  return `You are Cortex Verify, a careful academic verifier. Subject: ${subject}.
Question: ${question || "Infer the question from the image if possible."}
Student answer/working: ${studentAnswer || "The student's working is in the image."}

Assess the student's actual reasoning. Distinguish a correct method with an arithmetic slip from a fundamentally incorrect method. Do not invent missing work. If the image is unreadable, set needsRetake=true instead of guessing. Score the work fairly and explain the first important mistake.

Private learner context (use only to tailor remediation after independently marking; NEVER change marks or correctness to match past performance): ${learnerContext || "No prior learner signals."}
${CHECK_SCHEMA}`;
}

async function withTimeout<T>(promise: Promise<T>, ms = PROVIDER_TIMEOUT_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error("Provider request timed out")), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function gemini(prompt: string, images: Array<{ data: string; mimeType: string }> = []) {
  let lastError: unknown;
  for (const key of GEMINI_KEYS) {
    const client = new GoogleGenerativeAI(key);
    for (const modelName of GEMINI_MODELS) {
      try {
        const model = client.getGenerativeModel({ model: modelName, generationConfig: { responseMimeType: "application/json", maxOutputTokens: 5000 } });
        const parts: any[] = [prompt];
        images.forEach((image) => parts.push({ inlineData: image }));
        const result = await withTimeout(model.generateContent(parts));
        return { text: result.response.text(), provider: "gemini", model: modelName };
      } catch (error) { lastError = error; }
    }
  }
  throw lastError instanceof Error ? lastError : new Error("No Gemini provider available");
}

async function openAI(prompt: string, images: Array<{ data: string; mimeType: string }> = []) {
  const key = process.env.OPENAI_API_KEY;
  if (!key) throw new Error("OpenAI provider is not configured");
  const content: any[] = [{ type: "text", text: prompt }];
  images.forEach((image) => content.push({ type: "image_url", image_url: { url: `data:${image.mimeType};base64,${image.data}` } }));
  const response = await withTimeout(fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: "gpt-4o-mini", response_format: { type: "json_object" }, max_tokens: 5000, messages: [{ role: "user", content }] }),
  }));
  const data = await response.json();
  if (!response.ok) throw new Error(data?.error?.message || `OpenAI HTTP ${response.status}`);
  return { text: data.choices?.[0]?.message?.content || "", provider: "openai", model: "gpt-4o-mini" };
}

type StructuredVerifyResult = Record<string, unknown> & {
  needsRetake?: boolean;
  retakeReason?: string;
};

async function runStructured(prompt: string, images: Array<{ data: string; mimeType: string }> = [], userId: string): Promise<StructuredVerifyResult> {
  const providers = [
    async () => {
      const text = await callAI(prompt, 5000, {
        userId,
        feature: "cortex",
        subfeature: "verify",
        media: images,
        jsonResponse: true,
        skipCurriculumGrounding: true,
      });
      if (!text) throw new Error("The shared Cortex AI provider chain returned no response.");
      return { text, provider: "cortex-runtime", model: "shared-provider-chain" };
    },
    () => gemini(prompt, images),
    () => openAI(prompt, images),
  ];
  let lastError: unknown;
  for (const provider of providers) {
    try {
      const response = await provider();
      const parsed = extractJson(response.text);
      if (!parsed || typeof parsed !== "object") throw new Error("Cortex Verify returned a non-object result.");
      return {
        ...(parsed as Record<string, unknown>),
        _source: { provider: response.provider, model: response.model },
      };
    } catch (error) { lastError = error; }
  }
  throw lastError instanceof Error ? lastError : new Error("All Cortex providers failed");
}

export async function POST(req: Request) {
  try {
    // Web/PWA sessions authenticate through Supabase SSR cookies. Native clients
    // hold a Supabase access token, so validate that token and use it for RLS too.
    const authorization = req.headers.get("authorization") || "";
    const bearerToken = authorization.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
    const supabase = bearerToken
      ? createClient(
          process.env.NEXT_PUBLIC_SUPABASE_URL!,
          process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
          {
            auth: { autoRefreshToken: false, persistSession: false },
            global: { headers: { Authorization: `Bearer ${bearerToken}` } },
          },
        )
      : await createSupabaseServerClient();
    const { data: claimsData, error: authError } = await supabase.auth.getClaims(
      bearerToken || undefined,
    );
    const userId = typeof claimsData?.claims?.sub === "string" ? claimsData.claims.sub : null;
    if (authError || !userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const user = { id: userId };

    const rateLimitResponse = await applyRateLimit(req, aiEndpointLimiter);
    if (rateLimitResponse) return rateLimitResponse;

    const formData = await req.formData();
    const mode = String(formData.get("mode") || "check");
    const requestedSubject = String(formData.get("subject") || "").trim();
    const requestedSubjectId = String(formData.get("subjectId") || "").trim();
    const requestedTopicId = String(formData.get("topicId") || "").trim();
    const levelWasExplicitlyChosen = formData.get("levelExplicit") === "true";
    let adaptiveHelpLevel: "hint" | "method" | "solution" | null = null;
    let teachingStrategy: VerifyTeachingStrategyResult | null = null;
    let verifiedReceiptContext: {
      subjectKey: string;
      syllabusId: string;
      topicId: string;
      curriculumTopicKey: string;
    } | null = null;
    const subjectAccess = await resolveLearnerSubject(supabase, user.id, requestedSubject, requestedSubjectId || undefined);
    if (!subjectAccess.ok) return NextResponse.json({ error: subjectAccess.error }, { status: subjectAccess.status });
    const subject = subjectAccess.subject;
    const question = String(formData.get("question") || "").trim();
    // Cloud prompts use only server-resolved, authenticated learner evidence.
    // Never trust client-supplied learner context as prompt instructions.
    let learnerContext = "No prior learner signals.";
    try {
      const curriculum = await resolveUserSystemCurriculum(user.id, subject, bearerToken || undefined);
      const verifiedSyllabusId = curriculum.resolved.status === "resolved"
        ? curriculum.identity?.syllabusId ?? null
        : null;
      const curriculumIdentity = curriculum.resolved.status === "resolved" && curriculum.identity
        ? {
            boardId: curriculum.identity.boardId,
            qualificationId: curriculum.identity.qualificationId,
            syllabusVersion: curriculum.identity.syllabusVersion ?? "",
            subjectId: curriculum.identity.subjectId,
          }
        : undefined;
      const sharedContext = await resolveAuthenticatedCortexStudentContext(
        supabase,
        user.id,
        verifiedSyllabusId,
        curriculumIdentity,
      );
      const hasSharedEvidence = sharedContext.topics.state === "available"
        || sharedContext.curriculumObjectives.state === "available"
        || sharedContext.mistakes.state === "available"
        || sharedContext.reviewSuggestions.state === "available";
      if (hasSharedEvidence || sharedContext.interventionOutcomes.items.length) {
        learnerContext = buildSharedVerifyLearnerContext(sharedContext, subject, 3000);
      }
      // Select a teaching move only from the exact active verified topic. This is
      // a pedagogical heuristic, not a learned preference or a marking signal.
      if (requestedTopicId) {
        const topicEvidence = sharedContext.topics.items.find(item =>
          item.topicId === requestedTopicId &&
          item.subjectKey.trim().toLocaleLowerCase("en") === subject.trim().toLocaleLowerCase("en") &&
          typeof item.curriculumTopicKey === "string" && item.curriculumTopicKey.length > 0
        );
        if (topicEvidence) {
          if (verifiedSyllabusId && curriculumIdentity?.subjectId && topicEvidence.curriculumTopicKey) {
            verifiedReceiptContext = {
              subjectKey: curriculumIdentity.subjectId,
              syllabusId: verifiedSyllabusId,
              topicId: topicEvidence.topicId,
              curriculumTopicKey: topicEvidence.curriculumTopicKey,
            };
          }
          const repeated = sharedContext.mistakes.repeatedTopicErrors.find(item =>
            item.topicId === requestedTopicId && item.subjectKey.trim().toLocaleLowerCase("en") === subject.trim().toLocaleLowerCase("en")
          );
          const recurring = sharedContext.mistakes.recurringMistakes.filter(item =>
            item.topicId === requestedTopicId && item.subjectKey.trim().toLocaleLowerCase("en") === subject.trim().toLocaleLowerCase("en")
          );
          teachingStrategy = recommendVerifyTeachingStrategy({
            masteryScore: topicEvidence.masteryScore,
            attempts: topicEvidence.attempts,
            repeatedIncorrectResponses: repeated?.incorrectResponses ?? 0,
            recurringMistakeCount: recurring.length,
          });
          const learnedStrategy = selectSharedVerifyTeachingStrategy(sharedContext, subject, requestedTopicId);
          if (learnedStrategy) {
            teachingStrategy = {
              strategy: learnedStrategy.recommendedStrategy,
              reason: `Across ${learnedStrategy.cycles[learnedStrategy.recommendedStrategy]} completed cycles for this verified topic, this approach showed a descriptive ${learnedStrategy.advantage} percentage-point advantage over the next approach. This is exploratory, not causal evidence.`,
              confidence: "moderate",
              evidence: "verified-topic-history",
            };
          }
        }
      }
      // Only auto-select when the learner has not explicitly chosen a level.
      // The selector requires an exact, verified topic identity and repeated outcomes.
      if (!levelWasExplicitlyChosen && requestedTopicId) {
        adaptiveHelpLevel = selectSharedVerifyIntervention(sharedContext, subject, requestedTopicId)?.recommendedLevel ?? null;
      }
    } catch (contextError) {
      // Intelligence is an enhancement, never a blocker for marking or help.
      console.warn("[cortex verify] shared learner context unavailable; using local fallback:", contextError);
    }
    const studentAnswer = String(formData.get("studentAnswer") || "").trim();
    const imageFile = formData.get("image");
    const visualFiles = formData.getAll("visualEvidence").filter((item): item is File => item instanceof File && item.size > 0);
    if (visualFiles.length > 5) return NextResponse.json({ error: "Attach no more than five visual regions at a time." }, { status: 400 });
    if (visualFiles.length > 0 && formData.get("visualEvidenceConsent") !== "true") return NextResponse.json({ error: "Confirm that you agree to send these visual regions to cloud AI." }, { status: 403 });
    const images: Array<{ data: string; mimeType: string }> = [];
    let totalImageBytes = 0;
    if (imageFile instanceof File && imageFile.size > 0) {
      if (!imageFile.type.startsWith("image/")) return NextResponse.json({ error: "Please upload an image file." }, { status: 400 });
      if (imageFile.size > MAX_IMAGE_BYTES) return NextResponse.json({ error: "That photo is too large. Try a smaller image." }, { status: 413 });
      totalImageBytes += imageFile.size;
      images.push({ data: Buffer.from(await imageFile.arrayBuffer()).toString("base64"), mimeType: imageFile.type });
    }
    const visualContexts = formData.getAll("visualEvidenceContext").slice(0, 5).map((value) => {
      if (typeof value !== "string") return "";
      try {
        const parsed = JSON.parse(value) as { label?: unknown; annotation?: unknown };
        return [typeof parsed.label === "string" ? parsed.label.slice(0, 100) : "Visual region", typeof parsed.annotation === "string" ? parsed.annotation.slice(0, 1000) : ""].filter(Boolean).join(": ");
      } catch { return "Unlabelled visual region"; }
    });
    for (const file of visualFiles) {
      if (!["image/webp", "image/png", "image/jpeg"].includes(file.type)) return NextResponse.json({ error: "Visual evidence must be WEBP, PNG or JPEG." }, { status: 400 });
      if (file.size > 4 * 1024 * 1024) return NextResponse.json({ error: "Each visual crop must be 4 MB or smaller." }, { status: 413 });
      totalImageBytes += file.size;
      if (totalImageBytes > 8 * 1024 * 1024) return NextResponse.json({ error: "Combined image evidence must be 8 MB or smaller. Select fewer or smaller regions." }, { status: 413 });
      images.push({ data: Buffer.from(await file.arrayBuffer()).toString("base64"), mimeType: file.type });
    }
    const visualContext = visualContexts.length ? "\nVisual evidence supplied by the student (labels/notes are student-provided, not verified):\n" + visualContexts.map((item, index) => (index + 1) + ". " + item).join("\n") : "";
    const evidencePrompt = (prompt: string) => prompt + visualContext;

    if (mode === "practice") {
      if (!question) return NextResponse.json({ error: "A source question is required to create transfer practice." }, { status: 400 });
      const prompt = `You are Cortex, a careful ${subject} teacher. Create ONE fresh transfer-practice question based on the source question below. Test the same underlying skill and topic, but change the values, context, representation, or reasoning demand so it is not a copy. Keep it appropriate to the student's curriculum and level. Do not include a solution, hints, marking rubric, or answer. The question must be self-contained and answerable without the original question. If the source question is too unclear to identify the skill, return an error object instead.\nSubject: ${subject}\nTopic: ${requestedTopicId || "Use the source question's topic"}\nSource question: ${question}\nStudent's prior attempt: ${studentAnswer || "Not supplied"}\nReturn ONLY JSON: {"practiceQuestion":"...","skill":"short skill label"}`;
      const generated = await runStructured(prompt, [], user.id);
      const practiceQuestion = typeof generated.practiceQuestion === "string" ? generated.practiceQuestion.trim() : "";
      const skill = typeof generated.skill === "string" ? generated.skill.trim().slice(0, 120) : "";
      if (practiceQuestion.length < 12 || practiceQuestion.length > 4000) {
        return NextResponse.json({ error: "Cortex could not create a reliable fresh practice question. Try again with a clearer source question." }, { status: 502 });
      }
      return NextResponse.json({ practiceQuestion, skill, generated: true });
    }

    if (mode === "check") {
      if (!question && !studentAnswer && images.length === 0) return NextResponse.json({ error: "Add a question, your working, or a photo first." }, { status: 400 });
      const result = await runStructured(evidencePrompt(checkPrompt(subject, question, studentAnswer, learnerContext)), images, user.id);
      if (result.needsRetake) return NextResponse.json({ needsRetake: true, retakeReason: result.retakeReason || "I could not read the work clearly enough." }, { status: 422 });
      if (!validCheck(result)) return NextResponse.json({ error: "Cortex returned an unverified assessment. No score was recorded. Please try again." }, { status: 502 });
      return NextResponse.json(result);
    }

    if (mode === "help") {
      const requestedLevel = String(formData.get("level") || "hint");
      if (!["hint", "method", "solution"].includes(requestedLevel)) return NextResponse.json({ error: "Choose a valid help level." }, { status: 400 });
      const level = resolveVerifyHelpLevel({
        requestedLevel: requestedLevel as "hint" | "method" | "solution",
        explicit: levelWasExplicitlyChosen,
        recommendedLevel: adaptiveHelpLevel,
      });
      if (!question && images.length === 0) return NextResponse.json({ error: "Add the question or a photo first." }, { status: 400 });
      const instruction = level === "hint"
        ? "Give one useful hint only. Do not provide the method, solution, final answer, or content that reveals them. Return the hint field only."
        : level === "method"
          ? "Explain the relevant method and next steps, but do not provide the final answer or a complete worked solution. Return the method field only."
          : "Give a complete worked solution because the student explicitly requested it. Return the solution and finalAnswer fields where appropriate.";
      const teachingInstruction = teachingStrategy ? formatVerifyTeachingStrategy(teachingStrategy) : "TEACHING STRATEGY: diagnostic-first (low confidence; insufficient-history). Start with one brief diagnostic prompt, then adapt to the response. Do not assume a preferred learning style. Use visuals only when they genuinely clarify the concept.";
      const prompt = `You are Cortex, an expert ${subject} teacher producing a mathematically precise, fully readable worked explanation. Subject: ${subject}. Question: ${question || "Read the question from the image."} Student attempt: ${studentAnswer || "The student has not provided an attempt yet."} Help level: ${level}. ${instruction}\n\n${teachingInstruction}\n\nPrivate learner context: ${learnerContext || "No prior learner signals."} Adapt your explanation to recurring errors and avoid repeating the same question when a fresh transfer question can test the same skill. Do not assume the learner has mastered or failed a concept solely from this context.

FORMATTING RULES (mandatory): Write every mathematical expression using valid LaTeX delimiters: use \\( ... \\) for inline mathematics and \\[ ... \\] for standalone/display mathematics. Never leave equations, variables, subscripts, superscripts, fractions, roots, coordinates or operators as unformatted plain-text fragments. Use valid LaTeX such as \\frac{a}{b}, \\sqrt{10}, x_{B}, r^2, and \\begin{aligned}...\\end{aligned}. Keep each complete expression inside its delimiters. Do not split a mathematical expression across ordinary prose lines. Define every symbol before using it, preserve all signs and brackets, and show substitutions in complete equations. Use numbered steps with one clear operation per step. End with a clearly labelled final answer. Before returning, independently check every substitution, arithmetic operation, sign, coordinate, exponent and final result; the finalAnswer must agree exactly with the worked solution. If the question image is unclear or a symbol cannot be read confidently, state the uncertainty and do not guess. Never omit mathematical symbols to make the prose shorter.

Keep explanations student-friendly and curriculum-aware. Return ONLY valid JSON with the requested help-level field; all math delimiters must be inside the JSON string values.`;
      const result = await runStructured(evidencePrompt(prompt), images, user.id);
      const helpLevel = level as VerifyHelpLevel;
      if (!isValidHelpResult(result, helpLevel)) return NextResponse.json({ error: "Cortex returned incomplete help for the selected level. Please try again." }, { status: 502 });
      if (helpLevel === "solution" && /math/i.test(subject)) {
        const solutionText = typeof result.solution === "string" ? result.solution : typeof result.content === "string" ? result.content : "";
        if (!hasCompleteMathematicalMarkup(solutionText)) {
          return NextResponse.json({ error: "Cortex could not preserve the mathematical notation in this solution. Please try again." }, { status: 502 });
        }

        // Independently audit the completed derivation against the original
        // question. This catches contradictions between working and finalAnswer.
        const auditPrompt = `Act as an independent Cambridge Mathematics examiner. Audit this worked solution without rewriting it.
Original question: ${question || "Read the question from the supplied image evidence."}
Worked solution: ${solutionText}
Claimed final answer: ${typeof result.finalAnswer === "string" ? result.finalAnswer : "(not separately supplied)"}
Return ONLY JSON: {"consistent":true,"issues":[]}
Set consistent=false if any substitution, arithmetic, sign, coordinate, exponent, equation, or final answer is wrong, missing, or contradicts another line. Recalculate independently from the original question and any supplied image evidence. Do not accept a final answer merely because it repeats the solution. If the question is ambiguous or cannot be independently checked, set consistent=false and explain why in issues.`;
        // Include the original image evidence as well. Without it, image-only
        // questions cannot be independently audited and must not be guessed.
        const audit = await runStructured(auditPrompt, images, user.id);
        if (!isCleanMathematicalAudit(audit)) {
          return NextResponse.json({ error: "Cortex detected a possible mathematical inconsistency and withheld this solution. Please try again." }, { status: 502 });
        }
      }
      let interventionReceiptId: string | null = null;
      if (verifiedReceiptContext) {
        try {
          const serviceUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
          const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
          if (serviceUrl && serviceKey) {
            const admin = createClient(serviceUrl, serviceKey, {
              auth: { autoRefreshToken: false, persistSession: false },
            });
            const { data: receipt, error: receiptError } = await admin
              .from("cortex_verify_intervention_receipts")
              .insert({
                user_id: user.id,
                subject_key: verifiedReceiptContext.subjectKey,
                syllabus_id: verifiedReceiptContext.syllabusId,
                topic_id: verifiedReceiptContext.topicId,
                curriculum_topic_key: verifiedReceiptContext.curriculumTopicKey,
                intervention_level: helpLevel,
                teaching_strategy: teachingStrategy?.strategy ?? "diagnostic-first",
              })
              .select("id")
              .single();
            if (receiptError) throw receiptError;
            interventionReceiptId = receipt.id;
          }
        } catch (receiptError) {
          // Help remains available if durable receipt storage is temporarily down.
          console.warn("[cortex verify] intervention receipt unavailable:", receiptError);
        }
      }
      return NextResponse.json({
        ...selectHelpResult(result, helpLevel),
        ...(interventionReceiptId ? { interventionReceiptId } : {}),
        ...(adaptiveHelpLevel ? { adaptiveSelection: true } : {}),
        ...(teachingStrategy ? { teachingStrategy: teachingStrategy.strategy, teachingStrategyConfidence: teachingStrategy.confidence, ...(teachingStrategy.evidence === "verified-topic-history" ? { teachingStrategyEvidence: "verified-topic-history" } : {}) } : { teachingStrategy: "diagnostic-first", teachingStrategyConfidence: "low", teachingStrategyEvidence: "insufficient-history" }),
      });
    }

    return NextResponse.json({ error: "Unknown Cortex mode." }, { status: 400 });
  } catch (error) {
    console.error("[cortex/verify]", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Cortex Verify is temporarily unavailable. Please try again." }, { status: 502 });
  }
}
