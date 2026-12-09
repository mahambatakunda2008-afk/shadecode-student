import { saveExamAttempt, type LocalExamAttempt } from "./exam-attempt";
import { getLocalExamResult, submitExamLocally } from "./exam-result";
import { getQueuedExamSubmission, queueExamSubmission } from "./exam-submission-queue";
import type { ExamQuestion, ExamResults } from "@/lib/exam/types";

export async function submitExamOffline(attempt: LocalExamAttempt, questions: ExamQuestion[], now = new Date().toISOString()): Promise<ExamResults> {
  if (!attempt.userId) throw new Error("Exam submission requires an authenticated user");
  if (!attempt.attemptId) throw new Error("Exam submission requires an attempt ID");
  if (!questions.length) throw new Error("Cannot submit an empty exam");
  if (!Number.isFinite(Date.parse(now))) throw new Error("Exam submission has an invalid timestamp");

  // A retry after a partial local write must reuse the original submission,
  // not replace its timestamp or elapsed time with values from a later retry.
  const queuedSubmission = await getQueuedExamSubmission(attempt.userId, attempt.attemptId);
  const existingResult = await getLocalExamResult(attempt.userId, attempt.attemptId);
  if (queuedSubmission || existingResult) {
    const pending = queuedSubmission ?? {
      userId: attempt.userId,
      attemptId: attempt.attemptId,
      subject: attempt.subject,
      topic: attempt.topic,
      level: ["O-Level standard", "A-Level standard", "university entrance standard"][Math.max(0, Math.min(2, Math.floor(attempt.level)))],
      questions,
      answers: attempt.answers,
      timeTaken: Math.max(0, attempt.totalSeconds - attempt.seconds),
      submittedAt: existingResult!.payload.submittedAt,
      paperProof: attempt.paperProof ?? null,
      paperSubjectId: attempt.paperSubjectId ?? null,
      paperMode: attempt.paperMode,
      paperSource: attempt.paperSource,
      paperAnnotations: attempt.paperAnnotations,
      answerBooklet: attempt.answerBooklet,
    };
    const resultRecord = existingResult ?? await submitExamLocally(pending);
    await saveExamAttempt(attempt.userId, {
      ...attempt,
      status: "submitted",
      updatedAt: pending.submittedAt,
      submittedAt: pending.submittedAt,
      seconds: 0,
    });
    return resultRecord.payload;
  }
  if (attempt.status === "submitted") throw new Error("Exam attempt has already been submitted");

  const pending = {
    userId: attempt.userId,
    attemptId: attempt.attemptId,
    subject: attempt.subject,
    topic: attempt.topic,
    level: ["O-Level standard", "A-Level standard", "university entrance standard"][Math.max(0, Math.min(2, Math.floor(attempt.level)))],
    questions,
    answers: attempt.answers,
    timeTaken: Math.max(0, attempt.totalSeconds - attempt.seconds),
    submittedAt: now,
    paperProof: attempt.paperProof ?? null,
    paperSubjectId: attempt.paperSubjectId ?? null,
    paperMode: attempt.paperMode,
    paperSource: attempt.paperSource,
    paperAnnotations: attempt.paperAnnotations,
    answerBooklet: attempt.answerBooklet,
  };

  await queueExamSubmission(pending);
  const resultRecord = await submitExamLocally(pending);

  await saveExamAttempt(attempt.userId, {
    ...attempt,
    status: "submitted",
    updatedAt: now,
    submittedAt: now,
    seconds: 0,
  });

  return resultRecord.payload;
}