export type ProvisionableLesson = {
  id: string;
  title: string;
  subject: string;
  blocks: Array<Record<string, unknown>>;
  [key: string]: unknown;
};

export type LessonProvisionResult = {
  total: number;
  ready: number;
  downloaded: number;
  alreadyReady: number;
  incomplete: number;
  failed: number;
};

/**
 * Pulls the learner's complete saved Learn library without opening lesson routes.
 * The API is already user-scoped and filters lessons to the learner's configured subjects.
 * A lesson only counts as ready when the download implementation has verified its assets.
 */
export async function provisionLearnerLessons(options: {
  userId: string;
  accessToken: string;
  fetcher?: typeof fetch;
  isReady: (lessonId: string, userId: string) => Promise<boolean>;
  download: (lesson: ProvisionableLesson, userId: string) => Promise<void>;
  concurrency?: number;
}): Promise<LessonProvisionResult> {
  if (!options.userId || !options.accessToken) throw new Error("A signed-in learner is required for offline provisioning.");

  const fetcher = options.fetcher ?? fetch;
  const response = await fetcher("/api/learn?subjectId=all", {
    method: "GET",
    headers: { Authorization: `Bearer ${options.accessToken}`, Accept: "application/json" },
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`Could not load the learner's lesson catalogue (${response.status}).`);

  const payload = await response.json() as { lessons?: unknown };
  if (!Array.isArray(payload.lessons)) throw new Error("The lesson catalogue response was incomplete.");

  const result: LessonProvisionResult = {
    total: 0, ready: 0, downloaded: 0, alreadyReady: 0, incomplete: 0, failed: 0,
  };
  const lessons: ProvisionableLesson[] = [];

  for (const value of payload.lessons) {
    if (!value || typeof value !== "object") { result.incomplete += 1; continue; }
    const lesson = value as Record<string, unknown>;
    if (typeof lesson.id !== "string" || typeof lesson.title !== "string" ||
        typeof lesson.subject !== "string" || !Array.isArray(lesson.blocks) || lesson.blocks.length === 0 ||
        !lesson.blocks.every((block) => Boolean(block) && typeof block === "object" &&
          typeof (block as Record<string, unknown>).type === "string" &&
          typeof (block as Record<string, unknown>).content === "string")) {
      // Empty generation checkpoints are not published/readable lessons yet.
      result.incomplete += 1;
      continue;
    }
    lessons.push(lesson as ProvisionableLesson);
  }

  result.total = lessons.length;
  let cursor = 0;
  const worker = async () => {
    while (cursor < lessons.length) {
      const lesson = lessons[cursor++];
      try {
        if (await options.isReady(lesson.id, options.userId)) {
          result.alreadyReady += 1;
          result.ready += 1;
          continue;
        }
        await options.download(lesson, options.userId);
        result.downloaded += 1;
        result.ready += 1;
      } catch {
        result.failed += 1;
      }
    }
  };

  const concurrency = Math.max(1, Math.min(3, Math.floor(options.concurrency ?? 2)));
  await Promise.all(Array.from({ length: Math.min(concurrency, lessons.length) }, worker));
  return result;
}
