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

  it("does not match an accepted phrase at the end of a longer word", () => {
    const suffixRubric: CuratedOfflineRubric = {
      ...rubric,
      criteria: [{ id: "mass", description: "Identifies mass", marks: 3, acceptedAnswers: ["mass"] }],
    };
    expect(markWithCuratedRubric("The sample is biomass.", suffixRubric, 3).score).toBe(0);
    expect(markWithCuratedRubric("The sample has mass.", suffixRubric, 3).score).toBe(3);
  });

  it("does not award a shorter accepted phrase nested inside a negated longer phrase", () => {
    const result = markWithCuratedRubric("The current is not directly proportional to potential difference.", rubric, 3);
    expect(result.score).toBe(2);
    expect(result.awardedCriteria).toEqual(["quantity"]);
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
    expect(markWithCuratedRubric("12.5 12.5 m/s", {
      ...numericRubric,
      criteria: [{ ...numericRubric.criteria[0], check: {
        ...numericRubric.criteria[0].check!, valueIndex: 1,
      } }],
    }, 3).score).toBe(3);
  });

  it("awards method, unit and precision criteria independently", () => {
    const independentChecks: CuratedOfflineRubric = {
      ...rubric,
      criteria: [
        { id: "method", description: "Uses the correct equation", marks: 1, acceptedAnswers: ["distance divided by time"] },
        { id: "unit", description: "Uses the correct unit", marks: 1, acceptedAnswers: [], check: {
          kind: "numeric", assessment: "unit", tolerance: 0, acceptedUnits: ["m/s"], valueIndex: 0,
        } },
        { id: "precision", description: "Gives the answer to three significant figures", marks: 1, acceptedAnswers: [], check: {
          kind: "numeric", assessment: "significant_figures", tolerance: 0, significantFigures: 3, valueIndex: 0,
        } },
      ],
    };
    const result = markWithCuratedRubric("Distance divided by time gives 12.5 m/s", independentChecks, 3);
    expect(result.score).toBe(3);
    expect(result.awardedCriteria).toEqual(["method", "unit", "precision"]);
    const wrongValueRightUnit = markWithCuratedRubric("Distance divided by time gives 13.5 m/s", independentChecks, 3);
    expect(wrongValueRightUnit.awardedCriteria).toEqual(["method", "unit", "precision"]);
    expect(wrongValueRightUnit.score).toBe(3);
  });

  it("awards follow-through marks for correct work using an earlier carried value", () => {
    const followThroughRubric: CuratedOfflineRubric = {
      ...rubric,
      criteria: [
        {
          id: "mass",
          description: "Identifies mass",
          marks: 1,
          acceptedAnswers: [],
          check: { kind: "numeric", acceptedValues: [5], tolerance: 0.01 },
        },
        {
          id: "acceleration",
          description: "Calculates acceleration using the stated mass",
          marks: 2,
          acceptedAnswers: [],
          check: {
            kind: "numeric",
            tolerance: 0.01,
            followThrough: { fromCriterionId: "mass", operation: "operand_divided_by_carried", operand: 12 },
          },
        },
      ],
    };
    const result = markWithCuratedRubric("4 kg; 3 m/s^2", followThroughRubric, 3);
    expect(result.score).toBe(2);
    expect(result.awardedCriteria).toEqual(["acceleration"]);
    const incorrectCarry = markWithCuratedRubric("4 kg; 2 m/s^2", followThroughRubric, 3);
    expect(incorrectCarry.score).toBe(0);
  });

  it.each([
    ["add", 4, 2, 6],
    ["subtract", 4, 2, 2],
    ["multiply", 4, 2, 8],
    ["divide", 8, 2, 4],
    ["operand_divided_by_carried", 4, 12, 3],
    ["carried_divided_by_operand", 8, 2, 4],
  ] as const)("applies the %s follow-through operation", (operation, carried, operand, expected) => {
    const operationRubric: CuratedOfflineRubric = {
      ...rubric,
      criteria: [
        { id: "carried", description: "Carried value", marks: 1, acceptedAnswers: [], check: { kind: "numeric", acceptedValues: [99], tolerance: 0.001 } },
        { id: "result", description: "Follow-through result", marks: 2, acceptedAnswers: [], check: {
          kind: "numeric",
          tolerance: 0.001,
          followThrough: { fromCriterionId: "carried", operation, operand },
        } },
      ],
    };
    const result = markWithCuratedRubric(`${carried}; ${expected}`, operationRubric, 3);
    expect(result.score).toBe(2);
    expect(result.awardedCriteria).toEqual(["result"]);
  });

  it("rejects follow-through rules that refer forward or to missing criteria", () => {
    const invalid = {
      ...rubric,
      criteria: [
        { id: "result", description: "Result", marks: 1, acceptedAnswers: [], check: { kind: "numeric" as const, acceptedValues: [2], tolerance: 0.01, followThrough: { fromCriterionId: "missing", operation: "multiply" as const, operand: 2 } } },
        { id: "method", description: "Method", marks: 2, acceptedAnswers: ["method"] },
      ],
    };
    expect(markWithCuratedRubric("4", invalid, 3).valid).toBe(false);
  });

  it("rejects follow-through dependencies on non-numeric criteria", () => {
    const invalid = {
      ...rubric,
      criteria: [
        { id: "method", description: "Method", marks: 1, acceptedAnswers: ["method"] },
        { id: "result", description: "Result", marks: 2, acceptedAnswers: [], check: {
          kind: "numeric" as const, tolerance: 0.01,
          followThrough: { fromCriterionId: "method", operation: "multiply" as const, operand: 2 },
        } },
      ],
    };
    expect(markWithCuratedRubric("method; 4", invalid, 3).valid).toBe(false);
  });

  it("fails closed on malformed persisted rubric data", () => {
    const malformed = { ...rubric, criteria: [null] } as unknown as CuratedOfflineRubric;
    const result = markWithCuratedRubric("potential difference", malformed, 3);
    expect(result.valid).toBe(false);
    expect(result.score).toBe(0);
    expect(result.feedback).toContain("incomplete or malformed");
  });
});
