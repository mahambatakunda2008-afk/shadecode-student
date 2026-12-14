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
- This draft remains the first workspace-owned Learn selection record. Lesson notes are now mirrored into the active workspace by `workspaceLessonNotes.ts`; the lesson page still keeps its existing device/account recovery and cloud-sync paths. The workspace copy is additive, not a migration.

### Existing data repositories

- `LocalFirstStore` and `LocalFirstDB` still require a non-empty `userId` for mutations, progress, hydration, and conflict ownership. Records, operations, and conflicts are keyed by that owner field.
- `offlineStorage` has separate owner-keyed stores for lessons, notes, quizzes, progress, tasks, and subjects. Its legacy owner field is named `userId` or `ownerUserId`, not workspace ID.
- Lesson completion is now also written through `workspaceLessonProgress.ts` under the active workspace. Its payload is validated and mirrored to a workspace-scoped localStorage recovery key if OPFS is unavailable. Restore merges local workspace and pending account progress monotonically so stale copies cannot reduce the recorded percentage. Existing account-owned progress and sync remain in place.
- Quiz attempt checkpoints and completed results are now mirrored through `quizAttemptCheckpoint.ts` into the active workspace, with workspace-scoped localStorage recovery. Legacy account/device quiz history is promoted only when there is at most one workspace; multiple workspaces do not import unowned legacy attempts.
- `educationProfile.ts`, `subjects.ts`, `tasks.ts`, and `lesson-cache.ts` are account/legacy-owner keyed and still require `userId`.
- `offline/storage.ts` now exposes a read-only `getMigrationInventory(userId)` report. It counts owner-scoped offline stores and local-first records/operations/conflicts without returning payloads or copying data. The caller must provide the intended source owner; the helper does not authenticate it.
- `backup.ts` still uses account/user ID in the remote backup path. The separate `workspaceBackup.ts` exports active-workspace SQLite records plus recognized workspace-scoped localStorage recovery copies to an encrypted `.scbackup` file and restores into a new workspace. It does not include legacy IndexedDB or cloud/account records.
- SQLite schema version 2 uses a composite `(owner_id, id)` primary key so identical record IDs can coexist in different workspaces. The version-one table is copied transactionally during upgrade.
- `offline/sync.ts` checks connectivity and Supabase configuration, then requires a verified session before remote sync. Local workspace IDs must never be substituted for account IDs in this path.

## Safety boundaries

1. Do not globally replace `userId` with `workspaceId`. Existing persisted rows, operation history, IndexedDB indexes, sync contracts, and backup bundles depend on current ownership semantics.
2. Do not treat a device ID, workspace ID, cached profile, or synthetic app-shell user as proof of account ownership.
3. Do not merge a guest workspace with a signed-in account automatically.
4. Do not clear old account-keyed or device-keyed records during sign-out, account switching, or migration.
5. Do not make workspace storage the sole copy of lesson/progress data, retire existing repositories, or migrate existing records until portable backup, restore, idempotent migration, cross-workspace isolation, and rollback checks cover those data types.
6. Keep the Learn draft's workspace-scoped fallback and any eligible single-workspace legacy localStorage copy until a future versioned migration explicitly retires them. Never use the unscoped legacy key to initialize one of multiple workspaces.

## Next implementation sequence

1. Keep the typed resolver additive while legacy callers continue to use their compatibility APIs.
2. Extend the additive workspace mirrors to quiz checkpoints/results, then test guest create/read/update/reload and two-workspace isolation. Keep existing account-owned records and sync contracts intact.
3. Add export/import and interrupted-migration recovery before moving existing lesson, note, quiz, task, subject, or progress data.
4. Translate workspace-owned operations to account-owned sync only after authentication. Server authorization continues to use verified Supabase credentials.

## Typed identity resolver (staging)

- `src/lib/local-first/identityContext.ts` exposes `resolveLocalIdentity()` and returns four separate fields: `deviceId`, `workspaceId`, `learnerProfileId`, and `accountId`.
- Device ID is read from the existing IndexedDB metadata through `localFirstStore.deviceId()`; if unavailable, the resolver returns `null` instead of fabricating a replacement.
- Workspace ID comes from the local workspace registry. Learner profile ID is an optional local pointer. Account ID is only the remembered account hint, not proof of authentication.
- `rememberActiveLearnerProfile()` stores or clears only the learner-profile pointer. It does not alter workspace data or account identity.
- The resolver is exported from the local-first package. Legacy `getLocalLearnerId()` remains unchanged for existing callers.

## Verification status

- Workspace identity unit tests and the SQLite/OPFS Chromium persistence/isolation/lock tests passed in CI run `49140437984`.
- The complete Learn draft workspace-isolation change passed typecheck, lint, unit tests, build, and real-browser SQLite/OPFS tests in that run.
- The typed identity resolver and its tests have been committed; their CI runs `49156087333` and `49156090661` were queued at the time of this update.
- Existing IndexedDB records and account ownership have not been migrated or deleted.
- Notes integration passed typecheck, lint, unit tests, build, and Chromium SQLite/OPFS tests in CI run `49248322161`.
- The workspace lesson-progress repository and initial tests passed the full pipeline in CI run `49248397529`; the Learn-page completion integration passed the full pipeline in run `49248492036` and the monotonic-merge update passed typecheck, lint, unit tests, build, and Chromium/OPFS tests in run `49248573024`.
- Workspace progress also has a localStorage recovery lane keyed by the active workspace. The additional fallback and validation tests are running in CI runs `49248724760`, `49248741800`, and `49248758040`.
- These are additive workspace copies, not a migration. Existing account/device-owned records have not been deleted or reassigned.\n- Quiz checkpoint/result workspace mirroring and tests have been added. The full CI pipeline for the corrected Learn notes integration passed in run `49250337253`.\n- Portable encrypted backup/restore now has a browser settings control, AES-GCM/PBKDF2 encryption, validation, a new-workspace-only restore path, transactional batch import, and workspace-scoped localStorage fallback inclusion. Full CI run `49276631796` passed typecheck, lint, unit tests, build, and Chromium/OPFS browser tests, including atomic restore and rollback.\n- Backup contents are limited to workspace-owned SQLite records. Legacy IndexedDB migration, cloud/account export, native backup/restore, and full offline workflow verification remain outstanding.
- The browser app has not yet been verified against these integrations on Netlify or native Android.
