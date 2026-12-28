import type { LocalRecord } from "./types";
import { localFirstStore } from "./store";

export type LocalExamQuestion = {
  id: number;
  type: "multiple_choice" | "short_answer" | "structured" | "essay";
  modelAnswer?: string;
  correctOptionIndex?: number;
  markingCriteria?: string;
  numeric?: unknown;
  syllabusIdentity?: unknown;
  offlineMarking?: unknown;
  question: string;
  options?: string[];
  marks: number;
  topic: string;
};

export type LocalExamAnswer = { questionId: number; answer: string; timeSpent: number };

export type ExamPaperSource = {
  sourceId: string;
  kind: "pdf" | "generated" | "reconstructed";
  contentHash: string;
  pageCount: number;
  pages?: Array<{ width: number; height: number }>;
  title?: string;
  provenance?: {
    publisher?: string;
    qualification?: string;
    syllabusCode?: string;
    sourceUrl?: string;
    rightsNote?: string;
  };
};

export type ExamPaperInkPoint = { x: number; y: number; pressure?: number };
export type ExamPaperStroke = {
  id: string;
  tool: "pen" | "highlighter" | "eraser";
  color: string;
  width: number;
  points: ExamPaperInkPoint[];
};
export type ExamPaperTextObject = {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  text: string;
  fontSize: number;
};
export type ExamPaperPageAnnotations = {
  pageIndex: number;
  strokes: ExamPaperStroke[];
  textObjects: ExamPaperTextObject[];
  /** Editable vector snapshot for the reconstructed paper's page canvas. */
  canvasSnapshot?: string;
  /** Typed working saved with the exam attempt, not only browser storage. */
  writtenWorking?: string;
};
export type ExamAnswerBookletPage = {
  id: string;
  pageNumber: number;
  questionId?: number;
  subQuestionRef?: string;
  text: string;
  strokes: ExamPaperStroke[];
  canvas?: string;
};

export type ExamAttemptCloudSnapshot = {
  attemptId: string;
  userId: string;
  subject: string;
  topic: string;
  level: number;
  count: number;
  questions: LocalExamQuestion[];
  answers: LocalExamAnswer[];
  current: number;
  seconds: number;
  totalSeconds: number;
  startedAt: number;
  flags: number[];
  canvas?: string;
  paperMode?: "question" | "original-paper" | "reconstructed-paper";
  paperSource?: ExamPaperSource;
  paperAnnotations?: ExamPaperPageAnnotations[];
  answerBooklet?: ExamAnswerBookletPage[];
  paperProof?: string | null;
  paperSubjectId?: string | null;
  status: "active" | "submitted";
  updatedAt: string;
  submittedAt?: string;
};

export type ExamAttemptSyncState = {
  serverRevision: number;
  pendingOperation?: { operationId: string; baseServerRevision: number };
  conflict?: { serverRevision: number; cloudSnapshot: ExamAttemptCloudSnapshot | null; updatedAt: string; deviceId: string };
};

export type LocalExamAttempt = {
  attemptId: string;
  userId?: string;
  subject: string;
  topic: string;
  level: number;
  count: number;
  questions: LocalExamQuestion[];
  answers: LocalExamAnswer[];
  current: number;
  seconds: number;
  totalSeconds: number;
  startedAt: number;
  flags: number[];
  canvas?: string;
  /** Format is optional for backwards compatibility with saved attempts created before Paper Mode. */
  paperMode?: "question" | "original-paper" | "reconstructed-paper";
  /** Immutable source identity; never store a temporary signed download URL here. */
  paperSource?: ExamPaperSource;
  /** Page-relative vector annotations, separate from the immutable source PDF. */
  paperAnnotations?: ExamPaperPageAnnotations[];
  /** Expandable learner-owned answer booklet pages. */
  answerBooklet?: ExamAnswerBookletPage[];
  paperProof?: string | null;
  paperSubjectId?: string | null;
  status: "active" | "submitted";
  updatedAt: string;
  submittedAt?: string;
  /** Server sync metadata is local-only and never sent as part of the cloud payload. */
  sync?: ExamAttemptSyncState;
};

const key = (userId: string, attemptId: string) => `exam_attempt:${userId}:${attemptId}`;

function createSyncOperationId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (character) => {
    const value = Math.floor(Math.random() * 16);
    return (character === "x" ? value : (value & 3) | 8).toString(16);
  });
}

function requireUser(userId: string) {
  if (!userId) throw new Error("Exam attempts require an authenticated user");
}

export async function getExamAttempt(userId: string, attemptId: string): Promise<LocalExamAttempt | null> {
  requireUser(userId);
  if (!attemptId) return null;
  const record = await localFirstStore.get<LocalExamAttempt>(key(userId, attemptId));
  return record?.userId === userId && !record.deletedAt ? record.payload : null;
}

export async function saveExamAttempt(userId: string, attempt: LocalExamAttempt): Promise<LocalRecord<LocalExamAttempt>> {
  requireUser(userId);
  if (!attempt.attemptId || !attempt.questions.length) throw new Error("Exam attempt is incomplete");
  if (attempt.userId && attempt.userId !== userId) throw new Error("Exam attempt owner does not match the active account");
  if (!Number.isFinite(attempt.startedAt) || attempt.startedAt <= 0) throw new Error("Exam attempt has an invalid start time");
  const seconds = Math.max(0, Math.floor(attempt.seconds));
  const totalSeconds = Math.max(seconds, Math.floor(attempt.totalSeconds));
  const current = Math.max(0, Math.min(attempt.questions.length - 1, Math.floor(attempt.current)));
  const payload: LocalExamAttempt = {
    ...attempt,
    userId,
    seconds,
    totalSeconds,
    current,
    updatedAt: new Date().toISOString(),
  };
  return localFirstStore.upsert<LocalExamAttempt>({
    id: key(userId, attempt.attemptId),
    entity: "exam_attempt",
    userId,
    payload,
    // The IndexedDB read/merge/write is one transaction. In particular, an old
    // active snapshot must never reopen an attempt that has already been submitted.
    mergePayload: (existing) => {
      if (!existing) return {
        ...payload,
        sync: {
          serverRevision: 0,
          pendingOperation: { operationId: createSyncOperationId(), baseServerRevision: 0 },
        },
      };
      if (existing.attemptId !== attempt.attemptId || (existing.userId && existing.userId !== userId)) {
        throw new Error("Exam attempt identity does not match its owner and attempt");
      }
      if (existing.status === "submitted") return existing;
      const serverRevision = Math.max(0, Math.floor(existing.sync?.serverRevision ?? 0));
      const operationId = createSyncOperationId();
      return {
        ...payload,
        sync: {
          serverRevision,
          pendingOperation: { operationId, baseServerRevision: serverRevision },
          ...(existing.sync?.conflict ? { conflict: existing.sync.conflict } : {}),
        },
      };
    },
  });
}

export async function deleteExamAttempt(userId: string, attemptId: string): Promise<void> {
  requireUser(userId);
  const recordId = key(userId, attemptId);
  const existing = await localFirstStore.get<LocalExamAttempt>(recordId);
  if (!existing || existing.userId !== userId || existing.deletedAt) throw new Error("Exam attempt not found");
  await localFirstStore.acknowledgeEntityOperations(userId, "exam_attempt", recordId);
  await localFirstStore.hydrate({
    ...existing,
    updatedAt: Date.now(),
    version: existing.version + 1,
    deletedAt: Date.now(),
  });
}

export async function getLatestActiveExamAttempt(userId: string): Promise<LocalExamAttempt | null> {
  requireUser(userId);
  const records = await localFirstStore.list<LocalExamAttempt>("exam_attempt", userId);
  const active = records
    .filter((record) => record.userId === userId && !record.deletedAt && record.payload?.userId === userId && record.payload.status === "active")
    .sort((a, b) => Date.parse(b.payload.updatedAt) - Date.parse(a.payload.updatedAt));
  return active[0]?.payload ?? null;
}
