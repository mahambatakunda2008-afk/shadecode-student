# Virtual Lab: repository audit

**Audit date:** 29 November 2026  
**Repository:** `mahambatakunda2008-afk/shadecode-student`  
**Scope:** Default-branch source tree and the files listed below. This is a source inspection, not a live authenticated UI test, production database audit, or device test.

## Priority decision

**Virtual Lab is a later-phase product area, not the current main priority.** The immediate priority is the dependable daily study loop and complete, accurate CoMP learning support for Computer Science 9618, Mathematics 9709 and Physics 9702. Preserve the Virtual Lab persistence and Cortex-analysis foundations already built, and fix any critical data-loss or security issues, but do not expand the lab catalogue or build additional experiment surfaces until core learning, practice, feedback and mastery workflows are reliable.

## Executive finding

The repository contains a meaningful Biology practical-practice implementation and substantial Computer Science Lab foundations. It does **not yet demonstrate one unified five-subject Virtual Lab**. The current Biology route is explicitly subject-specific and uses one unpublished 2028–2030 practice bank. Attempts and drawing/graph work still have a browser localStorage recovery path; signed-in practical attempts now also write to the shared local-first IndexedDB store through `src/lib/curriculum/practice/practical-attempt-persistence.ts`. This is on-device recovery only, not cross-device cloud sync. Chemistry and Physics experiment environments were not established by this inspection. Mathematics investigation tools and Comp Lab exist as adjacent specialist surfaces, not yet proven to be integrated into a unified lab catalogue.

Do not describe the overall Virtual Lab as complete or fully offline based on these findings.

## Verified existing foundations

### Biology practical practice

Files inspected:

- `src/app/(app)/practical-practice/page.tsx`
- `src/app/(app)/practical-practice/PracticalPracticeClient.tsx`
- `src/lib/curriculum/practice/biology-9700-practical-practice-2028-2030.json`
- `src/lib/curriculum/practice/biology-practical-attempt.ts`
- `src/lib/curriculum/practice/biology-practical-attempt.test.ts`

The route metadata is titled **Biology Practical Practice**. The client statically imports the Biology 9700 2028–2030 bank.

The bank currently declares:

- `status: draft`
- `publicationStatus: unpublished`
- 8 original tasks, 5 Paper 3 and 3 Paper 5
- 60 questions across those tasks
- Explicit syllabus source/provenance and an originality notice

Existing task themes:

| Task | Component | Focus |
|---|---|---|
| P3-01 | Paper 3 | Catalase activity and temperature |
| P3-02 | Paper 3 | Microscope drawing and scale calculation |
| P3-03 | Paper 3 | Osmosis in plant tissue |
| P3-04 | Paper 3 | Amylase activity and pH |
| P3-05 | Paper 3 | Transpiration using a potometer |
| P5-01 | Paper 5 | Planning an investigation into light intensity and photosynthesis |
| P5-02 | Paper 5 | Comparing two biological samples statistically |
| P5-03 | Paper 5 | Choosing and interpreting statistical tests |

The client includes a magnification calculator, pointer/touch/stylus and keyboard-accessible biological drawing workspace, interactive graph plotter, question answers, revealable guidance, self-awarded marks, per-skill self-ratings, recommendations, backup export/import and cross-tab conflict awareness.

The attempt and workspaces use separate localStorage keys. Drawing and graph state are debounced and flush on page hide/visibility changes. Storage failure is caught, but localStorage persistence is not equivalent to account-scoped durable offline sync. The source inspected does not prove cross-device sync, Android process-death recovery or desktop parity.

Learning events are emitted under the `biology-practical` source with explicit `self_assessed_practical` metadata. This is useful learning evidence, but it must not be interpreted as official marking or proof of hands-on laboratory competence.

**Publication guardrail:** Do not publish or present this bank as verified while its status remains draft/unpublished. Verify its syllabus mapping, task science, question answers and calculations before changing publication state.

### Computer Science Lab

Files inspected:

- `docs/comp-lab-native-architecture.md`
- `src/lib/comp-lab/environments.ts`
- Existing `src/app/(app)/comp-lab`, `src/app/(app)/code-lab` and related libraries/components in the repository tree

Comp Lab has a deliberate browser/native boundary. Its documented design distinguishes actual browser execution from external native runtimes and artifact-only environments. For example, JavaScript/TypeScript and supported browser environments may run in-browser; C/C++, Java and .NET execution require genuine toolchains; Access and Excel are treated as artifacts/native integrations rather than simulated execution.

This is an important foundation for authentic computing practicals. Integrate it into the Virtual Lab through its existing capability model rather than creating another code execution engine.

### Experiments API naming collision

The inspected files:

- `src/app/api/experiments/[key]/route.ts`
- `src/components/admin/ExperimentToggle.tsx`

implement authenticated A/B experiment assignment and administration (experiment variants and user assignment). They are **not** a scientific experiment/simulation engine. Avoid reusing this API namespace for Virtual Lab experiment content or runtime without a deliberate migration and naming decision.

### Shared foundations

- `src/lib/curriculum/syllabus.ts` provides a Cambridge syllabus/topic model with board, qualification, level, syllabus year, source, topics and optional papers.
- StudySpace has structured drawing/canvas, interaction and evidence libraries.
- The repository already has cross-cutting requirements for offline durability, multimodal content quality, all-subject extensibility and fault recovery. Relevant trackers: #468, #469, #605, #627 and #685.
- #565 separately tracks native Android parity for the existing Biology practical practice. Coordinate with it rather than duplicating Android scope.

## Gaps established by this inspection

1. No unified subject-neutral Virtual Lab catalogue or route was identified in the inspected tree.
2. The current practical-practice page is Biology-specific and statically coupled to one practice bank.
3. The inspected practice bank covers Biology 9700 2028–2030 only and is unpublished.
4. Chemistry 9701 and Physics 9702 interactive experiment engines/catalogues were not established by this inspection.
5. Mathematics investigations are not yet proven to be integrated into a common practical/investigation catalogue.
6. Comp Lab has a separate specialist surface and runtime architecture; unified discovery and evidence integration remain to be designed.
7. Browser localStorage in the Biology client is not sufficient evidence for the cross-platform offline and account-isolation requirements.
8. Simulation, self-assessment, automated checking, teacher review and physical hands-on evidence need explicit, separate evidence semantics throughout the product.

These are findings from the inspected paths, not a claim that no other relevant implementation exists anywhere in the repository.

## Recommended implementation direction

Build one Virtual Lab discovery and orchestration layer over existing subject-specific engines:

- **Science Lab:** Biology, Chemistry and Physics investigations.
- **Mathematics Investigation Studio:** graphing, statistics, modelling and constructions.
- **Computer Science Lab:** existing Comp Lab/Code Lab and genuine runtime capability detection.
- **Investigation Studio:** shared reports, data, graphs, diagrams and project evidence where useful.

Each activity should declare exact curriculum edition and objective provenance, task type, required capabilities, apparatus/materials, safety controls, variables, observations/data schema, expected artefacts, simulation fidelity, rubric/review model, evidence type and offline asset requirements.

Use three modes where appropriate: guided learning, independent investigation and assessment. The simulation must disclose what it does not reproduce physically.

## Evidence and implementation guardrails

- Reuse canonical curriculum, StudySpace, Cortex, learning-event/mastery and local-first sync contracts. Do not create parallel systems.
- Keep original practice material clearly labelled and separate from official past papers/mark schemes.
- Validate scientific calculations and deterministic simulation behaviour independently.
- Do not claim physical laboratory competence from a simulation.
- Keep learner self-assessment distinct from automated or teacher-verified assessment.
- Do not claim offline parity until installed-PWA, Android and desktop recovery paths are tested independently.
- Preserve compatibility with existing Biology attempt data while extracting reusable components.
- Do not change production database policies or publish draft content during the architecture/audit phase.

## Next work

1. Complete the route/component/API/data inventory and mark each capability shipped, partial, planned or unverified.
2. Define a versioned, subject-neutral practical activity contract and capability registry that references canonical syllabus objectives.
3. Extract reusable experiment workspace primitives without breaking Biology attempt compatibility.
4. Build and validate original Chemistry 9701 and Physics 9702 investigation foundations.
5. Verify and extend Biology editions, then integrate Mathematics and Comp Lab.
6. Connect all saved work to the canonical local-first evidence and sync architecture.
7. Verify each platform and publish only activities that pass provenance, correctness, accessibility, persistence and safety checks.

Tracking issue: #702, **Build the unified five-subject Virtual Lab and investigation environment**.

## Implementation progress — 29 November 2026

### Local-first persistence foundation started

The following changes are now on `main`:

- `src/lib/local-first/types.ts` now recognises `virtual_lab_attempt` and `virtual_lab_analysis` as local-first entity types.
- `src/lib/virtual-lab/persistence.ts` saves and reads attempts through the existing `localFirstStore`, using account-scoped record identities and the existing IndexedDB operation log.
- Cortex analysis is stored as a separate record, pinned to the exact attempt and activity version. It does not overwrite the original evidence.
- `src/lib/virtual-lab/persistence.test.ts` covers account scoping, ownership rejection, separate analysis storage, version mismatch rejection and stable record identity.

### Important status boundary

This is **local persistence only**, not end-to-end cloud sync. The current `src/lib/offline/sync.ts` bridge does not yet translate Virtual Lab operations into a supported server relay mutation. The current `/api/sync` allowlist and database RPC support only `tasks`, `subjects` and `learn_lessons`. Do not mark Virtual Lab cloud sync as enabled until the table, RLS, database mutation contract, queue mapping, remote hydration and cross-device tests are implemented.

The existing encrypted backup bundle is account-scoped, but automatic backup scheduling and restore verification for Virtual Lab have not yet been established.

No ShardNet/ShadNet implementation or integration was found in the inspected repository tree. Its API, ownership model, encryption, replication guarantees, retention and retrieval semantics must be verified before implementation. Do not claim distributed recovery is available.

### Next implementation sequence

1. Verify the new local persistence changes through CI and fix any failures.
2. Add focused local-first restore/recovery tests, including reload/process interruption behaviour where the test environment supports it.
3. Design the dedicated server schema and RLS policies for Virtual Lab attempts and analysis.
4. Extend the revision-aware sync RPC and HTTP relay with strict per-entity validation and ownership checks.
5. Extend the offline operation bridge and queue mapping; add remote hydration and conflict handling.
6. Add backup snapshot/restore coverage for the new records.
7. Inspect and integrate ShardNet/ShadNet only after its real interface and guarantees are confirmed.
8. Connect the persistence layer to the student-facing experiment workspace.
