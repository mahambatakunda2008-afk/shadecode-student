import { describe, expect, it } from "vitest";
import { resolveCachedExamSubject } from "./offlineSubject";

describe("offline Exam Sim subject resolution", () => {
  it("uses the learner's cached first enrolled subject when none was requested", () => {
    expect(resolveCachedExamSubject("", ["Physics", "Mathematics"]).toLowerCase()).toContain("physics");
  });

  it("accepts a requested subject only when it exists in the cached enrolled subjects", () => {
    expect(resolveCachedExamSubject("Mathematics", ["Physics", "Mathematics"]).toLowerCase()).toContain("math");
    expect(resolveCachedExamSubject("Chemistry", ["Physics", "Mathematics"])).toBe("");
  });

  it("does not infer a subject when the cached profile is unavailable", () => {
    expect(resolveCachedExamSubject("", null)).toBe("");
  });
});
