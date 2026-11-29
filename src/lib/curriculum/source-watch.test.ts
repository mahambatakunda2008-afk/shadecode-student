import { describe, expect, it } from "vitest";
import { CURRICULUM_SOURCE_WATCHES, getCurriculumSourceWatch } from "./source-watch";
import { getCurriculumExtractionProfile } from "./extraction-profiles";

describe("CoMP official source registry", () => {
  it("keeps discovery pages separate from canonical curriculum identities", () => {
    const discoveryIds = [
      "cambridge-as-a-level-computer-science-9618",
      "cambridge-as-a-level-mathematics-9709-discovery",
      "cambridge-as-a-level-physics-9702-discovery",
    ];

    for (const id of discoveryIds) {
      const source = getCurriculumSourceWatch(id);
      expect(source).toBeDefined();
      expect(source?.kind).toBe("landing-page");
      expect(source?.discoverLinkedDocuments).toBe(true);
      expect(source?.qualificationId).toBeUndefined();
      expect(source?.subjectId).toBeUndefined();
      expect(source?.syllabusId).toBeUndefined();
      expect(source?.syllabusVersion).toBeUndefined();
      expect(source?.level).toBeUndefined();
    }
  });

  it("registers one canonical, version-bound PDF source for each CoMP syllabus", () => {
    const expected = [
      {
        id: "cambridge-9618-2027-2029",
        subjectId: "computer-science",
        level: "as_a_level",
        syllabusId: "cambridge-9618",
        syllabusVersion: "2027-2029",
        url: "https://www.cambridgeinternational.org/Images/721397-2027-2029-syllabus.pdf",
      },
      {
        id: "cambridge-9709-2026-2027",
        subjectId: "mathematics",
        level: "as_a_level",
        syllabusId: "cambridge-9709",
        syllabusVersion: "2026-2027",
        url: "https://www.cambridgeinternational.org/Images/697427-2026-2027-syllabus.pdf",
      },
      {
        id: "cambridge-9702-2025-2027",
        subjectId: "physics",
        level: "as_a_level",
        syllabusId: "cambridge-9702",
        syllabusVersion: "2025-2027",
        url: "https://www.cambridgeinternational.org/Images/664565-2025-2027-syllabus.pdf",
      },
    ];

    for (const item of expected) {
      const source = getCurriculumSourceWatch(item.id);
      expect(source).toMatchObject({
        boardId: "cambridge",
        qualificationId: "cambridge-as-a-level",
        subjectId: item.subjectId,
        level: item.level,
        syllabusId: item.syllabusId,
        syllabusVersion: item.syllabusVersion,
        kind: "pdf",
        url: item.url,
        discoverLinkedDocuments: false,
        extractText: true,
        autoPromote: false,
      });
    }
  });


  it("uses canonical subject-aware extraction profiles for all CoMP PDFs", () => {
    const mathematics = getCurriculumExtractionProfile("cambridge-9709-2026-2027");
    expect(mathematics.sectionKinds?.["pure mathematics 1"]).toBe("topic");
    expect(mathematics.sectionKinds?.quadratics).toBe("topic");
    expect(mathematics.sectionKinds?.["hypothesis tests"]).toBe("topic");
    expect(mathematics.objectiveCodePattern).toBeUndefined();
    expect(mathematics.cambridgeBulletLearningOutcomes).toBe(true);

    const physics = getCurriculumExtractionProfile("cambridge-9702-2025-2027");
    expect(physics.cambridgeBulletLearningOutcomes).toBe(true);
    expect(physics.topicHeadings).toContain("waves");
    expect(physics.sectionKinds?.["physical quantities and units"]).toBe("topic");
    expect(physics.sectionKinds?.waves).toBe("topic");
    expect(physics.sectionKinds?.["astronomy and cosmology"]).toBe("topic");
    expect(physics.sectionKinds?.["practical assessment"]).toBe("practical_activity");

    const computerScience = getCurriculumExtractionProfile("cambridge-9618-2027-2029");
    expect(computerScience.sectionKinds?.["candidates should be able to"]).toBe("learning_outcome");
  });

  it("does not register duplicate source IDs", () => {
    const ids = CURRICULUM_SOURCE_WATCHES.map((source) => source.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
