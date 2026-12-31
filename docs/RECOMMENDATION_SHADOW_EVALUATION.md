# Recommendation Shadow Evaluation

## Purpose

Compare the existing Student recommendation stream with ShadeCode Cortex Learning Signals before considering any future integration. This is an evaluation instrument, not a replacement recommendation engine.

## Boundary

- Existing Student recommendations remain the learner-facing and authoritative stream.
- Cortex candidates are derived only from the verified, topic-linked, scored canonical learning events accepted by `learningEventToObservation`.
- The evaluator is a pure function. It performs no network request, database write, telemetry emission, assignment, mastery update, or model training.
- It does not change `topic_mastery`, the Student mastery reducer, study plans, grades, or assigned work.
- It does not decide which stream is better.

## Comparison method

`evaluateRecommendationShadow(existing, cortexReport)` compares normalized existing recommendation titles against Cortex skill IDs. Only exact normalized matches count as overlap. This conservative first pass intentionally avoids claiming semantic equivalence from similar wording.

The output contains:
- counts for each stream;
- exact identity matches;
- existing-only titles;
- Cortex-only candidates;
- a descriptive overlap ratio, or `null` when both streams are empty;
- explicit interpretation limitations.

## Important limitations

A low overlap ratio is not evidence that either engine is wrong. The streams may use different topic vocabularies, recommendation types, priorities, and time horizons. This evaluator does not measure learning outcomes, recommendation quality, fairness, or causal impact. It is not yet wired into a production route or telemetry pipeline; callers must explicitly supply both streams.

## Validation

Run the focused tests with:

```bash
npx vitest run src/lib/intelligence/recommendationShadowEvaluation.test.ts
```

Do not enable automatic recommendation substitution based on these comparisons. A later experiment requires a separately reviewed measurement design, explicit privacy boundaries, sufficient evidence, and learner-facing controls.
