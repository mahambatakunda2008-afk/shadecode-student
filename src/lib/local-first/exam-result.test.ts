import { beforeEach, describe, expect, it, vi } from "vitest";
import { saveExamResult, submitExamLocally, type LocalExamResult } from "./exam-result";
import type { LocalRecord } from "./types";

const mocks = vi.hoisted(() => ({ upsert: vi.fn() }));
vi.mock("./store", () => ({ localFirstStore: { upsert: mocks.upsert } }));

function record(source: LocalExamResult["source"], attemptId = "attempt-1") {
  return {
    id: `exam_result:user-1:${attemptId}`,
    entity: "exam_result" as const,
    entityId: `exam_result:user-1:${attemptId}`,
    userId: "user-1",
    payload: {
      attemptId,
      subject: "Physics",
      level: "A-Level",
      questions: [],
      answers: [],
      results: [],
      totalScore: 0,
      maxScore: 0,
      percentage: 0,
      grade: "U",
      weakAreas: [],
      strongAreas: [],
      source,
      pendingServerMark: source !== "server",
      submittedAt: "2026-12-27T10:00:00.000Z",
    } as unknown as LocalExamResult,
  } as LocalRecord<LocalExamResult>;
}

describe("exam result authority and identity", () => {
  beforeEach(() => vi.clearAllMocks());

  it("preserves an existing server result when a local recovery write races later", async () => {
    const local = record("local-deterministic");
    const server = record("server");
    mocks.upsert.mockImplementation(async (input: { mergePayload: (existing: LocalExamResult | null) => LocalExamResult }) => ({
      ...local,
      payload: input.mergePayload(server.payload),
    }));

    const saved = await saveExamResult(local);
    expect(saved.payload.source).toBe("server");
    expect(saved.payload.pendingServerMark).toBe(false);
    expect(mocks.upsert).toHaveBeenCalledWith(expect.objectContaining({
      id: local.id,
      entity: "exam_result",
      userId: "user-1",
    }));
  });

  it("allows a server result to replace a local deterministic result", async () => {
    const server = record("server");
    const local = record("local-deterministic");
    mocks.upsert.mockImplementation(async (input: { mergePayload: (existing: LocalExamResult | null) => LocalExamResult }) => ({
      ...server,
      payload: input.mergePayload(local.payload),
    }));

    const saved = await saveExamResult(server);
    expect(saved.payload.source).toBe("server");
    expect(saved.payload.pendingServerMark).toBe(false);
  });

  it("prevents fresh local deterministic marking from downgrading a server result", async () => {
    const server = record("server");
    mocks.upsert.mockImplementation(async (input: { mergePayload: (existing: LocalExamResult | null) => LocalExamResult }) => ({
      ...server,
      payload: input.mergePayload(server.payload),
    }));
    const saved = await submitExamLocally({
      userId: "user-1",
      attemptId: "attempt-1",
      subject: "Physics",
      level: "A-Level",
      questions: [{
        id: 1, type: "multiple_choice", question: "What is a wave?", options: ["A", "B"],
        marks: 1, topic: "Waves", modelAnswer: "A",
      }] as never,
      answers: [{ questionId: 1, answer: "A", timeSpent: 5 }],
      timeTaken: 5,
      submittedAt: "2026-12-27T10:05:00.000Z",
    });
    expect(saved.payload.source).toBe("server");
    expect(saved.payload.pendingServerMark).toBe(false);
  });

  it("rejects an attempt identity that does not match the record key", async () => {
    const invalid = record("server", "attempt-2");
    invalid.id = "exam_result:user-1:attempt-1";
    await expect(saveExamResult(invalid)).rejects.toThrow("identity does not match");
    expect(mocks.upsert).not.toHaveBeenCalled();
  });
});
