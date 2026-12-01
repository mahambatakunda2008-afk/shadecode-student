# Cortex learner-context integration audit

Audit date: 2026-12-01  
Scope: authenticated learner context resolution and the primary `/api/cortex` tutoring path.

## Existing authoritative sources

| Concern | Current source | Notes |
|---|---|---|
| Authenticated identity | Supabase Auth in `resolveAuthenticatedCortexStudentContext` | The resolver accepts no user ID. A bearer token is verified with `auth.getUser(token)`; otherwise the server session is verified. |
| Academic profile declaration | `profiles` | Board, qualification, syllabus code and year are declarations only; the context correctly marks them `verified: false`. |
| Durable coarse memory | `cortex_memory` | Streak, subject aggregates, study totals and last-topic/practice summaries. Not topic mastery. |
| Topic-level learning projection | `topic_mastery` | User-scoped and syllabus-partitioned. Placeholder values are nulled when attempts are zero. |
| Curriculum objective progress | `learner_curriculum_objective_progress` | Read only for one exact verified `curriculum_versions` identity and user. |
| Mistake/retrieval/review evidence | `cortex_events` | Resolver scopes by authenticated user and selected syllabus; legacy events without syllabus are excluded. Derived patterns require topic/attempt metadata. |
| Mastery transition | `src/lib/cortex/learningState.ts` + `src/lib/intelligence/masteryTransition.ts` | One shared projection path. Initial 50 values are placeholders until exposure exists. |

## Verified flow

1. `POST /api/cortex` obtains the authenticated user through `getUserIdFromRequest`.
2. The route rejects a body user ID that differs from the authenticated identity.
3. It resolves curriculum server-side using the authenticated identity and requested subject.
4. It extracts the bearer token and passes the verified user ID, token and resolved curriculum to `CortexCore`.
5. The `learn` path calls `resolveAuthenticatedCortexStudentContext` with the resolved syllabus and curriculum identity.
6. The resolver verifies the token/session again, derives its own user ID, and applies that identity to profile, memory, topic, event and objective queries.
7. The resulting context is passed to `generateTutoringResponse` as `studentContext`.

## Integration gap confirmed

The durable context is currently consumed by the primary `learn` tutoring path only in the inspected `CortexCore` flow. The generic `practice` and `exam` cases do not resolve or pass this context. They also correctly avoid recording client-supplied reference-answer matches or unverified exam payloads as mastery evidence.

The `learn` path catches context-resolution failures and continues with `studentContext: null`. This is a deliberate availability fallback, but it means the learner receives no explicit distinction between “no evidence exists” and “evidence could not be read” unless the tutor itself surfaces that distinction. The error is logged server-side.

The snapshot built by `buildSnapshot` still uses the coarse memory model and curriculum state. It should not be treated as a substitute for the richer evidence context.

## Safety properties to preserve

- Never accept a client-supplied user ID as the authority for learner-context reads.
- Never blend topic, objective or event evidence across syllabus versions.
- Never interpret zero attempts or placeholder defaults as measured mastery.
- Never infer a specific misconception from a wrong answer without stable marking metadata.
- Never promote client-side exact-match practice or unverified exam payloads into canonical mastery evidence.
- Keep tutoring usable when optional context or AI providers are unavailable, while preserving an explicit unavailable state for observability and downstream decisions.

## Next implementation slice

1. Inspect all consumers of `studentContext` and the tutor prompt/decision code before changing its contract.
2. Introduce an explicit context-resolution outcome at the `CortexCore` boundary (available, insufficient evidence, unavailable) without changing the underlying stores.
3. Thread the same typed context into practice and exam workflows only where those workflows have authenticated, syllabus-bound evidence; do not turn unverified payloads into learning evidence.
4. Add focused tests for failed reads versus empty evidence, user isolation, exact syllabus partitioning, and the null-context fallback.
5. Only then implement deterministic next-best-action selection from eligible evidence, with transparent reasons and cooldowns.

No database schema or production data was changed in this audit.
