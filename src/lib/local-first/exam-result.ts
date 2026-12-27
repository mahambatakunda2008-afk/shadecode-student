import type { LocalRecord } from "./types";
import { localFirstStore } from "./store";
import { markExamLocally } from "./exam-marker";
import type { ExamAnswer, ExamQuestion, ExamResults } from "@/lib/exam/types";
import type { ExamAnswerBookletPage, ExamPaperPageAnnotations, ExamPaperSource, LocalExamAttempt } from "./exam-attempt";

export interface LocalExamResult extends ExamResults {
  attemptId: string;
  subject: string;
  topic?: string;
  level: string;
  questions: ExamQuestion[];
  answers: ExamAnswer[];
  source: "local-deterministic" | "server";
  pendingServerMark: boolean;
  submittedAt: string;
  paperMode?: LocalExamAttempt["paperMode"];
  paperSource?: ExamPaperSource;
  paperAnnotations?: ExamPaperPageAnnotations[];
  answerBooklet?: ExamAnswerBookletPage[];
}

const resultId = (userId: string, attemptId: string) => `exam_result:${userId}:${attemptId}`;

function mergeExamResult(existing: LocalExamResult | null, incoming: LocalExamResult): LocalExamResult {
  if (!existing) return incoming;
  if (existing.attemptId !== incoming.attemptId) {
    throw new Error("Refusing to merge different exam attempts into one result");
  }
  // Server marking is the higher-authority result for a given attempt. This
  // guard belongs on every write path, including local deterministic marking.
  if (existing.source === "server" && incoming.source !== "server") return existing;
  return incoming;
}

export async function submitExamLocally(input: { userId: string; attemptId: string; subject: string; topic?: string; level: string; questions: ExamQuestion[]; answers: ExamAnswer[]; timeTaken: number; submittedAt?: string; paperMode?: LocalExamAttempt["paperMode"]; paperSource?: ExamPaperSource; paperAnnotations?: ExamPaperPageAnnotations[]; answerBooklet?: ExamAnswerBookletPage[] }): Promise<LocalRecord<LocalExamResult>> {
  if (!input.userId) throw new Error("Exam result requires an authenticated user");
  if (!input.attemptId) throw new Error("Exam result requires an attempt ID");
  if (!Array.isArray(input.questions) || input.questions.length === 0) throw new Error("Exam result requires questions");
  const submittedAt = input.submittedAt ?? new Date().toISOString();
  if (!Number.isFinite(Date.parse(submittedAt))) throw new Error("Exam result has an invalid submission time");
  const marked = markExamLocally(input.questions, input.answers, input.timeTaken);
  const result: LocalExamResult = { ...marked, attemptId: input.attemptId, subject: input.subject, topic: input.topic, level: input.level, questions: input.questions, answers: input.answers, source: "local-deterministic", pendingServerMark: input.questions.some((q) => q.type !== "multiple_choice"), submittedAt, paperMode: input.paperMode, paperSource: input.paperSource, paperAnnotations: input.paperAnnotations, answerBooklet: input.answerBooklet };
  return localFirstStore.upsert({
    id: resultId(input.userId, input.attemptId),
    entity: "exam_result",
    userId: input.userId,
    payload: result,
    mergePayload: (existingPayload) => mergeExamResult(existingPayload, result),
  });
}

export async function saveExamResult(record: LocalRecord<LocalExamResult>) {
  if (!record.userId || !record.id) throw new Error("Exam result record requires identity");
  if (!record.payload?.attemptId || record.id !== resultId(record.userId, record.payload.attemptId)) {
    throw new Error("Exam result identity does not match its owner and attempt");
  }
  return localFirstStore.upsert({
    id: record.id,
    entity: "exam_result",
    userId: record.userId,
    payload: record.payload,
    // Result authority is monotonic: a later local deterministic recovery must
    // never overwrite a server-marked result for the same owner and attempt.
    // Merge inside the IndexedDB transaction so concurrent foreground/retry
    // finalization cannot race through a separate read-then-write.
    mergePayload: (existingPayload) => mergeExamResult(existingPayload, record.payload),
  });
}

export async function getLocalExamResult(userId: string, attemptId: string) {
  const record = await localFirstStore.get<LocalExamResult>(resultId(userId, attemptId));
  return record?.userId === userId && !record.deletedAt ? record : null;
}

export async function deleteLocalExamResult(userId: string, attemptId: string) {
  if (!userId || !attemptId) return;
  await localFirstStore.remove({ id: resultId(userId, attemptId), entity: "exam_result", userId });
}

export async function getLatestLocalExamResult(userId: string) {
  if (!userId) return null;
  const records = await localFirstStore.list<LocalExamResult>("exam_result", userId);
  return records
    .filter((record) => record.userId === userId && !record.deletedAt && record.payload?.attemptId && Array.isArray(record.payload.questions) && Array.isArray(record.payload.results))
    .sort((a, b) => Date.parse(b.payload.submittedAt) - Date.parse(a.payload.submittedAt))[0] ?? null;
}
