import { beforeEach, describe, expect, it, vi } from "vitest";
import { syncExamAttempts } from "./exam-attempt-sync";
import type { LocalExamAttempt } from "./exam-attempt";

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  list: vi.fn(),
  upsert: vi.fn(),
  hydrate: vi.fn(),
}));
vi.mock("./store", () => ({
  localFirstStore: {
    get: mocks.get,
    list: mocks.list,
    upsert: mocks.upsert,
    hydrate: mocks.hydrate,
  },
}));

function attempt(overrides: Partial<LocalExamAttempt> = {}): LocalExamAttempt {
  return {
    attemptId: "attempt-1",
    userId: "user-1",
    subject: "Mathematics",
    topic: "Algebra",
    level: 1,
    count: 1,
    questions: [{ id: 1, type: "multiple_choice", question: "1+1?", options: ["1", "2"], marks: 1, topic: "Algebra" }],
    answers: [{ questionId: 1, answer: "2", timeSpent: 4 }],
    current: 0,
    seconds: 30,
    totalSeconds: 60,
    startedAt: Date.now(),
    flags: [],
    status: "active",
    updatedAt: new Date().toISOString(),
    sync: { serverRevision: 4, pendingOperation: { operationId: "4f7d6e20-11b2-4f1a-9c2d-123456789abc", baseServerRevision: 4 } },
    ...overrides,
  };
}

function storedRecord(payload: LocalExamAttempt) {
  return { id: `exam_attempt:${payload.userId}:${payload.attemptId}`, userId: payload.userId, payload };
}

function response(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
}

describe("server-authoritative exam attempt sync", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(response({ attempts: [] }))
      .mockResolvedValueOnce(response({ status: "accepted", serverRevision: 5 })));
    mocks.list.mockResolvedValue([]);
    mocks.get.mockResolvedValue(null);
    mocks.upsert.mockImplementation(async (input: { payload: LocalExamAttempt; mergePayload?: (latest: LocalExamAttempt | null) => LocalExamAttempt }) => ({
      payload: input.mergePayload ? input.mergePayload(input.payload) : input.payload,
    }));
  });

  it("sends the exact stored base revision and acknowledges only that operation", async () => {
    const local = attempt();
    mocks.list.mockResolvedValue([{ id: "exam_attempt:user-1:attempt-1", userId: "user-1", deviceId: "device-a", payload: local }]);
    mocks.get.mockResolvedValue(storedRecord(local));

    const result = await syncExamAttempts("user-1", "token", () => true);
    expect(result).toEqual({ synced: 1, pending: 0, conflicts: 0 });
    const fetchMock = vi.mocked(fetch);
    const sent = JSON.parse(String(fetchMock.mock.calls[1][1]?.body));
    expect(sent.baseServerRevision).toBe(4);
    expect(sent.operationId).toBe(local.sync?.pendingOperation?.operationId);
    expect(sent.payload).not.toHaveProperty("sync");
    expect(mocks.upsert).toHaveBeenCalledTimes(1);
    const input = mocks.upsert.mock.calls[0][0];
    const acknowledged = input.mergePayload(local);
    expect(acknowledged.sync?.serverRevision).toBe(5);
    expect(acknowledged.sync?.pendingOperation).toBeUndefined();
  });

  it("rebases a newer local edit instead of acknowledging it with the older response", async () => {
    const sent = attempt({ userId: "user-2" });
    const newer = attempt({
      userId: "user-2",
      answers: [{ questionId: 1, answer: "changed while request was in flight", timeSpent: 8 }],
      sync: { serverRevision: 4, pendingOperation: { operationId: "5f7d6e20-11b2-4f1a-9c2d-123456789abc", baseServerRevision: 4 } },
    });
    mocks.list.mockResolvedValue([{ id: "exam_attempt:user-2:attempt-1", userId: "user-2", deviceId: "device-a", payload: sent }]);
    mocks.get.mockResolvedValue(storedRecord(newer));

    const result = await syncExamAttempts("user-2", "token", () => true);
    expect(result.synced).toBe(1);
    const input = mocks.upsert.mock.calls[0][0];
    const rebased = input.mergePayload(newer);
    expect(rebased.answers).toEqual(newer.answers);
    expect(rebased.sync?.serverRevision).toBe(5);
    expect(rebased.sync?.pendingOperation?.baseServerRevision).toBe(5);
    expect(rebased.sync?.pendingOperation?.operationId).not.toBe(newer.sync?.pendingOperation?.operationId);
  });

  it("preserves local answers and stores a conflicting cloud snapshot separately", async () => {
    const local = attempt({ userId: "user-3" });
    const cloud = attempt({ userId: "user-3", answers: [{ questionId: 1, answer: "1", timeSpent: 9 }], sync: undefined });
    vi.mocked(fetch).mockReset()
      .mockResolvedValueOnce(response({ attempts: [] }))
      .mockResolvedValueOnce(response({
        status: "conflict",
        serverRevision: 5,
        cloudSnapshot: { attemptId: "attempt-1", deviceId: "device-b", status: "active", payload: cloud, updatedAt: new Date().toISOString() },
      }));
    mocks.list.mockResolvedValue([{ id: "exam_attempt:user-3:attempt-1", userId: "user-3", deviceId: "device-a", payload: local }]);
    mocks.get.mockResolvedValue(storedRecord(local));

    const result = await syncExamAttempts("user-3", "token", () => true);
    expect(result).toEqual({ synced: 0, pending: 0, conflicts: 1 });
    const input = mocks.upsert.mock.calls[0][0];
    const preserved = input.mergePayload(local);
    expect(preserved.answers).toEqual(local.answers);
    expect(preserved.sync?.conflict?.cloudSnapshot?.answers).toEqual(cloud.answers);
    expect(preserved.sync?.pendingOperation).toEqual(local.sync?.pendingOperation);
  });

  it("does not begin cloud restore after the account guard is cancelled", async () => {
    const result = await syncExamAttempts("user-4", "token", () => false);
    expect(result).toEqual({ synced: 0, pending: 0, conflicts: 0 });
    expect(fetch).not.toHaveBeenCalled();
  });
});
