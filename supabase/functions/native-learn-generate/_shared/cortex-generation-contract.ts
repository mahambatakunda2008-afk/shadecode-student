/**
 * Platform-neutral Cortex lesson-generation request contract.
 *
 * Keep this module free of runtime-specific APIs so Next.js routes and
 * Supabase Edge Functions validate the same learner request envelope.
 */
export const CORTEX_LESSON_CONTRACT_VERSION = 1 as const;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type CortexLessonDifficulty = "easy" | "medium" | "hard";

export type CortexLessonGenerationRequest = {
  contractVersion: typeof CORTEX_LESSON_CONTRACT_VERSION;
  requestId: string | null;
  subjectId: string | null;
  subject: string;
  topic: string;
  prompt: string;
  difficulty: CortexLessonDifficulty;
  level: string;
  goal: string;
  examBoard: string;
};

export type CortexLessonRequestErrorCode =
  | "INVALID_REQUEST"
  | "UNSUPPORTED_VERSION"
  | "REQUEST_ID_REQUIRED"
  | "INVALID_REQUEST_ID"
  | "INVALID_SUBJECT_ID"
  | "SUBJECT_REQUIRED"
  | "SUBJECT_TOO_LONG"
  | "TOPIC_REQUIRED"
  | "TOPIC_TOO_SHORT"
  | "TOPIC_TOO_LONG"
  | "INVALID_DIFFICULTY";

export type CortexLessonRequestResult =
  | { ok: true; value: CortexLessonGenerationRequest }
  | { ok: false; code: CortexLessonRequestErrorCode; message: string };

function boundedString(value: unknown, maxLength: number): string {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

/**
 * Accepts the existing Web and Android transport aliases but produces one
 * normalized request. The authenticated server remains responsible for
 * resolving and authorizing the subject; subjectId is never trusted alone.
 */
export function normalizeCortexLessonGenerationRequest(
  input: unknown,
  options: { requireRequestId?: boolean } = {},
): CortexLessonRequestResult {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, code: "INVALID_REQUEST", message: "A lesson-generation request is required." };
  }

  const body = input as Record<string, unknown>;
  if (body.contractVersion !== undefined && body.contractVersion !== CORTEX_LESSON_CONTRACT_VERSION) {
    return { ok: false, code: "UNSUPPORTED_VERSION", message: "This lesson-generation contract version is not supported." };
  }
  const rawRequestId = body.requestId ?? body.generationJobId ?? body.id;
  const requestId = typeof rawRequestId === "string" ? rawRequestId.trim() : "";

  if (options.requireRequestId && !requestId) {
    return { ok: false, code: "REQUEST_ID_REQUIRED", message: "A stable lesson request ID is required." };
  }
  if (requestId && !UUID_PATTERN.test(requestId)) {
    return { ok: false, code: "INVALID_REQUEST_ID", message: "The lesson request ID must be a UUID." };
  }

  const subjectId = boundedString(body.subjectId, 64);
  if (subjectId && !UUID_PATTERN.test(subjectId)) {
    return { ok: false, code: "INVALID_SUBJECT_ID", message: "The subject ID must be a UUID." };
  }

  const subject = boundedString(body.subject, 120);
  if (!subject) {
    return { ok: false, code: "SUBJECT_REQUIRED", message: "Choose a subject for this lesson." };
  }
  if (subject.length > 100) {
    return { ok: false, code: "SUBJECT_TOO_LONG", message: "The subject name is too long." };
  }

  const topic = typeof body.topic === "string" ? body.topic.trim() : "";
  if (!topic) {
    return { ok: false, code: "TOPIC_REQUIRED", message: "Enter a topic for this lesson." };
  }
  if (topic.length < 2) {
    return { ok: false, code: "TOPIC_TOO_SHORT", message: "Enter a more specific lesson topic." };
  }
  if (topic.length > 500) {
    return { ok: false, code: "TOPIC_TOO_LONG", message: "The lesson topic is too long." };
  }

  const rawDifficulty = boundedString(body.difficulty, 16).toLowerCase();
  if (rawDifficulty && !["easy", "medium", "hard"].includes(rawDifficulty)) {
    return { ok: false, code: "INVALID_DIFFICULTY", message: "Difficulty must be easy, medium or hard." };
  }

  return {
    ok: true,
    value: {
      contractVersion: CORTEX_LESSON_CONTRACT_VERSION,
      requestId: requestId || null,
      subjectId: subjectId || null,
      subject,
      topic,
      prompt: boundedString(body.prompt, 800) || topic,
      difficulty: (rawDifficulty || "medium") as CortexLessonDifficulty,
      level: boundedString(body.level, 80),
      goal: boundedString(body.goal, 600),
      examBoard: boundedString(body.examBoard, 80),
    },
  };
}
