import { describe, expect, it } from "vitest";
import {
  canDiscoverVirtualLabActivity,
  isValidVirtualLabActivity,
  validateVirtualLabActivity,
  type VirtualLabActivity,
} from "./contracts";
import {
  resolveVirtualLabCapabilities,
  VIRTUAL_LAB_CAPABILITIES,
} from "./capabilities";

const activity: VirtualLabActivity = {
  schemaVersion: 1,
  id: "cambridge-9702-ohms-law-intro",
  version: 1,
  title: "Investigating resistance",
  description: "An original guided investigation of the relationship between potential difference and current.",
  status: "draft",
  provenance: {
    contentType: "original",
    sourceNotes: ["Mapped for review against the relevant Cambridge syllabus edition."],
    originalityNotice: "Original learning activity, not an official past-paper task.",
  },
  curriculum: {
    board: "cambridge",
    qualificationCode: "9702",
    level: "AS",
    subjectCode: "9702",
    syllabusEdition: "2025-2027",
    topicIds: ["electricity"],
    objectiveIds: ["electricity-current-pd-resistance"],
    source: {
      title: "Cambridge International AS & A Level Physics",
      url: "https://www.cambridgeinternational.org/",
      publisher: "Cambridge International",
      retrievedAt: "2026-11-29",
      sections: ["Electricity"],
    },
  },
  investigation: {
    objective: "Investigate how current varies with potential difference for a fixed resistor.",
    apparatus: [{ id: "power-supply", name: "Low-voltage DC power supply" }],
    safetyControls: [{ hazard: "Electrical overheating", control: "Use a low-voltage supply and limit current.", severity: "moderate", required: true }],
    variables: [
      { id: "pd", name: "Potential difference", role: "independent", unit: "V" },
      { id: "current", name: "Current", role: "dependent", unit: "A" },
      { id: "temperature", name: "Resistor temperature", role: "controlled", controlMethod: "Allow cooling between readings." },
    ],
    procedure: ["Connect the circuit with the supply switched off.", "Increase potential difference in measured steps and record current."],
    prerequisites: ["Recognise circuit symbols."],
  },
  simulation: {
    engineId: "physics.ohms-law",
    modelVersion: "0.1.0",
    fidelity: "quantitative",
    limitations: ["Does not reproduce physical lead resistance or real instrument handling."],
    deterministic: true,
  },
  requiredCapabilities: ["graph.plot"],
  expectedArtefactTypes: ["data-table", "graph"],
  offline: { supported: true, assetIds: [] },
  assessment: {
    supportedModes: ["guided", "independent", "assessment"],
    evidenceTypes: ["simulated_activity", "learner_recorded_measurement", "automated_check", "learner_self_assessment"],
    selfAssessmentAllowed: true,
    teacherReviewRequired: false,
  },
};

describe("Virtual Lab activity contract", () => {
  it("accepts a complete, versioned activity", () => {
    expect(validateVirtualLabActivity(activity)).toEqual([]);
    expect(isValidVirtualLabActivity(activity)).toBe(true);
  });

  it("rejects missing curriculum edition and unlabelled evidence", () => {
    const invalid = {
      ...activity,
      curriculum: { ...activity.curriculum, syllabusEdition: "" },
      assessment: { ...activity.assessment, evidenceTypes: ["physical"] },
    };
    const issues = validateVirtualLabActivity(invalid);
    expect(issues.some((issue) => issue.path === "curriculum.syllabusEdition")).toBe(true);
    expect(issues.some((issue) => issue.path === "assessment.evidenceTypes")).toBe(true);
  });

  it("keeps draft activities out of learner discovery", () => {
    expect(canDiscoverVirtualLabActivity(activity)).toBe(false);
    expect(canDiscoverVirtualLabActivity({ ...activity, status: "published" })).toBe(true);
  });

  it("rejects unknown schema versions and malformed input", () => {
    expect(validateVirtualLabActivity({ ...activity, schemaVersion: 99 }).some((issue) => issue.path === "schemaVersion")).toBe(true);
    expect(validateVirtualLabActivity(null)).toEqual([{ path: "$", message: "Activity must be an object." }]);
  });
});

describe("Virtual Lab capability resolver", () => {
  it("allows a verified web graph workspace and deduplicates requirements", () => {
    const result = resolveVirtualLabCapabilities(["graph.plot", "graph.plot"], "web", true);
    expect(result.ready).toBe(true);
    expect(result.resolved).toHaveLength(1);
    expect(result.blocked).toEqual([]);
  });

  it("blocks native compiler claims in a browser", () => {
    const result = resolveVirtualLabCapabilities(["comp-lab.native-toolchain"], "web");
    expect(result.ready).toBe(false);
    expect(result.blocked[0]?.capabilityId).toBe("comp-lab.native-toolchain");
  });

  it("blocks capabilities that are not verified offline", () => {
    const result = resolveVirtualLabCapabilities(["comp-lab.browser-execution"], "web", true);
    expect(result.ready).toBe(false);
    expect(result.blocked[0]?.reason).toContain("not verified for offline use");
  });

  it("reports limited support without silently upgrading it", () => {
    const result = resolveVirtualLabCapabilities(["graph.plot"], "desktop");
    expect(result.ready).toBe(true);
    expect(result.warnings.length).toBeGreaterThan(0);
  });

  it("blocks unknown capability identifiers", () => {
    const result = resolveVirtualLabCapabilities(["made.up.engine"], "web");
    expect(result.ready).toBe(false);
    expect(result.blocked[0]?.reason).toBe("Capability is not registered.");
  });

  it("contains the five initial subject capability areas without claiming planned engines are ready", () => {
    const ids = VIRTUAL_LAB_CAPABILITIES.map((item) => item.id);
    expect(ids).toContain("biology.drawing");
    expect(ids).toContain("chemistry.titration");
    expect(ids).toContain("physics.circuit-simulation");
    expect(ids).toContain("statistics.analysis");
    expect(ids).toContain("comp-lab.native-toolchain");
    expect(resolveVirtualLabCapabilities(["chemistry.titration"], "web").ready).toBe(false);
  });
});
