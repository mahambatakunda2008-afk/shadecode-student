import { describe, expect, it } from "vitest";
import { CAMBRIDGE_MARKING_TEMPLATES, getCambridgeMarkingTemplates, isDraftCambridgeMarkingTemplate } from "./marking-templates";

describe("Cambridge structured marking templates", () => {
  it("provides 9709 and 9702 question-family scaffolds", () => {
    expect(CAMBRIDGE_MARKING_TEMPLATES.some(item => item.syllabusId === "9709")).toBe(true);
    expect(CAMBRIDGE_MARKING_TEMPLATES.some(item => item.syllabusId === "9702")).toBe(true);
  });
  it("filters by syllabus and paper component", () => {
    expect(getCambridgeMarkingTemplates("9702", "P2").every(item => item.syllabusId === "9702" && item.paperComponents.includes("P2"))).toBe(true);
    expect(getCambridgeMarkingTemplates("9709", "P5").map(item => item.id)).toEqual(["9709-statistics-probability"]);
    expect(getCambridgeMarkingTemplates("9709", "P4")).toEqual([]);
  });
  it("requires explicit evidence and limitations for every scaffold", () => {
    for (const template of CAMBRIDGE_MARKING_TEMPLATES) {
      expect(template.steps.length).toBeGreaterThan(0);
      expect(template.steps.every(step => step.requiredEvidence.trim().length > 0)).toBe(true);
      expect(template.limitations.length).toBeGreaterThan(0);
    }
  });
  it("keeps scaffolds separate from verified offline rubrics", () => {
    expect(isDraftCambridgeMarkingTemplate(CAMBRIDGE_MARKING_TEMPLATES[0])).toBe(true);
    expect(isDraftCambridgeMarkingTemplate({ syllabusId: "9702", steps: [] })).toBe(false);
    expect(isDraftCambridgeMarkingTemplate({ syllabusId: "9618", steps: [{ description: "x", requiredEvidence: "y", assessment: "numeric_value" }] })).toBe(false);
  });
});
