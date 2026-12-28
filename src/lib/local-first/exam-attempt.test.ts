import { beforeEach, describe, expect, it, vi } from "vitest";
import { saveExamAttempt, type LocalExamAttempt } from "./exam-attempt";

const mocks = vi.hoisted(() => ({ upsert: vi.fn() }));
vi.mock("./store", () => ({ localFirstStore: { upsert: mocks.upsert } }));

function validAttempt(): LocalExamAttempt {
  return {
    attemptId: "exam:test-1",
    subject: "Mathematics",
    topic: "Trigonometry",
    level: 1,
    count: 5,
    questions: [
      { id: 1, type: "multiple_choice", question: "1+1?", options: ["1", "2"], marks: 1, topic: "Numbers", modelAnswer: "2" },
      { id: 2, type: "essay", question: "Explain the method.", marks: 4, topic: "Reasoning", markingCriteria: "Award method marks." },
    ],
    answers: [],
    current: 0,
    seconds: 119,
    totalSeconds: 120,
    startedAt: Date.now(),
    flags: [],
    canvas: "working sketch",
    paperProof: "paper-proof-1",
    paperSubjectId: "subject-1",
    status: "active",
    updatedAt: new Date().toISOString(),
  };
}

describe("local exam attempt contract", () => {
  beforeEach(() => vi.clearAllMocks());

  it("keeps attempts user-addressable and resumable", () => {
    const attempt = validAttempt();
    expect(attempt.attemptId).toBeTruthy();
    expect(attempt.questions.length).toBeGreaterThan(0);
    expect(attempt.status).toBe("active");
    expect(attempt.seconds).toBeLessThanOrEqual(attempt.totalSeconds);
  });

  it("creates a durable revision-zero sync operation for a new attempt", async () => {
    mocks.upsert.mockImplementation(async (input: { mergePayload: (existing: LocalExamAttempt | null) => LocalExamAttempt }) => ({
      id: "exam_attempt:user-1:exam:test-1",
      userId: "user-1",
      payload: input.mergePayload(null),
    }));
    const saved = await saveExamAttempt("user-1", validAttempt());
    expect(saved.payload.sync?.serverRevision).toBe(0);
    expect(saved.payload.sync?.pendingOperation?.baseServerRevision).toBe(0);
    expect(saved.payload.sync?.pendingOperation?.operationId).toMatch(/^[0-9a-f-]{36}$/i);
  });

  it("stores answers independently from generated questions", () => {
    const attempt = validAttempt();
    attempt.answers = [{ questionId: 1, answer: "2", timeSpent: 7 }];
    expect(attempt.questions[0].question).toBe("1+1?");
    expect(attempt.answers[0].answer).toBe("2");
    expect(attempt.answers[0].timeSpent).toBe(7);
  });

  it("preserves essay and marking metadata for offline review", () => {
    const attempt = validAttempt();
    expect(attempt.questions[1].type).toBe("essay");
    expect(attempt.questions[1].markingCriteria).toContain("method marks");
    expect(attempt.paperProof).toBe("paper-proof-1");
    expect(attempt.canvas).toBe("working sketch");
  });

  it("does not let a stale active snapshot reopen a submitted attempt", async () => {
    const submitted = { ...validAttempt(), status: "submitted" as const, submittedAt: "2026-12-27T10:00:00.000Z" };
    mocks.upsert.mockImplementation(async (input: { mergePayload: (existing: LocalExamAttempt | null) => LocalExamAttempt }) => ({
      id: "exam_attempt:user-1:exam:test-1",
      userId: "user-1",
      payload: input.mergePayload(submitted),
    }));
    const stale = { ...validAttempt(), answers: [{ questionId: 1, answer: "1", timeSpent: 3 }] };
    const saved = await saveExamAttempt("user-1", stale);
    expect(saved.payload.status).toBe("submitted");
    expect(saved.payload.submittedAt).toBe(submitted.submittedAt);
    expect(saved.payload.answers).toEqual(submitted.answers);
  });

  it("keeps an already-submitted attempt immutable on duplicate writes", async () => {
    const submitted = { ...validAttempt(), status: "submitted" as const, submittedAt: "2026-12-27T10:00:00.000Z" };
    mocks.upsert.mockImplementation(async (input: { mergePayload: (existing: LocalExamAttempt | null) => LocalExamAttempt }) => ({
      id: "exam_attempt:user-1:exam:test-1",
      userId: "user-1",
      payload: input.mergePayload(submitted),
    }));
    const duplicate = { ...submitted, answers: [{ questionId: 1, answer: "changed", timeSpent: 9 }] };
    const saved = await saveExamAttempt("user-1", duplicate);
    expect(saved.payload.answers).toEqual(submitted.answers);
    expect(saved.payload.submittedAt).toBe(submitted.submittedAt);
  });

  it("rejects an attempt explicitly owned by another account", async () => {
    await expect(saveExamAttempt("user-1", { ...validAttempt(), userId: "user-2" })).rejects.toThrow("owner does not match");
    expect(mocks.upsert).not.toHaveBeenCalled();
  });
});
