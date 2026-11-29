import { describe, expect, it } from "vitest";
import { buildVirtualLabAnalysisPrompt, isValidVirtualLabAnalysis, validateVirtualLabAnalysis } from "./analysis";
import { createVirtualLabAttempt } from "./attempts";
import type { VirtualLabActivity } from "./contracts";

const activity: VirtualLabActivity = {
  schemaVersion: 1, id: "biology-osmosis", version: 2, title: "Investigating osmosis",
  description: "Compare mass change in potato cylinders.", status: "published",
  provenance: { contentType: "original", sourceNotes: ["Original activity"] },
  curriculum: { board: "Cambridge", qualificationCode: "AS", level: "AS", subjectCode: "9700", syllabusEdition: "2025-2027", topicIds: ["osmosis"], objectiveIds: ["osmosis-investigation"], source: { title: "Biology syllabus", url: "https://example.org/syllabus", publisher: "Cambridge", retrievedAt: "2026-11-29", sections: ["osmosis"] } },
  investigation: { objective: "Investigate water potential using potato cylinders.", apparatus: [{ id: "balance", name: "Balance" }], safetyControls: [], variables: [{ id: "concentration", name: "Sucrose concentration", role: "independent" }], procedure: ["Measure initial mass.", "Immerse and reweigh."], prerequisites: [] },
  requiredCapabilities: ["data.table"], expectedArtefactTypes: ["data_table", "graph", "conclusion"],
  offline: { supported: true, assetIds: [] },
  assessment: { supportedModes: ["guided", "independent"], evidenceTypes: ["simulated_activity"], selfAssessmentAllowed: true, teacherReviewRequired: false },
};

describe("Virtual Lab analysis", () => {
  it("validates evidence-grounded analysis and rejects false teacher provenance", () => {
    const result = { schemaVersion: 1, attemptId: "attempt-1", activityId: activity.id, activityVersion: 2, analysedAt: "2026-11-29T10:00:00.000Z", overall: "needs_revision", summary: "The conclusion is not supported by the data.", findings: [{ id: "finding-1", category: "conclusion", severity: "major", title: "Conclusion overstates the trend", explanation: "The data do not establish the stated relationship.", correction: "Refer to the measured trend and acknowledge uncertainty.", evidenceIds: ["table-1"], confidence: 0.9 }], nextSteps: ["Revise the conclusion."], limitations: ["Only one repeat was supplied."], provenance: "ai_assisted_not_teacher_verified" };
    expect(isValidVirtualLabAnalysis(result)).toBe(true);
    expect(validateVirtualLabAnalysis({ ...result, provenance: "teacher_verified" }).some(issue => issue.path === "provenance")).toBe(true);
  });
  it("builds a prompt tied to the exact activity version", () => {
    const attempt = createVirtualLabAttempt({ id: "attempt-1", ownerId: "student-1", activityId: activity.id, activityVersion: activity.version, mode: "guided" });
    const prompt = buildVirtualLabAnalysisPrompt(activity, attempt);
    expect(prompt).toContain("attempt-1");
    expect(prompt).toContain("Investigating osmosis");
    expect(prompt).toContain("Never invent missing measurements");
  });
  it("refuses mismatched activity versions", () => {
    const attempt = createVirtualLabAttempt({ id: "attempt-1", ownerId: "student-1", activityId: activity.id, activityVersion: 1, mode: "guided" });
    expect(() => buildVirtualLabAnalysisPrompt(activity, attempt)).toThrow(/versions do not match/i);
  });
});
