import { CAMBRIDGE_9709_LOG_EXP_GRAPH } from "@/lib/cortex/cambridge-9709-log-exp-graph";
import { CAMBRIDGE_COMP_FOUNDATIONS_GRAPH } from "@/lib/cortex/cambridge-comp-foundations-graph";
import { retrieveCortexKnowledge, type CortexKnowledgeGraph } from "@/lib/cortex/knowledge-graph";

const GRAPHS: Array<{ graph: CortexKnowledgeGraph; matches: RegExp }> = [
  { graph: CAMBRIDGE_9709_LOG_EXP_GRAPH, matches: /math|mathematics|9709/i },
  { graph: CAMBRIDGE_COMP_FOUNDATIONS_GRAPH, matches: /physics|9702/i },
];

function terms(value: string): Set<string> {
  return new Set(value.toLowerCase().normalize("NFKD").split(/[^a-z0-9]+/).filter(token => token.length > 2));
}

/**
 * Adds a small, verified concept neighbourhood to lesson-generation context.
 * This is guidance, not mastery evidence: it never changes learner progress
 * and deliberately omits graph slices that are not ready for production use.
 */
export function buildCortexKnowledgeContext(subject: string, topic: string): string {
  const selected = GRAPHS.find(item => item.matches.test(subject));
  if (!selected) return "";
  const queryTerms = terms(topic);
  if (!queryTerms.size) return "";

  const ranked = selected.graph.nodes
    .filter(node => node.status === "verified")
    .map(node => ({
      node,
      score: [...terms(node.label + " " + (node.description ?? ""))].filter(term => queryTerms.has(term)).length,
    }))
    .filter(item => item.score > 0)
    .sort((a, b) => b.score - a.score || a.node.conceptId.localeCompare(b.node.conceptId))
    .slice(0, 2);
  if (!ranked.length) return "";

  const neighbourhood = new Map<string, string>();
  for (const { node } of ranked) {
    const result = retrieveCortexKnowledge(selected.graph, {
      seedConceptIds: [node.conceptId],
      intent: "hierarchy",
      maxDepth: 2,
      maxNodes: 8,
      maxEdges: 12,
    });
    for (const related of result.nodes) {
      if (related.status === "verified") neighbourhood.set(related.conceptId, related.label);
    }
  }

  const concepts = [...neighbourhood.values()].slice(0, 8);
  if (!concepts.length) return "";
  return [
    "CORTEX VERIFIED KNOWLEDGE CONTEXT (curriculum-grounded; not learner-mastery evidence):",
    `Relevant concepts: ${concepts.join("; ")}.`,
    "Use these connections only when they genuinely clarify the requested topic. Explain prerequisites before dependent ideas when appropriate. Do not claim the learner has mastered or failed any concept based on this graph. Do not introduce unrelated syllabus content.",
  ].join("\n");
}
