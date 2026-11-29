import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ upsert: vi.fn(), get: vi.fn() }));
vi.mock("@/lib/local-first/store", () => ({
  localFirstStore: { upsert: mocks.upsert, get: mocks.get },
}));

import practiceData from "./biology-9700-practical-practice-2028-2030.json";
import {
  getPracticalAttempt,
  practicalAttemptRecordId,
  savePracticalAttempt,
} from "./practical-attempt-persistence";
import { startPracticalAttempt, type PracticalPracticeSet } from "./biology-practical-attempt";

const set = practiceData as PracticalPracticeSet;
const attempt = startPracticalAttempt(set, "2026-11-29T10:00:00.000Z");

describe("practical attempt local-first persistence", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.upsert.mockImplementation(async (input) => ({
      ...input, updatedAt: 1, deviceId: "test-device", version: 1,
    }));
  });

  it("creates stable account-scoped record identities", () => {
    expect(practicalAttemptRecordId("student-a", set.id)).not.toBe(
      practicalAttemptRecordId("student-b", set.id),
    );
  });

  it("writes the validated attempt through the shared local-first store", async () => {
    await savePracticalAttempt("student-a", set, attempt);
    expect(mocks.upsert).toHaveBeenCalledWith(expect.objectContaining({
      id: practicalAttemptRecordId("student-a", set.id),
      entity: "practical_attempt",
      entityId: set.id,
      userId: "student-a",
      payload: attempt,
    }));
  });

  it("rejects attempts associated with a different practice set", async () => {
    await expect(savePracticalAttempt("student-a", set, {
      ...attempt, practiceSetId: "another-set",
    })).rejects.toThrow(/does not belong/i);
    expect(mocks.upsert).not.toHaveBeenCalled();
  });

  it("restores only a record owned by the requested account", async () => {
    mocks.get.mockResolvedValue({
      id: practicalAttemptRecordId("student-a", set.id),
      entity: "practical_attempt",
      entityId: set.id,
      userId: "student-b",
      payload: attempt,
      updatedAt: 1,
      deviceId: "test-device",
      version: 1,
    });
    await expect(getPracticalAttempt("student-a", set)).resolves.toBeNull();
  });

  it("restores a matching account and practice set record", async () => {
    mocks.get.mockResolvedValue({
      id: practicalAttemptRecordId("student-a", set.id),
      entity: "practical_attempt",
      entityId: set.id,
      userId: "student-a",
      payload: attempt,
      updatedAt: 1,
      deviceId: "test-device",
      version: 1,
    });
    await expect(getPracticalAttempt("student-a", set)).resolves.toEqual(attempt);
  });
});
