import { describe, expect, it } from "vitest";
import {
  CORTEX_LESSON_CONTRACT_VERSION,
  normalizeCortexLessonGenerationRequest,
} from "../../../supabase/functions/_shared/cortex-generation-contract";

const requestId = "1f8d2a31-70ad-4e11-9f8a-1a1a1a1a1a1a";
const subjectId = "2f8d2a31-70ad-4e11-9f8a-2b2b2b2b2b2b";

describe("shared Cortex lesson-generation contract", () => {
  it("normalizes the Web durable-job envelope", () => {
    const result = normalizeCortexLessonGenerationRequest({
      generationJobId: requestId,
      subject: " Mathematics ",
      topic: " Integration ",
      difficulty: "hard",
      level: "Cambridge AS",
      goal: "Teach from first principles",
      examBoard: "Cambridge",
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toMatchObject({
      contractVersion: CORTEX_LESSON_CONTRACT_VERSION,
      requestId,
      subjectId: null,
      subject: "Mathematics",
      topic: "Integration",
      prompt: "Integration",
      difficulty: "hard",
      level: "Cambridge AS",
      examBoard: "Cambridge",
    });
  });

  it("normalizes the Android Edge Function envelope and requires its stable UUID", () => {
    const result = normalizeCortexLessonGenerationRequest({
      id: requestId,
      subjectId,
      subject: "Physics",
      topic: "Momentum",
      level: "A Level",
      prompt: "Teach momentum clearly",
    }, { requireRequestId: true });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toMatchObject({
      requestId,
      subjectId,
      subject: "Physics",
      topic: "Momentum",
      prompt: "Teach momentum clearly",
      difficulty: "medium",
    });
  });

  it("rejects missing or malformed stable IDs when the native transport requires one", () => {
    expect(normalizeCortexLessonGenerationRequest({
      subject: "Physics", topic: "Momentum",
    }, { requireRequestId: true })).toMatchObject({
      ok: false,
      code: "REQUEST_ID_REQUIRED",
    });

    expect(normalizeCortexLessonGenerationRequest({
      id: "not-a-uuid", subject: "Physics", topic: "Momentum",
    }, { requireRequestId: true })).toMatchObject({
      ok: false,
      code: "INVALID_REQUEST_ID",
    });
  });

  it("rejects invalid subject IDs, empty topics and unsupported difficulty values", () => {
    expect(normalizeCortexLessonGenerationRequest({
      id: requestId, subjectId: "bad", subject: "Physics", topic: "Momentum",
    })).toMatchObject({ ok: false, code: "INVALID_SUBJECT_ID" });

    expect(normalizeCortexLessonGenerationRequest({
      id: requestId, subject: "Physics", topic: " ",
    })).toMatchObject({ ok: false, code: "TOPIC_REQUIRED" });

    expect(normalizeCortexLessonGenerationRequest({
      id: requestId, subject: "Physics", topic: "Momentum", difficulty: "expert",
    })).toMatchObject({ ok: false, code: "INVALID_DIFFICULTY" });
  });

  it("matches the Web topic and subject limits and bounds learner-controlled context", () => {
    expect(normalizeCortexLessonGenerationRequest({
      id: requestId, subject: "Physics", topic: "M".repeat(501),
    })).toMatchObject({ ok: false, code: "TOPIC_TOO_LONG" });

    expect(normalizeCortexLessonGenerationRequest({
      id: requestId, subject: "S".repeat(101), topic: "Momentum",
    })).toMatchObject({ ok: false, code: "SUBJECT_TOO_LONG" });

    const result = normalizeCortexLessonGenerationRequest({
      id: requestId, subject: "Mathematics", topic: "Momentum",
      prompt: "P".repeat(900), goal: "G".repeat(900),
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.subject).toBe("Mathematics");
    expect(result.value.prompt).toHaveLength(800);
    expect(result.value.goal).toHaveLength(600);
  });
});


  it("rejects a future contract version until the transport explicitly supports it", () => {
    expect(normalizeCortexLessonGenerationRequest({
      contractVersion: 2,
      id: requestId,
      subject: "Physics",
      topic: "Momentum",
    })).toMatchObject({ ok: false, code: "UNSUPPORTED_VERSION" });
  });
