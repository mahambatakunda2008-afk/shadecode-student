import { describe, expect, it } from "vitest";
import { checkCompleteness, validateLessonStructure } from "./validators";
import type { StructuredLesson } from "./templates";
import { lessonQualityFailures, requiredSectionTypes, removeInvalidOptionalExamBlocks } from "./lessonQuality";

function lesson(overrides: Record<string, unknown> = {}) {
  return {
    title: "Kinematics",
    topic: "Kinematics",
    content: {
      explanation: [
        { heading: "Definitions", content: "Displacement is the vector change in position." },
        { heading: "Principles", content: "Velocity is the rate of change of displacement." },
        { heading: "Relationships", content: "For constant acceleration, v = u + at." },
      ],
      examples: [{ title: "Example", description: "A worked example.", solution: "Substitute values." }],
      keyPoints: ["Use consistent units", "Choose the correct equation"],
      practice: [{ question: "Calculate the final velocity.", type: "short_answer", correctAnswer: "10", explanation: "Using v = u + at." }],
    },
    assessment: [{ question: "What is velocity?" }],
    metadata: { difficulty: "intermediate", estimatedTime: 30, concepts: ["velocity"], objectives: ["calculate velocity"] },
    ...overrides,
  };
}

describe("Learn quality gate", () => {
  it("drops optional exam advice when it is not an actual question or task", () => {
    const blocks = [
      { type: "concept", content: "Thermodynamics explains energy transfer." },
      { type: "exam", content: "Exam tip: Always state the system boundary and sign convention." },
      { type: "practice", content: "Calculate the change in internal energy." },
    ];
    expect(removeInvalidOptionalExamBlocks(blocks).map((block) => block.type)).toEqual(["concept", "practice"]);
  });

  it("preserves exam blocks that contain a concrete question", () => {
    const blocks = [{ type: "exam", content: "Question: Explain why heat flows from hot to cold." }];
    expect(removeInvalidOptionalExamBlocks(blocks)).toEqual(blocks);
  });

  it("accepts a complete structured lesson", () => {
    const value = lesson();
    expect(validateLessonStructure(value).isValid).toBe(true);
    expect(checkCompleteness(value as unknown as StructuredLesson).coverage).toBe(100);
  });

  it("rejects a lesson without practice", () => {
    const value = lesson();
    (value.content.practice as unknown[]) = [];
    expect(validateLessonStructure(value).warnings.some((w) => w.field === "content.practice")).toBe(true);
    expect(checkCompleteness(value as unknown as StructuredLesson).isComplete).toBe(false);
  });

  it("rejects missing learning metadata", () => {
    const value = lesson();
    (value.metadata as unknown) = { difficulty: "intermediate" };
    expect(validateLessonStructure(value).isValid).toBe(false);
  });
});

describe("generated lesson title normalization", () => {
  it("replaces empty and generic shell titles with the requested topic", async () => {
    const { normalizeGeneratedLessonTitle } = await import("./lessonQuality");
    expect(normalizeGeneratedLessonTitle("", "Kinematics")).toBe("Kinematics: Core concepts and practice");
    expect(normalizeGeneratedLessonTitle("Overview", "Kinematics")).toBe("Kinematics: Core concepts and practice");
    expect(normalizeGeneratedLessonTitle("New lesson", "Waves")).toBe("Waves: Core concepts and practice");
  });

  it("replaces the internal generation shell title without exposing it", async () => {
    const { normalizeGeneratedLessonTitle } = await import("./lessonQuality");
    expect(normalizeGeneratedLessonTitle("Cortex is building Kinematics", "Physics")).toBe("Kinematics: Core concepts and practice");
  });

  it("preserves meaningful generated titles and enforces the database length limit", async () => {
    const { normalizeGeneratedLessonTitle } = await import("./lessonQuality");
    expect(normalizeGeneratedLessonTitle("Kinematics: Motion and acceleration", "Physics")).toBe("Kinematics: Motion and acceleration");
    expect(normalizeGeneratedLessonTitle("x".repeat(300), "Physics")).toHaveLength(255);
  });
});

describe("sectioned lesson generation contract", () => {
  it("keeps the final section requirements achievable so lessons can finish", () => {
    expect(requiredSectionTypes(5, 6)).toEqual(["curiosity", "practice", "summary"]);
  });

  it("still requires a synthesis section immediately before the final section", () => {
    expect(requiredSectionTypes(4, 6)).toContain("synthesis");
  });

  it("does not force a separate mistake block when misconceptions can be integrated", () => {
    expect(requiredSectionTypes(4, 6)).not.toContain("mistake");
  });
});

describe("generated lesson completeness checks", () => {
  const request = {
    intent: "teach" as const,
    subject: "Mathematics",
    topic: "Integration",
    prompt: "Teach integration",
    requestedParts: [],
  };

  it("rejects numbered practice questions without matching answer guidance", () => {
    const failures = lessonQualityFailures({
      title: "Integration",
      blocks: [
        { type: "practice", content: "1. Evaluate the integral of x squared?\\n2. Find the constant of integration?" },
      ],
    }, request);
    expect(failures.failures).toContain("practice-answer-guidance-incomplete");
  });

  it("accepts numbered practice questions with corresponding answers", () => {
    const failures = lessonQualityFailures({
      title: "Integration",
      blocks: [
        { type: "practice", content: "1. Evaluate the integral of x squared?\nAnswer: x cubed over 3 plus C.\n2. Find the constant of integration?\nGuidance: Use the initial condition to determine C." },
      ],
    }, request);
    expect(failures.failures).not.toContain("practice-answer-guidance-incomplete");
  });

  it("rejects an empty Answers heading as missing practice guidance", () => {
    const failures = lessonQualityFailures({
      title: "Integration",
      blocks: [
        { type: "practice", content: "1. Evaluate the integral of x squared.\n2. Find the constant of integration.\n\nAnswers:" },
      ],
    }, request);
    expect(failures.failures).toContain("practice-answer-guidance-incomplete");
  });

  it("accepts a substantive answer section for practice questions", () => {
    const failures = lessonQualityFailures({
      title: "Integration",
      blocks: [
        { type: "practice", content: "1. Evaluate the integral of x squared.\n2. Find the constant of integration.\n\nAnswers:\n1. Integrate using the power rule to obtain x cubed over 3 plus C.\n2. Substitute the initial condition and solve for C." },
      ],
    }, request);
    expect(failures.failures).not.toContain("practice-answer-guidance-incomplete");
  });

  it("recognizes capitalized Question and Task labels in exam blocks", () => {
    const failures = lessonQualityFailures({
      title: "Integration",
      blocks: [{ type: "exam", content: "Question: Evaluate the integral of 2x.\nTask: Show your working." }],
    }, request);
    expect(failures.failures).not.toContain("exam-transfer-without-question");
  });

  it("rejects near-duplicate teaching blocks across assembled lesson sections", () => {
    const repeated = "Acceleration is the rate of change of velocity with time. It describes how quickly velocity changes, including changes in speed or direction. A positive acceleration does not always mean an object is speeding up because direction matters.";
    const failures = lessonQualityFailures({
      title: "Kinematics",
      blocks: [
        { type: "concept", content: repeated },
        { type: "concept", content: repeated + " This matters." },
      ],
    }, { ...request, topic: "Kinematics", prompt: "Teach Kinematics" });
    expect(failures.failures).toContain("duplicate-lesson-content");
  });

  it("does not flag distinct explanations that share subject vocabulary", () => {
    const failures = lessonQualityFailures({
      title: "Kinematics",
      blocks: [
        { type: "concept", content: "Displacement is the change in position in a specified direction. It is a vector quantity and depends only on the initial and final positions, not the path taken." },
        { type: "concept", content: "Velocity is the rate of change of displacement with time. Its direction matches the direction of displacement change and its gradient can be found from a displacement-time graph." },
      ],
    }, { ...request, topic: "Kinematics", prompt: "Teach Kinematics" });
    expect(failures.failures).not.toContain("duplicate-lesson-content");
  });

  it("rejects unbalanced inline and display mathematics delimiters", () => {
    const failures = lessonQualityFailures({
      title: "Integration",
      blocks: [{ type: "concept", content: "The integral is written as \\(\\int x^2 dx and represents accumulated area." }],
    }, request);
    expect(failures.failures).toContain("malformed-mathematics-delimiters");
  });

  it("accepts correctly paired inline and display mathematics delimiters", () => {
    const failures = lessonQualityFailures({
      title: "Integration",
      blocks: [{ type: "concept", content: "Use \\(\\int x^2 dx = \\frac{x^3}{3}+C\\) and verify by differentiation." }],
    }, request);
    expect(failures.failures).not.toContain("malformed-mathematics-delimiters");
  });

  it("rejects a teaching block that visibly ends mid-sentence", () => {
    const failures = lessonQualityFailures({
      title: "Integration",
      blocks: [{ type: "concept", content: "Integration reverses differentiation and allows us to determine a family of functions because" }],
    }, request);
    expect(failures.failures).toContain("unfinished-block");
  });

  it("rejects empty or fragmented prose blocks", () => {
    const failures = lessonQualityFailures({
      title: "Integration",
      blocks: [{ type: "concept", content: "x" }],
    }, request);
    expect(failures.failures).toContain("empty-or-fragmented-block");
  });

  it("rejects an exam block that contains no actual question or task", () => {
    const failures = lessonQualityFailures({
      title: "Integration",
      blocks: [{ type: "exam", content: "Use clear working and check your answer." }],
    }, request);
    expect(failures.failures).toContain("exam-transfer-without-question");
  });
});

