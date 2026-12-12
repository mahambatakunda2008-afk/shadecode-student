# Deterministic Quiz Engine Coverage Audit

Audit date: 2026-12-12  
Branch: `infra/cloud-run-pilot`

## Executive finding

The deterministic question engine is a useful offline-capable foundation, but it is **not yet a syllabus-complete assessment bank**. Its current generator registry contains 174 parameterised generators across four subject families plus a junior mathematics set. Biology has no deterministic generator bank.

A generator's topic label or keyword match is not proof that it covers a Cambridge or ZIMSEC syllabus objective. The engine currently resolves topics through token overlap, so this inventory must not be presented as verified syllabus coverage.

## Generator inventory

Counts were taken from the generator registries on this branch.

| Subject family | Generator count | Registry files | Distinct labels in registry |
|---|---:|---|---:|
| Physics | 38 | `physics.ts` | 14 |
| Mathematics (A-Level/general) | 69 | `maths.ts` | 25 |
| Mathematics (junior) | 18 | `mathsJunior.ts` | 15 |
| Computer Science | 39 | `computing.ts` | 10 |
| Chemistry | 10 | `chemistry.ts` | 5 |
| Biology | 0 | none | 0 |
| **Total** | **174** | **5 files** | Labels overlap between mathematics sets |

The registry is uneven. Physics and Mathematics have broader numerical coverage; Computer Science has algorithm/data-representation and selected hardware/network topics; Chemistry is currently concentrated on quantitative calculations. Biology has no deterministic bank.

## Verified curriculum snapshot

Read-only snapshot from the connected Supabase project, restricted to verified curriculum versions and verified knowledge records.

| Subject | Version | Topic records | Learning outcomes | Content-scope records | Distinct topic keys |
|---|---|---:|---:|---:|---:|
| Biology 9700 | 2025–27 | 19 | 259 | 0 | 63 |
| Chemistry 9701 | 2025–27 | 128 | 351 | 91 | 128 |
| Computer Science 0478 | 2026–28 | 10 | 0 | 43 | 11 |
| Mathematics 9709 | 2026–27 | 6 | 153 | 38 | 44 |
| Physics 9702 | 2025–27 | 101 | 300 | 76 | 101 |

These figures describe the current verified database snapshot, not complete syllabus coverage. The topic-key count can exceed topic-record count because a curriculum can represent nested topic/subtopic keys differently. Computer Science records use content-scope classifications rather than learning-outcome records in this snapshot.

## Important implementation constraints

- Offline quiz provisioning requests deterministic-only packages. It must never call an AI provider or create a quiz attempt.
- A 422 response means no deterministic bank exists for that lesson and must remain unavailable, not be marked offline-ready.
- Published curriculum lessons can receive deterministic answer-key packages, but that package path does not create an online quiz attempt.
- The online quiz path can use deterministic questions when a registry match exists; otherwise it may use AI, with structural checks.
- Current topic resolution uses token overlap between the requested lesson title and generator keywords/topic labels. This is a convenience matcher, not a syllabus-objective mapping.
- The engine generates numeric short-answer questions and converts them into MCQs. This does not yet cover the full range of Cambridge question styles, practical interpretation, diagrams, extended responses, proofs, or programming tasks.

## Next work, in order

1. Build an explicit, reviewed mapping from exact verified curriculum topic/objective keys to generator IDs. Do not infer coverage from fuzzy title matching.
2. Add a deterministic coverage report that classifies each verified topic as covered, partial, or uncovered, with evidence and review status.
3. Expand Chemistry beyond the current quantitative cluster and create a Biology bank from source-verified learning objectives.
4. Expand Computer Science to cover the full verified syllabus, including theory and programming constructs, not just numeric traces.
5. Expand Physics and Mathematics by objective, checking units, rounding, edge cases, marking logic, and question variety.
6. Add tests that every declared syllabus mapping resolves to an existing generator and that every generator is deterministic for a fixed seed.
7. Keep unsupported topics explicitly unavailable offline until reviewed question banks exist.

## Release gate

Do not claim full offline assessment coverage until the exact verified syllabus objectives are mapped, the uncovered list is empty for the advertised curriculum scope, and the generated questions pass subject-expert review. Lesson availability offline and quiz availability offline are separate acceptance criteria.
