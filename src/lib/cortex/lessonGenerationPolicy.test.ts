import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { shouldUseFastVerifiedCurriculumRecovery } from "./lessonGenerationPolicy";

describe("fast verified curriculum recovery policy", () => {
  it("does not bypass cloud generation for an authenticated online learner", () => {
    expect(shouldUseFastVerifiedCurriculumRecovery({ online: true, hasSessionToken: true })).toBe(false);
  });

  it("uses local verified material when offline", () => {
    expect(shouldUseFastVerifiedCurriculumRecovery({ online: false, hasSessionToken: true })).toBe(true);
  });

  it("uses local verified material online when no account session is available", () => {
    expect(shouldUseFastVerifiedCurriculumRecovery({ online: true, hasSessionToken: false })).toBe(true);
  });
});


describe("local lesson generation does not depend on account sessions", () => {
  const source = readFileSync(
    path.join(process.cwd(), "src/lib/cortex/lessonGenerationClient.ts"),
    "utf8",
  );

  it("saves device-only lessons using the stable local learner identity", () => {
    const start = source.indexOf("async function saveLocalResult(");
    const end = source.indexOf("\nfunction parseLocalModelLesson(", start);
    const implementation = source.slice(start, end);
    expect(implementation).toContain("const ownerUserId = getLocalLearnerId();");
    expect(implementation).not.toContain("auth.getSession");
    expect(implementation).not.toContain("createClient");
  });

  it("resumes locally queued lessons even when no account token exists", () => {
    const start = source.indexOf("export async function resumeLessonGeneration(");
    const end = source.indexOf("\nexport async function retryLessonGeneration(", start);
    const implementation = source.slice(start, end);
    expect(implementation).not.toContain("|| !token");
    expect(implementation).toContain("if (!job && token)");
    expect(implementation).toContain("runJob(job, token ?? \"\")");
  });

  it("retries the same local job and keeps its checkpoint without an account token", () => {
    const start = source.indexOf("export async function retryLessonGeneration(");
    const end = source.indexOf("\nexport async function startLessonGeneration(", start);
    const implementation = source.slice(start, end);
    expect(implementation).not.toContain("if (!token) return null");
    expect(implementation).toContain("retryGenerationJob(jobId)");
    expect(implementation).toContain("runJob(job, token ?? \"\")");
  });

  it("allows verified authored recovery online without an account token", () => {
    expect(source).toContain("const allowAuthoredRecovery = isBrowser() && (!navigator.onLine || !token);");
  });
});
