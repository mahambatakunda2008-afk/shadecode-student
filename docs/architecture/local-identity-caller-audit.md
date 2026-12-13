# Local identity caller audit

- Date: 2026-12-13
- Scope: staging branch identity and first Learn workflow integration
- Status: targeted audit completed; whole-repository identity replacement is not approved

## Identity classes

| Identity | Intended meaning | Current implementation |
| --- | --- | --- |
| Device ID | Browser/app installation identity for sequencing and diagnostics | IndexedDB metadata in `shadecode-local-first`; also a separate `shadecode:device-id` helper exists |
| Workspace ID | Stable local partition, independent of account and device | `workspaceIdentity.ts` creates `workspace:<uuid>` and stores a registry in localStorage |
| Learner profile ID | A learner profile selected inside the app | Not yet consistently represented as a distinct ID |
| Account ID | Verified Supabase user identity | Supabase session user ID; used by cloud APIs and account-owned sync |
| Legacy local owner ID | Existing IndexedDB owner key retained for compatibility | `getLocalLearnerId()` currently returns remembered account ID first, otherwise a `device:<uuid>` ID |

## Confirmed caller paths

### Identity and application shell

- `src/lib/local-first/identity.ts`
  - `rememberActiveUser()` stores the last verified account ID.
  - `getRememberedUserId()` reads it.
  - `clearRememberedUser()` removes only that remembered account key.
  - `getLocalLearnerId()` is transitional: it returns the remembered account ID when present, otherwise a device-scoped ID. Its comment currently overstates its independence from account identity.
- `src/contexts/UserContext.tsx`
  - Uses remembered identity or `getLocalLearnerId()` to restore local access.
  - When no session is available, it currently constructs a Supabase `User`-shaped object from that local ID for legacy app-shell compatibility. This is not a verified session and must never be passed to server authorization.
  - A verified session calls `rememberActiveUser(session.user.id)`.
  - Explicit `SIGNED_OUT` clears the remembered account ID and app profile state. It does not call `localFirstStore.clearUser()`.
- `src/app/(app)/layout.tsx`
  - Explicit sign-out clears the remembered account key and private route caches. It does not delete the local-first database.
- `src/lib/offline/resolveUser.ts`
  - Prefers a verified Supabase session, otherwise returns the remembered local identity for device-local access. The result carries a source marker.
- `src/lib/offline/queueOwner.ts`
  - Uses the verified session user online; only accepts remembered identity while offline. This is a local queue-owner decision, not server authorization.

### Learn

- `src/app/(app)/learn/LearnPrefillGuard.tsx` and `LearnPageResilient.tsx`
  - Use `getLocalLearnerId()` to locate the existing cached learner profile and owner-keyed offline lessons.
  - `offlineStorage.getAllLessons()`, `getProgress()`, and pending lesson-sync lookups are keyed by this legacy local owner ID.
  - The online load path replaces the active owner with the verified session user ID before making authenticated requests.
- The new Learn draft workflow now reads/writes `learn:last-request` through `localWorkspaceStore`, using the active `workspace:<uuid>` identity. Its localStorage fallback is workspace-scoped. The old unscoped key is read/promoted only when exactly one workspace exists, and is written for rollback compatibility only in that single-workspace case.
- This draft is the first live app workflow using the workspace repository. Lesson bodies, notes, quiz attempts, and progress have not been migrated to SQLite.

### Existing data repositories

- `LocalFirstStore` and `LocalFirstDB` still require a non-empty `userId` for mutations, progress, hydration, and conflict ownership. Records, operations, and conflicts are keyed by that owner field.
- `offlineStorage` has separate owner-keyed stores for lessons, notes, quizzes, progress, tasks, and subjects. Its legacy owner field is named `userId` or `ownerUserId`, not workspace ID.
- `educationProfile.ts`, `subjects.ts`, `tasks.ts`, and `lesson-cache.ts` are account/legacy-owner keyed and still require `userId`.
- `backup.ts` uses account/user ID in the remote backup path. It is not yet a portable workspace backup.
- `offline/sync.ts` checks connectivity and Supabase configuration, then requires a verified session before remote sync. Local workspace IDs must never be substituted for account IDs in this path.

## Safety boundaries

1. Do not globally replace `userId` with `workspaceId`. Existing persisted rows, operation history, IndexedDB indexes, sync contracts, and backup bundles depend on current ownership semantics.
2. Do not treat a device ID, workspace ID, cached profile, or synthetic app-shell user as proof of account ownership.
3. Do not merge a guest workspace with a signed-in account automatically.
4. Do not clear old account-keyed or device-keyed records during sign-out, account switching, or migration.
5. Do not connect the workspace database to lesson/progress repositories until backup, restore, idempotent migration, cross-workspace isolation, and rollback checks cover those data types.
6. Keep the Learn draft's workspace-scoped fallback and any eligible single-workspace legacy localStorage copy until a future versioned migration explicitly retires them. Never use the unscoped legacy key to initialize one of multiple workspaces.

## Next implementation sequence

1. Introduce a typed local identity resolver with distinct `deviceId`, `workspaceId`, `learnerProfileId`, and optional verified `accountId` fields. Keep existing APIs as compatibility shims.
2. Remove the ambiguous `getLocalLearnerId()` contract from new code; retain it only for legacy IndexedDB reads until those records are migrated.
3. Make one small learner-data repository workspace-aware, with a versioned record envelope and owner checks, then test guest create/read/update/reload and two-workspace isolation.
4. Add export/import and interrupted-migration recovery before moving existing lesson, note, quiz, task, subject, or progress data.
5. Translate workspace-owned operations to account-owned sync only after authentication. Server authorization continues to use verified Supabase credentials.

## Verification status

- Workspace identity unit tests and the SQLite/OPFS Chromium persistence/isolation/lock tests have passed in prior CI runs.
- Learn draft persistence has been added with unit tests; its CI run is pending at the time of this audit.
- Existing IndexedDB records and account ownership have not been migrated or deleted.
- The browser app has not yet been verified against this new Learn draft integration on Netlify or native Android.
