import { beforeEach, describe, expect, it, vi } from "vitest";
import { submitExamOffline } from "./exam-submission";

const mocks = vi.hoisted(() => ({
  getQueuedExamSubmission: vi.fn(),
  getLocalExamResult: vi.fn(),
  queueExamSubmission: vi.fn(),
  submitExamLocally: vi.fn(),
  saveExamAttempt: vi.fn(),
}));

vi.mock("./exam-attempt", () => ({ saveExamAttempt: mocks.saveExamAttempt }));
vi.mock("./exam-result", () => ({
  getLocalExamResult: mocks.getLocalExamResult,
  submitExamLocally: mocks.submitExamLocally,
}));
vi.mock("./exam-submission-queue", () => ({
  getQueuedExamSubmission: mocks.getQueuedExamSubmission,
  queueExamSubmission: mocks.queueExamSubmission,
}));

const attempt = {
  attemptId: "attempt-1",
  userId: "user-1",
  subject: "Physics",
  topic: "Waves",
  level: 1,
  count: 1,
  questions: [{ id: 1, type: "short_answer", question: "Define wavelength.", marks: 2, topic: "Waves" }],
  answers: [{ questionId: 1, answer: "Distance between successive points in phase.", timeSpent: 12 }],
  current: 0,
  seconds: 90,
  totalSeconds: 120,
  startedAt: 1_800_000_000_000,
  flags: [],
  status: "active" as const,
  updatedAt: "2026-12-09T10:00:00.000Z",
};

const queued = {
  userId: "user-1",
  attemptId: "attempt-1",
  subject: "Physics",
  topic: "Waves",
  level: "A-Level standard",
  questions: attempt.questions,
  answers: attempt.answers,
  timeTaken: 30,
  submittedAt: "2026-12-09T10:01:00.000Z",
};

describe("offline exam submission idempotency", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getQueuedExamSubmission.mockResolvedValue(null);
    mocks.getLocalExamResult.mockResolvedValue(null);
    mocks.queueExamSubmission.mockResolvedValue(undefined);
    mocks.submitExamLocally.mockResolvedValue({
      payload: { attemptId: "attempt-1", submittedAt: queued.submittedAt, percentage: 50 },
    });
    mocks.saveExamAttempt.mockResolvedValue(undefined);
  });

  it("reuses the original queued submission after an interrupted local finalization", async () => {
    mocks.getQueuedExamSubmission.mockResolvedValue(queued);
    const result = await submitExamOffline(attempt as never, attempt.questions as never, "2026-12-09T10:05:00.000Z");
    expect(mocks.queueExamSubmission).not.toHaveBeenCalled();
    expect(mocks.submitExamLocally).toHaveBeenCalledWith(queued);
    expect(mocks.saveExamAttempt).toHaveBeenCalledWith("user-1", expect.objectContaining({
      status: "submitted",
      submittedAt: queued.submittedAt,
      seconds: 0,
    }));
    expect(result).toEqual({ attemptId: "attempt-1", submittedAt: queued.submittedAt, percentage: 50 });
  });

  it("returns the already saved result when the attempt is already submitted", async () => {
    const savedResult = { payload: { attemptId: "attempt-1", submittedAt: queued.submittedAt, percentage: 50 } };
    mocks.getLocalExamResult.mockResolvedValue(savedResult);
    const submittedAttempt = { ...attempt, status: "submitted" as const };
    const result = await submitExamOffline(submittedAttempt as never, attempt.questions as never);
    expect(result).toBe(savedResult.payload);
    expect(mocks.queueExamSubmission).not.toHaveBeenCalled();
    expect(mocks.submitExamLocally).not.toHaveBeenCalled();
  });

  it("rebuilds a missing local result from the durable queue without changing submission identity", async () => {
    mocks.getQueuedExamSubmission.mockResolvedValue(queued);
    await submitExamOffline(attempt as never, attempt.questions as never);
    expect(mocks.submitExamLocally).toHaveBeenCalledWith(queued);
    expect(mocks.queueExamSubmission).not.toHaveBeenCalled();
  });
});
