import { describe, expect, it } from "vitest";
import { retrieveCortexKnowledge } from "@/lib/cortex/knowledge-graph";
import { CAMBRIDGE_9709_LOG_EXP_GRAPH as graph } from "./cambridge-9709-log-exp-graph";

describe("Cambridge 9709 logarithmic/exponential Cortex graph slice", () => {
  it("is scoped to the 2026-2027 syllabus and uses stable syllabus-qualified IDs", () => {
    expect(graph.graphId).toBe("cambridge-9709-2026-2027-log-exp");
    expect(graph.nodes.every(node => node.conceptId.startsWith("cambridge.9709.2026-2027."))).toBe(true);
    expect(graph.nodes.every(node => node.curriculumRefs.every(ref => /^9709\.scope\.[23]\.2$/.test(ref) || ref === "9709.scope.1.2"))).toBe(true);
  });

  it("keeps the inverse-function dependency directional and traceable", () => {
    const result = retrieveCortexKnowledge(graph, {
      seedConceptIds: ["cambridge.9709.2026-2027.e-ln-inverse"],
      intent: "prerequisite",
    });
    expect(result.nodes.map(node => node.conceptId)).toContain("cambridge.9709.2026-2027.functions");
    expect(result.edges).toContainEqual(expect.objectContaining({
      edgeId: "9709-log-exp-functions-to-inverse-functions",
      sourceType: "mathematical_definition",
      status: "verified",
    }));
  });

  it("does not turn syllabus co-occurrence into a false prerequisite", () => {
    const result = retrieveCortexKnowledge(graph, {
      seedConceptIds: ["cambridge.9709.2026-2027.exponential-equations"],
      intent: "prerequisite",
    });
    expect(result.nodes.map(node => node.conceptId)).toEqual(["cambridge.9709.2026-2027.exponential-equations"]);
  });

  it("retrieves syllabus-supported logarithm associations with provenance", () => {
    const result = retrieveCortexKnowledge(graph, {
      seedConceptIds: ["cambridge.9709.2026-2027.logarithms"],
      intent: "association",
    });
    expect(result.nodes.map(node => node.conceptId)).toContain("cambridge.9709.2026-2027.indices");
    expect(result.edges.every(edge => edge.sourceRef.includes("cambridgeinternational.org"))).toBe(true);
  });

  it("keeps Paper 2 and Paper 3 scope references without merging the two levels", () => {
    const logNode = graph.nodes.find(node => node.conceptId.endsWith(".logarithms"))!;
    expect(logNode.curriculumRefs).toEqual(["9709.scope.2.2", "9709.scope.3.2"]);
  });
});
