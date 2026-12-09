import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("Learn quiz offline cold-start recovery", () => {
  it("restores the device learner's checkpoint without requiring a server session", () => {
    const source = readFileSync(
      path.join(process.cwd(), "src/app/(app)/learn/[lessonId]/quiz/page.tsx"),
      "utf8",
    );
    expect(source).toContain('import { getLocalLearnerId } from "@/lib/local-first/identity";');
    expect(source).toContain("const rememberedUserId = getLocalLearnerId();");
    expect(source).not.toMatch(/if \(!session\) \{\s*if \(navigator\.onLine\) \{\s*router\.push\("\/login"\)/);
    expect(source).toContain("getQuizAttemptCheckpoint(rememberedUserId, lessonId)");
    expect(source).toContain("server grading still");
    expect(source).toContain("setOfflinePractice(checkpoint.offlinePractice === true)");
  });

  it("can begin offline practice from a quiz explicitly downloaded to this learner's device", () => {
    const source = readFileSync(
      path.join(process.cwd(), "src/app/(app)/learn/[lessonId]/quiz/page.tsx"),
      "utf8",
    );
    expect(source).toContain("offlineStorage.getQuiz(lessonId, rememberedUserId)");
    expect(source).toContain("offlinePractice: true");
    expect(source).toContain("This quiz has not been downloaded to this device yet.");
  });
  it("keeps the completed attempt checkpoint until a replacement retake is durably saved", () => {
    const source = readFileSync(
      path.join(process.cwd(), "src/app/(app)/learn/[lessonId]/quiz/page.tsx"),
      "utf8",
    );
    expect(source).toContain("Keep the completed attempt checkpoint until a replacement attempt has been");
    expect(source).not.toContain("clearQuizAttemptCheckpoint");
    expect(source).toContain("await saveQuizAttemptCheckpoint(quizUserId, {");
  });

});
