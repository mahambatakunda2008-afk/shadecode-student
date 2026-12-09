# Student Baseline Assessment — Slice 3 Coverage Gate

Date: 2026-12-09
Status: strict coverage resolver implemented; no student-facing diagnostic or score is enabled yet.

## Pilot curriculum selected

Cambridge International AS & A Level Physics 9702, syllabus 2025–2027.

The repository contains a verified curriculum-knowledge seed for this syllabus, including topic nodes with:
- exact stable knowledge keys (for example, `topic|2`);
- `status = verified`;
- Cambridge International source provenance;
- `mappingStatus = verified`.

The deterministic Physics engine currently has 38 generators across 15 generator-topic labels. A conservative allow-list now maps only these ten labels to exact curriculum knowledge keys:

| Generator topic | Verified curriculum knowledge key | Curriculum topic |
|---|---|---|
| Kinematics | `topic|2` | Kinematics |
| Dynamics | `topic|3` | Dynamics |
| Work, energy and power | `topic|5` | Work, energy and power |
| Deformation of solids | `topic|6` | Deformation of solids |
| Waves | `topic|7` | Waves |
| Scalars and vectors | `topic|1.4` | Scalars and vectors |
| Circular motion | `topic|12` | Motion in a circle |
| Temperature | `topic|14` | Temperature |
| Radioactive decay | `topic|23.2` | Radioactive decay |
| Practical skills: uncertainty and measurements | `topic|1.3` | Errors and uncertainties |

The alias from a generator label to a syllabus topic is explicit and reviewable. It is not inferred from fuzzy text similarity. At runtime, the resolver additionally requires exactly one matching record, verified status, verified mapping provenance, and Cambridge International authority.

## Implemented

Files:
- `src/lib/learner/baseline/coverage.ts`
- `src/lib/learner/baseline/coverage.test.ts`

The pure resolver:
- admits only the exact pilot syllabus ID `cambridge-9702`;
- admits only the explicit topic allow-list;
- checks the exact `knowledge_key`;
- rejects missing, draft, unverified, duplicate, or unsupported mappings;
- does not treat a generator's subject label as proof of curriculum alignment.

Tests cover successful exact mapping, wrong syllabus, unsupported topic, missing/draft/unverified records, and duplicate records.

## What this does not mean

- This is not a complete 9702 syllabus diagnostic.
- The 38 generators do not cover every 9702 topic or assessment skill.
- A generated numeric question can establish evidence for its mapped topic, but it cannot establish every learning outcome within that topic.
- No overall subject grade, predicted exam grade, or "mastery percentage" should be calculated from this limited sample.
- The mapping gate does not yet create attempts, persist answers, or write Cortex evidence.

The first pilot must be labelled a **topic snapshot** with an explicit coverage list. Topics not sampled remain **not yet observed**, not weak.

## Next implementation slice

1. Add the durable diagnostic attempt lifecycle, separate from lesson quiz attempts.
2. Store an immutable seed, generator IDs, exact syllabus/version, topic keys, and question payload per attempt. Keep answer keys server-only.
3. Save each response with stable answer identity and idempotency. Support resume, refresh, browser restart, offline local checkpoint, and replay.
4. On completion, mark server-side and write one canonical question-level Cortex event per answer, scoped to the verified topic key. Do not fabricate objective-level evidence.
5. Keep completed attempts immutable; a retry creates a new attempt.
6. Expose a topic snapshot only for topics actually sampled, with coverage and uncertainty. Never call it a whole-subject baseline.

Before enabling the UI, verify the pilot syllabus ID and knowledge rows in the live database and test the deterministic generators against the supported stage/difficulty. Repository seed presence is not proof that production has successfully applied the seed.
