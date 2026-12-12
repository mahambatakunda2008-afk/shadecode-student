export type QuizProvisionResult = {
  total: number;
  ready: number;
  downloaded: number;
  alreadyReady: number;
  unavailable: number;
  failed: number;
};

/**
 * Provision only deterministic, already-implemented quiz banks.
 * This deliberately never invokes an AI provider or creates an attempt record.
 */
export async function provisionLearnerQuizzes(options: {
  lessonIds: string[];
  accessToken: string;
  fetcher?: typeof fetch;
  isReady: (lessonId: string) => Promise<boolean>;
  download: (lessonId: string, quiz: unknown) => Promise<void>;
  concurrency?: number;
}): Promise<QuizProvisionResult> {
  if (!options.accessToken) throw new Error("A signed-in learner is required for offline quiz provisioning.");
  const fetcher = options.fetcher ?? fetch;
  const ids = [...new Set(options.lessonIds.filter(id => typeof id === "string" && id.length > 0))];
  const result: QuizProvisionResult = {
    total: ids.length, ready: 0, downloaded: 0, alreadyReady: 0, unavailable: 0, failed: 0,
  };
  let cursor = 0;

  const worker = async () => {
    while (cursor < ids.length) {
      const lessonId = ids[cursor++];
      try {
        if (await options.isReady(lessonId)) {
          result.ready += 1;
          result.alreadyReady += 1;
          continue;
        }
        const response = await fetcher("/api/learn/quiz", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${options.accessToken}`,
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({ lessonId, offlinePackage: true, deterministicOnly: true }),
          cache: "no-store",
        });
        if (response.status === 422) {
          result.unavailable += 1;
          continue;
        }
        if (!response.ok) throw new Error(`Offline quiz request failed (${response.status}).`);
        const quiz = await response.json() as { questions?: unknown };
        if (!Array.isArray(quiz.questions) || quiz.questions.length === 0) {
          throw new Error("The offline quiz package was empty.");
        }
        await options.download(lessonId, quiz);
        result.ready += 1;
        result.downloaded += 1;
      } catch {
        result.failed += 1;
      }
    }
  };

  const concurrency = Math.max(1, Math.min(3, Math.floor(options.concurrency ?? 2)));
  await Promise.all(Array.from({ length: Math.min(concurrency, ids.length) }, worker));
  return result;
}
