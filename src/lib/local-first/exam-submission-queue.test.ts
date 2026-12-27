import { beforeEach, describe, expect, it, vi } from "vitest";
import { syncQueuedExamSubmissions, type PendingExamSubmission } from "@/lib/local-first/exam-submission-queue";

const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  remove: vi.fn(),
  getLocalExamResult: vi.fn(),
  saveExamResult: vi.fn(),
  submitExamLocally: vi.fn(),
  fetchWithTimeout: vi.fn(),
}));

vi.mock("@/lib/local-first/store", () => ({
  localFirstStore: { list: mocks.list, remove: mocks.remove },
}));
vi.mock("@/lib/local-first/exam-result", () => ({
  getLocalExamResult: mocks.getLocalExamResult,
  saveExamResult: mocks.saveExamResult,
  submitExamLocally: mocks.submitExamLocally,
}));
vi.mock("@/lib/async/fetchWithTimeout", () => ({
  fetchWithTimeout: mocks.fetchWithTimeout,
}));

const queued: { id: string; userId: string; entity: string; deletedAt: undefined; payload: PendingExamSubmission } = {
  id: "exam_submission:user-1:attempt-1",
  userId: "user-1",
  entity: "exam_submission",
  deletedAt: undefined,
  payload: {
    userId: "user-1",
    attemptId: "attempt-1",
    subject: "Mathematics",
    topic: "Algebra",
    level: "A-Level standard",
    questions: [{ id: 1, type: "multiple_choice", question: "2+2?", options: ["3", "4"], marks: 1, topic: "Algebra", modelAnswer: "4" }],
    answers: [{ questionId: 1, answer: "4", timeSpent: 5 }],
    timeTaken: 5,
    submittedAt: "2026-11-28T10:00:00.000Z",
    paperProof: "signed-proof",
    paperMode: "original-paper" as const,
    paperSubjectId: "maths-9709",
    paperAnnotations: [{ pageIndex: 0, strokes: [{ id: "paper-ink-1", tool: "pen", color: "#172554", width: 0.0035, points: [{ x: 0.2, y: 0.3, pressure: 0.5 }, { x: 0.4, y: 0.5, pressure: 0.7 }] }], textObjects: [] }],
    answerBooklet: [{ id: "booklet-1", pageNumber: 1, questionId: 1, subQuestionRef: "1(a)", text: "Working shown", strokes: [{ id: "booklet-ink-1", tool: "pen", color: "#172554", width: 0.0035, points: [{ x: 0.1, y: 0.2 }] }], canvas: "data:image/png;base64,abc" }],
  },
};

describe("queued offline exam marking", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.list.mockResolvedValue([queued]);
    mocks.getLocalExamResult.mockResolvedValue({
      id: "exam_result:user-1:attempt-1",
      userId: "user-1",
      payload: {
        attemptId: "attempt-1",
        subject: "Mathematics",
        level: "A-Level standard",
        questions: queued.payload.questions,
        answers: queued.payload.answers,
        source: "local-deterministic",
        pendingServerMark: true,
        submittedAt: queued.payload.submittedAt,
      },
    });
    mocks.saveExamResult.mockResolvedValue(undefined);
    mocks.submitExamLocally.mockResolvedValue({ id: "exam_result:user-1:attempt-1", userId: "user-1", payload: { source: "local-deterministic" } });
    mocks.remove.mockResolvedValue(undefined);
    mocks.fetchWithTimeout.mockResolvedValue({
      ok: true,
      json: async () => ({
        results: [{ questionId: 1, score: 1, maxScore: 1, correct: true, feedback: "Correct", modelAnswer: "4", topic: "Algebra" }],
        totalScore: 1,
        maxScore: 1,
        percentage: 100,
        grade: "A*",
        weakAreas: [],
        strongAreas: ["Algebra"],
        cortexInsight: "Strong work.",
        evidenceRecorded: true,
        paperProvenanceVerified: true,
      }),
    });
  });

  it("retries with the signed paper proof and only removes the queue after saving the server mark", async () => {
    const result = await syncQueuedExamSubmissions("user-1", "access-token");
    expect(result).toEqual({ synced: 1, pending: 0 });
    expect(mocks.fetchWithTimeout).toHaveBeenCalledWith("/api/exam/mark", expect.objectContaining({
      method: "POST",
      headers: expect.objectContaining({ Authorization: "Bearer access-token" }),
      body: expect.stringContaining('"paperProof":"signed-proof"'),
    }), 35000);
    const submittedBody = JSON.parse(mocks.fetchWithTimeout.mock.calls[0][1].body);
    expect(submittedBody.answerBooklet).toEqual([{ id: "booklet-1", pageNumber: 1, questionId: 1, text: "Working shown" }]);
    expect(submittedBody.paperAnnotations).toBeUndefined();
    expect(JSON.stringify(submittedBody)).not.toContain("data:image/png;base64,abc");
    // The durable local queue record still retains ink and page annotations for review/recovery.
    expect(queued.payload.paperAnnotations?.[0]?.strokes?.[0]?.points).toHaveLength(2);
    expect(queued.payload.answerBooklet?.[0]?.strokes?.[0]?.points).toHaveLength(1);
    expect(mocks.saveExamResult).toHaveBeenCalledWith(expect.objectContaining({
      payload: expect.objectContaining({
        source: "server",
        pendingServerMark: false,
        evidenceRecorded: true,
        paperMode: queued.payload.paperMode,
        paperAnnotations: queued.payload.paperAnnotations!,
        answerBooklet: queued.payload.answerBooklet!,
      }),
    }));
    expect(mocks.remove).toHaveBeenCalledWith({ id: queued.id, entity: "exam_submission", userId: "user-1" });
  });

  it("rebuilds a missing local result before acknowledging the queue", async () => {
    mocks.getLocalExamResult.mockResolvedValue(null);
    const result = await syncQueuedExamSubmissions("user-1", "access-token");
    expect(result).toEqual({ synced: 1, pending: 0 });
    expect(mocks.submitExamLocally).toHaveBeenCalled();
    expect(mocks.saveExamResult).toHaveBeenCalled();
    expect(mocks.remove).toHaveBeenCalled();
  });

  it("keeps a proof-backed submission queued while trusted evidence finalization is pending", async () => {
    mocks.fetchWithTimeout.mockResolvedValue({
      ok: true,
      json: async () => ({
        results: [{ questionId: 1, score: 1, maxScore: 1, correct: true, feedback: "Correct", modelAnswer: "4", topic: "Algebra" }],
        totalScore: 1,
        maxScore: 1,
        percentage: 100,
        grade: "A*",
        paperProvenanceVerified: true,
        evidenceRecorded: false,
        evidenceReason: "trusted_submission_finalization_pending",
      }),
    });
    const result = await syncQueuedExamSubmissions("user-1", "access-token");
    expect(result).toEqual({ synced: 0, pending: 1 });
    expect(mocks.remove).not.toHaveBeenCalled();
  });

  it("keeps the durable queue when server marking fails", async () => {
    mocks.fetchWithTimeout.mockRejectedValue(new Error("offline"));
    const result = await syncQueuedExamSubmissions("user-1", "access-token");
    expect(result).toEqual({ synced: 0, pending: 1 });
    expect(mocks.remove).not.toHaveBeenCalled();
  });

  it("coalesces overlapping reconnect retries for the same learner", async () => {
    let resolveFetch!: (response: { ok: boolean; json: () => Promise<Record<string, unknown>> }) => void;
    mocks.fetchWithTimeout.mockImplementation(() => new Promise((resolve) => { resolveFetch = resolve; }));
    const first = syncQueuedExamSubmissions("user-1", "access-token");
    await vi.waitFor(() => expect(mocks.fetchWithTimeout).toHaveBeenCalledTimes(1));
    const second = syncQueuedExamSubmissions("user-1", "access-token");
    expect(mocks.list).toHaveBeenCalledTimes(1);
    expect(mocks.fetchWithTimeout).toHaveBeenCalledTimes(1);
    resolveFetch({
      ok: true,
      json: async () => ({
        results: [{ questionId: 1, score: 1, maxScore: 1, correct: true, feedback: "Correct", modelAnswer: "4", topic: "Algebra" }],
        totalScore: 1, maxScore: 1, percentage: 100, grade: "A*",
        weakAreas: [], strongAreas: ["Algebra"], cortexInsight: "Strong work.",
        evidenceRecorded: true, paperProvenanceVerified: true,
      }),
    });
    const results = await Promise.all([first, second]);
    expect(results).toEqual([{ synced: 1, pending: 0 }, { synced: 1, pending: 0 }]);
    expect(mocks.remove).toHaveBeenCalledTimes(1);
  });

  it("does not start queued submissions after the active account changes", async () => {
    const result = await syncQueuedExamSubmissions("user-1", "access-token", async () => false);
    expect(result).toEqual({ synced: 0, pending: 1 });
    expect(mocks.fetchWithTimeout).not.toHaveBeenCalled();
    expect(mocks.remove).not.toHaveBeenCalled();
  });

  it("keeps a completed network response queued if the account changes before local finalization", async () => {
    let checks = 0;
    const result = await syncQueuedExamSubmissions("user-1", "access-token", async () => {
      checks += 1;
      return checks === 1;
    });
    expect(result).toEqual({ synced: 0, pending: 1 });
    expect(mocks.fetchWithTimeout).toHaveBeenCalledTimes(1);
    expect(mocks.saveExamResult).not.toHaveBeenCalled();
    expect(mocks.remove).not.toHaveBeenCalled();
  });

  it("does not process records owned by another account", async () => {
    mocks.list.mockResolvedValue([{ ...queued, userId: "user-2", payload: { ...queued.payload, userId: "user-2" } }]);
    const result = await syncQueuedExamSubmissions("user-1", "access-token");
    expect(result).toEqual({ synced: 0, pending: 0 });
    expect(mocks.fetchWithTimeout).not.toHaveBeenCalled();
  });
});
