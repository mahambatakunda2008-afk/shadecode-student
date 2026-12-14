# Workspace migration matrix

- Date: 2026-12-14
- Branch: infra/netlify-staging
- Status: planning and safety classification; no legacy records migrated

## Rules

1. A workspace ID is not proof that an account-owned record belongs to that learner. Migration needs an explicit source-owner-to-workspace decision.
2. Copy first, verify counts and payloads, then mark the copy as migrated. Never delete or reassign the source during the first pass.
3. Keep sync operations, conflicts, and Lamport/device metadata intact until a separate translation design exists. A record-only copy is not a complete sync migration.
4. Large lesson content, PDFs, images, and downloaded assets remain in IndexedDB/Cache Storage or a dedicated blob store. SQLite should hold structured learner state and metadata, not absorb large binaries by default.
5. Workspace backups currently cover SQLite workspace records and selected workspace-scoped localStorage recovery keys. They do not yet cover legacy IndexedDB, operation history, or binary attachments. Do not bulk-migrate those domains yet.

## Domain disposition

| Domain | Current source | Workspace status | Safe next action |
| --- | --- | --- | --- |
| Learn selection draft | learn:last-request in workspace SQLite; scoped localStorage fallback | Workspace-owned | Already additive. Include both copies in encrypted backup; preserve the unscoped legacy key only under the existing single-workspace rule. |
| Lesson notes | notesByUser in shadecode-offline, plus lesson-page recovery snapshots | Workspace mirror exists | Build a read-only inventory by verified owner and lesson ID. Compare timestamps/content with the workspace note before any promotion. Preserve every source copy. |
| Lesson progress | shadecode-local-first.records plus operation log; workspace mirror and localStorage fallback | Workspace mirror exists | Treat the operation log as part of the source. Reconcile pending operations and server revisions before considering the workspace copy canonical. |
| Quiz attempt checkpoint | study_state/account-keyed localStorage plus workspace mirror/fallback | Workspace mirror exists | Add two-workspace guest/reload tests and validate checkpoint/result ordering. Do not confuse attempts with downloaded quiz content. |
| Quiz attempt results | study_state/account-keyed localStorage plus workspace mirror/fallback | Workspace mirror exists | Preserve every attempt ID and completed timestamp. Do not overwrite attempts when restoring or changing active workspaces. |
| Downloaded lesson content | lessonsByUser in shadecode-offline | Not migrated | Keep as a content cache. Audit ownership and asset references; migrate metadata only if needed, not lesson bodies or binaries by default. |
| Downloaded quiz content | quizzesByUser in shadecode-offline | Not migrated | Keep separate from quiz attempts. Audit cache validity and ownership before adding workspace-aware access. |
| Tasks | tasksByUser in shadecode-offline | Not migrated | Implement workspace-aware task CRUD first, then an explicit per-owner copy with count and field parity checks. |
| Subjects | subjectsByUser in shadecode-offline | Not migrated | Resolve the source of truth with the curriculum/profile model before copying; avoid duplicate or conflicting subject catalogs. |
| Generic local-first records | records in shadecode-local-first | Not migrated wholesale | Inventory each entity, userId, entityId, deletedAt, syncVersion, and payload shape. Migrate only approved entity types with an explicit owner mapping. |
| Operations and conflicts | operations, conflicts, and meta in shadecode-local-first | Not migrated | Design an operation-log translation and backup format first. Do not discard sequence, Lamport, conflict, or acknowledgement state. |
| Bare-ID student records | records and mutations in shadecode-student | Not migrated | Audit every caller and payload. No owner field means no automatic multi-learner migration. |
| Papers and binary assets | Download manager, IndexedDB/Cache Storage and other asset paths | Not migrated | Keep out of SQLite record payloads. Define file backup/restore and ownership separately. |

## Migration gates

A domain is eligible for a migration prototype only when all are true:

- The source owner can be established without guessing or using a workspace ID as account proof.
- The source schema and all callers are inventoried.
- The workspace destination is isolated by composite (owner_id, id) keys.
- The import is idempotent and non-destructive.
- Source and destination counts and field-level payloads can be compared.
- Interrupted migration can resume without duplicate records or lost writes.
- The encrypted backup includes the domain's required data and recovery metadata.
- Tests cover two workspaces, sign-out, account switching, reload, browser restart, OPFS failure, and rollback.

## Immediate implementation order

1. A read-only owner-scoped inventory helper counts lessons, notes, quizzes, legacy progress, tasks, subjects, local-first records, operations, pending operations, and conflicts without returning payloads or mutating data. Its caller must supply the intended source owner; it does not authenticate that owner. A count-only dry-run planner now classifies owner-mapping blocks, sync-state blocks, count mismatches, and count matches that still require payload comparison. It never authorizes migration. Do not copy yet.
2. Extend workspace backup to include the approved legacy data and operation metadata only after a format/version decision. Keep the current .scbackup format backwards compatible.
3. Add a per-domain import ledger and dry-run report with source count, destination count, skipped/conflicting count, and a hash or field-level comparison.
4. Pilot one low-risk, user-confirmed domain. Keep source rows unchanged and allow rollback by switching back to the old repository.
5. Expand only after browser and native-client parity evidence.

## Current boundary

The Learn draft, lesson notes, lesson progress, and quiz attempts have additive workspace mirrors. They are not a bulk migration and do not replace legacy account-owned storage or cloud sync. Tasks, subjects, downloaded lesson/quiz content, operation history, conflicts, and bare-ID records remain outside the workspace migration.
