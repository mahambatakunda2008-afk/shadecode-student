# Shadecode Student Native Platform Architecture

**Status:** Active implementation architecture  
**Updated:** 2026-12-17  
**Scope:** Android and Windows native clients, shared Kotlin foundation, existing web product

## 1. Product decision

Shadecode Student is one learning product delivered through multiple clients. Android and Windows are independently installable native applications. Neither may depend on a hosted website or embed the web application as its primary UI.

The selected implementation path is **Kotlin Multiplatform (KMP) with Compose Multiplatform for Windows desktop**, alongside the existing Android Kotlin + Jetpack Compose application.

- Android remains a native Android app and retains Android lifecycle and OS integrations.
- Windows is a native JVM desktop application packaged as Windows MSI and EXE installers. It does not use WebView2, Electron, Tauri or a browser runtime.
- Shared Kotlin code owns portable domain rules, contracts and selected use cases. Platform-specific storage, lifecycle, permissions, notifications and OS integrations remain behind platform adapters.
- The web product remains available as a separate client. The official website is for information and downloads, not app runtime.

## 2. Repository implementation baseline

| Area | Current implementation | Status |
|---|---|---|
| Android UI | Kotlin + Jetpack Compose in android/app | Existing app; hardening continues |
| Android persistence | Room, DataStore, WorkManager | Existing data and migrations must be preserved |
| Shared Kotlin | android/shared, Android + JVM targets | Initial shared subject matching and Cortex routing extracted, common tests added |
| Windows UI | Compose Multiplatform desktop in windows/app | Initial desktop shell implemented |
| Windows packaging | MSI and EXE targets in Windows CI | Compilation, both installers and artifact upload passed in CI |
| Windows persistence | SQLite/JDBC adapter in windows/app/src/jvmMain | Initial schema and transactional outbox implemented; tests pending CI |
| Web | Existing Next.js application | Separate web client, not a native runtime dependency |

The Windows shell is not feature-complete. Most destinations remain scaffolds until connected to learner data and offline workflows. CI packaging success is not equivalent to release readiness or real-machine install verification.

## 3. Shared and platform boundaries

### Shared Kotlin module

Move portable product logic here incrementally:
- Canonical subject and curriculum rules.
- Domain models and validation.
- Learning progress and mastery calculations.
- Cortex routing policy and provider-neutral contracts.
- Sync operation models, idempotency rules and conflict policy.
- Use cases that can be tested without Android or desktop UI.

Share business rules, not necessarily identical screen layouts. Desktop and mobile should use interaction patterns appropriate to their form factors.

### Android adapter

Keep Android-specific responsibilities in the Android app:
- Existing Room database, schema version and migration history.
- DataStore and Android preferences.
- WorkManager and Android notification channels.
- Android permissions, camera, media, file picker and lifecycle.
- Android-specific local inference and hardware integrations.

Do not replace the current Room database as part of the KMP migration. Do not delete, rename or reinterpret existing learner records without an explicit, tested migration plan.

### Windows adapter

Keep Windows/JVM responsibilities in the Windows app:
- Compose Multiplatform desktop windowing and navigation.
- SQLite persistence in the current Windows user's LocalAppData.
- Windows notifications, file import/export, printing and keyboard shortcuts.
- Desktop lifecycle, packaging, updates and OS integration.
- Windows-specific recovery and local storage tests.

The initial SQLite schema is versioned and includes subjects, lessons, lesson progress and a pending sync outbox. A progress mutation and its outbox event are committed transactionally. Account-specific database filenames use a SHA-256 digest of the account identifier; the account identifier is also recorded in account-scoped rows. This is logical account separation, not database encryption. Windows profile access controls apply; encryption and recovery/export policy require a dedicated security design.

## 4. Offline-first invariants

1. Save student-created work locally before attempting network synchronisation.
2. Use a durable local database and transactional outbox for mutations.
3. Assign each sync operation a stable idempotency key.
4. Make retry safe after app termination, restart, timeout or duplicate delivery.
5. Never silently overwrite a newer answer, exam response, note or preference.
6. Keep downloaded lessons available offline after first successful download.
7. Separate authentication refresh from access to already-cached local learning material.
8. A network or AI failure must not block ordinary study or saving work.
9. Keep provider secrets on trusted server infrastructure, never in distributed clients.
10. Expose useful sync/recovery state without turning ordinary offline use into a stream of alarming errors.

Offline support does not imply that new downloads, cloud AI, remote updates or server-only services work without connectivity.

## 5. Cortex architecture

- Keep the routing policy provider-neutral and shared where practical.
- Prefer cached results and deterministic local rules when suitable.
- Use an available local model when it is capable of the task.
- Route cloud inference through trusted server endpoints.
- Keep learning records, academic memory, model inference and sync concerns separate.
- AI availability must never be a prerequisite for reading downloaded lessons, practising locally or saving student work.

The Cortex learning loop remains Observe → Understand → Predict → Act → Evaluate → Learn. Implement these as testable mechanisms such as progress observations, retrieval, recommendations, feedback and uncertainty handling, not literal claims that software is a human brain.

## 6. Windows local persistence contract

Initial SQLite adapter:
- Uses the Windows user's LocalAppData directory, with a portable JVM fallback for development.
- Creates one database file per authenticated learner account.
- Uses SQLite WAL mode, FULL synchronous durability and a busy timeout.
- Uses a schema version (PRAGMA user_version) and transactional initial schema creation.
- Stores subjects, lesson content, lesson progress and pending sync operations.
- Commits lesson progress and its outbox event in one transaction.
- Uses stable operation IDs and idempotent outbox insertion.
- Supports ordered pending batches and explicit acknowledgement after successful server processing.

Not yet implemented:
- Windows authentication/session integration.
- UI wiring and real learner data loading.
- Exam and practice attempt persistence.
- Full sync transport, conflict resolution and retry scheduling.
- Local database encryption, backup/restore and retention controls.
- Real-machine install, upgrade, uninstall and recovery testing.

## 7. Delivery sequence

### W0 - Shared Kotlin foundation
- KMP module alongside the existing Android app.
- Shared subject matching and Cortex routing with common tests.
- Android consumes shared code without Room schema changes.

### W1 - Windows desktop shell
- Independently installable Compose Multiplatform desktop application.
- Initial navigation and workspace shell.
- Windows CI compiles and packages MSI and EXE artifacts.

### W2 - Windows local-first persistence
- SQLite/JDBC adapter and versioned schema.
- Account-separated database files.
- Transactional progress + outbox writes.
- Restart, account-isolation and idempotency tests.
- Wire storage only after an authenticated learner identity is available.

### W3 - Learning feature integration
- Subjects, downloaded lessons, reading and progress.
- Notes, practice, exam attempts and recovery.
- Shared domain rules with platform-specific UI.
- Feature parity tests against Android behavior.

### W4 - Sync and Windows integration
- Durable outbox transport, retries, idempotency and conflict resolution.
- Windows notifications, file workflows, keyboard shortcuts, printing, scaling and accessibility.

### W5 - Distribution and release verification
- Signed installer and provenance.
- Clean install, upgrade, rollback, uninstall and data-retention checks.
- Offline launch, interrupted writes/downloads, force termination, low disk space and account-switch tests.
- Real Windows hardware/OS smoke tests. CI success alone is insufficient.

Android hardening continues in parallel. Windows work does not require Android to be declared complete, and Windows progress must not destabilise the existing Android release path.

## 8. Definition of done

A native platform is not complete merely because it has a window or installer. It must provide:
- Native UI and OS integration, without a hosted web runtime.
- Durable local persistence and offline access to previously downloaded learning content.
- Reliable saving and force-close recovery for student work and exam attempts.
- Safe sync with idempotency, retries and conflict handling.
- Account isolation and documented local-data security.
- Honest feature parity tracking and graceful handling of unsupported capabilities.
- Automated tests plus real-OS verification.
- Signed distribution, update and uninstall validation.
- Accessibility, keyboard support, display scaling and low-resource testing.
