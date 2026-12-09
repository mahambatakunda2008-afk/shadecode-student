# Student baseline assessment: Slice 4A durable attempt storage

Date: 2026-12-09

## Delivered

- Added `learner_baseline_attempts`, a dedicated attempt store separate from lesson quizzes.
- Each attempt is owned by one authenticated Supabase user and tied to a learner subject row. Curriculum version and syllabus identity are retained as explicit nullable fields; the system must not infer them.
- The server-owned immutable `item_set` snapshot is separate from learner `responses`. Answer keys must never be selected into learner-facing responses.
- Attempts have explicit `in_progress`, `completed`, and `abandoned` states, a monotonically increasing revision, timestamps, and a result slot.
- Direct table access is revoked from public, anonymous, and authenticated roles. Trusted server code uses service role. Learners can only checkpoint through the owner-checked `save_learner_baseline_response` RPC.
- Each response operation has a stable UUID and is recorded in `learner_baseline_response_operations`. Replaying the same operation is idempotent; reusing its ID with different content is rejected. A replay of an older operation cannot overwrite a later response.
- The RPC locks the attempt, checks ownership and editable state, verifies the question ID occurs exactly once in the immutable item set, validates the selected option and optional confidence, and writes the response plus revision in one transaction.
- Added `POST /api/learner/baseline/response`, which validates the bearer token against Supabase Auth and invokes the learner-scoped RPC. It does not accept or return answer keys.
- Added `GET /api/learner/baseline/attempt/[attemptId]` for owner-scoped recovery after refresh/restart. It filters private answer-key, explanation, and marking fields from the immutable item snapshot and returns the learner's saved responses.

## Important boundaries

- This is a persistence foundation, not a student-facing diagnostic yet.
- No attempt-creation or resume/list endpoint has been added yet. The trusted server must generate and validate the item set, then create the attempt using service role.
- No completion/grading RPC has been added yet. Completion must grade against the server-owned snapshot, freeze the attempt, and write Cortex evidence atomically.
- No client-side IndexedDB checkpoint/replay integration has been added yet. The endpoint is online-only until the UI persists each answer locally before sending it and drains pending operations on reconnect.
- The migration has been committed to the repository but has not been confirmed applied to the production Supabase database.
- No test, typecheck, lint, build, or deployment pass is claimed for this slice.

## Next implementation order

1. Add trusted attempt creation and owner-only resume endpoints. Return public question fields only, never answer keys.
2. Add client IndexedDB checkpointing keyed by authenticated user ID + attempt ID. Persist before network calls; queue stable operation IDs and replay in order. Do not use a browser session, cookie, or local-storage hint as learner identity.
3. Add atomic completion/grading that validates all required responses, freezes the attempt, writes a single durable result, and emits per-question Cortex events only where the item has verified curriculum mapping.
4. Add tests for ownership, item membership, duplicate IDs, idempotent replay, out-of-order replay, completed-attempt immutability, offline restart recovery, and evidence projection.
5. Verify production migration state before enabling the feature.

## Safety of learning evidence

An unanswered or unsampled topic remains unobserved. A bounded baseline snapshot is not a whole-subject grade. Topic-level evidence may be projected only from an exact verified syllabus/topic mapping. Do not turn unverified item content into objective-level mastery.

## Production database status (2026-12-09)

The first two migrations were applied to the active `shadecode-student` Supabase project: `create_learner_baseline_attempts` and `baseline_response_idempotency`. The completion migration was subsequently applied as `complete_learner_baseline_attempt`. Live catalog checks confirm both tables and both RPCs exist, RLS is enabled on both tables, anonymous execution is denied, authenticated execution is granted only to the owner-checking RPCs, and authenticated users have no direct SELECT access to attempt rows. The service role can create attempt rows.
