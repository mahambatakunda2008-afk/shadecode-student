import { describe, expect, it } from "vitest";
import { resolveBaselineGeneratorTopic, type BaselineCurriculumTopic } from "./coverage";

const verified = (knowledge_key: string, title: string): BaselineCurriculumTopic => ({
  knowledge_key,
  title,
  status: "verified",
  provenance: { mappingStatus: "verified", authority: "Cambridge International" },
});

describe("resolveBaselineGeneratorTopic", () => {
  it("admits an explicitly mapped verified 9702 topic", () => {
    expect(resolveBaselineGeneratorTopic("cambridge-9702", "Kinematics", [
      verified("topic|2", "Kinematics"),
    ])).toEqual({
      available: true,
      knowledgeKey: "topic|2",
      curriculumTopic: "Kinematics",
    });
  });

  it("rejects a different syllabus even if the topic key exists", () => {
    expect(resolveBaselineGeneratorTopic("cambridge-9701", "Kinematics", [
      verified("topic|2", "Kinematics"),
    ])).toEqual({ available: false, reason: "UNSUPPORTED_CURRICULUM" });
  });

  it("does not fuzzy-match an unsupported generator topic", () => {
    expect(resolveBaselineGeneratorTopic("cambridge-9702", "Electric circuits", [
      verified("topic|9", "Electricity"),
      verified("topic|10", "D.C. circuits"),
    ])).toEqual({ available: false, reason: "UNSUPPORTED_TOPIC" });
  });

  it("rejects missing, draft, or unverified mappings", () => {
    expect(resolveBaselineGeneratorTopic("cambridge-9702", "Kinematics", [])).toEqual({
      available: false, reason: "TOPIC_NOT_VERIFIED",
    });
    expect(resolveBaselineGeneratorTopic("cambridge-9702", "Kinematics", [{
      ...verified("topic|2", "Kinematics"),
      status: "draft",
    }])).toEqual({ available: false, reason: "TOPIC_NOT_VERIFIED" });
    expect(resolveBaselineGeneratorTopic("cambridge-9702", "Kinematics", [{
      ...verified("topic|2", "Kinematics"),
      provenance: { mappingStatus: "draft", authority: "Cambridge International" },
    }])).toEqual({ available: false, reason: "TOPIC_NOT_VERIFIED" });
  });

  it("rejects duplicate records instead of choosing one arbitrarily", () => {
    expect(resolveBaselineGeneratorTopic("cambridge-9702", "Kinematics", [
      verified("topic|2", "Kinematics"),
      verified("topic|2", "Kinematics duplicate"),
    ])).toEqual({ available: false, reason: "AMBIGUOUS_TOPIC" });
  });
});
