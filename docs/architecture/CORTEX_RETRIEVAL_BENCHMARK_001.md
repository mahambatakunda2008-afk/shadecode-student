# CORTEX Retrieval Benchmark 001

Status: implementation and test cases committed; execution results pending.
Scope: offline, deterministic knowledge-graph retrieval in Shadecode Student.
No live student outcomes are measured by this benchmark.

## Research question

Does typed, curriculum-grounded graph traversal retrieve relevant concepts more precisely than a simple lexical baseline on a small, labelled Cambridge syllabus slice?

## Corpus

The benchmark combines three graph packs:

- Cambridge 9709 Mathematics, 2026-2027: logarithms/exponentials and a small Pure Mathematics 1 slice.
- Cambridge 9702 Physics, 2025-2027: kinematics, waves and electricity.
- Cambridge 9618 Computer Science, 2027-2029: a limited data-representation and CPU-architecture hierarchy slice anchored to official syllabus sections.

Only topic membership directly supported by the cited syllabus is marked verified in the new Mathematics/Physics graph pack. The `part_of` edges encode membership, not prerequisite order. No cross-subject prerequisite is inferred merely because two subjects may use similar mathematics.

This is a limited syllabus-structure slice, not a full 9618 ontology or a promotion of the repository's draft requirement mappings. No prerequisite claims are encoded. Selected topic nodes are anchored to official syllabus section/page headings.

## Methods compared

1. BM25-lite: deterministic term-frequency/inverse-document-frequency lexical ranking with document-length normalization; a lightweight baseline, not a tuned search engine.
2. Hierarchy: bounded traversal over prerequisite/hierarchy relation types.
3. Association: bounded traversal over associative relation types.
4. Combined: bounded traversal across all supported relation types.

The seed node is the query anchor and is excluded from scoring. Precision, recall and F1 are computed against the manually labelled relevant concept IDs. Elapsed time is recorded for local diagnostic use only; it is device- and runtime-dependent.

## Current labelled cases

- Logarithm structure.
- Exponential inverse functions.
- Pure Mathematics 1 calculus membership.
- Physics kinematics.
- Physics electricity.
- Computer Science data representation (binary and character representation).\n- Negative control: unrelated geology vocabulary against a Computer Science seed.

Six cases are a smoke-test set, not a representative sample. Labels are authored research annotations and should be independently reviewed before performance claims.

## Limits

- Small corpus and small label set.
- BM25-lite is a lightweight lexical baseline, not a tuned information-retrieval system; tokenization and stopwords remain intentionally simple.\n- Graph methods are seed-conditioned traversal, not query-to-seed semantic matching. An unrelated query paired with a valid seed can therefore retrieve graph neighbours; this is an intentional negative-control signal, not evidence that graph retrieval understands the query.
- The benchmark does not evaluate learner benefit, conceptual understanding, mastery accuracy, or exam performance.
- A graph may retrieve correct curriculum neighbours without proving they are pedagogically useful.
- Timing results must not be compared across unlike devices.
- No benchmark execution or CI test pass is claimed in this document.

## Next validation steps

1. Run the targeted Vitest suite and the repository's full `npm run verify` in a working environment.
2. Export per-case predictions and have a second reviewer inspect the relevance labels.
3. Add more negative and adversarial queries, including ambiguous terms and near-duplicate concepts; distinguish query-to-seed resolution from graph traversal.
4. Expand Computer Science only after additional sections and assessment mappings are reconciled.
5. Expand the labelled set before comparing methods or setting acceptance thresholds.
6. Test offline retrieval on a low-resource device and record memory, latency, and package-size impact.

## Reproducibility

The implementation is in:

- `src/lib/cortex/knowledge-graph.ts`
- `src/lib/cortex/knowledge-graph.benchmark.ts`
- `src/lib/cortex/cambridge-9709-log-exp-graph.ts`
- `src/lib/cortex/cambridge-comp-foundations-graph.ts`
- `src/lib/cortex/cambridge-9618-foundations-graph.ts`
- `src/lib/cortex/cambridge-9618-foundations-graph.test.ts`
- `src/lib/cortex/knowledge-graph.test.ts`

Run the focused suite with:

```bash
npx vitest run src/lib/cortex/knowledge-graph.test.ts src/lib/cortex/cambridge-9709-log-exp-graph.test.ts src/lib/cortex/cambridge-9618-foundations-graph.test.ts
```

Run the repository verification gate with:

```bash
npm run verify
```
