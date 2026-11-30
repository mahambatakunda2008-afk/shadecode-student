/**
 * Deterministic, bounded knowledge-graph traversal for Cortex.
 *
 * This module is deliberately independent of mastery/event persistence. It
 * reads a versioned graph supplied by the caller and never mutates learner
 * state or performs network/model calls.
 */
export type CortexKnowledgeNodeType =
  | "concept" | "skill" | "procedure" | "representation" | "misconception";

export type CortexKnowledgeRelation =
  | "prerequisite_of" | "part_of" | "instance_of" | "related_to"
  | "contrasts_with" | "represented_by" | "common_misconception_of" | "applied_in";

export type CortexKnowledgeStatus = "draft" | "proposed" | "verified" | "deprecated";
export type CortexKnowledgeSourceType =
  | "official_curriculum" | "expert_review" | "mathematical_definition"
  | "research_literature" | "model_inference" | "editorial";

export interface CortexKnowledgeNode {
  conceptId: string;
  label: string;
  description?: string;
  domainId: string;
  curriculumRefs: readonly string[];
  level: number;
  nodeType: CortexKnowledgeNodeType;
  sourceRefs: readonly string[];
  version: number;
  status: CortexKnowledgeStatus;
}

export interface CortexKnowledgeEdge {
  edgeId: string;
  fromConceptId: string;
  relation: CortexKnowledgeRelation;
  toConceptId: string;
  sourceType: CortexKnowledgeSourceType;
  sourceRef: string;
  confidence?: number;
  status: CortexKnowledgeStatus;
  version: number;
}

export interface CortexKnowledgeGraph {
  graphId: string;
  version: number;
  nodes: readonly CortexKnowledgeNode[];
  edges: readonly CortexKnowledgeEdge[];
}

export type CortexKnowledgeIntent = "prerequisite" | "hierarchy" | "association" | "all";

export interface CortexKnowledgeQuery {
  seedConceptIds: readonly string[];
  intent: CortexKnowledgeIntent;
  maxDepth?: number;
  maxNodes?: number;
  maxEdges?: number;
  allowedRelations?: readonly CortexKnowledgeRelation[];
  includeProposed?: boolean;
  includeDraft?: boolean;
}

export interface CortexKnowledgePath {
  conceptId: string;
  viaEdgeIds: readonly string[];
  depth: number;
}

export interface CortexKnowledgeResult {
  graphId: string;
  graphVersion: number;
  nodes: CortexKnowledgeNode[];
  edges: CortexKnowledgeEdge[];
  paths: CortexKnowledgePath[];
  excludedSeedIds: string[];
  truncated: boolean;
  truncationReasons: string[];
}

const SYMMETRIC_RELATIONS = new Set<CortexKnowledgeRelation>([
  "related_to", "contrasts_with",
]);

const INTENT_RELATIONS: Record<CortexKnowledgeIntent, readonly CortexKnowledgeRelation[]> = {
  prerequisite: ["prerequisite_of"],
  hierarchy: ["prerequisite_of", "part_of", "instance_of"],
  association: ["related_to", "contrasts_with", "represented_by", "common_misconception_of", "applied_in"],
  all: ["prerequisite_of", "part_of", "instance_of", "related_to", "contrasts_with", "represented_by", "common_misconception_of", "applied_in"],
};

function nodeIsEligible(node: CortexKnowledgeNode, query: CortexKnowledgeQuery): boolean {
  if (node.status === "deprecated") return false;
  if (node.status === "draft" && !query.includeDraft) return false;
  if (node.status === "proposed" && !query.includeProposed) return false;
  return true;
}

function edgeIsEligible(edge: CortexKnowledgeEdge, query: CortexKnowledgeQuery): boolean {
  if (edge.status === "deprecated") return false;
  if (edge.status === "draft" && !query.includeDraft) return false;
  if (edge.status === "proposed" && !query.includeProposed) return false;
  const allowed = query.allowedRelations ?? INTENT_RELATIONS[query.intent];
  return allowed.includes(edge.relation);
}

function assertGraphIntegrity(graph: CortexKnowledgeGraph): void {
  const nodeIds = new Set<string>();
  for (const node of graph.nodes) {
    if (!node.conceptId || nodeIds.has(node.conceptId)) {
      throw new Error(`Duplicate or empty Cortex concept ID: ${node.conceptId}`);
    }
    nodeIds.add(node.conceptId);
  }
  const edgeIds = new Set<string>();
  for (const edge of graph.edges) {
    if (!edge.edgeId || edgeIds.has(edge.edgeId)) {
      throw new Error(`Duplicate or empty Cortex edge ID: ${edge.edgeId}`);
    }
    edgeIds.add(edge.edgeId);
    if (!nodeIds.has(edge.fromConceptId) || !nodeIds.has(edge.toConceptId)) {
      throw new Error(`Cortex edge ${edge.edgeId} references a missing concept`);
    }
    if (edge.confidence !== undefined && (edge.confidence < 0 || edge.confidence > 1)) {
      throw new Error(`Cortex edge ${edge.edgeId} confidence must be between 0 and 1`);
    }
  }
}

/**
 * Breadth-first, deterministic retrieval. prerequisite_of is directional:
 * from=prerequisite, to=dependent. A prerequisite query therefore walks
 * backwards from a target to the concepts it depends on.
 */
export function retrieveCortexKnowledge(
  graph: CortexKnowledgeGraph,
  query: CortexKnowledgeQuery,
): CortexKnowledgeResult {
  assertGraphIntegrity(graph);
  const maxDepth = Math.max(0, Math.floor(query.maxDepth ?? 3));
  const maxNodes = Math.max(1, Math.floor(query.maxNodes ?? 40));
  const maxEdges = Math.max(0, Math.floor(query.maxEdges ?? 80));
  const nodeById = new Map(graph.nodes.map(node => [node.conceptId, node]));
  const excludedSeedIds = query.seedConceptIds.filter(id => !nodeById.has(id)).sort();
  const seeds = [...new Set(query.seedConceptIds)].filter(id => {
    const node = nodeById.get(id);
    return node !== undefined && nodeIsEligible(node, query);
  }).sort();
  const eligibleEdges = graph.edges
    .filter(edge => edgeIsEligible(edge, query) && nodeIsEligible(nodeById.get(edge.fromConceptId)!, query) && nodeIsEligible(nodeById.get(edge.toConceptId)!, query))
    .sort((a, b) => a.edgeId.localeCompare(b.edgeId));
  const adjacency = new Map<string, Array<{ edge: CortexKnowledgeEdge; nextId: string }>>();
  const add = (id: string, edge: CortexKnowledgeEdge, nextId: string) => {
    const list = adjacency.get(id) ?? [];
    list.push({ edge, nextId });
    adjacency.set(id, list);
  };

  for (const edge of eligibleEdges) {
    if (edge.relation === "prerequisite_of") {
      add(edge.toConceptId, edge, edge.fromConceptId);
      if (query.intent === "all") add(edge.fromConceptId, edge, edge.toConceptId);
    } else if (SYMMETRIC_RELATIONS.has(edge.relation)) {
      add(edge.fromConceptId, edge, edge.toConceptId);
      add(edge.toConceptId, edge, edge.fromConceptId);
    } else {
      add(edge.fromConceptId, edge, edge.toConceptId);
      // Hierarchy retrieval is navigable in both directions while preserving
      // the source edge's semantic direction (child part_of parent, instance
      // instance_of class). This lets a parent seed retrieve its children.
      if (query.intent === "all" || (query.intent === "hierarchy" && (edge.relation === "part_of" || edge.relation === "instance_of"))) {
        add(edge.toConceptId, edge, edge.fromConceptId);
      }
    }
  }
  for (const list of adjacency.values()) {
    list.sort((a, b) => a.edge.edgeId.localeCompare(b.edge.edgeId) || a.nextId.localeCompare(b.nextId));
  }

  const visited = new Set<string>();
  const usedEdges = new Map<string, CortexKnowledgeEdge>();
  const paths: CortexKnowledgePath[] = [];
  const queue: Array<{ id: string; via: string[]; depth: number }> = [];
  let truncated = false;
  const reasons = new Set<string>();

  for (const seed of seeds) {
    if (visited.size >= maxNodes) { truncated = true; reasons.add("max_nodes"); break; }
    visited.add(seed);
    paths.push({ conceptId: seed, viaEdgeIds: [], depth: 0 });
    queue.push({ id: seed, via: [], depth: 0 });
  }

  for (let cursor = 0; cursor < queue.length; cursor += 1) {
    const current = queue[cursor];
    if (current.depth >= maxDepth) {
      if ((adjacency.get(current.id) ?? []).some(item => !visited.has(item.nextId))) {
        truncated = true;
        reasons.add("max_depth");
      }
      continue;
    }
    for (const item of adjacency.get(current.id) ?? []) {
      if (visited.has(item.nextId)) continue;
      if (visited.size >= maxNodes) { truncated = true; reasons.add("max_nodes"); break; }
      if (usedEdges.size >= maxEdges) { truncated = true; reasons.add("max_edges"); break; }
      visited.add(item.nextId);
      usedEdges.set(item.edge.edgeId, item.edge);
      const via = [...current.via, item.edge.edgeId];
      paths.push({ conceptId: item.nextId, viaEdgeIds: via, depth: current.depth + 1 });
      queue.push({ id: item.nextId, via, depth: current.depth + 1 });
    }
    if (visited.size >= maxNodes || usedEdges.size >= maxEdges) break;
  }

  const nodes = [...visited].map(id => nodeById.get(id)!).sort((a, b) => a.conceptId.localeCompare(b.conceptId));
  const edges = [...usedEdges.values()].sort((a, b) => a.edgeId.localeCompare(b.edgeId));
  paths.sort((a, b) => a.depth - b.depth || a.conceptId.localeCompare(b.conceptId));
  return {
    graphId: graph.graphId,
    graphVersion: graph.version,
    nodes,
    edges,
    paths,
    excludedSeedIds,
    truncated,
    truncationReasons: [...reasons].sort(),
  };
}
