# Cortex Learning Signals in Student

## Status

Student now has a read-only consumer for the ShadeCode-owned Cortex Learning Signal Engine. It does not create another learning-event stream and does not replace the existing mastery reducer.

## Data path

```text
Existing canonical LearningEvent
        |
        v
learningEventToObservation
        |
        | rejects unscored, aggregate-only, self-assessed,
        | unsupported and topic-less events
        v
analyseVerifiedLearningEvents
        |
        v
ShadeCode Cortex Learning Signal Engine v1
        |
        v
Explainable local report (estimate, uncertainty, trend, review suggestion)
```

The consumer imports only Student's canonical event type and the existing `learningEventToObservation` trust filter. It deduplicates repeated event IDs and refuses to combine events from multiple learners. Student's 0..100 evidence/confidence scales are normalized to the engine's 0..1 input scale.

### Skill identity

The adapter prefers `LearningEvent.curriculumTopicKey` as the engine's `skillId` when the key is non-empty and no longer than 80 characters. It retains the observed `topicId` as the display label. Legacy events without a usable curriculum key fall back to `topicId`. This is a compatibility bridge, not proof that every producer currently supplies curriculum keys. Producers should populate the canonical key consistently across learning events before cross-syllabus or cross-subject comparisons are treated as reliable.

## Authority and privacy boundary

- The canonical event stream remains the source of learning evidence.
- The existing Student mastery reducer remains authoritative for mastery state.
- This report is a read-only analytical view. It must not write `topic_mastery`, mutate canonical events, emit new events, or feed its estimate back into the mastery reducer.
- No account identifier, student name, school or raw answer is sent to the engine.
- The engine itself performs no network requests and no persistence.
- Callers should provide only the current learner's already-authorized canonical events.

## Engine provenance and synchronization

The vendored runtime module is byte-for-byte sourced from `shadecode-cortex/src/intelligence/learning-signal-engine.mjs` at commit:

`c4352a5897a73745c2ae94178ce72f383342bbdf949c43b7b286085ec77fd334`

The Cortex repository is the canonical source. When the engine changes, update the vendored module and its declaration together, record the new source commit here, and run both repositories' test suites. Keep the runtime module platform-neutral so Android and Windows can consume the same contract through their respective native adapters.

## Tests

`src/lib/intelligence/cortexLearningSignals.test.ts` covers trusted-event filtering, percentage normalization, canonical curriculum-key preference and legacy fallback, duplicate replay, cross-learner isolation, input immutability and empty evidence.
