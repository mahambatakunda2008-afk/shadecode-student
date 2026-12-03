import { describe, expect, it } from "vitest";
import {
  CAMBRIDGE_0478_ASSESSMENT_OBJECTIVES,
  CAMBRIDGE_0478_COMMAND_WORDS,
  CAMBRIDGE_0478_EXAM_REQUIREMENTS,
  CAMBRIDGE_0984_CS_REQUIREMENTS,
  CAMBRIDGE_2210_CS_REQUIREMENTS,
  CAMBRIDGE_9618_ASSESSMENT_OBJECTIVES,
  CAMBRIDGE_9618_COMPONENTS,
  CAMBRIDGE_9618_ROUTES,
  CAMBRIDGE_CS_PROVENANCE,
  CAMBRIDGE_9618_CS_REQUIREMENTS,
  CAMBRIDGE_9618_COMMAND_WORDS,
  CAMBRIDGE_9618_EXAM_REQUIREMENTS,
  CAMBRIDGE_IGCSE_CS_REQUIREMENTS,
} from "./cambridge-computer-science-requirements";

describe("Cambridge Computer Science requirements", () => {
  it("keeps 0478, 0984 and 2210 aligned as distinct syllabus identities", () => {
    expect(CAMBRIDGE_IGCSE_CS_REQUIREMENTS.length).toBeGreaterThanOrEqual(35);
    expect(CAMBRIDGE_0984_CS_REQUIREMENTS).toHaveLength(CAMBRIDGE_IGCSE_CS_REQUIREMENTS.length);
    expect(CAMBRIDGE_2210_CS_REQUIREMENTS).toHaveLength(CAMBRIDGE_IGCSE_CS_REQUIREMENTS.length);
    expect(CAMBRIDGE_0984_CS_REQUIREMENTS.every((r) => r.syllabusId === "cambridge-0984")).toBe(true);
    expect(CAMBRIDGE_2210_CS_REQUIREMENTS.every((r) => r.syllabusId === "cambridge-2210")).toBe(true);
  });

  it("captures the three 0478 assessment objectives", () => {
    expect(CAMBRIDGE_0478_ASSESSMENT_OBJECTIVES.map((x) => x.weightingPercent)).toEqual([40, 40, 20]);
    expect(CAMBRIDGE_0478_ASSESSMENT_OBJECTIVES.reduce((sum, x) => sum + (x.weightingPercent ?? 0), 0)).toBe(100);
  });

  it("captures 0478 exam-specific constraints", () => {
    expect(CAMBRIDGE_0478_EXAM_REQUIREMENTS).toHaveLength(5);
    expect(CAMBRIDGE_0478_COMMAND_WORDS).toContain("evaluate");
    expect(CAMBRIDGE_0478_COMMAND_WORDS).toContain("suggest");
  });

  it("captures the distinct official 9618 AS and A Level assessment-objective weightings", () => {
    expect(CAMBRIDGE_9618_ASSESSMENT_OBJECTIVES.map((x) => x.asLevelWeightingPercent)).toEqual([30, 40, 30]);
    expect(CAMBRIDGE_9618_ASSESSMENT_OBJECTIVES.map((x) => x.aLevelWeightingPercent)).toEqual([30, 30, 40]);
    expect(CAMBRIDGE_9618_ASSESSMENT_OBJECTIVES.reduce((sum, x) => sum + (x.asLevelWeightingPercent ?? 0), 0)).toBe(100);
    expect(CAMBRIDGE_9618_ASSESSMENT_OBJECTIVES.reduce((sum, x) => sum + (x.aLevelWeightingPercent ?? 0), 0)).toBe(100);
    expect(CAMBRIDGE_9618_EXAM_REQUIREMENTS).toHaveLength(6);
    expect(CAMBRIDGE_9618_COMMAND_WORDS).toContain("justify");
    expect(CAMBRIDGE_9618_COMMAND_WORDS).toContain("analyse");
  });

  it("models the current 9618 version 3 paper structure, routes and restrictions", () => {
    expect(CAMBRIDGE_CS_PROVENANCE.sourceDocument).toContain("version 3 October 2026");
    expect(CAMBRIDGE_9618_COMPONENTS.map((paper) => paper.paper)).toEqual([1, 2, 3, 4]);
    expect(CAMBRIDGE_9618_COMPONENTS.every((paper) => paper.calculatorAllowed === false)).toBe(true);
    expect(CAMBRIDGE_9618_COMPONENTS.every((paper) => paper.ao1 + paper.ao2 + paper.ao3 === 100)).toBe(true);
    expect(CAMBRIDGE_9618_COMPONENTS[0]).toMatchObject({
      durationMinutes: 90, marks: 75, asLevelWeightingPercent: 50, aLevelWeightingPercent: 25,
    });
    expect(CAMBRIDGE_9618_COMPONENTS[1]).toMatchObject({
      durationMinutes: 120, marks: 75, format: "written-pseudocode",
    });
    expect(CAMBRIDGE_9618_COMPONENTS[3]).toMatchObject({
      durationMinutes: 150, marks: 75, internetAllowed: false, emailAllowed: false,
      completeProgramCodeRequired: true, testingEvidenceRequired: true,
      evidenceDocumentRequired: true, autosaveRecommended: true, sourceFilesContainBinaryFiles: false,
    });
    expect(CAMBRIDGE_9618_ROUTES.find((route) => route.route === "AS Level only")?.papers).toEqual([1, 2]);
    expect(CAMBRIDGE_9618_ROUTES.find((route) => route.route === "A Level linear")?.papers).toEqual([1, 2, 3, 4]);
  });

  it("covers all 44 9618 syllabus subsections with draft learning requirements", () => {
    const expectedSections = [
      "1.1", "1.2", "1.3", "2.1", "3.1", "3.2", "4.1", "4.2", "4.3",
      "5.1", "5.2", "6.1", "6.2", "7.1", "8.1", "8.2", "8.3", "9.1", "9.2",
      "10.1", "10.2", "10.3", "10.4", "11.1", "11.2", "11.3", "12.1", "12.2", "12.3",
      "13.1", "13.2", "13.3", "14.1", "14.2", "15.1", "15.2", "16.1", "16.2",
      "17.1", "18.1", "19.1", "19.2", "20.1", "20.2",
    ];
    expect(CAMBRIDGE_9618_CS_REQUIREMENTS).toHaveLength(111);
    expect(new Set(CAMBRIDGE_9618_CS_REQUIREMENTS.map((item) => item.id)).size).toBe(111);
    expect([...new Set(CAMBRIDGE_9618_CS_REQUIREMENTS.map((item) => item.section))].sort()).toEqual(expectedSections.sort());
    expect(CAMBRIDGE_9618_CS_REQUIREMENTS.every((item) =>
      item.syllabusId === "cambridge-9618" && item.version === "2027-2029" && item.status === "draft" &&
      typeof item.sourcePage === "number" && item.sourcePage >= 14 && item.sourcePage <= 38,
    )).toBe(true);
  });

  it("preserves the exact graph-search and ADT operation boundaries in 9618", () => {
    expect(CAMBRIDGE_9618_CS_REQUIREMENTS.find((item) => item.id === "9618-18.1-r1")?.requirement).toContain("no algorithms are required for setting up, accessing or searching graph structures");
    expect(CAMBRIDGE_9618_CS_REQUIREMENTS.find((item) => item.id === "9618-19.1-r3")?.requirement).toContain("find items in linked lists and binary trees; insert items into stacks, queues, linked lists and binary trees; and delete items from stacks, queues and linked lists");
  });

  it("retains the official file-access, floating-point, protocol and translation boundaries", () => {
    const requirement = (id: string) => CAMBRIDGE_9618_CS_REQUIREMENTS.find((item) => item.id === id)?.requirement ?? "";
    expect(requirement("9618-13.2-r2")).toContain("sequential access for serial and sequential files, direct access for sequential and random files");
    expect(requirement("9618-13.3-r1")).toContain("changing mantissa/exponent bit allocation");
    expect(requirement("9618-14.1-r1")).toContain("Application, Transport, Internet and Link");
    expect(requirement("9618-14.1-r2")).toContain("BitTorrent’s peer-to-peer file-sharing role");
    expect(requirement("9618-16.2-r1")).toContain("without producing a translated version");
  });

  it("retains the advanced hardware, logic and AI syllabus notes", () => {
    const requirement = (id: string) => CAMBRIDGE_9618_CS_REQUIREMENTS.find((item) => item.id === id)?.requirement ?? "";
    expect(requirement("9618-15.1-r2")).toContain("example roles, benefits and limitations of virtual machines");
    expect(requirement("9618-15.2-r3")).toContain("benefits of Karnaugh maps");
    expect(requirement("9618-18.1-r2")).toContain("reasons for using deep learning, machine learning and reinforcement learning");
  });

  it("preserves 9618 security, licensing, algorithm-documentation and ADT boundaries", () => {
    const requirement = (id: string) => CAMBRIDGE_9618_CS_REQUIREMENTS.find((item) => item.id === id)?.requirement ?? "";
    expect(requirement("9618-6.1-r2")).toContain("anti-spyware software");
    expect(requirement("9618-6.1-r2")).toContain("access rights");
    expect(requirement("9618-7.1-r2")).toContain("Free Software Foundation and Open Source Initiative");
    expect(requirement("9618-9.2-r3")).toContain("from flowcharts to pseudocode");
    expect(requirement("9618-10.4-r2")).toContain("pseudocode for these structures is not required");
    expect(requirement("9618-12.3-r2")).toContain("extreme/boundary test data");
  });

  it("preserves detailed 9618 networking, OS utility, IDE and SQL limits", () => {
    const requirement = (id: string) => CAMBRIDGE_9618_CS_REQUIREMENTS.find((item) => item.id === id)?.requirement ?? "";
    expect(requirement("9618-2.1-r3")).toContain("real-time and on-demand bit streaming");
    expect(requirement("9618-2.1-r3")).toContain("CSMA/CD");
    expect(requirement("9618-2.1-r4")).toContain("PSTN, dedicated lines and cellular networks");
    expect(requirement("9618-3.2-r2")).toContain("All gates other than NOT have two inputs");
    expect(requirement("9618-5.1-r2")).toContain("disk-content analysis and repair");
    expect(requirement("9618-5.2-r2")).toContain("variable and expression inspection");
    expect(requirement("9618-8.3-r2")).toContain("CHARACTER, VARCHAR(n), BOOLEAN, INTEGER, REAL, DATE and TIME");
    expect(requirement("9618-8.3-r3")).toContain("at most two tables");
    expect(requirement("9618-8.3-r3")).toContain("SUM, COUNT and AVG");
  });

  it("retains 9618 network-model and monitoring-sensor distinctions", () => {
    const requirement = (id: string) => CAMBRIDGE_9618_CS_REQUIREMENTS.find((item) => item.id === id)?.requirement ?? "";
    expect(requirement("9618-2.1-r1")).toContain("roles of computers and subnetworks");
    expect(requirement("9618-2.1-r1")).toContain("justify a suitable model");
    expect(requirement("9618-3.1-r4")).toContain("temperature, pressure, infra-red and sound");
    expect(requirement("9618-3.1-r4")).toContain("feedback");
  });

  it("preserves advanced programming detail and practical examination constraints", () => {
    const requirement = (id: string) => CAMBRIDGE_9618_CS_REQUIREMENTS.find((item) => item.id === id)?.requirement ?? "";
    expect(requirement("9618-17.1-r1")).toContain("message that can be verified by the public");
    expect(requirement("9618-19.1-r1")).toContain("number of data items");
    expect(requirement("9618-19.2-r3")).toContain("unwinding of recursive calls");
    expect(requirement("9618-20.1-r3")).toContain("containment (aggregation)");
    expect(requirement("9618-20.1-r4")).toContain("satisfies a goal");
    expect(requirement("9618-20.2-r1")).toContain("serial, sequential and random files");
    const paper2 = CAMBRIDGE_9618_EXAM_REQUIREMENTS.find((item) => item.id === "9618-as-paper-2")?.requirement ?? "";
    const paper4 = CAMBRIDGE_9618_EXAM_REQUIREMENTS.find((item) => item.id === "9618-a-paper-4")?.requirement ?? "";
    expect(paper2).toContain("pseudocode built-in functions and operators");
    expect(paper4).toContain("centre-owned computer without internet or email");
    expect(CAMBRIDGE_9618_COMPONENTS.every((component) => component.calculatorAllowed === false)).toBe(true);
  });

  it("matches official 9618 assessment objective wording and weightings", () => {
    const objectives = CAMBRIDGE_9618_ASSESSMENT_OBJECTIVES;
    expect(objectives.map((item) => item.asLevelWeightingPercent)).toEqual([30, 40, 30]);
    expect(objectives.map((item) => item.aLevelWeightingPercent)).toEqual([30, 30, 40]);
    expect(objectives[0].statement).toContain("abstraction, logic, algorithms and data representation");
    expect(objectives[1].statement).toContain("analyse problems in computational terms");
    expect(objectives[2].statement).toContain("Design, program and evaluate computer systems");
    expect(CAMBRIDGE_9618_COMPONENTS.map((component) => [component.ao1, component.ao2, component.ao3])).toEqual([
      [60, 40, 0], [0, 40, 60], [60, 40, 0], [0, 0, 100],
    ]);
  });

  it("preserves precise 9618 data-representation and hardware requirements", () => {
    const requirement = (id: string) => CAMBRIDGE_9618_CS_REQUIREMENTS.find((item) => item.id === id)?.requirement ?? "";
    expect(requirement("9618-1.1-r1")).toContain("kibi, mebi, gibi and tebi");
    expect(requirement("9618-1.1-r3")).toContain("not expected to memorise particular character codes");
    expect(requirement("9618-1.2-r1")).toContain("screen resolution");
    expect(requirement("9618-1.2-r3")).toContain("analogue sound");
    expect(requirement("9618-3.1-r1")).toContain("removable");
    expect(requirement("9618-3.1-r3")).toContain("justify their use in different devices");
  });

  it("keeps every requirement fail-closed until reconciliation", () => {
    const requirements = [
      ...CAMBRIDGE_IGCSE_CS_REQUIREMENTS,
      ...CAMBRIDGE_0984_CS_REQUIREMENTS,
      ...CAMBRIDGE_2210_CS_REQUIREMENTS,
      ...CAMBRIDGE_9618_CS_REQUIREMENTS,
      ...CAMBRIDGE_0478_ASSESSMENT_OBJECTIVES,
      ...CAMBRIDGE_9618_ASSESSMENT_OBJECTIVES,
      ...CAMBRIDGE_0478_EXAM_REQUIREMENTS,
      ...CAMBRIDGE_9618_EXAM_REQUIREMENTS,
    ];
    expect(requirements.every((item) => item.status === "draft")).toBe(true);
  });
});
