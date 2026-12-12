# Deterministic Quiz Engine Coverage Audit

Audit date: 2026-12-12  
Branch: `infra/cloud-run-pilot`

## Executive finding

The deterministic question engine is a useful offline-capable foundation, but it is **not yet a syllabus-complete assessment bank**. Its current generator registry contains 184 parameterised generators across four subject families plus a junior mathematics set. Biology has no deterministic generator bank.

A generator's topic label or keyword match is not proof that it covers a Cambridge or ZIMSEC syllabus objective. The engine currently resolves topics through token overlap, so this inventory must not be presented as verified syllabus coverage.

## Generator inventory

Counts were taken from the generator registries on this branch.

| Subject family | Generator count | Registry files | Distinct labels in registry |
|---|---:|---|---:|
| Physics | 48 | `physics.ts` | 15 |
| Mathematics (A-Level/general) | 69 | `maths.ts` | 25 |
| Mathematics (junior) | 18 | `mathsJunior.ts` | 15 |
| Computer Science | 39 | `computing.ts` | 10 |
| Chemistry | 10 | `chemistry.ts` | 5 |
| Biology | 0 | none | 0 |
| **Total** | **184** | **5 files** | Labels overlap between mathematics sets |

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

## First exact-topic mapping pilot: Cambridge 9702 Physics

A conservative registry now exists at `src/lib/exam/engine/coverage.ts`. It uses exact curriculum identity (`Cambridge International / 9702 / 2025-2027 / physics / topic_key`) and explicit generator IDs. It does not change runtime topic matching or claim objective-level completeness.

The pilot maps 18 verified Physics subtopics and 36 exact learning-outcome knowledge keys to specific generator IDs. Each mapped outcome is now also bound to its exact `curriculum_knowledge.objective_keys` UUID from the verified Cambridge 9702 2025–27 database snapshot. The objective UUIDs are evidence links, not proof that the generator covers every interpretation or question style for that objective. Against the verified database snapshot of 300 Physics learning outcomes across 101 topic keys, these 36 linked outcomes represent 12.0% of outcomes and 17.8% of topic keys with at least one candidate mapping. The remaining 264 outcomes have no explicit mapping in this pilot. These percentages describe registry links only, not mastery, question-bank depth, or exam readiness. These remain **partial** topic mappings. An outcome key is not marked fully covered merely because one question form exists:
- 1.4 Scalars and vectors: outcome 3 (perpendicular vector components)
- 1.3 Errors and uncertainties: outcome 3 (simple addition of absolute or percentage uncertainties)\n- 2.1 Equations of motion: outcomes 3–5 and 7 (velocity–time area, displacement–time gradient, velocity–time gradient and selected constant-acceleration calculations)
- 3.1 Momentum and Newton's laws: outcome 2 (F = ma)
- 3.3 Linear momentum and its conservation: outcome 2 (selected inelastic collision calculations)
- 4.1 Turning effects of forces: outcome 2 (moment of a force)
- 4.2 Equilibrium of forces: outcome 1 (principle of moments)
- 4.3 Density and pressure: outcomes 1–2, 4 and 6 (density, pressure, hydrostatic pressure use and upthrust calculation)
- 5.1 Energy conservation: outcomes 1–7 (work, energy accounting, efficiency and power calculations)
- 5.2 Gravitational potential and kinetic energy: outcomes 2 and 4 (use of the two energy equations)
- 6.1 Stress and strain: outcomes 3–4 (Hooke's law and spring constant, using one narrow spring force-extension generator)
- 6.2 Elastic and plastic behaviour: outcome 4 (elastic potential energy)
- 7.1 Progressive waves: outcome 5 (wave-speed equation)
- 9.1 Electric current: outcomes 3–4 (Q = It and microscopic current I = Anvq, with explicit unit conversions)\n- 9.3 Resistance and resistivity: outcomes 2, 5 and 6 (Ohm's law and R = ρL/A)
- 12.2 Centripetal acceleration: outcome 4 (centripetal-force equation)
- 14.3 Specific heat capacity and specific latent heat: outcomes 1–2 (specific heat capacity and numerical latent-heat calculations)
- 23.2 Radioactive decay: outcome 4 (half-life calculation)

Mappings that could not be tied to a matching generator form were removed, including the earlier candidates for 3.2 and 11.1. The 9.1 mapping now includes Q = It and a separate microscopic-current numerical form I = Anvq; charge quantisation remains unmapped. The registry now records an explicit `outcomeMappings` entry per supported learning outcome, with only the generator IDs relevant to that outcome. It does not infer support for neighbouring outcomes.

All 18 topic entries remain `partial`. Important gaps include graphical and qualitative explanations, practical methods, vector addition, drag and terminal velocity, full Newton's laws, 2D collision coverage, hydrostatic pressure derivation and qualitative upthrust, Young modulus, intensity and CRO methods, component I–V curves, microscopic current, charge quantisation, centripetal acceleration equations, heating curves, qualitative latent-heat explanations, and radioactive decay modelling. This is not complete syllabus coverage.

A unit test verifies exact curriculum identity matching, rejects fuzzy fallback, checks every referenced generator ID exists, validates that every mapping has one or more UUID-shaped objective keys, and requires every mapping to remain explicitly partial. The objective-key IDs were read from verified `learning_outcome` records (`syllabus_id = cambridge-9702`, `syllabus_version = 2025-2027`, `subject_id = physics`). This is an initial reviewed topic-candidate layer, not a syllabus-complete assessment claim.
