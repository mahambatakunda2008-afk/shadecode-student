import { describe, expect, it } from "vitest";
import { buildCortexKnowledgeContext } from "./cortexKnowledgeContext";

describe("buildCortexKnowledgeContext", () => {
  it("retrieves verified Mathematics concepts for logarithms", () => {
    const context = buildCortexKnowledgeContext("Mathematics 9709", "laws of logarithms");
    expect(context).toContain("CORTEX VERIFIED KNOWLEDGE CONTEXT");
    expect(context.toLowerCase()).toContain("logarithm");
    expect(context).toContain("not learner-mastery evidence");
  });

  it("retrieves verified Physics concepts for waves", () => {
    const context = buildCortexKnowledgeContext("Physics 9702", "progressive waves");
    expect(context).toContain("CORTEX VERIFIED KNOWLEDGE CONTEXT");
    expect(context.toLowerCase()).toContain("wave");
  });

  it("fails closed for unsupported or unverified subject graph slices", () => {
    expect(buildCortexKnowledgeContext("Computer Science 9618", "data representation")).toBe("");
    expect(buildCortexKnowledgeContext("Mathematics 9709", "volcanoes")).toBe("");
  });
});
