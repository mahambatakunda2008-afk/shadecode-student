import type { CortexKnowledgeGraph, CortexKnowledgeNode } from "./knowledge-graph";

export interface CortexConceptResolveOptions {
  domainId?: string;
  curriculumRef?: string;
  maxCandidates?: number;
  minimumScore?: number;
  minimumMargin?: number;
}

export interface CortexConceptCandidate {
  conceptId: string;
  label: string;
  domainId: string;
  score: number;
  matchedTerms: string[];
  exactLabelMatch: boolean;
}

export interface CortexConceptResolution {
  status: "resolved" | "ambiguous" | "abstain";
  conceptId: string | null;
  candidates: CortexConceptCandidate[];
  reason: "strong_match" | "close_candidates" | "weak_evidence" | "empty_query" | "no_eligible_nodes";
}

const STOPWORDS = new Set(["the", "and", "for", "with", "from", "into", "that", "this", "are", "was", "what", "how", "about", "explain"]);

function terms(value: string): string[] {
  return value.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .split(/[^a-z0-9]+/).filter(token => token.length > 2 && !STOPWORDS.has(token));
}

function eligible(node: CortexKnowledgeNode, options: CortexConceptResolveOptions): boolean {
  if (node.status !== "verified") return false;
  if (options.domainId && node.domainId !== options.domainId) return false;
  if (options.curriculumRef && !node.curriculumRefs.includes(options.curriculumRef)) return false;
  return true;
}

/**
 * Offline lexical concept resolution. Scores are ranking heuristics, not
 * probabilities. It deliberately abstains rather than guessing across
 * ambiguous syllabus/domain candidates.
 */
export function resolveCortexConcept(
  graph: CortexKnowledgeGraph,
  query: string,
  options: CortexConceptResolveOptions = {},
): CortexConceptResolution {
  const queryTerms = [...new Set(terms(query))];
  if (!queryTerms.length) return { status: "abstain", conceptId: null, candidates: [], reason: "empty_query" };

  const nodes = graph.nodes.filter(node => eligible(node, options));
  if (!nodes.length) return { status: "abstain", conceptId: null, candidates: [], reason: "no_eligible_nodes" };

  const queryPhrase = query.trim().toLowerCase().replace(/\s+/g, " ");
  const ranked = nodes.map(node => {
    const labelTerms = [...new Set(terms(node.label))];
    const docTerms = [...new Set(terms(`${node.label} ${node.description ?? ""}`))];
    const matchedTerms = queryTerms.filter(term => docTerms.includes(term));
    const coverage = matchedTerms.length / queryTerms.length;
    const labelCoverage = matchedTerms.filter(term => labelTerms.includes(term)).length / Math.max(1, labelTerms.length);
    const exactLabelMatch = node.label.toLowerCase().replace(/\s+/g, " ") === queryPhrase;
    const score = Math.min(1, coverage * 0.65 + labelCoverage * 0.25 + (exactLabelMatch ? 0.1 : 0));
    return {
      conceptId: node.conceptId, label: node.label, domainId: node.domainId,
      score, matchedTerms: matchedTerms.sort(), exactLabelMatch,
    };
  }).filter(candidate => candidate.score > 0)
    .sort((a, b) => b.score - a.score || a.conceptId.localeCompare(b.conceptId));

  const candidates = ranked.slice(0, Math.max(1, Math.floor(options.maxCandidates ?? 5)));
  const minimumScore = options.minimumScore ?? 0.45;
  const minimumMargin = options.minimumMargin ?? 0.12;
  if (!candidates.length || candidates[0].score < minimumScore) {
    return { status: "abstain", conceptId: null, candidates, reason: "weak_evidence" };
  }
  const runnerUp = candidates[1];
  if (runnerUp && candidates[0].score - runnerUp.score < minimumMargin) {
    return { status: "ambiguous", conceptId: null, candidates, reason: "close_candidates" };
  }
  return { status: "resolved", conceptId: candidates[0].conceptId, candidates, reason: "strong_match" };
}
