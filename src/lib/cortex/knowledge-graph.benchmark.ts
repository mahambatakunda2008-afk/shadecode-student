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
    id: "unrelated-negative-query",
    query: "volcano tectonic plates magma eruption",
    seedConceptId: "cambridge.9618.2027-2029.data-representation",
    expectedConceptIds: [],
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
  method: "bm25_lite" | "hierarchy" | "association" | "combined";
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

const TOKEN_STOPWORDS = new Set(["the", "and", "for", "with", "from", "into", "that", "this", "are", "was", "what", "how"]);

function tokenize(text: string): string[] {
  return text.toLowerCase().normalize("NFKD")
    .replace(/[\\u0300-\\u036f]/g, "")
    .split(/[^a-z0-9]+/)
    .filter(token => token.length > 2 && !TOKEN_STOPWORDS.has(token));
}

/**
 * Small BM25-style lexical baseline. It is deliberately dependency-free and
 * deterministic, not a claim to implement a fully tuned search engine.
 */
export function bm25LiteRetrieve(graph: CortexKnowledgeGraph, query: string, seedId: string): string[] {
  const queryTerms = [...new Set(tokenize(query))];
  const documents = graph.nodes.map(node => ({
    id: node.conceptId,
    terms: tokenize(`${node.label} ${node.description ?? ""}`),
  }));
  const averageLength = documents.reduce((sum, doc) => sum + doc.terms.length, 0) / Math.max(1, documents.length);
  const scores = documents.map(doc => {
    let score = 0;
    for (const term of queryTerms) {
      const df = documents.filter(candidate => candidate.terms.includes(term)).length;
      if (!df) continue;
      const idf = Math.log(1 + (documents.length - df + 0.5) / (df + 0.5));
      const tf = doc.terms.filter(value => value === term).length;
      const k1 = 1.2, b = 0.75;
      const denominator = tf + k1 * (1 - b + b * doc.terms.length / Math.max(1, averageLength));
      score += idf * (tf * (k1 + 1)) / Math.max(0.0001, denominator);
    }
    return { id: doc.id, score };
  });
  return scores.filter(item => item.score > 0 || item.id === seedId)
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
    .map(item => item.id);
}
