import { describe, expect, it } from "vitest";
import { clearPendingGenerationAttempt, loadPendingGenerationAttempt, savePendingGenerationAttempt, type PendingGenerationAttempt } from "./generationAttempt";

function createStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
    removeItem: (key: string) => { values.delete(key); },
  };
}

const attempt: PendingGenerationAttempt = {
  id: "3f9c2a1e-aaaa-4bbb-8ccc-1234567890ab",
  ownerUserId: "student-1",
  subject: "Computer Science",
  topic: "Binary arithmetic",
  difficulty: "medium",
  createdAt: new Date().toISOString(),
};

describe("persistent lesson generation attempts", () => {
  it("restores the exact attempt after a page restart", () => {
    const storage = createStorage();
    expect(savePendingGenerationAttempt(attempt, storage)).toBe(true);
    expect(loadPendingGenerationAttempt("student-1", storage, Date.now() + 60_000)).toEqual(attempt);
  });

  it("isolates attempts by authenticated account", () => {
    const storage = createStorage();
    savePendingGenerationAttempt(attempt, storage);
    expect(loadPendingGenerationAttempt("student-2", storage)).toBeNull();
    expect(loadPendingGenerationAttempt("student-1", storage)).toEqual(attempt);
  });

  it("rejects and clears expired or malformed attempts", () => {
    const storage = createStorage();
    savePendingGenerationAttempt(attempt, storage);
    const expiredAt = Date.parse(attempt.createdAt) + 8 * 24 * 60 * 60 * 1000;
    expect(loadPendingGenerationAttempt("student-1", storage, expiredAt)).toBeNull();
    expect(loadPendingGenerationAttempt("student-1", storage)).toBeNull();
  });

  it("clears a completed attempt", () => {
    const storage = createStorage();
    savePendingGenerationAttempt(attempt, storage);
    clearPendingGenerationAttempt("student-1", storage);
    expect(loadPendingGenerationAttempt("student-1", storage)).toBeNull();
  });

  it("refuses an attempt without an authenticated owner", () => {
    const storage = createStorage();
    expect(savePendingGenerationAttempt({ ...attempt, ownerUserId: "" }, storage)).toBe(false);
  });
});
