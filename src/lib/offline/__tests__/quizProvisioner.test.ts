import { describe, expect, it, vi } from "vitest";
import { provisionLearnerQuizzes } from "../quizProvisioner";

describe("automatic offline quiz provisioning", () => {
  it("downloads only deterministic quiz packages and never creates attempts", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({
      questions: [{ id: 1, question: "Question?", options: ["A", "B", "C", "D"], correctIndex: 0, explanation: "Because A is correct." }],
    }), { status: 200 }));
    const download = vi.fn(async () => undefined);
    const result = await provisionLearnerQuizzes({
      lessonIds: ["lesson-1"], accessToken: "token", fetcher,
      isReady: async () => false, download,
    });
    expect(fetcher).toHaveBeenCalledWith("/api/learn/quiz", expect.objectContaining({
      method: "POST",
      body: JSON.stringify({ lessonId: "lesson-1", offlinePackage: true, deterministicOnly: true }),
    }));
    expect(download).toHaveBeenCalledWith("lesson-1", expect.objectContaining({ questions: expect.any(Array) }));
    expect(result).toMatchObject({ total: 1, ready: 1, downloaded: 1, failed: 0 });
  });

  it("keeps lessons without an existing deterministic quiz bank explicitly unavailable", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response("{}", { status: 422 }));
    const download = vi.fn(async () => undefined);
    const result = await provisionLearnerQuizzes({
      lessonIds: ["lesson-1"], accessToken: "token", fetcher,
      isReady: async () => false, download,
    });
    expect(download).not.toHaveBeenCalled();
    expect(result).toMatchObject({ total: 1, ready: 0, unavailable: 1, failed: 0 });
  });

  it("does not redownload a quiz that is already stored locally", async () => {
    const fetcher = vi.fn<typeof fetch>();
    const download = vi.fn(async () => undefined);
    const result = await provisionLearnerQuizzes({
      lessonIds: ["lesson-1"], accessToken: "token", fetcher,
      isReady: async () => true, download,
    });
    expect(fetcher).not.toHaveBeenCalled();
    expect(download).not.toHaveBeenCalled();
    expect(result).toMatchObject({ ready: 1, alreadyReady: 1 });
  });
});
