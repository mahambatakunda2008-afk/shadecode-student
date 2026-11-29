import { describe, expect, it } from "vitest";
import {
  CAMBRIDGE_9702_PRACTICAL_ASSESSMENT,
  CAMBRIDGE_9702_PRACTICAL_REQUIREMENTS,
} from "./cambridge-9702-practical";

describe("Cambridge 9702 practical skills (2025-2027)", () => {
  it("covers both practical papers and the course-wide laboratory requirement", () => {
    expect(CAMBRIDGE_9702_PRACTICAL_REQUIREMENTS.length).toBeGreaterThanOrEqual(20);
    expect(CAMBRIDGE_9702_PRACTICAL_REQUIREMENTS.some((r) => r.id === "9702-practical-course-time" && r.requirement.includes("20%"))).toBe(true);
    expect(new Set(CAMBRIDGE_9702_PRACTICAL_REQUIREMENTS.map((r) => r.paper))).toEqual(new Set(["course", 3, 5]));
    expect(CAMBRIDGE_9702_PRACTICAL_REQUIREMENTS.every((r) => r.status === "draft" && r.syllabusPage >= 42 && r.syllabusPage <= 52)).toBe(true);
  });

  it("covers measurement, tables, graphs, analysis, planning, uncertainty, evaluation and safety", () => {
    const skills = new Set(CAMBRIDGE_9702_PRACTICAL_REQUIREMENTS.map((r) => r.skill));
    for (const skill of ["measurement", "data-presentation", "analysis", "planning", "uncertainty", "evaluation", "safety"]) {
      expect(skills.has(skill as never), skill).toBe(true);
    }
  });

  it("matches the official Paper 3 and Paper 5 assessment formats and weightings", () => {
    expect(CAMBRIDGE_9702_PRACTICAL_ASSESSMENT).toEqual([
      expect.objectContaining({
        paper: 3,
        durationMinutes: 120,
        marks: 40,
        questionCount: 2,
        marksPerQuestion: 20,
        contextMayBeOutsideTheory: true,
        assessmentObjective: "AO3",
        asLevelWeightingPercent: 23,
        aLevelWeightingPercent: 11.5,
      }),
      expect.objectContaining({
        paper: 5,
        durationMinutes: 75,
        marks: 30,
        questionCount: 2,
        marksPerQuestion: 15,
        contextMayBeOutsideTheory: true,
        assessmentObjective: "AO3",
        asLevelWeightingPercent: 0,
        aLevelWeightingPercent: 11.5,
      }),
    ]);
  });
});
