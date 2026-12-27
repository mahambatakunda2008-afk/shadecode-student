import { beforeEach, describe, expect, it, vi } from "vitest";
import { queueExamSubmission, type PendingExamSubmission } from "./exam-submission-queue";

const mocks = vi.hoisted(() => ({ upsert: vi.fn() }));
vi.mock("./store", () => ({ localFirstStore: { upsert: mocks.upsert } }));

const submission: PendingExamSubmission = {
  userId: "learner-1",
  attemptId: "attempt-1",
  subject: "Physics",
  topic: "Waves",
  level: "A-Level",
  questions: [{ id: 1, type: "short_answer", question: "Define wavelength.", marks: 2, topic: "Waves" }],
  answers: [{ questionId: 1, answer: "Distance between points in phase.", timeSpent: 20 }],
  timeTaken: 20,
  submittedAt: "2026-12-27T10:00:00.000Z",
};

describe("durable exam submission idempotency", () => {
  beforeEach(() => vi.clearAllMocks());

  it("creates the first durable submission under the owner and attempt key", async () => {
    mocks.upsert.mockImplementation(async (input: { payload: PendingExamSubmission; mergePayload: (existing: PendingExamSubmission | null) => PendingExamSubmission }) => ({
      id: "exam_submission:learner-1:attempt-1",
      userId: "learner-1",
      payload: input.mergePayload(null),
    }));
    const saved = await queueExamSubmission(submission);
    expect(saved.payload).toBe(submission);
    expect(mocks.upsert).toHaveBeenCalledWith(expect.objectContaining({
      id: "exam_submission:learner-1:attempt-1",
      entity: "exam_submission",
      userId: "learner-1",
    }));
  });

  it("preserves the original answers, timestamp and evidence on duplicate submission", async () => {
    const original = { ...submission, answers: [{ questionId: 1, answer: "Original answer", timeSpent: 20 }], submittedAt: "2026-12-27T10:00:00.000Z", paperProof: "original-proof" };
    const duplicate = { ...submission, answers: [{ questionId: 1, answer: "Changed answer", timeSpent: 35 }], submittedAt: "2026-12-27T10:05:00.000Z", paperProof: "different-proof" };
    mocks.upsert.mockImplementation(async (input: { mergePayload: (existing: PendingExamSubmission | null) => PendingExamSubmission }) => ({
      id: "exam_submission:learner-1:attempt-1",
      userId: "learner-1",
      payload: input.mergePayload(original),
    }));
    const saved = await queueExamSubmission(duplicate);
    expect(saved.payload).toBe(original);
    expect(saved.payload.answers[0].answer).toBe("Original answer");
    expect(saved.payload.submittedAt).toBe(original.submittedAt);
    expect(saved.payload.paperProof).toBe("original-proof");
  });

  it("rejects a corrupt existing record with a mismatched identity", async () => {
    mocks.upsert.mockImplementation(async (input: { mergePayload: (existing: PendingExamSubmission | null) => PendingExamSubmission }) => input.mergePayload({
      ...submission,
      userId: "another-learner",
    }));
    await expect(queueExamSubmission(submission)).rejects.toThrow("identity does not match");
  });

  it("rejects an invalid submission timestamp before writing", async () => {
    await expect(queueExamSubmission({ ...submission, submittedAt: "not-a-date" })).rejects.toThrow("invalid timestamp");
    expect(mocks.upsert).not.toHaveBeenCalled();
  });
});
