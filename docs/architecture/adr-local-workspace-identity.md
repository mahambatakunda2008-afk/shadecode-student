# ADR: Local workspace identity and account identity

- Status: Accepted for implementation planning
- Date: 2026-12-13
- Scope: Shadecode Student local-first storage, browser and native clients

## Context

The current local-first layer uses one `userId` field for several different concepts:

- the learner's authenticated Supabase account;
- the owner key for IndexedDB records, operations, and conflicts;
- the identity used by local progress helpers and backup bundles.

The current `getLocalLearnerId()` implementation returns the remembered account ID when one exists, and otherwise returns a device-scoped ID. That means its result changes meaning depending on authentication state. It is not a safe canonical workspace identity and must not be used as proof of remote ownership.

The current `LocalFirstStore` also rejects mutations without an authenticated `userId`. That prevents a genuinely provider-independent guest workspace even though IndexedDB itself is local.

## Decision

Keep these identities separate and explicit:

1. **Device ID**: identifies an installation/browser profile for operation sequencing and diagnostics. It is not a learner or account.
2. **Workspace ID**: opaque, locally generated identifier for one isolated local data partition. It is stable across reloads and independent of network or authentication.
3. **Learner profile ID**: identifies a learner profile within the local application. A device may contain multiple learner profiles/workspaces.
4. **Account ID**: the verified remote identity returned by the authentication provider. It is used only for authenticated cloud ownership and server authorization.

Local storage ownership must use a workspace-scoped key, not an account ID masquerading as a local ID. Remote sync requests must separately carry verified account credentials and must never trust a client-supplied workspace or device ID as authorization.

## Required behavior

- A guest can create and use a local workspace without Supabase configuration or internet access.
- Multiple learners sharing one device must have separate workspaces and must not see one another's records, operations, conflicts, or backups by default.
- Signing in must not silently merge a guest workspace into an account workspace. Offer an explicit, reviewable import/merge flow after account authentication.
- Signing out must not delete local data. It should detach the current authenticated account session while preserving the local workspace and its data.
- Switching accounts must not expose the previous account's local partition. A deliberate account/workspace selection is required.
- Cloud sync is an optional transport. The server authorizes account ownership from verified credentials, not from local IDs.
- Backups must identify their workspace and optionally a verified account association, but restore must require an explicit destination and collision review.
- Existing account-keyed records must remain readable during migration. Never rewrite ownership or clear old records until a verified backup and idempotent migration are complete.

## Migration sequence

1. Inventory every caller of `getLocalLearnerId()`, `rememberActiveUser()`, `LocalFirstStore`, and the sync relay. Classify each call as device, workspace, learner, or account identity.
2. Add explicit typed identity APIs while retaining the existing APIs as deprecated compatibility shims.
3. Add workspace metadata and learner-to-workspace selection without changing existing record ownership.
4. Introduce a versioned, idempotent migration that copies existing account-keyed local data into the authenticated learner's selected workspace only after identity confirmation. Preserve source records and operation history.
5. Update local repositories to accept workspace ownership independently of cloud account identity.
6. Update sync adapters to translate workspace-owned changes into authenticated account-scoped requests. Never send a workspace ID as an authorization claim.
7. Add multi-learner isolation, guest/offline mutation, sign-out retention, account-switch, backup/restore, interrupted-migration, and legacy-compatibility tests.
8. Retire legacy account-keyed local ownership only after migration coverage and recovery tests pass.

## Explicit non-goals

- Do not replace all IndexedDB storage in one migration.
- Do not treat a device ID as a user identity.
- Do not infer that two workspaces belong to the same person because they share an account email, browser, or device.
- Do not make local storage dependent on Supabase availability.
- Do not perform destructive cleanup during sign-out or migration.

## Acceptance criteria

- Guest workspace creation, reads, writes, and reload persistence work with all Supabase environment variables absent.
- Two learner workspaces on one browser cannot read or mutate each other's records.
- Account sign-in, sign-out, and switching do not change local ownership implicitly.
- Server sync rejects unauthenticated or cross-account operations regardless of client-supplied IDs.
- Existing records survive upgrade and can be restored from a verified backup.
