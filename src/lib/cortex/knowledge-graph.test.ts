import { describe, expect, it } from "vitest";
import { retrieveCortexKnowledge, type CortexKnowledgeGraph } from "./knowledge-graph";
import { CAMBRIDGE_9709_LOG_EXP_GRAPH } from "./cambridge-9709-log-exp-graph";
import { CAMBRIDGE_COMP_FOUNDATIONS_GRAPH } from "./cambridge-comp-foundations-graph";
import { CAMBRIDGE_9618_FOUNDATIONS_GRAPH } from "./cambridge-9618-foundations-graph";
import { bm25LiteRetrieve, runCortexRetrievalBenchmark, summarizeCortexRetrievalBenchmark } from "./knowledge-graph.benchmark";

const graph: CortexKnowledgeGraph = {
  graphId: "math-foundations-demo",
  version: 1,
  nodes: [
    { conceptId: "indices", label: "Indices", domainId: "mathematics", curriculumRefs: [], level: 1, nodeType: "concept", sourceRefs: ["math-foundations"], version: 1, status: "verified" },
    { conceptId: "negative-indices", label: "Negative indices", domainId: "mathematics", curriculumRefs: [], level: 2, nodeType: "concept", sourceRefs: ["math-foundations"], version: 1, status: "verified" },
    { conceptId: "fractional-indices", label: "Fractional indices", domainId: "mathematics", curriculumRefs: [], level: 2, nodeType: "concept", sourceRefs: ["math-foundations"], version: 1, status: "verified" },
    { conceptId: "exponentials", label: "Exponential functions", domainId: "mathematics", curriculumRefs: [], level: 2, nodeType: "concept", sourceRefs: ["math-foundations"], version: 1, status: "verified" },
    { conceptId: "logs", label: "Logarithms", domainId: "mathematics", curriculumRefs: [], level: 2, nodeType: "concept", sourceRefs: ["math-foundations"], version: 1, status: "verified" },
    { conceptId: "same-label-other-syllabus", label: "Indices", domainId: "mathematics", curriculumRefs: ["other-syllabus"], level: 1, nodeType: "concept", sourceRefs: ["other-syllabus"], version: 1, status: "verified" },
  ],
  edges: [
    { edgeId: "e1", fromConceptId: "indices", relation: "prerequisite_of", toConceptId: "negative-indices", sourceType: "expert_review", sourceRef: "review-1", status: "verified", version: 1 },
    { edgeId: "e2", fromConceptId: "indices", relation: "prerequisite_of", toConceptId: "fractional-indices", sourceType: "expert_review", sourceRef: "review-1", status: "verified", version: 1 },
    { edgeId: "e3", fromConceptId: "indices", relation: "related_to", toConceptId: "exponentials", sourceType: "mathematical_definition", sourceRef: "math-foundations", status: "verified", version: 1 },
    { edgeId: "e4", fromConceptId: "exponentials", relation: "related_to", toConceptId: "logs", sourceType: "mathematical_definition", sourceRef: "math-foundations", status: "verified", version: 1 },
    { edgeId: "e5", fromConceptId: "logs", relation: "prerequisite_of", toConceptId: "exponentials", sourceType: "model_inference", sourceRef: "unreviewed", confidence: 0.4, status: "proposed", version: 1 },
  ],
};

describe("Cortex knowledge graph", () => {
  it("retrieves prerequisite chains backwards and preserves edge provenance", () => {
    const result = retrieveCortexKnowledge(graph, { seedConceptIds: ["negative-indices"], intent: "prerequisite" });
    expect(result.nodes.map(node => node.conceptId)).toContain("indices");
    expect(result.edges[0]).toMatchObject({ edgeId: "e1", sourceRef: "review-1", status: "verified" });
  });

  it("does not silently include proposed edges", () => {
    const result = retrieveCortexKnowledge(graph, { seedConceptIds: ["exponentials"], intent: "prerequisite" });
    expect(result.nodes.map(node => node.conceptId)).not.toContain("logs");
  });

  it("can explicitly include proposed edges for exploratory retrieval", () => {
    const result = retrieveCortexKnowledge(graph, { seedConceptIds: ["exponentials"], intent: "prerequisite", includeProposed: true });
    expect(result.nodes.map(node => node.conceptId)).toContain("logs");
  });

  it("keeps same-label concepts distinct by stable identity", () => {
    const result = retrieveCortexKnowledge(graph, { seedConceptIds: ["same-label-other-syllabus"], intent: "all" });
    expect(result.nodes.map(node => node.conceptId)).toEqual(["same-label-other-syllabus"]);
  });

  it("returns symmetric associations with their relation and source", () => {
    const result = retrieveCortexKnowledge(graph, { seedConceptIds: ["logs"], intent: "association" });
    expect(result.edges).toContainEqual(expect.objectContaining({ edgeId: "e4", relation: "related_to", sourceRef: "math-foundations" }));
  });

  it("enforces depth and node bounds and reports truncation", () => {
    const result = retrieveCortexKnowledge(graph, { seedConceptIds: ["indices"], intent: "all", maxDepth: 1, maxNodes: 2 });
    expect(result.nodes.length).toBeLessThanOrEqual(2);
    expect(result.truncated).toBe(true);
    expect(result.truncationReasons).toContain("max_nodes");
  });

  it("handles cycles without revisiting nodes", () => {
    const cyclic = { ...graph, edges: [...graph.edges, { edgeId: "e6", fromConceptId: "fractional-indices", relation: "related_to" as const, toConceptId: "indices", sourceType: "editorial" as const, sourceRef: "cycle-test", status: "verified" as const, version: 1 }] };
    const result = retrieveCortexKnowledge(cyclic, { seedConceptIds: ["indices"], intent: "all" });
    expect(new Set(result.nodes.map(node => node.conceptId)).size).toBe(result.nodes.length);
  });

  it("reports missing seeds instead of silently inventing nodes", () => {
    const result = retrieveCortexKnowledge(graph, { seedConceptIds: ["not-in-graph"], intent: "all" });
    expect(result.excludedSeedIds).toEqual(["not-in-graph"]);
    expect(result.nodes).toEqual([]);
  });

  it("navigates hierarchy from a parent to its part-of child without reversing edge meaning", () => {
    const result = retrieveCortexKnowledge(CAMBRIDGE_9709_LOG_EXP_GRAPH, {
      seedConceptIds: ["cambridge.9709.2026-2027.logarithms"],
      intent: "hierarchy",
    });
    expect(result.nodes.map(node => node.conceptId)).toContain("cambridge.9709.2026-2027.log-laws");
    expect(result.edges).toContainEqual(expect.objectContaining({
      edgeId: "9709-log-laws-part-of-logarithms",
      fromConceptId: "cambridge.9709.2026-2027.log-laws",
      toConceptId: "cambridge.9709.2026-2027.logarithms",
    }));
  });

  it("rejects unrelated vocabulary in the BM25-lite lexical baseline", () => {\n    const graphPack: CortexKnowledgeGraph = { graphId: "negative", version: 1, nodes: [...CAMBRIDGE_9709_LOG_EXP_GRAPH.nodes, ...CAMBRIDGE_COMP_FOUNDATIONS_GRAPH.nodes, ...CAMBRIDGE_9618_FOUNDATIONS_GRAPH.nodes], edges: [] };\n    const results = bm25LiteRetrieve(graphPack, "volcano tectonic plates magma eruption", "cambridge.9618.2027-2029.data-representation");\n    expect(results.filter(id => id !== "cambridge.9618.2027-2029.data-representation")).toEqual([]);\n  });\n\n  it("runs a labelled retrieval benchmark with bounded metrics", () => {
    const scores = runCortexRetrievalBenchmark();
    expect(scores).toHaveLength(28);
    for (const score of scores) {
      expect(score.precision).toBeGreaterThanOrEqual(0);
      expect(score.precision).toBeLessThanOrEqual(1);
      expect(score.recall).toBeGreaterThanOrEqual(0);
      expect(score.recall).toBeLessThanOrEqual(1);
      expect(score.f1).toBeGreaterThanOrEqual(0);
      expect(score.f1).toBeLessThanOrEqual(1);
    }
    expect(summarizeCortexRetrievalBenchmark(scores)).toHaveLength(4);
  });


  it("keeps the expanded Cambridge graph grounded in verified syllabus membership", () => {
    const nodes = CAMBRIDGE_COMP_FOUNDATIONS_GRAPH.nodes;
    const edges = CAMBRIDGE_COMP_FOUNDATIONS_GRAPH.edges;
    expect(nodes.every(node => node.status === "verified")).toBe(true);
    expect(edges.every(edge => edge.status === "verified" && edge.sourceType === "official_curriculum")).toBe(true);
    expect(edges.every(edge => nodes.some(node => node.conceptId === edge.fromConceptId) && nodes.some(node => node.conceptId === edge.toConceptId))).toBe(true);
  });

  it("does not merge similarly named concepts across Cambridge subjects", () => {
    const ids = [
      ...CAMBRIDGE_9709_LOG_EXP_GRAPH.nodes,
      ...CAMBRIDGE_COMP_FOUNDATIONS_GRAPH.nodes,
      ...CAMBRIDGE_9618_FOUNDATIONS_GRAPH.nodes,
    ].map(node => node.conceptId);
    expect(new Set(ids).size).toBe(ids.length);
  });

});
