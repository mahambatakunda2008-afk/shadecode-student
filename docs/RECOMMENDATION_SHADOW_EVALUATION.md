# Recommendation Shadow Evaluation

## Purpose

Compare Student's existing revision recommendations with ShadeCode Cortex Learning Signals before considering any future integration. This is an evaluation instrument, not a replacement recommendation engine.

## Boundary

- Existing Student recommendations remain the learner-facing and authoritative stream.
- Cortex candidates are derived only from the verified, topic-linked, scored canonical learning events accepted by `learningEventToObservation`.
- The evaluator is a pure function. It performs no network request, database write, telemetry emission, assignment, mastery update, or model training.
- It does not change `topic_mastery`, the Student mastery reducer, study plans, grades, or assigned work.
- It does not decide which stream is better.

## Comparison method

`evaluateRecommendationShadow(existingRecommendations, cortexReport)` compares only Student recommendations with `type: "revision"` against Cortex skill labels. Lesson, exam-practice and general study-action items are excluded because they are different recommendation domains.

Matching uses exact normalized display-label identity. It does not compare ephemeral Student recommendation IDs or generated weak-area UUIDs, and it does not infer semantic similarity from different wording.

The output contains:
- counts for the comparable revision and Cortex streams;
- exact normalized label matches;
- Student-only revision titles;
- Cortex-only candidates;
- a descriptive overlap ratio, or `null` when both streams are empty;
- explicit interpretation limitations.

## Important limitations

Student currently exposes display labels rather than stable curriculum topic keys in its recommendation contract. Label matching is therefore a conservative temporary bridge, not canonical identity. A future integration should carry a stable `curriculumTopicKey` end-to-end through canonical events, mastery evidence, weak-area computation and recommendation output before claiming reliable cross-engine agreement.

A low overlap ratio is not evidence that either engine is wrong. The streams may use different topic vocabularies, recommendation types, priorities, and time horizons. This evaluator does not measure learning outcomes, recommendation quality, fairness, or causal impact. It is not yet wired into a production route or telemetry pipeline; callers must explicitly supply both streams.

## Validation

Run the focused tests with:

```bash
npx vitest run src/lib/intelligence/recommendationShadowEvaluation.test.ts
```

Do not enable automatic recommendation substitution based on these comparisons. A later experiment requires a separately reviewed measurement design, explicit privacy boundaries, sufficient evidence, and learner-facing controls.
