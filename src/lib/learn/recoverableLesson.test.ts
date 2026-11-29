import { describe, expect, it } from "vitest";
import { buildOfflineRecoveryRecord, type RecoverableGeneratedLesson } from "./recoverableLesson";

const lesson: RecoverableGeneratedLesson = {
  id: "3f9c2a1e-aaaa-bbbb-cccc-1234567890ab",
  title: "Binary arithmetic",
  blocks: [{ type: "concept", content: "A binary number uses base two." }],
  subject: "Computer Science",
  subjectId: "3f9c2a1e-aaaa-bbbb-cccc-1234567890ac",
  topic: "Binary arithmetic",
  description: "A lesson about binary arithmetic.",
  difficulty: "medium",
  progress: 0,
  completed: false,
};

describe("generated lesson recovery", () => {
  it("creates a durable owner-scoped local record with pending sync state", () => {
    const saved = buildOfflineRecoveryRecord(lesson, "student-1", "2026-11-29T10:00:00.000Z");
    expect(saved.ownerUserId).toBe("student-1");
    expect(saved.id).toBe(lesson.id);
    expect(saved.blocks).toEqual(lesson.blocks);
    expect(saved.syncStatus).toBe("pending");
    expect(saved.generationJobId).toBe(lesson.id);
    expect(saved.generationPrompt).toBe(lesson.topic);
    expect(saved.size).toBeGreaterThan(0);
  });

  it("does not permit an ownerless recovery record", () => {
    expect(() => buildOfflineRecoveryRecord(lesson, "")).toThrow("authenticated owner");
  });



  it("does not permit an ownerless sync payload", () => {
    expect(() => buildGeneratedLessonSyncPayload(lesson, "")).toThrow("authenticated owner");
  });
});
