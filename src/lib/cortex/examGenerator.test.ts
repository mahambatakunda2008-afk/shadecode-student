import { describe, expect, it } from "vitest";
import { correctMultipleChoiceOption, topicMatchesAny } from "./examGenerator";
import { markMultipleChoiceAnswer } from "./markingEngine";

describe("topicMatchesAny", () => {
  it("accepts a question assigned to any one of the selected topics", () => {
    const topics = ["Kinematics", "Forces", "Momentum"];
    expect(topicMatchesAny(topics, "Forces", "Calculate the resultant force on the object.")).toBe(true);
    expect(topicMatchesAny(topics, "Momentum", "Determine the change in momentum.")).toBe(true);
  });

  it("rejects questions assigned to an unselected neighbouring topic", () => {
    expect(topicMatchesAny(["Kinematics", "Forces"], "Energy", "Calculate the gravitational potential energy.")).toBe(false);
  });

  it("uses the question text when the model omits its topic label", () => {
    expect(topicMatchesAny(["Kinematics", "Forces"], "", "Use kinematics to calculate acceleration from the change in velocity.")).toBe(true);
    expect(topicMatchesAny(["Kinematics", "Forces"], "", "Explain the structure of an ionic lattice.")).toBe(false);
  });

  it("keeps an empty topic selection unrestricted", () => {
    expect(topicMatchesAny([], "Organic chemistry", "Explain electrophilic addition.")).toBe(true);
  });

  it("preserves parent and child topic matching", () => {
    expect(topicMatchesAny(["Mechanics"], "Mechanics: Kinematics", "Calculate acceleration.")).toBe(true);
    expect(topicMatchesAny(["Kinematics: SUVAT"], "Kinematics", "Use SUVAT equations.")).toBe(true);
  });
});


describe("multiple-choice answer integrity", () => {
  it("resolves a labelled answer to a zero-based option index", () => {
    expect(correctMultipleChoiceOption(["TCP", "UDP", "IP", "HTTP"], "B. UDP is connectionless.")).toBe(1);
  });

  it("resolves an exact answer when no option letter is supplied", () => {
    expect(correctMultipleChoiceOption(["TCP", "UDP", "IP", "HTTP"], "UDP")).toBe(1);
  });

  it("rejects unresolvable and malformed answer keys", () => {
    expect(correctMultipleChoiceOption(["TCP", "UDP", "IP", "HTTP"], "It depends on the situation.")).toBe(null);
    expect(correctMultipleChoiceOption(["TCP", "UDP", "IP"], "A")).toBe(null);
  });
});


describe("deterministic multiple-choice marking", () => {
  const question = {
    id: "q1",
    type: "multiple_choice" as const,
    question: "Which protocol is connectionless and provides best-effort packet delivery?",
    options: ["TCP", "UDP", "HTTP", "FTP"],
    marks: 2,
    topic: "Networks",
    difficulty: "medium" as const,
    modelAnswer: "B. UDP",
  };

  it("awards full marks for the correct option letter without calling an AI marker", () => {
    const result = markMultipleChoiceAnswer(question, "B");
    expect(result?.score).toBe(2);
    expect(result?.maxMarks).toBe(2);
    expect(result?.confidence).toBe(1);
  });

  it("accepts the exact option text and rejects a wrong option", () => {
    expect(markMultipleChoiceAnswer(question, "UDP")?.score).toBe(2);
    expect(markMultipleChoiceAnswer(question, "A")?.score).toBe(0);
  });

  it("rejects duplicate options even when an explicit answer index is supplied", () => {
    expect(markMultipleChoiceAnswer({ ...question, options: ["UDP", "UDP", "TCP", "HTTP"], correctOptionIndex: 0 }, "A")).toBe(null);
  });

  it("rejects blank and duplicate-normalized option labels", () => {
    expect(markMultipleChoiceAnswer({ ...question, options: ["TCP", " ", "HTTP", "FTP"] }, "A")).toBe(null);
    expect(markMultipleChoiceAnswer({ ...question, options: ["TCP", " tcp ", "HTTP", "FTP"] }, "A")).toBe(null);
  });

  it("rejects an explicit answer index outside the option range", () => {
    expect(markMultipleChoiceAnswer({ ...question, correctOptionIndex: 4 }, "A")).toBe(null);
  });

  it("uses an explicit answer index when the prose model answer is not parseable", () => {
    const keyed = { ...question, modelAnswer: "UDP provides connectionless delivery.", correctOptionIndex: 1 };
    expect(markMultipleChoiceAnswer(keyed, "B")?.score).toBe(2);
    expect(markMultipleChoiceAnswer(keyed, "TCP")?.score).toBe(0);
  });

  it("does not invent a mark when the answer key cannot be resolved", () => {
    expect(markMultipleChoiceAnswer({ ...question, modelAnswer: "Depends on context" }, "B")).toBe(null);
  });
});
