# Legacy Account Deletion Foundation Reuse Audit

**Date:** 2026-12-20  
**Compared:** Historical draft PR #553 (feat/account-deletion-job-foundation, head 758800837a68e788b91f1a07670688118fb734be) against current PR #714 and the current live-schema audit.  
**Status:** Reuse assessment only. No historical code was merged or copied into production. No production writes were performed.

## Decision

Reuse selected lifecycle patterns from PR #553, but do not merge or transplant its cleanup implementation wholesale. The historical work is a useful engineering starting point, not a current executable deletion manifest.

## Reusable patterns, subject to current-schema tests

- A minimal request queue with a unique active request per account.
- Server-side recent-authentication validation from the signed Supabase JWT auth_time claim, never from client input.
- Opaque request IDs for status tracking after the account can no longer authenticate.
- Short, bounded worker leases with random lease tokens, expiry, attempt counts, retryable failure codes and stale-lease rejection.
- Storage cleanup through exact object keys and the Storage API, with shared past-papers explicitly excluded.
- Auth deletion as the final irreversible step, followed by queue completion/recovery.
- A fail-closed sync barrier while deletion is pending.

These are design patterns only. Each must be reconciled with the current schema, native clients, current auth/session helpers and the PR #714 advisory-lock deletion fence.

## Historical implementation defects or stale assumptions

1. **No integration with the new deletion fence.** The old request RPC creates a queue row but does not call freeze_account_for_deletion. It therefore does not stop exam submissions/outbox work under the new PR #714 contract.
2. **Cleanup inventory is stale.** Its preview and cleanup RPCs were authored against an earlier schema and omit newer user-linked tables/columns, including current account and institutional records. A successful old cleanup test does not prove current completeness.
3. **Over-broad cleanup assumptions.** The old cleanup RPC deletes or anonymises records based on a hard-coded list whose ownership and dependency semantics have not been revalidated against the current live catalog. It must not be treated as an approved deletion manifest.
4. **Published content handling is incomplete.** The old approach deletes lesson_library rows sourced from user lessons. The current retention policy requires evaluating suitable published resources for continued use, safe stewardship transfer and de-attribution instead of blanket removal.
5. **Teacher content is not safely resolved.** Current teacher_tutorials.author_id and teacher_tutorial_reviews.reviewer_id have non-null, cascade-sensitive ownership/attribution. The old cleanup does not establish a safe transfer/anonymisation path for these records.
6. **Community media needs reference-aware handling.** The old Storage manifest is a useful start but does not establish the complete current object-path, upload-code and retained-content reference graph. Exact object ownership and all references must be verified before removal.
7. **Dynamic trigger coverage needs redesign.** The historical migration installs a generic write-blocking trigger on every table matching broad identity-column name patterns. This needs a current explicit, reviewed table allowlist and tests for service-role bypass, shared writes, trigger recursion, and legitimate system jobs. Do not apply it unchanged.
8. **Auth request foreign-key semantics need review.** The old queue uses ON DELETE SET NULL as a completion signal. That is a useful ordering check, but it does not itself prove every cleanup stage completed. The worker must independently verify stage checkpoints and cleanup postconditions before deleting Auth.
9. **Worker activation controls must be preserved.** The old worker is gated by an explicit environment flag and secret. Keep the worker disabled until current-schema tests, provider/Storage checks, observability and an operational go/no-go are complete.

## Current-schema facts that invalidate blind reuse

- The live metadata refresh found 98 canonical identity-bearing columns across 95 public tables, including 13 such columns without a foreign key on that exact column.
- exam_logs.user_id is text, so UUID-only cleanup misses it.
- ai_usage_logs contains session identifiers and JSON request/response metadata, not just a user UUID.
- traction_events contains user, anonymous and session identifiers plus arbitrary JSON properties; clearing only user_id may not anonymise it.
- community_uploads combines contributor ownership, moderator attribution, file paths and resulting shared paper references.
- teacher_tutorials and review records require content-retention and attribution decisions, not ordinary personal-row deletion.
- teacher_learner_conversations has both teacher and learner identities; one participant leaving must not erase the other participant's records.

## Porting sequence

1. Build a new, versioned manifest from current live metadata, current migrations and current write paths. Each entry must state ownership, dependency order, action (delete, anonymise, retain, transfer or manual review), verification query and test fixture.
2. Add the request/lease schema and RPCs in a new migration, keeping all worker-only operations service-role-only. Do not grant a user-facing request RPC or freeze accounts until the complete worker path exists.
3. Integrate the request transaction with the PR #714 account advisory lock and freeze RPC. Make request creation plus freeze atomic; retries must return the same active request.
4. Add the server route using verified user identity, verified recent-auth claims and origin/bearer protections. Do not accept a target account ID.
5. Port the lease worker only after its cleanup manifest and stage checkpoints are complete. Storage failure or any unresolved ownership must block Auth deletion.
6. Test current production-shaped fixtures with two disposable accounts, overlapping school/community content, published resources, teacher/reviewer attribution, text-keyed IDs, AI/analytics metadata and Storage objects.
7. Verify Web and Android/native request and status flows; keep local cleanup owner-scoped and only after server-confirmed completion.
8. Keep the worker and UI disabled until all current-schema gates pass.

## Release boundary

PR #553 remains a historical draft and is not the source of truth. PR #714 remains a draft prerequisite. No production migration, account deletion, Storage removal, worker schedule or user-facing deletion control is authorised by this audit.
