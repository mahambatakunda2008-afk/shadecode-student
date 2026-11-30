# Cortex Student Architecture Audit

**Date:** 2026-11-30  
**Scope:** Static source/documentation audit of the current Shadecode Student default branch  
**Status:** Initial audit; not a runtime or full-repository verification

## Executive summary

Shadecode Student already has a meaningful learning-evidence spine: canonical event normalization, durable/idempotent persistence, a shared mastery transition, a richer deterministic observation reducer, and offline delivery queues. These are useful foundations for a cortex-inspired architecture.

The current implementation should not yet be described as a biologically inspired cortex architecture in the strong sense. The inspected components primarily implement event processing and heuristic state updates. The next work should add explicit hierarchical/associative representations, evidence-aware memory, calibrated prediction, selective attention, consolidation, and bounded recurrent coordination, each behind tests and measured against simpler baselines.

## Evidence inspected

The audit inspected the following repository documents and source files:

- `docs/architecture/CORTEX_INSPIRED_ARCHITECTURE_CONTRACT.md`
- `docs/architecture/canonical-learning-events.md`
- `docs/architecture/PLATFORM_BOUNDARIES.md`
- `src/lib/intelligence/learningEvents.ts`
- `src/lib/intelligence/learningObservation.ts`
- `src/lib/intelligence/masteryTransition.ts`
- `src/lib/cortex/learningState.ts`
- `src/lib/cortex/learningEvents.ts`
- `src/lib/topicMastery/blend.ts`

This is a focused static inspection of those paths, not an exhaustive codebase audit. No runtime tests, production telemetry, database inspection, or learner study were performed as part of this document.

## Current capabilities supported by inspected source

| Cortex-inspired principle | Current evidence | Assessment |
|---|---|---|
| Observation/input normalization | Canonical event types, source identity, timestamps, context labels and deterministic event IDs in `intelligence/learningEvents.ts` | Foundation present |
| Evidence boundary | `learningEventToObservation` excludes aggregate-only, self-assessed and correctness-free events from mastery projection | Strong correctness boundary |
| Deterministic learning update | Pure `reduceLearningObservation` and shared `transitionMastery` | Foundation present; coefficients are heuristics |
| Shared state semantics | Cortex reducer and topic-mastery projection use the same 70/30 EMA transition | Foundation present |
| Offline resilience | Canonical event contract documents bounded owner-scoped queues, retry and idempotent persistence | Documented foundation; runtime behavior needs test/telemetry verification |
| Reproducible event identity | `canonicalEventId` and delivery-completion checks | Foundation present |
| Separation of product events and observations | Canonical event adapter maps events to narrower `LearningObservation` | Good boundary, but naming collision remains |
| Self-monitoring/uncertainty | State includes an uncertainty field | Partial; inspected reducer currently decays uncertainty mechanically rather than calibrating it against prediction error |
| Hierarchical knowledge | Curriculum context identifiers exist | Partial; inspected files do not establish an explicit prerequisite/concept hierarchy |
| Associative memory | Not demonstrated by inspected files | Gap |
| Specialized, integrated processing regions | Not demonstrated by inspected files | Gap |
| Explicit prediction and error correction | Not demonstrated in inspected files as a calibrated prediction lifecycle | Gap |
| Selective attention/resource routing | Not demonstrated by inspected files | Gap |
| Consolidation/controlled forgetting | Not demonstrated by inspected files | Gap |
| Bounded recurrent coordination | Not demonstrated by inspected files | Gap |

## Important implementation findings

### 1. Preserve the canonical evidence spine

The canonical event stream should remain the source of evidence. The adapter in `src/lib/intelligence/learningObservation.ts` appropriately rejects events that lack explicit correctness, are aggregate-only, or are self-assessed. Do not weaken these boundaries to make the system appear to learn more.

### 2. Keep one mastery transition

`src/lib/intelligence/masteryTransition.ts` defines a shared 70/30 history/evidence EMA. The source comments correctly identify this as a heuristic, not validated psychometrics. Do not describe mastery values as scientifically validated estimates of a learner's ability.

### 3. Resolve the two learning-event names carefully

The platform-boundaries document identifies two distinct types named `LearningEvent`: the canonical product event and the narrower Cortex adapter event. This is a maintainability hazard, not evidence of duplicate runtime pipelines. Map imports and tests before any rename; do not perform a blind global rename.

### 4. Audit uncertainty before using it for decisions

In the inspected `reduceLearningObservation`, uncertainty is reduced by a fixed multiplier on each accepted observation. This is not yet a calibrated uncertainty estimate: repeated observations can reduce it regardless of whether they are reliable, contradictory, or predictive. Before routing or high-stakes decisions depend on it, define its semantics and evaluate calibration.

### 5. Distinguish temporal state from durable knowledge

The current topic state includes mastery, retention, confidence, stability, exposure, error rate, response speed, prerequisite health, recent improvement and uncertainty. These fields should not all share one update/decay policy. A durable mathematical fact, a learner's current mastery estimate, a temporary session context and an unverified prediction require different lifetimes and provenance.

## Priority implementation plan

### P0 — Protect and measure the existing spine

- Map all producers and consumers of canonical events and the two event types.
- Add/confirm deterministic replay, duplicate-delivery, out-of-order, offline-reconnect and projection-retry tests.
- Verify that no model call is required for scoring, completion, persistence or mastery transitions.
- Document the exact meaning, source and update rule for every richer-state field.
- Preserve privacy, RLS, account scoping and consent boundaries.

### P1 — Build explicit hierarchical and associative knowledge

- Define stable concept IDs linked to verified curriculum/syllabus identities.
- Represent prerequisite, part-of, example-of, related-to and misconception relationships with provenance.
- Add retrieval that combines topic identity, graph relationships and evidence quality.
- Test cross-topic transfer and retrieval precision against keyword-only and flat-context baselines.

### P2 — Introduce prediction as a measurable lifecycle

- Record predictions before observing outcomes.
- Store predicted outcome, horizon, context, confidence, model/version and eventual outcome.
- Evaluate calibration (Brier score or log loss where appropriate), error by subgroup/context, and drift.
- Update only the relevant estimate when outcome evidence is valid.
- Do not treat generated explanations as evidence of learning.

### P3 — Add selective attention and specialist coordination

- Define specialist capabilities as bounded modules with explicit input/output contracts.
- Route the smallest safe, useful computation based on task, relevance, uncertainty and resource budget.
- Add bounded recurrent refinement with a strict iteration/time budget and termination rule.
- Compare against a single-pass baseline; retain complexity only when it improves measured utility.

### P4 — Add consolidation and continual learning

- Separate episodic events from durable semantic/concept knowledge and temporary context.
- Consolidate only supported patterns; preserve source links and reversible history.
- Test replay, forgetting and distribution-shift behavior.
- Enforce memory budgets and deletion/retention policies.

## Required experiment discipline

For each proposed mechanism, record:

1. A falsifiable hypothesis.
2. A simple baseline.
3. A controlled test set and scenario definition.
4. Metrics selected before running the final evaluation.
5. Ablation results.
6. Failure cases and limitations.
7. Reproducible configuration and code revision.

Use synthetic data for early controlled tests, clearly labelled as synthetic. Validate later with consented, appropriately protected learner data. Do not infer stable cognitive traits or learning styles from sparse observations.

## Definition of done for the architecture audit

This initial audit is complete as a source-grounded inventory. The next engineering milestone is P0 verification followed by P1 concept/prerequisite representation. No production behavior is changed by this audit document.

## Research interpretation

Cortex inspiration is a design and research constraint, not a claim of biological equivalence. Hierarchy, specialization, recurrent feedback, distributed representation, plasticity, prediction, attention, consolidation and self-monitoring must each be translated into explicit computational mechanisms and tested. A feature does not qualify merely because it is labelled “Cortex.”
