import { beforeEach, describe, expect, it, vi } from "vitest";
import { saveServerMarkedExamResult } from "@/lib/local-first/exam-submission-queue";

const mocks = vi.hoisted(() => ({
  get: vi.fn(), save: vi.fn(), remove: vi.fn(), localResult: vi.fn(),
  saveResult: vi.fn(), submitLocal: vi.fn(),
}));

vi.mock("@/lib/local-first/store", () => ({
  localFirstStore: { get: mocks.get, remove: mocks.remove },
}));
vi.mock("@/lib/local-first/exam-result", () => ({
  getLocalExamResult: mocks.localResult,
  saveExamResult: mocks.saveResult,
  submitExamLocally: mocks.submitLocal,
}));

const item = {
  userId: "learner-1", attemptId: "attempt-1", subject: "Mathematics",
  topic: "Algebra", level: "A-Level standard",
  questions: [{ id: 1, type: "multiple_choice" as const, question: "2+2?", options: ["3", "4"], marks: 1, topic: "Algebra" }],
  answers: [{ questionId: 1, answer: "4", timeSpent: 5 }],
  timeTaken: 5, submittedAt: "2026-12-09T10:00:00.000Z", paperProof: "verified-paper-proof",
};

const local = {
  id: "exam_result:learner-1:attempt-1", userId: "learner-1",
  payload: {
    attemptId: "attempt-1", subject: "Mathematics", topic: "Algebra",
    level: "A-Level standard", questions: item.questions, answers: item.answers,
    source: "local-deterministic" as const, pendingServerMark: true,
    submittedAt: item.submittedAt,
  },
};

const server = {
  results: [{ questionId: 1, score: 1, maxScore: 1, correct: true, feedback: "Correct", modelAnswer: "4", topic: "Algebra" }],
  totalScore: 1, maxScore: 1, percentage: 100, grade: "A*",
  weakAreas: [], strongAreas: ["Algebra"], cortexInsight: "Strong work.",
};

describe("foreground exam result persistence", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.get.mockResolvedValue({ id: "exam_submission:learner-1:attempt-1", userId: "learner-1", payload: item });
    mocks.localResult.mockResolvedValue(local);
    mocks.saveResult.mockResolvedValue(undefined);
    mocks.remove.mockResolvedValue(undefined);
  });

  it("saves the server result before acknowledging the durable queue", async () => {
    await saveServerMarkedExamResult("learner-1", "attempt-1", server);
    expect(mocks.saveResult).toHaveBeenCalledWith(expect.objectContaining({
      payload: expect.objectContaining({ source: "server", pendingServerMark: false, submittedAt: item.submittedAt }),
    }));
    expect(mocks.saveResult.mock.invocationCallOrder[0]).toBeLessThan(mocks.remove.mock.invocationCallOrder[0]);
  });

  it("keeps the queue when evidence finalization is incomplete", async () => {
    await expect(saveServerMarkedExamResult("learner-1", "attempt-1", {
      ...server, paperProvenanceVerified: true, evidenceRecorded: false,
    })).rejects.toThrow("evidence is still being finalized");
    expect(mocks.saveResult).not.toHaveBeenCalled();
    expect(mocks.remove).not.toHaveBeenCalled();
  });

  it("keeps the queue when the local result write fails", async () => {
    mocks.saveResult.mockRejectedValue(new Error("local write failed"));
    await expect(saveServerMarkedExamResult("learner-1", "attempt-1", server)).rejects.toThrow("local write failed");
    expect(mocks.remove).not.toHaveBeenCalled();
  });
});
