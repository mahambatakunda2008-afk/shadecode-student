# Live Account-Deletion Schema Reconciliation

**Audit date:** 2026-12-21  
**Target:** Supabase project `shadecode-student` (`zczdtffwzkctkxwmvalb`)  
**Source:** Read-only live Postgres catalog queries and the draft account-deletion branch at the time of review.  
**Status:** Evidence update only. This file does not authorise production DDL, account freezes, deletion, or worker activation.

## Scope and method

- Confirmed the target Supabase project is `ACTIVE_HEALTHY`.
- Inspected public-schema table metadata and foreign-key constraints through the Supabase database metadata interface.
- Queried `pg_constraint`, `pg_class`, `pg_namespace`, `pg_attribute`, and `information_schema.columns` for foreign keys referencing `auth.users(id)` and identity-like column names.
- Queried only schema metadata for this reconciliation. No learner row values, feedback bodies, attendance notes, message bodies, or Storage object contents were read.
- The public schema currently exposes 138 tables in the metadata listing.
- This is a targeted name-pattern/FK reconciliation, not a complete personal-data inventory. It does not inspect JSON/text payload contents, every alternate identifier, every write path, local device stores, provider retention, backups, or every Storage object.

## Live production Auth foreign-key blockers

The following live production foreign keys still prevent a direct Auth user deletion or require an explicit neutralisation path:

| Table.column | Current live delete action | Draft branch treatment / remaining decision |
|---|---|---|
| `exam_results.user_id` | NO ACTION | Proposed CASCADE in `20261220320000_account_owned_exam_results_feedback_cascade.sql`; two-account contract workflow added. |
| `feedback.user_id` | NO ACTION | Proposed CASCADE in the same migration; raw free-text feedback is account-owned and should not be retained merely by nulling its owner. |
| `exam_question_topic_proposals.reviewer_id` | NO ACTION | Proposed SET NULL in `20261220310000_exam_question_proposal_reviewer_retention.sql`; proposal content/evidence remains a separate privacy review. |
| `school_announcements.author_id` | RESTRICT | Proposed nullable author reference, neutral label, and departure trigger in `20261220210000_announcement_author_deletion_retention.sql`. |
| `school_attendance_sessions.created_by, updated_by` | RESTRICT | Proposed nullable references and neutral labels/timestamps in `20261220200000_shared_school_record_deletion_retention.sql`. |
| `school_attendance_records.learner_id, marked_by` | RESTRICT | Proposed nullable references and neutral labels/timestamps in the same migration. The school-record retention period and lawful basis still require product/legal review. |
| `user_roles.assigned_by` | NO ACTION | Draft migration adds a departure trigger to null the assigner and preserve neutral attribution. Last-admin, institution-owner succession, and role-revocation behavior still require integration tests and policy review. |

The draft branch also adds the separate account-owned exam-results/raw-feedback migration. These are branch proposals only: the live production FK definitions above remain unchanged until an independently approved release.

## Identity-like columns without a direct Auth FK

The live name-pattern query identified the following public columns with no direct FK to `auth.users(id)`. These must be resolved by exact ownership/write-path review, not by a generic UUID sweep:

| Table.column | Live schema note | Required disposition |
|---|---|---|
| `curriculum_verification_events.reviewer_id` | UUID; no FK; event also references curriculum version/objective | Determine whether it is an Auth identity or a durable reviewer record; retain curriculum history without retaining an unnecessary identity. |
| `daily_focus.user_id` | UUID; unique; no FK | Confirm canonical owner semantics and delete only exact account rows. |
| `generated_course_drafts.user_id` | UUID; no FK; approval rows link by draft_id | Trace draft ownership, approval history, generated content and any published copies. |
| `generated_course_drafts.approved_by` | UUID; no FK | Determine reviewer identity semantics and neutralise only after review. |
| `generated_course_approvals.approved_by` | UUID; no FK; FK to draft_id | Trace reviewer identity and approval audit retention. |
| `insights_archive.user_id` | UUID; no FK | Inspect archived insight payloads, derived data, retention and exact ownership. |
| `learning_events.user_id` | UUID; no FK | Trace event producers, identifiers in payloads, and derived analytics before deletion. |
| `platform_channel_identities.user_id` | UUID; no FK; external_user_id is text | Exact unlink/deletion of the user's connected channel identity; inspect provider-side deletion/retention obligations. |
| `platform_channel_link_codes.user_id` | UUID; no FK | Revoke outstanding codes and remove exact account link state. |
| `platform_channel_message_receipts.user_id` | Nullable UUID; no FK; external_user_id is text | Remove exact account-linked receipts and inspect provider IDs/message metadata; do not sweep another external identity. |
| `revisions.user_id` | UUID; no FK | Confirm ownership and content references before deletion. |
| `topic_mastery.user_id` | UUID; no FK | Confirm learner ownership, downstream use and derived aggregates. |
| `user_careers.user_id` | UUID; no FK; separate career_id FK | Delete exact personal associations while retaining shared career catalogue rows. |
| `user_cortex.user_id` | UUID; unique; no FK | Confirm whether this is legacy Cortex state and preserve the existing rule against assigning unscoped memory to another account. |

### Indirect profile references

Several identity-like columns do not reference Auth directly but reference `public.profiles(id)`, whose primary key references `auth.users(id)` with CASCADE. The live catalog showed this pattern for `achievements.user_id`, `cortex_insights.user_id`, `exams.user_id`, `study_topics.user_id`, `subjects.user_id`, `tasks.user_id`, and `timetable.user_id`. This indirect FK path must be recorded in the ownership graph; it is not equivalent to having no FK. The exact parent/child deletion order and any shared subject/catalogue semantics still need tests.

## Important corrections to the earlier manifest baseline

1. The prior 95-table / 98-column baseline is explicitly marked provisional. The live query now finds additional identity-like columns and indirect profile-linked ownership that must be reconciled with it.
2. A direct Auth-FK inventory alone is insufficient. Several platform channel tables, learning/analytics tables and legacy Cortex tables have identity-like columns with no direct Auth FK.
3. A foreign key to `profiles(id)` is an indirect Auth dependency and must not be misclassified as ownerless.
4. The live schema currently contains restrictive school-record FKs. The draft branch proposes neutral attribution, but schema migration success does not settle school retention, child-data, safeguarding, or institutional governance.
5. The draft branch's successful PostgreSQL contract tests prove the isolated fixtures behave as specified; they do not prove that every production table, writer, external processor, or device-local copy is covered.

## Next gates

- Extend the manifest with the exact identity-like columns above and their full FK/trigger/write-path graph.
- Inspect the definitions and source writers for every no-FK identity column before designing exact deletion predicates.
- Add disposable two-account tests for platform-channel unlinking, legacy learning/analytics tables, generated-course draft/approval history, and indirect profile-linked records.
- Resolve school attendance/announcement retention and last-admin succession with explicit policy and integration tests.
- Reconcile JSON/text identifiers, external processors, Storage keys, device-local stores and backup retention.
- Keep the account-deletion worker manual-review-only and do not apply migrations to production until all gates and the separate release decision are satisfied.

**Safety record:** all production inspection for this update was read-only. No production migrations, account changes, Auth deletions, Storage operations, or worker activations were performed.


## 2026-12-21 follow-up: live row and Storage ownership evidence

A second read-only pass used the live `pg_constraint` catalog (rather than relying only on the earlier information-schema join) to enumerate direct references to `auth.users`. It confirms the following account-deletion blockers and dispositions remain present in production:

- `exam_results.user_id` and `feedback.user_id`: NO ACTION.
- `exam_question_topic_proposals.reviewer_id` and `user_roles.assigned_by`: NO ACTION.
- `school_announcements.author_id`, `school_attendance_records.learner_id/marked_by`, and `school_attendance_sessions.created_by/updated_by`: RESTRICT.
- Several other Auth references already use CASCADE or SET NULL; these still require ownership/retention verification but do not block the Auth row on their own.

### Current row counts for restrictive / no-action records

| Table | Rows observed | Interpretation |
|---|---:|---|
| `exam_results` | 52 | Existing account-owned exam history; proposed account-owned cascade needs exact two-account integration coverage. |
| `feedback` | 8 | Existing raw feedback; proposed account-owned cascade removes personal free text rather than retaining it ownerless. |
| `school_announcements` | 0 | Schema blocker exists, but no current rows in this table at audit time. |
| `school_attendance_records` | 0 | Schema blocker exists, but no current rows in this table at audit time. |
| `school_attendance_sessions` | 0 | Schema blocker exists, but no current rows in this table at audit time. |
| `teacher_invites` | 0 | Related invite table currently empty. |
| `exam_question_topic_proposals` | 0 | Reviewer FK exists, but no current proposals. |
| `user_roles` | 1 | One row exists; its `assigned_by` is NULL, so it does not currently hold a departing-user reference. Last-admin/role succession is still a policy and integration concern. |

These counts are a point-in-time production snapshot, not a retention policy or a guarantee that the tables will remain empty.

### Storage ownership finding

The live `storage.objects` metadata query found 58 objects in bucket `past-papers`. All 58 have both `owner` and `owner_id` NULL. They are therefore not safely attributable to an account through those Storage ownership fields. Treat this bucket as shared/unowned content until object paths, upload records, application references, and bucket policy establish exact ownership. Do not delete these objects as part of a user-account sweep.

The Storage catalog exposes both UUID `owner` and text `owner_id` fields. Any future cleanup must account for both, version/delete-marker behavior, object paths and external references, and must run only against exact account-owned keys after a disposable two-account test. This audit did not read object contents or delete any objects.

### Identity-column scan expansion

A broader live scan found additional identity-like columns beyond the original provisional manifest, including:
- learning/Cortex: `academic_contexts.user_id`, `cortex_events.user_id`, `cortex_generation_jobs.user_id`, `cortex_memory.user_id`, `daily_focus.user_id`, `learning_events.user_id`, `learning_signals.user_id`, `lesson_activity_events.user_id`, `lesson_notes.user_id`, `lesson_quiz_attempts.user_id`, `topic_mastery.user_id`;
- exam/assessment: `exam_completion_outbox.user_id`, `exam_logs.user_id` (text, not UUID), `exam_mastery_projection_ledger.user_id`, `exam_result_questions.user_id`, `exam_submission_ledger.user_id`, `native_exam_attempts.user_id`, `native_exam_papers.user_id`, `paper_learning_attempts.user_id`, `paper_learning_sessions.user_id`, `user_question_attempts.user_id`;
- platform/school: `platform_group_members.user_id`, `platform_institution_members.user_id`, `platform_user_relationships.created_by`, `school_announcement_recipients.user_id`, `school_announcements.author_id`, `school_attendance_sessions.created_by`, `teacher_learner_conversations.teacher_id`, `teacher_tutorial_reviews.reviewer_id`, `teacher_tutorials.author_id`;
- generated content/projects: `generated_lessons.user_id`, `projects.user_id`, `project_evidence.user_id`, `project_milestones.user_id`, `user_careers.user_id`, `user_saved_questions.user_id`;
- operations/telemetry: `ai_usage_logs.user_id`, `app_notifications.user_id`, `export_logs.user_id`, `push_device_tokens.user_id`, `recommendation_cache_versions.user_id`, `traction_events.user_id`.

This is not a complete exhaustive list of every matching column; the full query output also included many additional account-scoped tables. It is a discovery list requiring FK, trigger, write-path, and payload review. In particular, do not assume every UUID or text value named `user_id` is a direct Auth ID without tracing its writer and semantics.

**Safety:** this follow-up used catalog and aggregate-count queries only. No row contents, object contents, DDL, account state, Auth users, or Storage objects were modified.


## 2026-12-21 follow-up: Storage policy and text identity checks

A further read-only catalog pass refined the earlier Storage and identity findings.

### `past-papers` bucket policy and object layout

- The bucket is private (`public = false`).
- The only `storage.objects` policy observed for this bucket is an authenticated-read policy constrained to `bucket_id = 'past-papers'` and `auth.role() = 'authenticated'`.
- No insert, update, or delete policy for `past-papers` was present in the inspected `storage.objects` policy list.
- All 58 objects remain ownerless in Storage metadata (`owner` and `owner_id` both NULL).
- The object paths are curriculum/paper identifiers, not account-prefixed paths: 52 are under `9708/`, 2 under `9618/`, 2 under `9702/`, 1 under `0580/`, and 1 under `9709/`.

This supports treating the existing bucket as shared past-paper content, not user-owned uploads. It does not prove copyright/licensing status, the original uploader, or whether any other external copy exists. Do not remove these objects during account deletion. The app's object-key references and any ingestion/admin process still need source-code tracing.

### `exam_logs.user_id` is text and currently empty

The live table definition reports `exam_logs.user_id` as NOT NULL text, with no rows currently present. The count query therefore found zero rows and zero distinct IDs. It is not a UUID-typed Auth FK. Do not add a guessed UUID cast or generic deletion predicate. Before any future writes are introduced, trace the writer and decide whether this field is an Auth UUID serialized as text, a legacy identifier, or another namespace. If it begins receiving data, deletion tests must cover its exact string representation and any identifiers embedded in `prompt`, `exam_text`, or `source` without logging those contents.

### Trigger scan note

The inspected trigger/function catalog returned the two Auth-user creation triggers (`handle_new_user`, `handle_new_user_profile`) and application triggers for native lesson changes and teacher-tutorial transitions. No Auth-user DELETE trigger was returned by this targeted scan. This is not proof that no deletion side effects exist: cascades, application workers, Edge Functions, scheduled jobs, and external processors are separate paths and remain in scope for the full audit.

**Safety:** these findings came from schema metadata, Storage metadata, and aggregate counts only. No Storage object was read or changed, no user row was read or changed, and no production DDL or account operation was performed.


## 2026-12-21 follow-up: no-FK learning and integration tables

A read-only pass checked table definitions, RLS policies, aggregate row counts, and database function bodies for the selected no-direct-Auth-FK tables.

### Point-in-time row counts and ownership evidence

| Table | Rows | Ownership evidence / disposition |
|---|---:|---|
| `learning_events` | 2 | Both rows have non-NULL `user_id`; two distinct owners; every owner matched both `auth.users` and `profiles`. Account-owned learning history; exact-owner deletion needs a two-account contract. |
| `topic_mastery` | 6 | All rows have non-NULL `user_id`; three distinct owners; every row's owner matched `auth.users` and `profiles`. Account-owned derived learner state; delete exact owner's projections and associated ledgers, not shared curriculum topics. |
| `daily_focus` | 0 | No current rows. UUID owner, no FK; RLS enabled with owner-scoped SELECT policy. |
| `generated_course_drafts` | 0 | No current drafts. UUID owner and nullable `approved_by`, no FK; RLS enabled with owner/admin read, owner insert, admin moderation. JSONB draft/result/moderation payloads may contain personal data when populated. |
| `generated_course_approvals` | 0 | No current approvals. `approved_by` is NOT NULL UUID with no FK; draft_id cascades from draft. Admin-only policies. Reviewer attribution needs a neutralisation policy if approvals must outlive a draft owner's erasure. |
| `platform_channel_identities` | 0 | No current links. UUID owner and external text identity, no FK; RLS enabled with deny-public-Data-API policy. Future deletion must unlink the exact platform identity and consider provider-side revocation/deletion. |
| `platform_channel_link_codes` | 0 | No current codes. UUID owner, no FK; deny-public-Data-API policy. Exact-owner code revocation/removal is required. |
| `platform_channel_message_receipts` | 0 | No current receipts. Nullable UUID owner plus external IDs and response text; no FK; deny-public-Data-API policy. Exact account-linked receipts and message metadata need a retention/deletion rule. |
| `insights_archive` | 0 | No current rows. Nullable UUID owner, no FK; deny-public-Data-API policy. Content/metadata may contain derived personal data. |
| `user_cortex` | 0 | No current rows. UUID owner, no FK; owner-scoped SELECT policy. Preserve the existing rule that legacy unscoped memory is never attributed to a newly active account. |
| `exam_logs` | 0 | Text owner identifier, no FK; deny-public-Data-API policy. See the preceding section; no assumptions about UUID representation. |

The two populated no-FK tables are not anonymous aggregates: every observed owner maps to an existing Auth user and profile. This is strong point-in-time ownership evidence, but it does not establish all future writer paths or guarantee that every derived table has the same identity semantics.

### Writer/function evidence

The live database function source scan found:
- `record_exam_completion_analytics` inserts `learning_events` with the supplied `p_user_id`; the native exam completion function supplies its user ID to this function.
- `complete_lesson_quiz_attempt` and `complete_learner_baseline_attempt` call the canonical Cortex event pipeline and topic-mastery projection functions.
- `project_canonical_learning_observation` and `project_exam_topic_mastery` write `topic_mastery` using the explicit `p_user_id` argument and use user-scoped advisory locks / ledger keys.
- No matching database function or trigger body was found for the selected `platform_channel_*` or `generated_course_*` tables in this targeted source scan. Their writers may be in Edge Functions, application code, or external workers and remain untraced.

### Deletion design consequences

1. Add `learning_events` and `topic_mastery` to the exact-owner deletion manifest, with disposable two-account tests proving that account A's rows and associated projection ledgers are removed while account B's remain.
2. Keep shared curriculum/catalogue rows untouched. A mastery row is personal derived state; a curriculum topic is shared reference content.
3. Generated-course drafts are currently empty, but when populated their JSONB fields require account-owned deletion. Approval rows need a separate reviewer-attribution decision and tests; do not blindly retain raw reviewer UUIDs or delete shared moderation history without a policy.
4. Platform-channel tables are currently empty. Before enabling account erasure for these integrations, trace every Edge Function/webhook/worker and define exact unlink plus external-provider revocation behavior. Empty production tables do not prove that the integration can never receive data.
5. This targeted pass does not inspect row contents, JSON payload values, provider data, or client-local copies.

**Safety:** all production queries were read-only metadata, function-source, or aggregate-count queries. No user IDs or row payloads were emitted, and no production records, schema, or integrations were changed.


## 2026-12-21 follow-up: Cortex event and projection ledger ownership

The canonical learning pipeline was traced one level deeper to distinguish tables requiring explicit owner deletion from tables already removed by the Auth cascade.

| Table | Live rows | Direct Auth FK | Delete action | Erasure treatment |
|---|---:|---|---|---|
| `cortex_events` | 5,045 | `user_id` | CASCADE | Auth deletion removes the row. Its JSONB `data` is part of the same account-owned event and is not an independent shared asset. |
| `cortex_memory` | 5 | `user_id` | CASCADE | Auth deletion removes the account's derived memory. Do not export or reassign it to another account. |
| `canonical_learning_projection_ledger` | 0 | `user_id` | CASCADE | Auth deletion removes idempotency/projection ledger rows. |
| `exam_mastery_projection_ledger` | 1 | `user_id` | CASCADE | Auth deletion removes the account's exam projection ledger. |
| `topic_mastery` | 6 | No direct FK | None | Must be explicitly removed by exact `user_id`; it is personal derived learning state. |
| `learning_events` | 2 | No direct FK | None | Must be explicitly removed by exact `user_id`; it is account-owned learning history. |

The live `insert_canonical_cortex_event(p_user_id, p_event)` function checks that `auth.uid()` is non-NULL and exactly equals `p_user_id` before inserting into `cortex_events`. It writes the same user ID into the row's indexed owner column and embeds the event payload in `data`. This gives a strong ownership invariant for events created through that function. The table's Auth FK independently provides cascade cleanup.

The projection functions use the explicit user ID in their row predicates and ledger keys. The two projection ledgers have Auth-user CASCADE FKs, while `topic_mastery` does not. Therefore the deletion worker must explicitly delete `topic_mastery` and `learning_events` for the target account before Auth deletion; the FK-backed event, memory and ledger tables should be verified to cascade in the disposable database contract rather than redundantly swept by broad predicates.

### Test implications

- Add a two-account contract where each account has canonical events, Cortex memory, learning events, topic mastery, and both projection-ledger types.
- Delete account A in the disposable database and assert all A-owned rows disappear, all B-owned rows remain, and no event payload is reassigned.
- Assert the Auth FK cascade removes `cortex_events`, `cortex_memory`, and both ledgers, while the worker's explicit exact-owner phase removes `learning_events` and `topic_mastery`.
- Keep the legacy unscoped Cortex-memory rule: never infer an owner from whichever account is currently signed in.

**Safety:** schema, function definitions, and aggregate counts only; no event payloads, memory contents, user identifiers, or production rows were modified or emitted.


## 2026-12-21 follow-up: application writer trace for WhatsApp and generated courses

The branch source tree was inspected to trace actual writers for the previously empty platform-channel and generated-course tables. This resolves part of the earlier "writer not found" uncertainty.

### WhatsApp channel identity and link-code writers

Relevant code paths:
- `src/app/api/account/whatsapp/link-code/route.ts` authenticates with the server Supabase client and derives `user.id`; it creates a link code through `createWhatsAppLinkCode`.
- `src/lib/platform/channel-link-codes.ts` writes `platform_channel_link_codes.user_id`, channel, role, a SHA-256 code digest, expiry and usage state. Creating a new code marks previous unused codes for that same user/channel as used. Consuming a code selects its owner, then marks it used in a separate update.
- `src/app/api/webhooks/whatsapp/route.ts` verifies the Meta webhook signature, claims a message receipt, consumes a link code, and calls `linkChannelIdentity`.
- `src/lib/platform/channel-identity-store.ts` writes `platform_channel_identities`. User unlink currently changes active rows to status `unlinked`; it does not erase the external ID or metadata.
- `src/app/api/account/whatsapp/status/route.ts` exposes the authenticated account's status and invokes the status-only unlink operation.
- `src/lib/channels/whatsapp/message-receipts.ts` writes receipt IDs, external user/message IDs, phone-number IDs, response text, delivery state and lease timestamps.

### Important receipt ownership gap

The webhook inserts a `platform_channel_message_receipts` row before resolving the channel identity, and the insert does not populate `user_id`. The subsequent completion/delivery updates do not populate it either. Thus ordinary linked-user message receipts can remain with `user_id IS NULL`, even though they contain the external WhatsApp user ID, external message ID and response text. A deletion process that filters receipts only by `user_id = account_id` would miss these rows.

Before account deletion can be enabled, the receipt writer must persist a verified internal owner ID after identity resolution, or the deletion manifest must use an exact, verified external identity mapping and remove/redact all matching receipts. The latter must be designed carefully for shared/rotated external identities and message deduplication. Never use a broad phone-number or channel-wide delete.

### Ingress/freeze race

The inspected link-code route, webhook, code-consumption flow and identity upsert do not call the account-deletion lifecycle/write-barrier functions. Link-code consumption and identity upsert are separate operations. A valid webhook retry could therefore consume a still-valid code or recreate a channel identity while an account-deletion freeze is being established unless an additional shared lifecycle lock/fence is added. The manual-review-only deletion worker remains essential; do not enable destructive execution until webhook ingress, link-code creation/consumption, receipt claims/updates and identity upserts are fenced and race-tested against account freeze.

User unlink currently only marks an identity `unlinked`. That is a reversible connection-state transition, not erasure: `external_user_id`, role and metadata remain in the row. The erasure policy must decide whether to delete the exact identity row and its link codes, and must remove or minimise associated receipts while preserving only explicitly approved operational evidence.

### Generated-course writer trace

- `src/lib/cortex/generateCourse.ts` authenticates the supplied bearer token with Supabase Auth and derives `user.id`.
- `generateCourseDraft` inserts the generated JSONB course into `generated_course_drafts` with that exact `user_id`, along with moderation issues. It also updates `user_profiles.last_course_generated_at`.
- `generateCourseForUser` persists the generated lessons to `learn_lessons`, creates/resolves an account-owned `subjects` row, writes lesson prerequisites and upserts `learning_paths`.
- `src/app/api/learn/route.ts` has a separate `course_save` path that writes `subjects`, `learn_lessons`, `lesson_prerequisites`, and `learning_paths` under the authenticated `user.id`.
- The inspected application source did not contain a writer for `generated_course_approvals`; the live DB function/trigger source scan also found no writer. Treat it as a legacy or externally operated approval table until its producer is identified. Its `approved_by` UUID remains a no-FK reviewer identifier.

Generated drafts are account-owned and should be removed by exact `user_id`, including the draft, result, moderation issues and error payload. The generated lessons and related learning path are separate account-owned records and must be handled by their own manifest entries. If a departing account appears only as approver on another user's draft/approval, preserve the other user's draft and neutralise the reviewer reference only under an approved audit policy.

### New preconditions and tests

1. Persist a verified internal owner on each message receipt as soon as the identity is resolved, and test the current null-owner path. For legacy null-owner receipts, build a safe exact-key reconciliation from `channel + external_user_id` to a verified identity; ambiguous matches must stop for manual review.
2. Add a shared account lifecycle barrier to WhatsApp link-code creation, consumption, identity upsert/unlink, receipt claim and receipt state transitions. Test a webhook arriving concurrently with freeze and a delayed retry after freeze.
3. Add exact two-account tests for link-code revocation, identity erasure, null-owner receipt cleanup, response-text removal and preservation of the other account's external identity/receipts.
4. Add a generated-course test proving A's draft and generated lessons are erased while B's draft and lessons survive. Add an approver-only fixture where A's reviewer ID is neutralised without deleting B's draft.
5. Trace and document the actual writer for `generated_course_approvals` before deciding whether it is unused legacy schema or an active external moderation workflow.

**Safety:** only repository source and schema/function metadata were inspected. No WhatsApp provider calls, link/unlink actions, messages, generated course rows, production schema, or account data were changed.


## 2026-12-21 correction: database triggers provide the draft-branch ingress fence

The preceding application-writer trace correctly noted that the WhatsApp route handlers do not themselves call the account lifecycle RPC. However, the draft branch's `20261220280000_account_deletion_database_write_barrier.sql` adds database triggers that intercept the service-role writes. This is an important correction: the source branch does include a proposed database-level fence for these integrations.

The draft migration:
- Attaches the standard account write-barrier trigger to `platform_channel_identities`, `platform_channel_link_codes`, and `generated_course_drafts`. These triggers acquire the same per-account advisory lock as account freeze and reject writes for a frozen account.
- Adds a dedicated `platform_channel_message_receipts` trigger. On insert, or on the first update of an ownerless receipt, it resolves an active channel identity by exact `channel + external_user_id`, assigns the verified internal `user_id`, acquires the same lifecycle lock, and rejects a frozen owner. It also blocks later owner reassignment.
- Adds reviewer-identity lifecycle triggers for `generated_course_drafts.approved_by` and `generated_course_approvals.approved_by`, and transaction-scoped retention permits for neutralising a departing reviewer without deleting another user's draft.
- Adds an Auth-user departure trigger that removes exact-owner receipts, channel identities, link codes and generated-course drafts, then neutralises reviewer attribution on retained drafts/approval records.

This is a source-branch design, **not a live production guarantee**. The migration has not been applied to production, and the worker remains manual-review-only. The account-erasure release gate must require the migration and all dependent worker code to ship together.

### Remaining receipt and integration edge cases

- Existing receipts with NULL `user_id` cannot be reliably mapped if there is no matching active identity. The current production aggregate count for `platform_channel_message_receipts` is zero, but a future migration must still define a manual-review path for ambiguous legacy rows.
- Once a channel identity is unlinked or deleted, later messages from that external identity should not be silently attached to the former account. Their retention and response behavior must be defined separately.
- The special receipt trigger must be covered by a real two-account PostgreSQL contract: active identity A gets owner A at insert; A's frozen state rejects insert/update; B remains unaffected; a link-command receipt created before identity linking gains A only when the same verified external identity becomes active; a null/unlinked external identity stays ownerless.
- Generated-course tests must prove the draft insert is blocked for frozen A, A's own draft is deleted, B's draft survives, and A's reviewer attribution is neutralised on B's retained draft/approval without changing other fields.
- `generateCourseDraft` currently catches and logs draft-persistence failures, then continues returning the generated draft; its later profile timestamp update is also best-effort. A frozen-account rejection can therefore surface as a successful generation response even though persistence was blocked. This is not a deletion bypass, but the client response should distinguish an unpersisted preview from a saved draft, and generation should stop early for a frozen account before incurring provider work.

**Correction boundary:** the earlier "Ingress/freeze race" paragraph should be read as identifying the missing explicit route-level check; the draft SQL trigger design addresses the database-write race for these tables if deployed and correctly tested. It does not yet prove every webhook side effect or external provider action is fenced.


### Contract coverage gap confirmed

The branch's current SQL test inventory contains no dedicated account-deletion contract for WhatsApp channel identity/link codes/message receipts or generated-course drafts/approvals. The existing `account_deletion_shared_record_retention.test.sql` covers teacher-learner conversations/messages and school attendance retention only. The shared-record test and fixture contain no channel or generated-course cases.

Therefore the database triggers described above are proposed but not yet verified by a focused regression contract. Add a dedicated disposable PostgreSQL workflow that applies the real database-write-barrier migration and exercises:
- account A and B each with an active WhatsApp identity and link code;
- a receipt inserted before linking, then completed after identity resolution;
- a receipt inserted for an already-linked identity;
- a receipt with no active identity (remains ownerless);
- account A frozen while a webhook attempts receipt insert/update, link-code consumption, or identity upsert;
- exact deletion of A's identity, codes and owned receipts while B's remain;
- account A's generated draft deletion, account B's draft retention, and A's reviewer attribution neutralisation on B's draft and approval record;
- replayed webhook and stale link-code attempts after freeze.

Until that contract passes on the exact current PR head, the WhatsApp/generated-course database fence is an implementation proposal, not verified release evidence.


## 2026-12-21 correction: existing write-barrier contract already covers channel and generated-course database paths

A subsequent full inspection of `supabase/tests/account_deletion_write_barrier.test.sql` and its fixture found that the earlier "Contract coverage gap confirmed" statement was too broad and is superseded by this correction.

The existing `account-deletion-write-barrier` workflow applies the real `20261220280000_account_deletion_database_write_barrier.sql` migration to its disposable fixture and runs a 702-line SQL contract. That contract already:
- inserts account A and B WhatsApp identities and link codes;
- inserts a receipt for an active identity and asserts its internal `user_id` is populated;
- inserts an ownerless receipt before identity linking, then links the external identity and updates the receipt, asserting ownership is resolved to the correct account;
- leaves a receipt from an unlinked external identity ownerless;
- freezes A and verifies late writes to channel identities, link codes, and message receipts are rejected;
- seeds A and B generated-course drafts and approval records;
- verifies frozen-account generated draft/approval writes are rejected;
- deletes A through the Auth-user trigger and asserts A's identity, link code, receipt, and private draft/approval are removed; B's channel records and draft survive; and A's reviewer attribution on B's retained draft/approval is neutralised.

Therefore, **database-level trigger coverage exists** for these integration tables; it is not accurate to say there is no SQL contract. The test is part of the general database write-barrier contract, rather than a separate channel-only workflow.

Remaining gaps are narrower:
1. The SQL contract tests the database trigger behavior, not the full signed WhatsApp webhook and provider-delivery route end to end.
2. The generic advisory-lock concurrency test exercises a direct task write racing freeze, not a WhatsApp webhook/link-code/receipt operation racing freeze.
3. It does not call the real `consumeWhatsAppLinkCode` function or Meta webhook replay path; application-level retries and provider-side side effects still need integration coverage.
4. The draft persistence function swallows database insert failures and may return a generated preview even when the draft was not persisted. That is a UX/operational correctness issue, not an erasure bypass.

The earlier missing-test recommendation should now be read as a request for additional route-level and channel-specific concurrency coverage, not a claim that the SQL trigger contract is absent.

**Safety:** this correction is based on inspection of the repository's existing fixture, SQL contract, migration and workflow only. No production state was changed.
