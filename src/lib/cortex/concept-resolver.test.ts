import { describe, expect, it } from "vitest";
import { resolveCortexConcept } from "./concept-resolver";
import type { CortexKnowledgeGraph } from "./knowledge-graph";

const graph: CortexKnowledgeGraph = {
  graphId: "resolver-test", version: 1,
  nodes: [
    { conceptId: "math.indices", label: "Indices and powers", description: "Powers and index notation", domainId: "math", curriculumRefs: ["9709"], level: 1, nodeType: "concept", sourceRefs: ["syllabus"], version: 1, status: "verified" },
    { conceptId: "math.logs", label: "Logarithms", description: "Inverse operation to exponentiation", domainId: "math", curriculumRefs: ["9709"], level: 1, nodeType: "concept", sourceRefs: ["syllabus"], version: 1, status: "verified" },
    { conceptId: "physics.indices", label: "Indices and powers", description: "A separate curriculum concept", domainId: "physics", curriculumRefs: ["9702"], level: 1, nodeType: "concept", sourceRefs: ["syllabus"], version: 1, status: "verified" },
    { conceptId: "draft.node", label: "Indices", domainId: "math", curriculumRefs: ["9709"], level: 1, nodeType: "concept", sourceRefs: [], version: 1, status: "draft" },
  ],
  edges: [],
};

describe("Cortex concept resolver", () => {
  it("resolves a strong label match and exposes lexical evidence", () => {
    const result = resolveCortexConcept(graph, "indices and powers", { domainId: "math" });
    expect(result.status).toBe("resolved");
    expect(result.conceptId).toBe("math.indices");
    expect(result.candidates[0].matchedTerms).toEqual(["indices", "powers"]);
  });

  it("abstains when identical labels cross domains", () => {
    const result = resolveCortexConcept(graph, "indices and powers");
    expect(result.status).toBe("ambiguous");
    expect(result.conceptId).toBeNull();
  });

  it("uses curriculum filters without merging stable identities", () => {
    const result = resolveCortexConcept(graph, "indices and powers", { curriculumRef: "9702" });
    expect(result.status).toBe("resolved");
    expect(result.conceptId).toBe("physics.indices");
  });

  it("abstains on unrelated vocabulary", () => {
    const result = resolveCortexConcept(graph, "volcano tectonic magma eruption");
    expect(result.status).toBe("abstain");
    expect(result.reason).toBe("weak_evidence");
  });

  it("abstains on empty or stopword-only input", () => {
    expect(resolveCortexConcept(graph, "").reason).toBe("empty_query");
    expect(resolveCortexConcept(graph, "what is this").reason).toBe("empty_query");
  });

  it("excludes unverified nodes and breaks ties deterministically", () => {
    const result = resolveCortexConcept(graph, "indices", { domainId: "math" });
    expect(result.candidates.some(candidate => candidate.conceptId === "draft.node")).toBe(false);
    expect(result.candidates.map(candidate => candidate.conceptId)).toEqual(["math.indices"]);
  });

  it("does not resolve when the best score is below a caller threshold", () => {
    const result = resolveCortexConcept(graph, "powers", { domainId: "math", minimumScore: 0.99 });
    expect(result.status).toBe("abstain");
  });
});
