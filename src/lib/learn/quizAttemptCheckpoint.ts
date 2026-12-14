import { localFirstStore } from "@/lib/local-first/store";
import { localWorkspaceStore } from "@/lib/local-first/workspaceStore";
import { getActiveWorkspaceId, listLocalWorkspaces } from "@/lib/local-first/workspaceIdentity";
import type { WorkspaceJson } from "@/lib/storage/sqliteWorkspace";

export interface SafeQuizQuestion {
  id: number | string;
  question: string;
  options: string[];
  explanation: string;
  correctIndex?: number;
}

export interface QuizAttemptCheckpoint {
  attemptId: string;
  lessonId: string;
  questions: SafeQuizQuestion[];
  answers: number[];
  current: number;
  selected: number | null;
  confirmed: boolean;
  offlinePractice?: boolean;
  completedOffline?: boolean;
  updatedAt: string;
}

const checkpointId = (userId: string, lessonId: string) =>
  `quiz_attempt_checkpoint:${userId}:${lessonId}`;
const browserCheckpointId = (userId: string, lessonId: string) =>
  `shadecode:learn:quiz-checkpoint:v1:${encodeURIComponent(userId)}:${encodeURIComponent(lessonId)}`;

const workspaceCheckpointId = (lessonId: string) => `quiz-attempt-checkpoint:${lessonId}`;
const workspaceResultId = (attemptId: string) => `quiz-attempt-result:${attemptId}`;

function hasSingleWorkspace(): boolean {
  try {
    return listLocalWorkspaces().length <= 1;
  } catch {
    return false;
  }
}

function workspaceCheckpointBrowserKey(lessonId: string): string | null {
  try {
    const workspaceId = getActiveWorkspaceId();
    return workspaceId
      ? `shadecode:workspace:quiz-checkpoint:v1:${workspaceId}:${encodeURIComponent(lessonId)}`
      : null;
  } catch {
    return null;
  }
}

function workspaceResultBrowserPrefix(): string | null {
  try {
    const workspaceId = getActiveWorkspaceId();
    return workspaceId ? `shadecode:workspace:quiz-result:v1:${workspaceId}:` : null;
  } catch {
    return null;
  }
}

function checkpointPayload(checkpoint: QuizAttemptCheckpoint): WorkspaceJson {
  return {
    attemptId: checkpoint.attemptId,
    lessonId: checkpoint.lessonId,
    questions: checkpoint.questions.map((question) => ({
      id: question.id,
      question: question.question,
      options: [...question.options],
      explanation: question.explanation,
      ...(question.correctIndex === undefined ? {} : { correctIndex: question.correctIndex }),
    })),
    answers: [...checkpoint.answers],
    current: checkpoint.current,
    selected: checkpoint.selected,
    confirmed: checkpoint.confirmed,
    ...(checkpoint.offlinePractice === undefined ? {} : { offlinePractice: checkpoint.offlinePractice }),
    ...(checkpoint.completedOffline === undefined ? {} : { completedOffline: checkpoint.completedOffline }),
    updatedAt: checkpoint.updatedAt,
  };
}

function resultPayload(result: SavedQuizAttemptResult & { savedAt?: string }): WorkspaceJson {
  return {
    attemptId: result.attemptId,
    lessonId: result.lessonId,
    questions: result.questions.map((question) => ({
      id: question.id,
      question: question.question,
      options: [...question.options],
      explanation: question.explanation,
      ...(question.correctIndex === undefined ? {} : { correctIndex: question.correctIndex }),
    })),
    answers: [...result.answers],
    correct: result.correct,
    total: result.total,
    percentage: result.percentage,
    offlinePractice: result.offlinePractice,
    completedAt: result.completedAt,
    ...(result.savedAt ? { savedAt: result.savedAt } : {}),
  };
}

async function saveWorkspaceCheckpoint(checkpoint: QuizAttemptCheckpoint): Promise<boolean> {
  const key = workspaceCheckpointBrowserKey(checkpoint.lessonId);
  let databaseSaved = false;
  try {
    await localWorkspaceStore.put({
      id: workspaceCheckpointId(checkpoint.lessonId),
      entity: "quiz-attempt-checkpoint",
      payload: checkpointPayload(checkpoint),
    });
    databaseSaved = true;
  } catch {
    // Continue to the workspace-scoped browser recovery copy.
  }
  let fallbackSaved = false;
  try {
    if (typeof window !== "undefined" && key) {
      window.localStorage.setItem(key, JSON.stringify(checkpoint));
      fallbackSaved = true;
    }
  } catch {
    // OPFS and browser storage are independent recovery lanes.
  }
  return databaseSaved || fallbackSaved;
}

async function readWorkspaceCheckpoint(lessonId: string): Promise<QuizAttemptCheckpoint | null> {
  const key = workspaceCheckpointBrowserKey(lessonId);
  let databaseCheckpoint: QuizAttemptCheckpoint | null = null;
  try {
    const record = await localWorkspaceStore.get<WorkspaceJson>(workspaceCheckpointId(lessonId));
    if (record?.entity === "quiz-attempt-checkpoint") {
      databaseCheckpoint = validateCheckpoint(record.payload, lessonId);
    }
  } catch {
    // Try the workspace-scoped browser copy.
  }
  let fallbackCheckpoint: QuizAttemptCheckpoint | null = null;
  try {
    if (typeof window !== "undefined" && key) {
      const raw = window.localStorage.getItem(key);
      if (raw) fallbackCheckpoint = validateCheckpoint(JSON.parse(raw), lessonId);
    }
  } catch {
    // Ignore an unavailable or malformed fallback.
  }
  if (!databaseCheckpoint) return fallbackCheckpoint;
  if (!fallbackCheckpoint) return databaseCheckpoint;
  return (Date.parse(fallbackCheckpoint.updatedAt) || 0) > (Date.parse(databaseCheckpoint.updatedAt) || 0)
    ? fallbackCheckpoint : databaseCheckpoint;
}

async function clearWorkspaceCheckpoint(lessonId: string): Promise<void> {
  try {
    await localWorkspaceStore.delete(workspaceCheckpointId(lessonId));
  } catch {
    // Keep going to clear the browser recovery copy.
  }
  const key = workspaceCheckpointBrowserKey(lessonId);
  try {
    if (typeof window !== "undefined" && key) window.localStorage.removeItem(key);
  } catch {
    // Browser storage may be disabled.
  }
}

function validateSavedResult(value: unknown, lessonId: string): SavedQuizAttemptResult | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const candidate = value as SavedQuizAttemptResult;
  const questions = sanitizeQuizQuestions(candidate.questions);
  if (candidate.lessonId !== lessonId || typeof candidate.attemptId !== "string" ||
      !questions.length || questions.length !== candidate.total ||
      !Array.isArray(candidate.answers) || candidate.answers.length !== candidate.total ||
      candidate.answers.some((answer) => !Number.isInteger(answer) || answer < 0 || answer > 3) ||
      !Number.isInteger(candidate.correct) || candidate.correct < 0 || candidate.correct > candidate.total ||
      !Number.isFinite(candidate.percentage) || candidate.percentage < 0 || candidate.percentage > 100 ||
      typeof candidate.completedAt !== "string") return null;
  return { ...candidate, questions };
}

async function saveWorkspaceResult(result: SavedQuizAttemptResult & { savedAt?: string }): Promise<boolean> {
  let databaseSaved = false;
  try {
    await localWorkspaceStore.put({
      id: workspaceResultId(result.attemptId),
      entity: "quiz-attempt-result",
      payload: resultPayload(result),
    });
    databaseSaved = true;
  } catch {
    // Continue to the workspace-scoped browser recovery copy.
  }
  let fallbackSaved = false;
  const prefix = workspaceResultBrowserPrefix();
  try {
    if (typeof window !== "undefined" && prefix) {
      window.localStorage.setItem(`${prefix}${encodeURIComponent(result.attemptId)}`, JSON.stringify(result));
      fallbackSaved = true;
    }
  } catch {
    // Browser storage may be unavailable.
  }
  return databaseSaved || fallbackSaved;
}

async function readWorkspaceResults(lessonId: string): Promise<SavedQuizAttemptResult[]> {
  const byAttempt = new Map<string, SavedQuizAttemptResult>();
  try {
    const records = await localWorkspaceStore.list<WorkspaceJson>("quiz-attempt-result");
    for (const record of records) {
      if (record.entity !== "quiz-attempt-result") continue;
      const result = validateSavedResult(record.payload, lessonId);
      if (result) byAttempt.set(result.attemptId, result);
    }
  } catch {
    // Continue with the workspace-scoped browser copy.
  }
  const prefix = workspaceResultBrowserPrefix();
  try {
    if (typeof window !== "undefined" && prefix) {
      for (let index = 0; index < window.localStorage.length; index += 1) {
        const key = window.localStorage.key(index);
        if (!key?.startsWith(prefix)) continue;
        const raw = window.localStorage.getItem(key);
        if (!raw) continue;
        try {
          const result = validateSavedResult(JSON.parse(raw), lessonId);
          if (result) byAttempt.set(result.attemptId, result);
        } catch {
          // Ignore malformed workspace recovery entries.
        }
      }
    }
  } catch {
    // Browser storage may be disabled.
  }
  return [...byAttempt.values()].sort((a, b) => Date.parse(b.completedAt) - Date.parse(a.completedAt));
}

export function sanitizeQuizQuestions(value: unknown): SafeQuizQuestion[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return [];
    const question = item as Record<string, unknown>;
    if (
      (typeof question.id !== "string" && typeof question.id !== "number") ||
      typeof question.question !== "string" ||
      !Array.isArray(question.options) ||
      question.options.length !== 4 ||
      !question.options.every((option) => typeof option === "string")
    ) return [];
    return [{
      id: question.id,
      question: question.question,
      options: question.options as string[],
      explanation: typeof question.explanation === "string" ? question.explanation : "",
      ...(Number.isInteger(question.correctIndex) && Number(question.correctIndex) >= 0 && Number(question.correctIndex) <= 3
        ? { correctIndex: Number(question.correctIndex) }
        : {}),
    }];
  });
}

function validateCheckpoint(value: unknown, lessonId: string): QuizAttemptCheckpoint | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const checkpoint = value as QuizAttemptCheckpoint;
  const questions = sanitizeQuizQuestions(checkpoint.questions);
  if (
    typeof checkpoint.attemptId !== "string" || !checkpoint.attemptId ||
    checkpoint.lessonId !== lessonId ||
    !questions.length || questions.length !== (Array.isArray(checkpoint.questions) ? checkpoint.questions.length : 0) ||
    !Array.isArray(checkpoint.answers) ||
    checkpoint.answers.length !== checkpoint.current ||
    checkpoint.answers.some((answer) => !Number.isInteger(answer) || answer < 0 || answer > 3) ||
    !Number.isInteger(checkpoint.current) || checkpoint.current < 0 || checkpoint.current >= questions.length ||
    (checkpoint.selected !== null && (!Number.isInteger(checkpoint.selected) || checkpoint.selected < 0 || checkpoint.selected > 3)) ||
    typeof checkpoint.confirmed !== "boolean"
  ) return null;
  return { ...checkpoint, questions };
}

export async function saveQuizAttemptCheckpoint(
  userId: string,
  checkpoint: QuizAttemptCheckpoint,
): Promise<void> {
  if (!userId || !checkpoint.lessonId || !checkpoint.attemptId) {
    throw new Error("Quiz checkpoint requires an authenticated learner and attempt");
  }
  const questions = sanitizeQuizQuestions(checkpoint.questions);
  if (!questions.length || questions.length !== checkpoint.questions.length) {
    throw new Error("Quiz checkpoint contains invalid questions");
  }
  if (!Array.isArray(checkpoint.answers) || checkpoint.answers.some((answer) =>
    !Number.isInteger(answer) || answer < 0 || answer > 3
  ) || checkpoint.answers.length !== checkpoint.current) {
    throw new Error("Quiz checkpoint contains invalid answers or progress");
  }
  if (!Number.isInteger(checkpoint.current) || checkpoint.current < 0 || checkpoint.current >= questions.length) {
    throw new Error("Quiz checkpoint has an invalid question position");
  }
  if (typeof checkpoint.confirmed !== "boolean") {
    throw new Error("Quiz checkpoint has an invalid confirmation state");
  }
  if (checkpoint.selected !== null && (!Number.isInteger(checkpoint.selected) || checkpoint.selected < 0 || checkpoint.selected > 3)) {
    throw new Error("Quiz checkpoint has an invalid selected option");
  }

  const durableCheckpoint = { ...checkpoint, questions, updatedAt: new Date().toISOString() };
  let primaryError: unknown = null;
  try {
    await localFirstStore.upsert({
      id: checkpointId(userId, checkpoint.lessonId),
      entity: "study_state",
      userId,
      payload: durableCheckpoint,
    });
  } catch (error) {
    primaryError = error;
  }

  let browserSaved = false;
  try {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(browserCheckpointId(userId, checkpoint.lessonId), JSON.stringify(durableCheckpoint));
      browserSaved = true;
    }
  } catch {
    // The workspace repository is an independent recovery lane.
  }
  const workspaceSaved = await saveWorkspaceCheckpoint(durableCheckpoint);
  if (primaryError && !browserSaved && !workspaceSaved) throw primaryError;
}

export async function getQuizAttemptCheckpoint(
  userId: string,
  lessonId: string,
): Promise<QuizAttemptCheckpoint | null> {
  if (!userId || !lessonId) return null;

  const workspaceCheckpoint = await readWorkspaceCheckpoint(lessonId);
  if (workspaceCheckpoint) return workspaceCheckpoint;
  // Legacy account/device checkpoints are eligible for promotion only while
  // there is at most one workspace. Never seed one learner workspace from
  // another workspace's account-scoped history on a shared device.
  if (!hasSingleWorkspace()) return null;

  let indexedDbCheckpoint: QuizAttemptCheckpoint | null = null;
  try {
    const record = await localFirstStore.get<QuizAttemptCheckpoint>(checkpointId(userId, lessonId));
    if (record && record.userId === userId && !record.deletedAt && record.payload) {
      indexedDbCheckpoint = validateCheckpoint(record.payload, lessonId);
    }
  } catch {
    // Continue to the browser-storage recovery lane.
  }

  let browserCheckpoint: QuizAttemptCheckpoint | null = null;
  try {
    if (typeof window !== "undefined") {
      const raw = window.localStorage.getItem(browserCheckpointId(userId, lessonId));
      if (raw) {
        browserCheckpoint = validateCheckpoint(JSON.parse(raw), lessonId);
        if (!browserCheckpoint) window.localStorage.removeItem(browserCheckpointId(userId, lessonId));
      }
    }
  } catch {
    // A blocked or unavailable browser store must not crash quiz restoration.
  }

  let legacyCheckpoint: QuizAttemptCheckpoint | null = null;
  if (!indexedDbCheckpoint) legacyCheckpoint = browserCheckpoint;
  else if (!browserCheckpoint) legacyCheckpoint = indexedDbCheckpoint;
  else {
    // A fallback write can be newer than an older IndexedDB record.
    const indexedDbTime = Date.parse(indexedDbCheckpoint.updatedAt) || 0;
    const browserTime = Date.parse(browserCheckpoint.updatedAt) || 0;
    legacyCheckpoint = browserTime > indexedDbTime ? browserCheckpoint : indexedDbCheckpoint;
  }
  if (legacyCheckpoint) await saveWorkspaceCheckpoint(legacyCheckpoint);
  return legacyCheckpoint;
}

export async function clearQuizAttemptCheckpoint(userId: string, lessonId: string): Promise<void> {
  if (!userId || !lessonId) return;
  await clearWorkspaceCheckpoint(lessonId);
  if (!hasSingleWorkspace()) return;
  let primaryError: unknown = null;
  try {
    await localFirstStore.remove({
      id: checkpointId(userId, lessonId),
      entity: "study_state",
      userId,
    });
  } catch (error) {
    primaryError = error;
  }
  try {
    if (typeof window !== "undefined") window.localStorage.removeItem(browserCheckpointId(userId, lessonId));
  } catch {
    if (primaryError) throw primaryError;
  }
  if (primaryError) throw primaryError;
}


export interface SavedQuizAttemptResult {
  attemptId: string;
  lessonId: string;
  questions: SafeQuizQuestion[];
  answers: number[];
  correct: number;
  total: number;
  percentage: number;
  offlinePractice: boolean;
  completedAt: string;
}

const resultId = (userId: string, attemptId: string) =>
  `quiz_attempt_result:${userId}:${attemptId}`;
const browserResultId = (userId: string, attemptId: string) =>
  `shadecode:learn:quiz-result:v1:${encodeURIComponent(userId)}:${encodeURIComponent(attemptId)}`;

export async function saveQuizAttemptResult(
  userId: string,
  result: SavedQuizAttemptResult,
): Promise<void> {
  if (!userId || !result.attemptId || !result.lessonId) {
    throw new Error("Quiz results require a learner, attempt and lesson");
  }
  const questions = sanitizeQuizQuestions(result.questions);
  if (!questions.length || questions.length !== result.total ||
      !Array.isArray(result.answers) || result.answers.length !== result.total ||
      result.answers.some((answer) => !Number.isInteger(answer) || answer < 0 || answer > 3) ||
      !Number.isInteger(result.correct) || result.correct < 0 || result.correct > result.total ||
      !Number.isFinite(result.percentage) || result.percentage < 0 || result.percentage > 100) {
    throw new Error("Quiz result is incomplete or invalid");
  }
  const durableResult = { ...result, questions, savedAt: new Date().toISOString() };
  let primaryError: unknown = null;
  try {
    await localFirstStore.upsert({
      id: resultId(userId, result.attemptId),
      entity: "study_state",
      userId,
      payload: durableResult,
    });
  } catch (error) {
    primaryError = error;
  }

  let browserSaved = false;
  try {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(browserResultId(userId, result.attemptId), JSON.stringify(durableResult));
      browserSaved = true;
    }
  } catch {
    // The workspace repository is an independent recovery lane.
  }
  const workspaceSaved = await saveWorkspaceResult(durableResult);
  if (primaryError && !browserSaved && !workspaceSaved) throw primaryError;
}


export async function getQuizAttemptResults(
  userId: string,
  lessonId: string,
): Promise<SavedQuizAttemptResult[]> {
  if (!userId || !lessonId) return [];
  const workspaceResults = await readWorkspaceResults(lessonId);
  if (workspaceResults.length || !hasSingleWorkspace()) return workspaceResults;
  const byAttempt = new Map<string, SavedQuizAttemptResult>();

  try {
    const records = await localFirstStore.list("study_state", userId);
    for (const record of records) {
      if (!record.id.startsWith(`quiz_attempt_result:${userId}:`) ||
          record.userId !== userId || record.deletedAt || !record.payload) continue;
      const candidate = record.payload as SavedQuizAttemptResult;
      if (candidate.lessonId !== lessonId || typeof candidate.attemptId !== "string") continue;
      const questions = sanitizeQuizQuestions(candidate.questions);
      if (!questions.length || questions.length !== candidate.total ||
          !Array.isArray(candidate.answers) || candidate.answers.length !== candidate.total ||
          candidate.answers.some((answer) => !Number.isInteger(answer) || answer < 0 || answer > 3) ||
          !Number.isInteger(candidate.correct) || candidate.correct < 0 || candidate.correct > candidate.total ||
          !Number.isFinite(candidate.percentage) || candidate.percentage < 0 || candidate.percentage > 100 ||
          typeof candidate.completedAt !== "string") continue;
      byAttempt.set(candidate.attemptId, { ...candidate, questions });
    }
  } catch {
    // Continue with the browser-storage recovery lane.
  }

  try {
    if (typeof window !== "undefined") {
      const prefix = `shadecode:learn:quiz-result:v1:${encodeURIComponent(userId)}:`;
      for (let index = 0; index < window.localStorage.length; index += 1) {
        const key = window.localStorage.key(index);
        if (!key?.startsWith(prefix)) continue;
        const raw = window.localStorage.getItem(key);
        if (!raw) continue;
        try {
          const candidate = JSON.parse(raw) as SavedQuizAttemptResult;
          if (candidate.lessonId !== lessonId || typeof candidate.attemptId !== "string") continue;
          const questions = sanitizeQuizQuestions(candidate.questions);
          if (!questions.length || questions.length !== candidate.total ||
              !Array.isArray(candidate.answers) || candidate.answers.length !== candidate.total ||
              candidate.answers.some((answer) => !Number.isInteger(answer) || answer < 0 || answer > 3) ||
              !Number.isInteger(candidate.correct) || candidate.correct < 0 || candidate.correct > candidate.total ||
              !Number.isFinite(candidate.percentage) || candidate.percentage < 0 || candidate.percentage > 100 ||
              typeof candidate.completedAt !== "string") continue;
          byAttempt.set(candidate.attemptId, { ...candidate, questions });
        } catch {
          // Ignore malformed local recovery entries without blocking history.
        }
      }
    }
  } catch {
    // Storage may be disabled by the browser.
  }

  const legacyResults = [...byAttempt.values()].sort(
    (a, b) => Date.parse(b.completedAt) - Date.parse(a.completedAt),
  );
  // Promote old account/device history only in a single-workspace installation.
  for (const result of legacyResults) await saveWorkspaceResult(result);
  return legacyResults;
}
