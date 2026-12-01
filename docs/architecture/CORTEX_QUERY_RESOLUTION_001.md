# CORTEX Query Resolution 001

## Purpose
Add a deterministic, offline concept-resolution stage before graph traversal. It is separate from learner mastery, event persistence, and graph mutation.

## Mechanism
- Candidate documents are verified graph nodes only.
- Candidate scoring uses transparent lexical coverage of labels/descriptions and a small label-coverage bonus.
- Optional domain and curriculum-reference filters prevent accidental cross-syllabus conflation.
- Stable concept IDs remain distinct even when labels match.
- A minimum score and top-candidate margin gate resolution. Weak evidence abstains; close candidates return ambiguous.
- Results expose matched terms and heuristic scores for inspection.

## Scientific and engineering limits
Scores are ranking heuristics, not calibrated probabilities or measures of understanding. The resolver does not infer synonymy beyond shared tokens, does not create concepts, and does not establish curriculum equivalence. It performs no network/model calls and has no dependency on learner data.

## Validation
Vitest cases cover strong matching, duplicate labels across domains, curriculum filtering, unrelated-query abstention, empty input, exclusion of unverified nodes, deterministic ordering, and explicit threshold abstention. These are test specifications until the repository test runner executes them.

## Integration boundary
This module is not yet wired into Student flows or graph retrieval. Integrate only after the resolver is evaluated on a larger independently labelled query set, including misspellings, synonyms, ambiguous wording, and cross-syllabus cases.
