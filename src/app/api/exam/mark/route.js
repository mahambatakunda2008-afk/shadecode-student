import { NextResponse } from "next/server";
import { applyRateLimit, aiEndpointLimiter } from "@/lib/rate-limit/limiter";
import { examMarkSchema, validateRequestBody } from "@/lib/validation/schemas";
import { getVerifiedUser } from "@/lib/supabase/auth-helpers";
import { executeCortexText } from "@/lib/cortex/runtime/execution";
import { repairAndParseJSON } from "@/lib/ai/parseJson";
import { calculateExamScore, computeTopicScores } from "@/lib/exam/scoring";
import { normalizeExamMarkingResults } from "@/lib/exam/markingNormalization";
import { markNumeric } from "@/lib/exam/engine/numeric";
import { verifyExamPaperProof } from "@/lib/exam/paper-provenance";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { randomUUID } from "node:crypto";
import { hashExamSubmission } from "@/lib/exam/submissionIdentity";

export const dynamic = "force-dynamic";
export const maxDuration = 90;

function isMarkingShape(value) { return Boolean(value && typeof value === "object" && Array.isArray(value.results)); }

function normalizeMarkingData(value, questions) {
  if (!isMarkingShape(value)) return null;
  const results = normalizeExamMarkingResults(questions, value.results);
  const weakAreas = Array.isArray(value.weakAreas) ? value.weakAreas.filter((x) => typeof x === "string").slice(0, 20) : [];
  const strongAreas = Array.isArray(value.strongAreas) ? value.strongAreas.filter((x) => typeof x === "string").slice(0, 20) : [];
  const cortexInsight = typeof value.cortexInsight === "string" ? value.cortexInsight.slice(0, 2000) : "";
  return { results, weakAreas, strongAreas, cortexInsight };
}

function getBookletTextSnapshot(body) {
  if (!Array.isArray(body?.answerBooklet)) return [];
  return body.answerBooklet.slice(0, 100).map((page, index) => ({
    id: typeof page?.id === "string" ? page.id.slice(0, 80) : `page-${index + 1}`,
    pageNumber: Math.max(1, Math.floor(Number(page?.pageNumber) || index + 1)),
    questionId: page?.questionId !== undefined && page?.questionId !== null && Number.isSafeInteger(Number(page.questionId)) ? Number(page.questionId) : null,
    text: typeof page?.text === "string" ? page.text.trim().slice(0, 12000) : "",
  })).filter((page) => page.text);
}

function getBookletAnswers(body) {
  const byQuestion = new Map();
  for (const page of getBookletTextSnapshot(body)) {
    if (page.questionId === null) continue;
    const existing = byQuestion.get(page.questionId) || [];
    existing.push(`Answer booklet page ${page.pageNumber}: ${page.text}`);
    byQuestion.set(page.questionId, existing);
  }
  return byQuestion;
}

function markDeterministic(questions, answers) {
  const answerMap = new Map((answers || []).map((a) => [String(a.questionId), String(a.answer || "").trim()]));
  const results = questions.map((q) => {
    const answer = answerMap.get(String(q.id)) || "";
    const model = String(q.modelAnswer || "").trim();
    if (q.numeric && typeof q.numeric.exact === "number" && typeof q.numeric.tolerance === "number") {
      const marked = answer ? markNumeric(answer, q.numeric) : { correct: false };
      const correct = marked.correct;
      return { questionId: q.id, score: correct ? q.marks : 0, maxScore: q.marks, correct, feedback: !answer ? "No answer submitted." : correct ? "Correct." : marked.mistake ? `Not quite. ${marked.mistake.hint}` : "Not quite. Check your working against the model answer.", modelAnswer: model, topic: q.topic, ...(marked.mistake ? { mistakeId: marked.mistake.id } : {}) };
    }
    if (q.type === "multiple_choice") {
      const normalizeOption = (value) => String(value || "").trim().toLocaleLowerCase().replace(/\s+/g, " ");
      const options = Array.isArray(q.options) ? q.options : [];
      const labelledKey = model.match(/^(?:option\s*)?([A-D])(?:[).:\s-]|$)/i)?.[1]?.toUpperCase();
      const exactKeyMatches = options.map((option, index) => normalizeOption(option) === normalizeOption(model) ? index : -1).filter((index) => index >= 0);
      const answerIndex = Number.isInteger(q.correctOptionIndex)
        ? q.correctOptionIndex
        : labelledKey ? labelledKey.charCodeAt(0) - 65 : exactKeyMatches.length === 1 ? exactKeyMatches[0] : -1;
      const selectedLabel = answer.match(/^(?:option\s*)?([A-D])(?:[).:\s-]|$)/i)?.[1]?.toUpperCase();
      const exactSelectionMatches = options.map((option, index) => normalizeOption(option) === normalizeOption(answer) ? index : -1).filter((index) => index >= 0);
      const selectedIndex = selectedLabel ? selectedLabel.charCodeAt(0) - 65 : exactSelectionMatches.length === 1 ? exactSelectionMatches[0] : -1;
      const normalizedOptions = options.map(normalizeOption);
      const validKey = options.length >= 2 && normalizedOptions.every(Boolean) && new Set(normalizedOptions).size === options.length && Number.isInteger(answerIndex) && answerIndex >= 0 && answerIndex < options.length;
      const correct = Boolean(answer && validKey && selectedIndex === answerIndex);
      const expected = validKey ? `${String.fromCharCode(65 + answerIndex)}. ${options[answerIndex]}` : model;
      const feedback = !answer
        ? "No answer submitted."
        : !validKey
          ? "Unable to mark this MCQ reliably because its answer key or options are invalid."
          : correct ? "Correct." : `Incorrect. The correct option is ${expected}.`;
      return { questionId: q.id, score: correct ? q.marks : 0, maxScore: q.marks, correct, feedback, modelAnswer: expected, topic: q.topic };
    }
    return {
      questionId: q.id,
      score: 0,
      maxScore: q.marks,
      correct: false,
      feedback: answer ? "Saved for examiner/Cortex marking. Local keyword matching is not reliable enough to award written-answer marks." : "No answer submitted.",
      modelAnswer: model,
      topic: q.topic,
    };
  });
  const topicScores = computeTopicScores(questions, results);
  const weakAreas = topicScores.filter((x) => x.percentage < 50).map((x) => x.topic).slice(0, 20);
  const strongAreas = topicScores.filter((x) => x.percentage > 80).map((x) => x.topic).slice(0, 20);
  return { results, weakAreas, strongAreas, cortexInsight: "This paper was marked locally because AI marking was unavailable. MCQs use deterministic answer keys; written responses are saved for examiner/Cortex marking rather than guessed from keyword overlap." };
}

export async function POST(req) {
  try {
    const rateLimitCheck = await applyRateLimit(req, aiEndpointLimiter);
    if (rateLimitCheck) return rateLimitCheck;
    const { user, error: authError } = await getVerifiedUser(req);
    if (!user) return NextResponse.json({ error: authError || "You need to be signed in to mark an exam." }, { status: 401 });

    const body = await req.json();
    const validation = validateRequestBody(body, examMarkSchema);
    if (!validation.success) {
      return new Response(JSON.stringify({ error: "Validation failed", details: validation.details?.issues.map((e) => ({ field: e.path.join("."), message: e.message })) }), { status: 400, headers: { "Content-Type": "application/json" } });
    }

    const { subject, difficulty, questions, answers, timeTaken } = validation.data;
    const paperProvenance = verifyExamPaperProof(body?.paperProof, {
      userId: user.id,
      subject,
      subjectId: typeof body?.subjectId === "string" ? body.subjectId : "",
      difficulty: /o-level/i.test(difficulty) ? "easy" : /a-level/i.test(difficulty) ? "medium" : /university/i.test(difficulty) ? "hard" : difficulty,
      source: "cortex",
      questions,
    });
    const userId = user.id;
    if (!subject || !questions || !answers) return NextResponse.json({ error: "Missing required fields" }, { status: 400 });

    // Client-held question sets and reference answers are not authenticated paper provenance.
    // Keep marking available, but never persist scores or emit mastery/XP events from this route.

    let markingData = null;
    const deterministicPaper = questions.length > 0 && questions.every((q) => String(q.id).startsWith("fallback_"));

    if (deterministicPaper) {
      markingData = markDeterministic(questions, answers);
    } else {
      const bookletAnswers = getBookletAnswers(body);
      const qaText = questions.map((q, i) => {
        const answer = answers.find((a) => a.questionId === q.id);
        const bookletText = bookletAnswers.get(q.id) ?? [];
        const studentResponse = [answer?.answer || "", ...bookletText].filter(Boolean).join("\n\n");
        return `\nQ${i + 1} [${q.type}, ${q.marks} marks, topic: ${q.topic}]\nQuestion: ${q.question}\nOptions: ${q.options ? q.options.join(", ") : "N/A"}\nStudent answer and linked typed booklet work: ${studentResponse || "(no answer)"}\nTime spent: ${answer?.timeSpent || 0}s\n`;
      }).join("\n");
      const prompt = `You are an expert ${subject} examiner.\n\nMark this exam carefully.\n\nReturn ONLY valid JSON:\n{\n  "results": [{"questionId": 1, "score": 0, "maxScore": 1, "correct": false, "feedback": "short explanation", "modelAnswer": "correct answer", "topic": "topic"}],\n  "weakAreas": [],\n  "strongAreas": [],\n  "cortexInsight": "neutral analytical summary of performance"\n}\n\nRules:\n- MCQ: full or zero marks only\n- Structured: partial credit allowed\n- Keep feedback short and factual\n- Typed answer-booklet text is supplementary student work only when explicitly linked to this question.\n- Handwritten booklet ink and paper annotations are preserved but are not transcribed by this route. Never invent their contents or award marks for unseen handwriting/diagrams. State the limitation if the response depends on them.\n- weakAreas = topics < 50%\n- strongAreas = topics > 80%\n\nEXAM DATA:\n${qaText}`;

      for (let attempt = 1; attempt <= 2 && !markingData; attempt++) {
        const text = await executeCortexText(prompt, 3000, { operation: "exam.mark", userId, feature: "exam_sim", subfeature: "mark_exam", maxChainMs: 20000, perProviderMaxMs: 7000 });
        if (!text) continue;
        markingData = normalizeMarkingData(repairAndParseJSON(text, isMarkingShape), questions);
      }
      if (!markingData) markingData = markDeterministic(questions, answers);
    }

    // MCQ scores must never depend on probabilistic AI grading. Recompute every
    // objective answer against the supplied answer key, regardless of paper source.
    const mcqQuestions = questions.filter((question) => question.type === "multiple_choice");
    if (mcqQuestions.length) {
      const authoritativeMcq = new Map(markDeterministic(mcqQuestions, answers).results.map((result) => [String(result.questionId), result]));
      markingData.results = markingData.results.map((result) => authoritativeMcq.get(String(result.questionId)) ?? result);
    }

    const { totalScore, maxScore, percentage, grade } = calculateExamScore(questions, markingData.results);
    const submissionResult = { ...markingData, totalScore, maxScore, percentage, grade, timeTaken };
    let evidenceRecorded = false;
    let evidenceReason = paperProvenance.valid ? "attempt_identity_required" : "unverified_paper_provenance";

    // Only a server-signed paper, bound to this authenticated learner and exact
    // question set, can enter the trusted academic record. The attempt ledger
    // makes retries idempotent; the outbox projects Cortex/mastery asynchronously.
    if (paperProvenance.valid && typeof body?.attemptId === "string" && body.attemptId.trim()) {
      const admin = createSupabaseAdminClient();
      if (!admin) {
        evidenceReason = "trusted_submission_storage_unavailable";
      } else {
        const attemptId = body.attemptId.trim();
        const normalizedDifficulty = /o-level/i.test(difficulty) ? "easy" : /a-level/i.test(difficulty) ? "medium" : /university/i.test(difficulty) ? "hard" : difficulty;
        const payloadHash = hashExamSubmission({
          userId,
          attemptId,
          subject,
          subjectId: body.subjectId,
          difficulty: normalizedDifficulty,
          paperProof: body.paperProof,
          questions,
          answers,
          timeTaken: Number.isFinite(timeTaken) ? timeTaken : 0,
          answerBooklet: getBookletTextSnapshot(body),
        });
        const { data: claims, error: claimError } = await admin.rpc("claim_exam_submission", {
          p_user_id: userId,
          p_attempt_id: attemptId,
          p_payload_hash: payloadHash,
        });

        if (claimError) {
          console.error("[exam/mark] Submission claim failed:", claimError.message);
          evidenceReason = "trusted_submission_claim_failed";
        } else {
          const claim = Array.isArray(claims) ? claims[0] : null;
          if (claim?.state === "completed" && claim.saved_result && typeof claim.saved_result === "object") {
            return NextResponse.json({
              ...claim.saved_result,
              evidenceRecorded: true,
              paperProvenanceVerified: true,
              paperSource: paperProvenance.source,
              evidenceReason: "already_recorded",
            });
          }

          if (claim?.state === "claimed" && claim.claim_token) {
            const topicScores = computeTopicScores(questions, markingData.results).map((item) => ({
              topic: item.topic,
              percentage: item.percentage,
            }));
            const eventId = randomUUID();
            const completionEvent = {
              eventId,
              examId: attemptId,
              subject,
              syllabusId: null,
              difficulty: normalizedDifficulty,
              paperSource: paperProvenance.source,
              score: totalScore,
              maxScore,
              percentage,
              grade,
              weakAreas: markingData.weakAreas ?? [],
              strongAreas: markingData.strongAreas ?? [],
              timeTaken: Number.isFinite(timeTaken) ? Math.max(0, Math.floor(timeTaken)) : 0,
              topicScores,
            };
            const { data: completed, error: completeError } = await admin.rpc("complete_exam_submission", {
              p_user_id: userId,
              p_attempt_id: attemptId,
              p_payload_hash: payloadHash,
              p_claim_token: claim.claim_token,
              p_result: submissionResult,
              p_event: completionEvent,
            });
            if (!completeError && completed === true) {
              evidenceRecorded = true;
              evidenceReason = "verified_submission_recorded";
            } else {
              if (completeError) console.error("[exam/mark] Submission finalization failed:", completeError.message);
              evidenceReason = "trusted_submission_finalization_pending";
            }
          } else if (claim?.state === "processing") {
            evidenceReason = "submission_already_processing";
          } else if (claim?.state === "payload_conflict") {
            evidenceReason = "attempt_id_payload_conflict";
          } else {
            evidenceReason = "trusted_submission_claim_unavailable";
          }
        }
      }
    }

    return NextResponse.json({
      ...submissionResult,
      evidenceRecorded,
      paperProvenanceVerified: paperProvenance.valid,
      paperSource: paperProvenance.valid ? paperProvenance.source : null,
      evidenceReason,
    });
  } catch (err) {
    console.error("Marking error:", err);
    return NextResponse.json({ error: err instanceof Error ? err.message : "Server error" }, { status: 500 });
  }
}
