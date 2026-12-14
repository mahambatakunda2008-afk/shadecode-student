# Native local workspace foundation

Status: implemented on `infra/native-workspace-foundation`, Android build verification pending.

## Identity boundaries

The native app now distinguishes:

- **Device installation:** the Android app's local installation context.
- **Local workspace:** an opaque `workspace:<uuid>` partition created without sign-in or network access.
- **Authenticated account:** the verified remote account from the session provider.

A workspace ID is never an account ID, and a local workspace does not prove remote ownership. Guest and signed-in workspaces are selected separately. Each authenticated account has a local mapping to its own workspace, while signed-out use returns to the guest workspace. Signing in or out does not automatically merge, relabel, or delete workspace data.

## Storage layout

- DataStore keeps the guest active workspace ID, a small registry of local workspace summaries, and hashed account-to-workspace mappings. A signed-in account gets its own local workspace; a guest workspace is not silently reused after sign-in, and switching accounts selects a different workspace.
- Each workspace receives its own Room database file. The filename is derived from a SHA-256 digest of the workspace ID, not from the raw ID.
- Room schema version 7 adds workspace metadata and workspace-scoped JSON records with composite key `(workspaceId, recordId)`.
- Account-scoped Room databases retain their existing naming and data. The new workspace database path is separate.
- Workspace record writes validate identity, record/entity lengths, timestamp, JSON container shape, and a 10 MiB per-record ceiling.
- Workspace creation is serialized within the app process to avoid creating duplicate guest workspaces during concurrent first access.

## First adopted feature: Virtual Lab notebook

New practical measurements are written to the active local workspace and remain available offline. The previous account-scoped Virtual Lab notebook is still readable as a separate, read-only legacy section for the currently signed-in account.

There is deliberately no automatic import from the old account notebook into the new workspace. That import needs an explicit ownership decision and a verified backup. The legacy entries are not deleted or rewritten.

## Migration safety

Room migration 6 to 7 only creates the new workspace tables and indexes. It does not update, copy, reassign, or delete existing subject, lesson, progress, exam-attempt, or pending-sync rows.

The workspace record table is a foundation, not a claim that every native feature has migrated. Existing account-scoped repositories remain in place until each domain has an ownership map, parity checks, backup, and rollback coverage.

## Not yet implemented

- Encrypted native workspace export/import.
- A user-facing workspace switcher and restore flow.
- Explicit migration review for legacy account-scoped records.
- Workspace adoption by Learn, lesson notes, exam attempts, tasks, and study plans.
- Real-device verification across multiple Android users/profiles and low-storage conditions.

Do not treat the local workspace database as a cloud backup. App uninstall/device loss can still remove local-only data until export/import is implemented.
