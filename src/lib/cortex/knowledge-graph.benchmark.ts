import { performance } from "node:perf_hooks";
import { CAMBRIDGE_9709_LOG_EXP_GRAPH } from "./cambridge-9709-log-exp-graph";
import { CAMBRIDGE_COMP_FOUNDATIONS_GRAPH } from "./cambridge-comp-foundations-graph";
import { CAMBRIDGE_9618_FOUNDATIONS_GRAPH } from "./cambridge-9618-foundations-graph";
import { retrieveCortexKnowledge, type CortexKnowledgeGraph } from "./knowledge-graph";

export interface CortexRetrievalBenchmarkCase {
  id: string;
  query: string;
  seedConceptId: string;
  /** Human-labelled relevant concepts for this benchmark slice. */
  expectedConceptIds: readonly string[];
}

/**
 * Small, explicitly hand-labelled Cambridge 9709 benchmark.
 * Labels are research annotations, not student-outcome evidence. Expand and
 * independently review this set before making general performance claims.
 */
export const CORTEX_RETRIEVAL_BENCHMARK: readonly CortexRetrievalBenchmarkCase[] = [
  {
    id: "logarithm-structure",
    query: "logarithms laws of logarithms",
    seedConceptId: "cambridge.9709.2026-2027.logarithms",
    expectedConceptIds: [
      "cambridge.9709.2026-2027.log-laws",
      "cambridge.9709.2026-2027.indices",
    ],
  },
  {
    id: "exponential-inverse",
    query: "e to the x and natural logarithm inverse functions",
    seedConceptId: "cambridge.9709.2026-2027.e-ln-inverse",
    expectedConceptIds: [
      "cambridge.9709.2026-2027.functions",
      "cambridge.9709.2026-2027.exponential-functions",
    ],
  },

  {
    id: "pure-mathematics-1-calculus",
    query: "pure mathematics 1 differentiation integration calculus",
    seedConceptId: "cambridge.9709.2026-2027.pure-mathematics-1",
    expectedConceptIds: [
      "cambridge.9709.2026-2027.p1-differentiation",
      "cambridge.9709.2026-2027.p1-integration",
    ],
  },
  {
    id: "physics-kinematics",
    query: "kinematics equations of motion velocity acceleration",
    seedConceptId: "cambridge.9702.2025-2027.kinematics",
    expectedConceptIds: ["cambridge.9702.2025-2027.equations-of-motion"],
  },
  {
    id: "computer-science-data-representation",
    query: "binary denary hexadecimal character representation ASCII Unicode",
    seedConceptId: "cambridge.9618.2027-2029.data-representation",
    expectedConceptIds: [
      "cambridge.9618.2027-2029.binary-number-systems",
      "cambridge.9618.2027-2029.character-representation",
    ],
  },
  {
    id: "physics-electricity",
    query: "electricity current resistance resistivity",
    seedConceptId: "cambridge.9702.2025-2027.electricity",
    expectedConceptIds: [
      "cambridge.9702.2025-2027.electric-current",
      "cambridge.9702.2025-2027.resistance-resistivity",
    ],
  },
];

export interface CortexRetrievalBenchmarkScore {
  method: "keyword" | "hierarchy" | "association" | "combined";
  caseId: string;
  precision: number;
  recall: number;
  f1: number;
  retrievedCount: number;
  expectedCount: number;
  elapsedMs: number;
}

function metrics(retrieved: readonly string[], expected: readonly string[]) {
  const actual = new Set(retrieved);
  const truth = new Set(expected);
  const truePositives = [...actual].filter(id => truth.has(id)).length;
  const precision = actual.size === 0 ? 0 : truePositives / actual.size;
  const recall = truth.size === 0 ? 0 : truePositives / truth.size;
  const f1 = precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);
  return { precision, recall, f1 };
}

function keywordRetrieve(graph: CortexKnowledgeGraph, query: string, seedId: string): string[] {
  const terms = new Set(query.toLowerCase().split(/[^a-z0-9]+/).filter(term => term.length > 2));
  return graph.nodes
    .map(node => {
      const text = `${node.label} ${node.description ?? ""}`.toLowerCase();
      const nodeTerms = new Set(text.split(/[^a-z0-9]+/).filter(term => term.length > 2));
      return { id: node.conceptId, score: [...terms].filter(term => nodeTerms.has(term)).length };
    })
    .filter(item => item.score > 0 || item.id === seedId)
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
    .map(item => item.id);
}

/** Run locally/offline. Timings are machine-dependent and should not be compared across unlike devices. */
export function runCortexRetrievalBenchmark(
  graph: CortexKnowledgeGraph = {
    graphId: "cambridge-cortex-retrieval-benchmark",
    version: 1,
    nodes: [...CAMBRIDGE_9709_LOG_EXP_GRAPH.nodes, ...CAMBRIDGE_COMP_FOUNDATIONS_GRAPH.nodes, ...CAMBRIDGE_9618_FOUNDATIONS_GRAPH.nodes],
    edges: [...CAMBRIDGE_9709_LOG_EXP_GRAPH.edges, ...CAMBRIDGE_COMP_FOUNDATIONS_GRAPH.edges, ...CAMBRIDGE_9618_FOUNDATIONS_GRAPH.edges],
  },
): CortexRetrievalBenchmarkScore[] {
  const scores: CortexRetrievalBenchmarkScore[] = [];
  const methods = [
    { method: "keyword" as const, intent: null },
    { method: "hierarchy" as const, intent: "hierarchy" as const },
    { method: "association" as const, intent: "association" as const },
    { method: "combined" as const, intent: "all" as const },
  ];

  for (const testCase of CORTEX_RETRIEVAL_BENCHMARK) {
    for (const method of methods) {
      const start = performance.now();
      const retrieved = method.intent === null
        ? keywordRetrieve(graph, testCase.query, testCase.seedConceptId)
        : retrieveCortexKnowledge(graph, {
            seedConceptIds: [testCase.seedConceptId],
            intent: method.intent,
            maxDepth: 3,
            maxNodes: 40,
            maxEdges: 80,
          }).nodes.map(node => node.conceptId);
      const elapsedMs = performance.now() - start;
      // The seed is the query anchor, not a retrieved recommendation.
      const candidates = retrieved.filter(id => id !== testCase.seedConceptId);
      scores.push({
        method: method.method,
        caseId: testCase.id,
        ...metrics(candidates, testCase.expectedConceptIds),
        retrievedCount: candidates.length,
        expectedCount: testCase.expectedConceptIds.length,
        elapsedMs: Number(elapsedMs.toFixed(4)),
      });
    }
  }
  return scores;
}

export function summarizeCortexRetrievalBenchmark(scores: readonly CortexRetrievalBenchmarkScore[]) {
  const methods = ["keyword", "hierarchy", "association", "combined"] as const;
  return methods.map(method => {
    const rows = scores.filter(score => score.method === method);
    const count = rows.length || 1;
    return {
      method,
      cases: rows.length,
      macroPrecision: rows.reduce((sum, row) => sum + row.precision, 0) / count,
      macroRecall: rows.reduce((sum, row) => sum + row.recall, 0) / count,
      macroF1: rows.reduce((sum, row) => sum + row.f1, 0) / count,
      meanElapsedMs: rows.reduce((sum, row) => sum + row.elapsedMs, 0) / count,
    };
  });
}
