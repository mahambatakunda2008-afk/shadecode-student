import { describe, expect, it } from "vitest";
import { markExamOffline } from "@/lib/local-first/exam-marker";
import type { ExamQuestion } from "@/lib/exam/types";

const questions: ExamQuestion[] = [
  { id: 1, type: "multiple_choice", question: "Which quantity is force divided by area?", options: ["Stress", "Strain", "Extension", "Length"], correctOptionIndex: 0, marks: 1, topic: "Deformation", modelAnswer: "A. Stress" },
  { id: 2, type: "short_answer", question: "Define Young modulus.", marks: 3, topic: "Deformation" },
];

it("marks a stored MCQ deterministically", () => {
  const result = markExamOffline(questions, [
    { questionId: 1, answer: "Stress", timeSpent: 10 },
    { questionId: 2, answer: "Young modulus is stress divided by strain.", timeSpent: 20 },
  ], 30);
  expect(result.totalScore).toBe(1);
  expect(result.maxScore).toBe(4);
  expect(result.results[0].correct).toBe(true);
  expect(result.results[1].feedback).toContain("Saved for marking");
  expect(result.source).toBe("local-deterministic");
});

it("uses a verified curated rubric for bounded offline partial credit", () => {
  const source = {
    id: "reviewed-physics-9702",
    title: "Reviewed Physics marking source",
    kind: "teacher_authored_scheme" as const,
    access: "teacher_upload" as const,
    reuse: "personal_study" as const,
    review: "verified" as const,
    authority: "Teacher reviewer",
    sourceDocument: "physics-mark-scheme.pdf",
    contentSha256: "c".repeat(64),
    syllabusIdentity: {
      boardId: "cambridge",
      qualificationId: "as-a-level",
      level: "AS",
      subjectId: "physics",
      syllabusId: "9702",
      syllabusVersion: "2025-2027",
    },
  };
  const question: ExamQuestion = {
    id: 8,
    type: "structured",
    question: "State two properties of the relationship.",
    marks: 3,
    topic: "Electricity",
    offlineMarking: {
      version: 1,
      source,
      reviewerId: "teacher-1",
      reviewedAt: "2026-11-20T10:00:00.000Z",
      limitations: ["Phrase matching does not assess diagrams."],
      criteria: [
        { id: "relationship", description: "States direct proportionality", marks: 1, acceptedAnswers: ["directly proportional"] },
        { id: "quantity", description: "Identifies potential difference", marks: 2, acceptedAnswers: ["potential difference"] },
      ],
    },
  };
  const result = markExamOffline([question], [
    { questionId: 8, answer: "Potential difference is directly proportional.", timeSpent: 10 },
  ], 10);
  expect(result.totalScore).toBe(3);
  expect(result.results[0].correct).toBe(true);
  expect(result.results[0].feedback).toContain("Matched");
});

it("does not use a curated rubric whose source has not been verified", () => {
  const question: ExamQuestion = {
    id: 9,
    type: "structured",
    question: "Define a quantity.",
    marks: 1,
    topic: "Physics",
    offlineMarking: {
      version: 1,
      source: {
        id: "unverified-source",
        title: "Unverified",
        kind: "teacher_authored_scheme",
        access: "teacher_upload",
        reuse: "personal_study",
        review: "reviewed",
        authority: "Teacher",
        syllabusIdentity: { boardId: "cambridge", qualificationId: "as-a-level", level: "AS", subjectId: "physics", syllabusId: "9702", syllabusVersion: "2025-2027" },
      },
      reviewerId: "teacher-1",
      reviewedAt: "2026-11-20T10:00:00.000Z",
      limitations: ["Phrase matching only."],
      criteria: [{ id: "definition", description: "Defines the quantity", marks: 1, acceptedAnswers: ["rate of change"] }],
    },
  };
  const result = markExamOffline([question], [{ questionId: 9, answer: "rate of change", timeSpent: 2 }], 2);
  expect(result.totalScore).toBe(0);
  expect(result.results[0].feedback).toContain("Saved for marking");
});

it("does not guess written-answer partial credit", () => {
  const result = markExamOffline(questions, [
    { questionId: 1, answer: "Strain", timeSpent: 10 },
    { questionId: 2, answer: "something plausible", timeSpent: 20 },
  ], 30);
  expect(result.results[0].score).toBe(0);
  expect(result.results[1].score).toBe(0);
  expect(result.weakAreas).toContain("Deformation");
});


it("marks generated MCQs by their stored zero-based answer key", () => {
  const question: ExamQuestion = { id: 3, type: "multiple_choice", question: "Which protocol is connectionless?", options: ["TCP", "UDP", "HTTP", "FTP"], correctOptionIndex: 1, marks: 2, topic: "Networks", modelAnswer: "B. UDP" };
  const correct = markExamOffline([question], [{ questionId: 3, answer: "UDP", timeSpent: 5 }], 5);
  const wrong = markExamOffline([question], [{ questionId: 3, answer: "TCP", timeSpent: 5 }], 5);
  expect(correct.totalScore).toBe(2);
  expect(correct.results[0].correct).toBe(true);
  expect(wrong.totalScore).toBe(0);
  expect(wrong.results[0].feedback).toContain("B: UDP");
});

it("supports legacy answer keys that label the correct option", () => {
  const legacy: ExamQuestion = { id: 4, type: "multiple_choice", question: "Which protocol is connectionless?", options: ["TCP", "UDP", "HTTP", "FTP"], marks: 1, topic: "Networks", modelAnswer: "B. UDP" };
  expect(markExamOffline([legacy], [{ questionId: 4, answer: "UDP", timeSpent: 2 }], 2).totalScore).toBe(1);
});


it("rejects blank or duplicate options during offline deterministic marking", () => {
  const duplicate: ExamQuestion = { id: 5, type: "multiple_choice", question: "Choose the protocol.", options: ["UDP", " udp ", "TCP", "HTTP"], correctOptionIndex: 0, marks: 1, topic: "Networks" };
  const blank: ExamQuestion = { ...duplicate, id: 6, options: ["UDP", " ", "TCP", "HTTP"] };
  const duplicateResult = markExamOffline([duplicate], [{ questionId: 5, answer: "UDP", timeSpent: 1 }], 1);
  const blankResult = markExamOffline([blank], [{ questionId: 6, answer: "UDP", timeSpent: 1 }], 1);
  expect(duplicateResult.totalScore).toBe(0);
  expect(duplicateResult.results[0].feedback).toContain("Saved for marking");
  expect(blankResult.totalScore).toBe(0);
  expect(blankResult.results[0].feedback).toContain("Saved for marking");
});

it("uses an explicit offline answer key when the model answer is explanatory prose", () => {
  const keyed: ExamQuestion = { id: 7, type: "multiple_choice", question: "Choose the protocol.", options: ["TCP", "UDP", "HTTP", "FTP"], correctOptionIndex: 1, marks: 1, topic: "Networks", modelAnswer: "UDP provides connectionless packet delivery." };
  expect(markExamOffline([keyed], [{ questionId: 7, answer: "B", timeSpent: 1 }], 1).totalScore).toBe(1);
});
