import { describe, expect, it } from "vitest";
import { markWithCuratedRubric, type CuratedOfflineRubric } from "./curated-rubric-marker";

const source: CuratedOfflineRubric["source"] = {
  id: "physics-9702-ms-reviewed",
  title: "Physics 9702 reviewed marking source",
  kind: "teacher_authored_scheme",
  access: "teacher_upload",
  reuse: "personal_study",
  review: "verified",
  authority: "Shadecode teacher reviewer",
  sourceDocument: "reviewed-source.pdf",
  contentSha256: "b".repeat(64),
  syllabusIdentity: {
    boardId: "cambridge",
    qualificationId: "as-a-level",
    level: "AS",
    subjectId: "physics",
    syllabusId: "9702",
    syllabusVersion: "2025-2027",
    paperComponentId: "P2",
  },
};
const rubric: CuratedOfflineRubric = {
  version: 1,
  source,
  reviewerId: "teacher-42",
  reviewedAt: "2026-11-20T10:00:00.000Z",
  limitations: ["Phrase matching does not assess diagrams."],
  criteria: [
    { id: "relationship", description: "States the proportional relationship", marks: 1, acceptedAnswers: ["directly proportional", "proportional to"] },
    { id: "quantity", description: "Identifies potential difference", marks: 2, acceptedAnswers: ["potential difference"] },
  ],
};

describe("markWithCuratedRubric", () => {
  it("awards criterion marks for reviewed accepted phrases", () => {
    const result = markWithCuratedRubric("The current is directly proportional to potential difference.", rubric, 3);
    expect(result.valid).toBe(true);
    expect(result.score).toBe(3);
    expect(result.awardedCriteria).toEqual(["relationship", "quantity"]);
  });

  it("awards partial marks only for independently matched criteria", () => {
    const result = markWithCuratedRubric("Potential difference increases.", rubric, 3);
    expect(result.score).toBe(2);
    expect(result.awardedCriteria).toEqual(["quantity"]);
    expect(result.feedback).toContain("States the proportional relationship");
  });

  it("uses token boundaries rather than matching a phrase inside another word", () => {
    const result = markWithCuratedRubric("The quantity is not directly proportionality.", rubric, 3);
    expect(result.score).toBe(0);
  });

  it("does not award a criterion when its accepted phrase is explicitly negated", () => {
    const result = markWithCuratedRubric("The current is not directly proportional to potential difference.", rubric, 3);
    expect(result.score).toBe(2);
    expect(result.awardedCriteria).toEqual(["quantity"]);
  });

  it("rejects unverified, restricted or mismatched rubrics", () => {
    const unverified = { ...rubric, source: { ...source, review: "reviewed" as const } };
    expect(markWithCuratedRubric("potential difference", unverified, 3).valid).toBe(false);
    const wrongTotal = { ...rubric, criteria: [{ ...rubric.criteria[0], marks: 2 }] };
    expect(markWithCuratedRubric("directly proportional", wrongTotal, 3).valid).toBe(false);
  });

  it("rejects a rubric whose mark total does not match the question", () => {
    expect(markWithCuratedRubric("potential difference", rubric, 4).valid).toBe(false);
  });

  it("marks numeric answers only when value, unit and significant figures match", () => {
    const numericRubric: CuratedOfflineRubric = {
      ...rubric,
      criteria: [{
        id: "speed",
        description: "Calculates speed with the correct unit and precision",
        marks: 3,
        acceptedAnswers: [],
        check: {
          kind: "numeric",
          acceptedValues: [12.5],
          tolerance: 0.05,
          acceptedUnits: ["m/s"],
          requireUnit: true,
          significantFigures: 3,
        },
      }],
    };
    expect(markWithCuratedRubric("12.5 m/s", numericRubric, 3).score).toBe(3);
    expect(markWithCuratedRubric("12.5", numericRubric, 3).score).toBe(0);
    expect(markWithCuratedRubric("12.5 km/h", numericRubric, 3).score).toBe(0);
    expect(markWithCuratedRubric("12.50 m/s", numericRubric, 3).score).toBe(0);
    expect(markWithCuratedRubric("13.0 m/s", numericRubric, 3).score).toBe(0);
  });

  it("fails closed on malformed persisted rubric data", () => {
    const malformed = { ...rubric, criteria: [null] } as unknown as CuratedOfflineRubric;
    const result = markWithCuratedRubric("potential difference", malformed, 3);
    expect(result.valid).toBe(false);
    expect(result.score).toBe(0);
    expect(result.feedback).toContain("incomplete or malformed");
  });
});
