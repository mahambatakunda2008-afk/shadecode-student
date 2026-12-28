# Feature-Level Offline Integration Inventory

Date: 2026-12-28
Baseline: PR #744 head `0a87ddb35632fd20fc81419d5ec8c61bd371086f`
Status: source inspection of the web client and API routes; no runtime or physical-device acceptance is claimed.

## Feature coverage matrix

| Feature | Local persistence / read path | Remote path | Current boundary and next verification |
|---|---|---|---|
| Tasks and subjects | `src/lib/local-first/tasks.ts`, `subjects.ts`, and `TasksLocalFirstV2.tsx` load IndexedDB first. Create, complete and delete operations mutate the local-first store before sync is requested. | `src/lib/offline/sync.ts` bridges task/subject operation-log entries to the revision-aware `/api/sync` relay. | This is the clearest end-to-end web pattern. Verify create/update/delete replay, account switching and server conflict behavior. |
| Timetable | `src/lib/local-first/timetable.ts`; the timetable page reads the local copy before online reads and saves through `saveLocalTimetable`. | The page has a dedicated reconnect handler using the authenticated `replace_own_timetable` RPC, then acknowledges pending timetable operations. | Timetable is not part of the generic relay. Test empty-server responses, RPC failure/retry, repeated reconnect and concurrent edits. |
| Study plan | `src/lib/local-first/study-plan.ts` stores a server-returned plan as a local read-through cache and stores progress snapshots in the local-first database. | `/api/study-plan` reads/generates the authenticated plan; `/api/study-plan/progress` validates ownership and merges progress through `merge_study_plan_progress`. | The inspected cache helper explicitly describes plan caching as not a queued server mutation. The reconnect handler now retries pending progress after checking the active account still owns the plan. |
| Study sessions / focus state | `src/lib/local-first/study-state.ts` stores active study state and completed session records locally. | No generic relay for `study_state` or `study_session` is enabled in `src/lib/offline/sync.ts`. | These records are device-local by design in the current relay contract. Decide whether cross-device history is required before adding a server contract. |
| Exam simulation attempts | `src/lib/local-first/exam-attempt.ts` persists attempts, answers, timing, flags, paper annotations and answer-booklet pages, with a durable server-revision/operation-ID sync envelope. `ExamAttemptLocalBridge.tsx` restores IndexedDB and legacy localStorage state and can seed a guaranteed offline paper. | Dedicated authenticated `GET/POST /api/exam-attempt-sync` routes call `get_my_exam_attempts` and the atomic `sync_exam_attempt_cas` RPC. Cloud restore only fills missing local slots; reconnect sync uses exact base revisions and idempotency IDs. Exam marking/submission remains on its separate queue. | The web CAS client now preserves newer edits during in-flight acknowledgements and stores conflicting cloud snapshots beside local work. The bridge presents explicit local/cloud recovery, and blocks keeping local over a submitted cloud attempt. The SQL migration is not applied to the connected project yet; no DB execution or two-device runtime acceptance is claimed. Deletion is still a local tombstone only, not a cloud delete. Native Android/Windows adapters remain outstanding. |
| Progress / XP / streaks / achievements | `src/lib/local-first/gamification.ts` provides local XP, streak and achievement primitives; XP accepts an idempotency key. Task completion awards XP locally. | The inspected task flow refreshes profile XP from Supabase, while the generic relay does not include XP, streak or achievement entities. `/api/achievements` reads and checks server-side unlocks. | Local XP is not yet evidence of cross-device reconciliation. Define the authoritative reward-event contract before syncing totals; totals must not be blindly overwritten or added twice. |
| Cortex learner memory | `src/lib/local-first/cortex-memory.ts` provides owner-scoped local read, save, server hydration and clear helpers. `persistCortexMemorySnapshot.ts` verifies the currently authenticated account before persisting any server snapshot. `CortexResearchPanel.tsx` calls it after a successful tutoring response; `CortexMemoryInsights.tsx` uses the same helper on refresh. | `/api/cortex` now attaches the committed database snapshot and `updated_at` version to successful CortexCore responses whenever the durable row is available. The `/api/cortex/memory` GET endpoint uses the same `memorySnapshot` envelope. This covers learn, practice and feedback API response types; client callers must use the shared persistence helper after receiving the response. | Pending local Cortex-memory operations are never overwritten by server hydration. Existing local record versions are retained so the store can reject older timestamps. The Learn research panel is wired; other client callers of practice/feedback response types should adopt the helper when present. No generic sync lane is added. |

## Implementation decisions

1. Do not add `study_state`, `study_session`, `exam_attempt`, XP, streak, achievement or Cortex-memory records to the generic task/subject/progress relay. Their ownership, payloads and conflict semantics differ.
2. Keep timetable on its dedicated RPC until it has a versioned, tested server contract compatible with the local operation log.
3. Keep exam attempt autosave local and exam submission in its dedicated idempotent queue.
4. Treat XP and achievements as reward events with stable idempotency keys and a server authority/reconciliation rule, not as a last-write-wins numeric snapshot.
5. Treat Cortex memory as a structured learner snapshot with explicit owner and version checks. Never overwrite a pending local mutation with a server snapshot.

## Next bounded implementation gate

Two concrete offline gaps have been addressed in this branch, with CI/runtime acceptance still pending:

- **Study-plan progress reconnect retry:** completion is persisted to IndexedDB before the POST, and failed requests retain the device copy. The reconnect listener retries the pending snapshot when connectivity returns, verifies the active account still owns the plan, and refreshes visible completion state.
- **Cortex memory client/server handoff:** server-side Cortex updates cannot write browser IndexedDB because the server has no `window`. The authenticated `/api/cortex/memory` route now returns the full memory snapshot, authenticated owner ID, and database update timestamp. `CortexMemoryInsights` checks the current Supabase user matches that owner before hydration. The local helper skips hydration when a matching local mutation is pending, retains the existing local version, and lets the local store compare timestamps to reject stale snapshots.

Focused tests were added for pending local mutation protection, cross-account record rejection, and preserving local record versions for timestamp comparison. These tests have not yet been executed in this environment. Do not treat source-level implementation as runtime or physical-device verification.

## Evidence reviewed

- `src/components/tasks/TasksLocalFirstV2.tsx`
- `src/lib/local-first/tasks.ts`, `timetable.ts`, `study-plan.ts`, `study-state.ts`, `exam-attempt.ts`, `exam-submission-queue.ts`, `gamification.ts`, `cortex-memory.ts`, `cortex-memory.test.ts`
- `src/components/CortexMemoryInsights.tsx`, `src/app/(app)/learn/CortexResearchPanel.tsx`, `src/lib/cortex/persist-memory-snapshot.ts` and its tests
- `src/app/(app)/timetable/page.tsx`
- `src/components/exam/ExamAttemptLocalBridge.tsx`
- `src/lib/offline/sync.ts`
- `src/app/api/study-plan/route.ts`, `src/app/api/study-plan/progress/route.ts`, `src/app/api/achievements/route.ts`, `src/app/api/cortex/memory/route.ts`
