# Feature-Level Offline Integration Inventory

Date: 2026-12-27
Baseline: PR #744 head `0a87ddb35632fd20fc81419d5ec8c61bd371086f`
Status: source inspection of the web client and API routes; no runtime or physical-device acceptance is claimed.

## Feature coverage matrix

| Feature | Local persistence / read path | Remote path | Current boundary and next verification |
|---|---|---|---|
| Tasks and subjects | `src/lib/local-first/tasks.ts`, `subjects.ts`, and `TasksLocalFirstV2.tsx` load IndexedDB first. Create, complete and delete operations mutate the local-first store before sync is requested. | `src/lib/offline/sync.ts` bridges task/subject operation-log entries to the revision-aware `/api/sync` relay. | This is the clearest end-to-end web pattern. Verify create/update/delete replay, account switching and server conflict behavior. |
| Timetable | `src/lib/local-first/timetable.ts`; the timetable page reads the local copy before online reads and saves through `saveLocalTimetable`. | The page has a dedicated reconnect handler using the authenticated `replace_own_timetable` RPC, then acknowledges pending timetable operations. | Timetable is not part of the generic relay. Test empty-server responses, RPC failure/retry, repeated reconnect and concurrent edits. |
| Study plan | `src/lib/local-first/study-plan.ts` stores a server-returned plan as a local read-through cache and stores progress snapshots in the local-first database. | `/api/study-plan` reads/generates the authenticated plan; `/api/study-plan/progress` validates ownership and merges progress through `merge_study_plan_progress`. | The inspected cache helper explicitly describes plan caching as not a queued server mutation. Confirm every page call site persists progress before network writes and preserves it on failure. |
| Study sessions / focus state | `src/lib/local-first/study-state.ts` stores active study state and completed session records locally. | No generic relay for `study_state` or `study_session` is enabled in `src/lib/offline/sync.ts`. | These records are device-local by design in the current relay contract. Decide whether cross-device history is required before adding a server contract. |
| Exam simulation attempts | `src/lib/local-first/exam-attempt.ts` persists attempts, answers, timing, flags, paper annotations and answer-booklet pages. `ExamAttemptLocalBridge.tsx` restores IndexedDB and legacy localStorage state and can seed a guaranteed offline paper. | Submission uses the dedicated `exam-submission-queue.ts` lane and authenticated foreground/reconnect retry. | Attempt recovery and submission are separate concerns. Preserve immutable paper provenance and never send incomplete active attempts as final submissions. Test force-close recovery and duplicate submission idempotency. |
| Progress / XP / streaks / achievements | `src/lib/local-first/gamification.ts` provides local XP, streak and achievement primitives; XP accepts an idempotency key. Task completion awards XP locally. | The inspected task flow refreshes profile XP from Supabase, while the generic relay does not include XP, streak or achievement entities. `/api/achievements` reads and checks server-side unlocks. | Local XP is not yet evidence of cross-device reconciliation. Define the authoritative reward-event contract before syncing totals; totals must not be blindly overwritten or added twice. |
| Cortex learner memory | `src/lib/local-first/cortex-memory.ts` provides owner-scoped local read, save, server hydration and clear helpers. | `/api/cortex/memory` is the server route; the inspected offline sync relay does not include memory snapshots. | The helper's existence alone does not prove all memory writers call it. Audit call sites and merge semantics before treating memory as fully offline-first. |

## Implementation decisions

1. Do not add `study_state`, `study_session`, `exam_attempt`, XP, streak, achievement or Cortex-memory records to the generic task/subject/progress relay. Their ownership, payloads and conflict semantics differ.
2. Keep timetable on its dedicated RPC until it has a versioned, tested server contract compatible with the local operation log.
3. Keep exam attempt autosave local and exam submission in its dedicated idempotent queue.
4. Treat XP and achievements as reward events with stable idempotency keys and a server authority/reconciliation rule, not as a last-write-wins numeric snapshot.
5. Treat Cortex memory as a structured learner snapshot with explicit merge/version semantics. Do not overwrite newer local learning evidence with a stale server hydration.

## Next bounded implementation gate

The source audit identified and addressed one concrete gap, and exposed a separate Cortex integration boundary:

- **Study-plan progress reconnect retry:** completion is persisted to IndexedDB before the POST, and failed requests retain the device copy. Previously, the component only retried during initial load or another completion. The reconnect listener now retries the pending snapshot when connectivity returns, verifies the active account still owns the plan, and refreshes the visible completion state. This change is in `ExperienceStudyPlan.tsx`; automated CI has not yet run for this commit.
- **Cortex memory execution boundary:** `CortexCore` calls `updateMemory` from the server-side Cortex flow. The current `memory.ts` local persistence helpers intentionally require `window`, so those server-side updates cannot write to browser IndexedDB. Existing unit tests cover browser-side local fallback and local-before-network writes, but they do not prove that server-originated memory updates reach the device. This needs an explicit client acknowledgement/snapshot handoff or a separate authenticated client persistence step. Do not pretend the existing helper makes all Cortex memory mutations offline-first.

Do not add a generic sync lane until the client/server memory contract and conflict semantics are explicit.

## Evidence reviewed

- `src/components/tasks/TasksLocalFirstV2.tsx`
- `src/lib/local-first/tasks.ts`, `timetable.ts`, `study-plan.ts`, `study-state.ts`, `exam-attempt.ts`, `exam-submission-queue.ts`, `gamification.ts`, `cortex-memory.ts`
- `src/app/(app)/timetable/page.tsx`
- `src/components/exam/ExamAttemptLocalBridge.tsx`
- `src/lib/offline/sync.ts`
- `src/app/api/study-plan/route.ts`, `src/app/api/study-plan/progress/route.ts`, `src/app/api/achievements/route.ts`

