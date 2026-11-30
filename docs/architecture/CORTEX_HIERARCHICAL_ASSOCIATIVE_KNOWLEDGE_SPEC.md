# CORTEX Student: Hierarchical and Associative Knowledge Model

**Milestone:** P1 architecture specification  
**Status:** Proposed contract; no production graph implementation is implied  
**Applies to:** Shadecode Student and future Shadecode products using Cortex

## 1. Purpose

Define a shared, evidence-aware knowledge representation that lets Cortex connect concepts across a curriculum while preserving subject, syllabus, level, provenance and uncertainty.

This is inspired by cortical hierarchy, distributed representations and associative processing. It is not a literal model of cortical anatomy or a claim of biological equivalence.

## 2. Core design principles

1. Stable identity: a concept has a stable internal ID independent of its display label.
2. Curriculum grounding: a concept may be linked to verified curriculum identities; a normalized text label alone is not proof of syllabus equivalence.
3. Typed relationships: edges have explicit semantics, direction and provenance.
4. Distributed association: a concept can participate in multiple relationships and processing contexts.
5. Hierarchical plus lateral structure: represent prerequisite and part-whole hierarchy alongside cross-topic associations.
6. Evidence separation: curriculum facts, learner observations, generated hypotheses and model suggestions are different record types.
7. Uncertainty: inferred relationships remain provisional until verified.
8. Offline-first: core graph retrieval and deterministic traversal must work from locally available, versioned data.
9. Bounded computation: retrieval has explicit depth, node and time limits.
10. Privacy: learner-specific edges and evidence are owner-scoped and must not leak into shared curriculum data.

## 3. Node model

A proposed concept node:

| Field | Meaning |
|---|---|
| concept_id | Stable internal identifier |
| label | Human-readable name |
| description | Concise definition |
| domain_id | Broad subject/domain |
| curriculum_refs | Verified syllabus/curriculum identifiers |
| level | Abstraction level, not a claim about brain layers |
| node_type | concept, skill, procedure, representation, misconception |
| source_refs | Provenance for the definition and curriculum mapping |
| version | Content version |
| status | draft, verified, deprecated |

Do not use a mutable display label as the primary key. Do not merge two concepts solely because their names match.

## 4. Typed relationship model

Initial relationship vocabulary:

| Relation | Direction | Meaning |
|---|---|---|
| prerequisite_of | directed | A should be understood before B |
| part_of | directed | A is a constituent of B |
| instance_of | directed | A is an example/instance of B |
| related_to | symmetric | Concepts have a meaningful association |
| contrasts_with | symmetric | Concepts are useful to distinguish |
| represented_by | directed | A concept has a representation such as a graph, equation or diagram |
| common_misconception_of | directed | A misconception is associated with a concept |
| applied_in | directed | A concept is used in an application context |

Each edge must include edge_id, from_concept_id, relation, to_concept_id, source_type, source_ref, confidence where inference is involved, status, created_at and version.

Only verified curriculum/expert relationships should drive mandatory prerequisite claims. Model-proposed edges may support exploratory retrieval but must never silently become authoritative curriculum facts.

## 5. Hierarchical and lateral processing

The graph supports two complementary traversals.

Hierarchical traversal:
- prerequisite chains
- part-whole decomposition
- abstraction levels
- concept-to-skill progression

Associative traversal:
- cross-topic links
- shared mathematical structures
- alternative representations
- contrasts and applications
- misconception relationships

A retrieval request should specify its purpose. For example, “teach prerequisite” should prioritize verified prerequisite edges, while “find a related example” may traverse related_to or applied_in.

## 6. Learner-specific overlay

Do not store mastery directly on a shared curriculum concept node.

Use a separate learner-concept state keyed by owner_id and concept_id and backed by canonical evidence references.

Proposed fields:
- owner_id
- concept_id
- state_estimate
- uncertainty
- evidence_count
- last_evidence_at
- last_reassessed_at
- model_version
- updated_at

Every estimate must be traceable to canonical event IDs. Self-assessment, aggregate-only events and events without explicit correctness must retain the existing evidence exclusions. A learner's estimate is a contextual, revisable state, not a permanent trait or diagnosis.

## 7. Retrieval contract

A deterministic retrieval request should accept:
- seed concept IDs
- task intent
- allowed relationship types
- maximum depth
- maximum returned nodes/edges
- curriculum/syllabus filter
- minimum edge status
- optional learner overlay

It should return:
- matched nodes and edges
- path explanations
- provenance
- excluded uncertain/proposed relationships, or clearly label them
- truncation metadata when resource limits are reached

Default traversal must be bounded and deterministic. It must not call a remote model to answer basic graph queries.

## 8. Specialist processing regions

Specialists are bounded computational modules, not independent chatbots. Initial proposed roles:
- Language region: parse instructions and text.
- Symbolic/mathematical region: operate on equations, quantities and formal structures.
- Spatial/visual region: reason over diagrams, graphs and spatial relations.
- Curriculum region: resolve concepts against verified syllabus structure.
- Planning region: select a learning action based on task and evidence.
- Memory region: retrieve and update evidence-linked learner state.

Each specialist declares input schema, output schema, supported tasks, confidence semantics, resource budget and failure mode. A coordinator integrates outputs and handles disagreement. No specialist may silently overwrite another specialist's evidence.

## 9. Required tests before production use

1. Stable IDs remain unchanged when labels are edited.
2. Same-label concepts in different syllabuses are not accidentally merged.
3. Prerequisite traversal follows direction and excludes unverified edges by default.
4. Lateral association retrieval returns provenance and relation type.
5. Cycles do not cause unbounded traversal.
6. Maximum depth/node limits are enforced.
7. Offline retrieval works from a local versioned graph.
8. Graph version updates do not corrupt learner overlays.
9. Learner data is isolated by owner.
10. Proposed/model-inferred edges never become verified without an explicit verification transition.
11. Deleted or superseded curriculum nodes are handled without losing historical evidence.
12. Retrieval is compared with a flat keyword baseline using precision, recall and latency.

## 10. Initial experiment

Use a small, manually verified Mathematics concept graph. Start with a narrow, well-defined area such as indices, logarithms and exponential functions.

Compare:
- flat keyword retrieval
- hierarchy-only retrieval
- association-only retrieval
- combined hierarchical + associative retrieval

Measure retrieval precision, prerequisite relevance, path validity, latency, memory footprint and performance under offline conditions.

Use expert-reviewed labels for the evaluation set. Synthetic learner traces may be used for controlled early testing but must be labelled synthetic and must not be presented as real student outcomes.

## 11. Integration constraints

- Preserve canonical learning events as the evidence source.
- Preserve the shared mastery transition until a validated replacement exists.
- Do not introduce a second event or mastery pipeline.
- Do not make graph availability a prerequisite for core app navigation or existing study workflows.
- Keep graph data versioned and cacheable for offline use.
- Make changes incrementally with tests; do not perform a broad refactor as part of the first graph implementation.

## 12. Acceptance criteria

The first implementation is acceptable only when graph identities and edge semantics are explicit; verified and inferred relationships are distinguishable; traversal is deterministic and bounded; provenance is visible; offline behavior is demonstrated; privacy/ownership boundaries are tested; and combined retrieval improves a predeclared metric over the flat baseline without unacceptable latency or memory cost.

Until these conditions are met, this document is a design specification, not an implemented capability.
