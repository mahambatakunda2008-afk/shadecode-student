import { describe, expect, it } from "vitest";
import { ALL_GENERATORS } from "./index";
import { coverageForCurriculumTopic, CURRICULUM_GENERATOR_COVERAGE } from "./coverage";

describe("curriculum generator coverage registry", () => {
  it("uses exact curriculum identity and returns no fuzzy fallback", () => {
    expect(coverageForCurriculumTopic({
      board: "Cambridge International",
      syllabusId: "9702",
      syllabusVersion: "2025-2027",
      subjectId: "physics",
      topicKey: "2.1",
    })?.topicTitle).toBe("Equations of motion");

    expect(coverageForCurriculumTopic({
      board: "Cambridge International",
      syllabusId: "9702",
      syllabusVersion: "2025-2027",
      subjectId: "physics",
      topicKey: "2",
    })).toBeNull();

    expect(coverageForCurriculumTopic({
      board: "Cambridge International",
      syllabusId: "9700",
      syllabusVersion: "2025-2027",
      subjectId: "biology",
      topicKey: "2.1",
    })).toBeNull();
  });

  it("references existing unique generators and never overstates partial coverage", () => {
    const ids = new Set(ALL_GENERATORS.map((generator) => generator.id));
    for (const entry of CURRICULUM_GENERATOR_COVERAGE) {
      expect(entry.status).toBe("partial");
      expect(entry.mappingLevel).toBe("outcome_candidate");
      expect(entry.outcomeMappings.length, entry.topicKey).toBeGreaterThan(0);
      const mappedIds = new Set(entry.generatorIds);
      const outcomeKeys = new Set<string>();
      for (const mapping of entry.outcomeMappings) {
        expect(mapping.knowledgeKey).toMatch(new RegExp(`^outcome\\|${entry.topicKey.replace(".", "\\.")}\\|\\d+import { describe, expect, it } from "vitest";
import { ALL_GENERATORS } from "./index";
import { coverageForCurriculumTopic, CURRICULUM_GENERATOR_COVERAGE } from "./coverage";

describe("curriculum generator coverage registry", () => {
  it("uses exact curriculum identity and returns no fuzzy fallback", () => {
    expect(coverageForCurriculumTopic({
      board: "Cambridge International",
      syllabusId: "9702",
      syllabusVersion: "2025-2027",
      subjectId: "physics",
      topicKey: "2.1",
    })?.topicTitle).toBe("Equations of motion");

    expect(coverageForCurriculumTopic({
      board: "Cambridge International",
      syllabusId: "9702",
      syllabusVersion: "2025-2027",
      subjectId: "physics",
      topicKey: "2",
    })).toBeNull();

    expect(coverageForCurriculumTopic({
      board: "Cambridge International",
      syllabusId: "9700",
      syllabusVersion: "2025-2027",
      subjectId: "biology",
      topicKey: "2.1",
    })).toBeNull();
  });

  it("references existing unique generators and never overstates partial coverage", () => {
    const ids = new Set(ALL_GENERATORS.map((generator) => generator.id));
    for (const entry of CURRICULUM_GENERATOR_COVERAGE) {
      expect(entry.status).toBe("partial");
      ));
        expect(outcomeKeys.has(mapping.knowledgeKey), mapping.knowledgeKey).toBe(false);
        outcomeKeys.add(mapping.knowledgeKey);
        expect(mapping.generatorIds.length).toBeGreaterThan(0);
        for (const id of mapping.generatorIds) {
          expect(mappedIds.has(id), `${mapping.knowledgeKey}: ${id}`).toBe(true);
        }
      }
      expect(entry.generatorIds.length, entry.topicKey).toBeGreaterThan(0);
      expect(new Set(entry.generatorIds).size, entry.topicKey).toBe(entry.generatorIds.length);
      for (const id of entry.generatorIds) expect(ids.has(id), id).toBe(true);
      expect(entry.limitations.length, entry.topicKey).toBeGreaterThan(0);
    }
  });
});
