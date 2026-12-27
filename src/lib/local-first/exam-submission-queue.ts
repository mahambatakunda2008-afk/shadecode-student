import type { ExamAnswer, ExamQuestion, ExamResults } from "@/lib/exam/types";
import type { ExamAnswerBookletPage, ExamPaperPageAnnotations, ExamPaperSource, LocalExamAttempt } from "./exam-attempt";
import { fetchWithTimeout } from "@/lib/async/fetchWithTimeout";
import { getLocalExamResult, saveExamResult, submitExamLocally } from "./exam-result";
import { localFirstStore } from "./store";

export interface PendingExamSubmission {
  userId: string;
  attemptId: string;
  subject: string;
  topic?: string;
  level: string;
  questions: ExamQuestion[];
  answers: ExamAnswer[];
  timeTaken: number;
  submittedAt: string;
  paperProof?: string | null;
  paperSubjectId?: string | null;
  paperMode?: LocalExamAttempt["paperMode"];
  paperSource?: ExamPaperSource;
  paperAnnotations?: ExamPaperPageAnnotations[];
  answerBooklet?: ExamAnswerBookletPage[];
}

const idFor = (userId: string, attemptId: string) => `exam_submission:${userId}:${attemptId}`;
const syncInFlightByUser = new Map<string, Promise<{ synced: number; pending: number }>>();

export async function queueExamSubmission(input: PendingExamSubmission) {
  if (!input.userId || !input.attemptId) throw new Error("Queued exam submission requires identity");
  if (!Number.isFinite(Date.parse(input.submittedAt))) throw new Error("Queued exam submission has an invalid timestamp");
  return localFirstStore.upsert({
    id: idFor(input.userId, input.attemptId),
    entity: "exam_submission",
    userId: input.userId,
    payload: input,
    // An attempt ID is the idempotency key. Once a submission is durably
    // queued, a second tab/device retry must not replace its original answers,
    // timestamp, or paper evidence with a later payload.
    mergePayload: (existingPayload) => {
      if (!existingPayload) return input;
      if (existingPayload.userId !== input.userId || existingPayload.attemptId !== input.attemptId) {
        throw new Error("Queued exam submission identity does not match its owner and attempt");
      }
      return existingPayload;
    },
  });
}

export async function getQueuedExamSubmission(userId: string, attemptId: string) {
  const record = await localFirstStore.get<PendingExamSubmission>(idFor(userId, attemptId));
  return record?.userId === userId && !record.deletedAt ? record.payload : null;
}

/**
 * Retry server marking for durable offline submissions. The queue entry is only
 * removed after the server result is saved locally, so a failed write can safely
 * retry against the server's idempotent attempt ledger.
 */
export function syncQueuedExamSubmissions(
  userId: string,
  accessToken: string,
  shouldContinue: () => boolean | Promise<boolean> = () => true,
): Promise<{ synced: number; pending: number }> {
  if (!userId || !accessToken) return Promise.resolve({ synced: 0, pending: 0 });
  const existing = syncInFlightByUser.get(userId);
  if (existing) return existing;
  const run = runQueuedExamSubmissionSync(userId, accessToken, shouldContinue);
  syncInFlightByUser.set(userId, run);
  void run.finally(() => { if (syncInFlightByUser.get(userId) === run) syncInFlightByUser.delete(userId); }).catch(() => undefined);
  return run;
}

async function runQueuedExamSubmissionSync(
  userId: string,
  accessToken: string,
  shouldContinue: () => boolean | Promise<boolean>,
): Promise<{ synced: number; pending: number }> {
  const records = await localFirstStore.list<PendingExamSubmission>("exam_submission", userId);
  let synced = 0;
  let pending = 0;
  const mayContinue = async () => {
    try { return await shouldContinue(); } catch { return false; }
  };
  for (let index = 0; index < records.length; index += 1) {
    const record = records[index];
    if (record.userId !== userId || record.deletedAt || record.payload?.userId !== userId) continue;
    if (!(await mayContinue())) {
      pending += records.length - index;
      break;
    }
    const item = record.payload;
    if (!item.attemptId || !item.questions?.length || !Array.isArray(item.answers)) continue;
    try {
      const response = await fetchWithTimeout("/api/exam/mark", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify({
          subject: item.subject,
          subjectId: item.paperSubjectId ?? undefined,
          paperProof: item.paperProof ?? undefined,
          difficulty: item.level,
          questions: item.questions,
          answers: item.answers,
          timeTaken: item.timeTaken,
          attemptId: item.attemptId,
          paperSource: item.paperSource,
          answerBooklet: item.answerBooklet?.map(({ id, pageNumber, questionId, text }) => ({ id, pageNumber, questionId, text })),
        }),
      }, 35000);
      if (!response.ok) throw new Error(`Server marking failed (${response.status})`);
      const serverResult = await response.json() as Partial<ExamResults> & { evidenceRecorded?: boolean; paperProvenanceVerified?: boolean; evidenceReason?: string };
      if (!Array.isArray(serverResult.results) || typeof serverResult.totalScore !== "number" || typeof serverResult.maxScore !== "number") {
        throw new Error("Server returned an incomplete exam result");
      }
      if (item.paperProof && serverResult.paperProvenanceVerified && serverResult.evidenceRecorded !== true) {
        throw new Error("Verified exam evidence is still being finalized; keep the submission queued for retry.");
      }
      // The account may change while the marking request is in flight. Keep the
      // durable queue untouched rather than completing another account's session.
      if (!(await mayContinue())) {
        pending += records.length - index;
        break;
      }
      const local = await getLocalExamResult(userId, item.attemptId);
      const baseRecord = local ?? await submitExamLocally(item);
      await saveExamResult({
          ...baseRecord,
          payload: {
            ...baseRecord.payload,
            ...serverResult,
            subject: item.subject,
            topic: item.topic,
            attemptId: item.attemptId,
            level: item.level,
            questions: item.questions,
            answers: item.answers,
            source: "server",
            pendingServerMark: false,
            submittedAt: item.submittedAt,
            paperMode: item.paperMode,
            paperSource: item.paperSource,
            paperAnnotations: item.paperAnnotations,
            answerBooklet: item.answerBooklet,
          },
        });
      if (!(await mayContinue())) {
        pending += records.length - index;
        break;
      }
      await localFirstStore.remove({ id: record.id, entity: "exam_submission", userId });
      synced += 1;
    } catch {
      pending += 1;
    }
  }
  return { synced, pending };
}

export async function finalizeQueuedExamSubmission(input: PendingExamSubmission) {
  const result = await getLocalExamResult(input.userId, input.attemptId);
  if (result) return result;
  throw new Error("Queued exam result is not available yet; retry server marking when online.");
}

/**
 * Persist a successful foreground cloud mark before acknowledging its durable
 * submission queue entry. If this write fails, the queue remains retryable.
 */
export async function saveServerMarkedExamResult(
  userId: string,
  attemptId: string,
  serverResult: Partial<ExamResults> & { evidenceRecorded?: boolean; paperProvenanceVerified?: boolean; evidenceReason?: string },
) {
  const item = await getQueuedExamSubmission(userId, attemptId);
  if (!item) throw new Error("The durable exam submission is unavailable for result recovery.");
  if (!Array.isArray(serverResult.results) || typeof serverResult.totalScore !== "number" || typeof serverResult.maxScore !== "number") {
    throw new Error("Server returned an incomplete exam result");
  }
  if (item.paperProof && serverResult.paperProvenanceVerified && serverResult.evidenceRecorded !== true) {
    throw new Error("Verified exam evidence is still being finalized; keep the submission queued for retry.");
  }
  const local = await getLocalExamResult(userId, attemptId);
  const baseRecord = local ?? await submitExamLocally(item);
  await saveExamResult({
    ...baseRecord,
    payload: {
      ...baseRecord.payload,
      ...serverResult,
      subject: item.subject,
      topic: item.topic,
      attemptId: item.attemptId,
      level: item.level,
      questions: item.questions,
      answers: item.answers,
      source: "server",
      pendingServerMark: false,
      submittedAt: item.submittedAt,
      paperMode: item.paperMode,
      paperSource: item.paperSource,
      paperAnnotations: item.paperAnnotations,
      answerBooklet: item.answerBooklet,
    },
  });
  await localFirstStore.remove({ id: idFor(userId, attemptId), entity: "exam_submission", userId });
  return true;
}
