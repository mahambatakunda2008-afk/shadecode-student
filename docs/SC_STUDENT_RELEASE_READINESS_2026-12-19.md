# SC Student Release Readiness Audit

**Audit date:** 2026-12-19  
**Baseline branch:** `main`  
**Baseline commit:** `c0c2127e74bf513c2810953c1af77763eaa92542`  
**Status:** R0 baseline captured; release readiness is not yet established.  
**Scope:** Repository, CI, Web, Android, online API parity, Cortex generation, offline foundations, release evidence.

## Executive finding

SC Student has substantial existing implementation and should not be rebuilt. The immediate risk is fragmentation: a large backlog of old and overlapping pull requests, incomplete cross-client capability parity, and release claims that cannot yet be made from build success alone.

The correct approach is to preserve working systems, reconcile existing work, then close the highest-impact parity and reliability gaps with evidence.

## 1. Repository baseline

Read-only inspection of the GitHub repository established:

- Repository: `mahambatakunda2008-afk/shadecode-student`
- Default branch: `main`
- Baseline commit: `c0c2127e74bf513c2810953c1af77763eaa92542`
- Recursive Git tree: 3,427 entries; not truncated.
- Web application: 1,579 TypeScript/TSX files under `src/`.
- Android: 137 Kotlin/XML/Gradle-related source/configuration files in the repository; 116 files under `android/app/src/main/`.
- The Web route inventory is recorded as 137 Next.js route handlers in the 2026-12-19 online API parity register.
- The Android `NativeApi.kt` inventory is recorded as 43 public/internal methods and 27 distinct Supabase endpoint roots in that same register.

These counts describe repository structure, not completeness or parity.

## 2. CI and release evidence

For the baseline commit:

- GitHub CI workflow: completed successfully.
- Android App workflow: completed successfully.
- Push-on-main workflow: completed successfully.
- Latest inspected Android workflow run: [run 4309](https://github.com/mahambatakunda2008-afk/shadecode-student/actions/runs/50518764493), source SHA matches the baseline commit.
- Run 4309 produced Android release-named, debug, AAB and checksum artifacts.

Important limitations:

- Artifact names alone do not prove that an APK/AAB is production-signed. Signing verification must be inspected in the exact workflow run.
- A successful CI build does not prove real-device acceptance.
- The repository's latest published GitHub releases returned by the Releases API are Android preview tags from 2026-08-15. No December 19 production release was found.
- A current production Web deployment at the exact baseline SHA has not been established by this audit.

## 3. Pull-request backlog

The GitHub open-pull-request endpoint returned 100 entries on page 1 and 23 on page 2: **123 open pull requests** at audit time.

Many are older than the current baseline and several concern overlapping areas such as offline recovery, Learn persistence, assessment integrity, curriculum ingestion, security and platform parity.

This is a release-management risk. Do not bulk-merge, close, or discard them. Reconcile each into:
- already implemented on `main`;
- still needed and based on current `main`;
- superseded by a newer PR;
- blocked by migration, security or runtime evidence;
- obsolete or no longer part of the product.

Start with the most recent and highest-risk reliability/security PRs. Compare their actual diffs and CI, not titles alone.

## 4. Cross-platform findings

### Web
A substantial Next.js application and broad API surface exist.

### Android
A real Kotlin/Jetpack Compose client exists. It is not a WebView. It uses Supabase Auth/PostgREST, authenticated Edge Functions, Room, DataStore, WorkManager and native runtime components.

Android has meaningful online and offline capability, but its own README explicitly says not every Web feature has reached native parity.

### Windows
The tree contains `windows/ShadecodeStudent.sln` and a calendar/time integration design document. The referenced Windows application/core project source files were not present in the inspected tree. The solution file is not evidence of a functioning Windows native client.

### iOS
No `ios/` or `macos/` application source tree was found.

**Conclusion:** Android is the only native client established by source evidence in this audit. Windows and iOS must not be described as released or parity-complete. If they remain release targets, their native implementations and acceptance gates must be explicitly scheduled.

## 5. Universal online API and capability parity

The repository already contains:
- `docs/CROSS_PLATFORM_CAPABILITY_PARITY.md`;
- `docs/ONLINE_API_CAPABILITY_PARITY_REGISTER_2026-12-19.md`.

The standing requirement is correct and remains mandatory: every applicable online capability, API, provider integration, AI workflow, content service, communication feature and data service must be available on Web and every supported native client, subject to identical authorization and privacy rules.

The current register is only an inventory baseline. It explicitly leaves endpoint-by-endpoint mapping and cross-client verification incomplete.

Required next work:
1. Enumerate all API routes, Edge Functions and RPCs.
2. Classify each as shared learner capability, role-gated capability, platform adapter, server-only/internal or deprecated.
3. Map real Web and Android call sites.
4. Record iOS/Windows status as not implemented or not verified until source and tests exist.
5. Add contract tests for auth, authorization, request/response semantics, quotas, retries, idempotency and data consistency.
6. Add a CI parity gate for new API work.

Do not expose internal/admin/webhook operations to clients merely to satisfy endpoint-count parity. Do not embed provider credentials in any client.

## 6. Cortex generation convergence

The 2026-12-19 Cortex cross-client generation contract confirms:
- Active Web Learn generation uses the authenticated `/api/learn` workflow and persists learner-facing lessons to `learn_lessons`.
- Android uses the authenticated `native-learn-generate` Edge Function and saves to the same learner-facing `learn_lessons` model through its native persistence/recovery path.
- The two clients therefore share the learner-facing lesson model, but generation orchestration, provider routing, validation, request/response shapes and retry/job semantics still differ.
- The separate `generated_lessons` table belongs to a distinct generation/archive path and must not be merged into `learn_lessons` without a full dependency audit.

Next work is to converge the authoritative generation application service and versioned request/response contract without removing Android's local persistence or Web's durable job recovery. Add idempotency before automatic retry changes. Add Android memory/insights parity through a user-scoped contract.

## 7. Offline and data integrity

Existing architecture already includes local-first storage, account-scoped data, sync queues and offline recovery. The active queue and recent PR descriptions also identify unresolved work around:
- operation-specific conflict policies;
- account switching and real-browser recovery;
- generated lesson recovery;
- cold-start offline session restoration;
- exam attempt sync and conflict handling;
- durable offline resource payloads;
- actual airplane-mode acceptance on installed clients.

Do not add another cache or mutation queue beside the established mechanisms. Reuse and consolidate the existing contracts. Never mark data synced before server acknowledgement.

## 8. Release blockers and evidence gaps

The following are not yet proven complete by this audit:

1. Open PR reconciliation and ownership of the release-critical backlog.
2. Full API/online capability parity across Web and Android.
3. Shared Cortex generation orchestration and memory/insights parity.
4. End-to-end offline acceptance on real supported devices, including restart, account switching, reconnect, conflicts and recovery.
5. Current production database migration/security state and authorization findings.
6. Exact production signing status of the latest Android artifacts.
7. Current Web production deployment at the baseline SHA.
8. Real-device Android acceptance.
9. Windows and iOS native implementation status, if they remain target platforms.

No production database migration, deployment, bulk PR action or release publication was performed during this audit.

## 9. Execution milestones

### R0 — Repository and release-readiness baseline
- [x] Confirm repository, default branch and baseline commit.
- [x] Inspect repository tree and platform source presence.
- [x] Inspect current CI and Android workflow result.
- [x] Inspect latest Android workflow artifact inventory.
- [x] Count and identify open pull requests.
- [x] Read current cross-platform, online API parity and Cortex generation contracts.
- [x] Record the baseline and release evidence gaps in this document.
- [ ] Complete PR-by-PR reconciliation and produce a current-main release-critical shortlist.
- [ ] Verify production deployment SHA and production database/security state.

### R1 — Reliability and security
- [ ] Reconcile critical open PRs against current `main`.
- [ ] Close authorization, account isolation, assessment integrity and migration drift findings with tests.
- [ ] Verify Learn generate → save → reopen → practice → recover on Web and Android.
- [ ] Verify Exam Sim save, retry, reconnect and conflict handling.
- [ ] Preserve existing learner data and avoid destructive production tests.

### R2 — Shared Cortex and online capability parity
- [ ] Establish versioned shared contracts for all applicable APIs and online capabilities.
- [ ] Converge Web and Android lesson-generation orchestration and provider policy.
- [ ] Implement Android memory/insights parity.
- [ ] Inventory every route, Edge Function and RPC, including role and security classification.
- [ ] Add cross-client contract tests and a CI parity gate.

### R3 — Offline-first completeness
- [ ] Reconcile existing local stores, queues and caches before expanding.
- [ ] Verify cold start, local study, save, restart, reconnect, conflict and recovery.
- [ ] Verify account switching and private-data isolation.
- [ ] Verify saved resources contain durable payloads and work in airplane mode.
- [ ] Keep online capabilities available when connected; offline mode is not a reason to remove them.

### R4 — Platform completion
- [ ] Complete Android feature parity against the approved capability registry.
- [ ] Decide and implement Windows native client scope if Windows remains a supported target.
- [ ] Decide and implement iOS native client scope if iOS remains a supported target.
- [ ] Use platform adapters for OS-specific storage, notifications, files, background work, speech and device functions.

### R5 — Product and UX verification
- [ ] Run responsive, accessibility, low-end device and performance audits.
- [ ] Verify curriculum and assessment claims against source evidence.
- [ ] Verify app identity, icon, onboarding, navigation and update/recovery paths.
- [ ] Keep all unfinished capability states honest and visible to engineering.

### R6 — Production release
- [ ] Verify production security and migrations.
- [ ] Verify Web deployment from the exact release commit.
- [ ] Verify signed Android APK/AAB and checksums from the exact release commit.
- [ ] Complete real-device Android acceptance.
- [ ] Publish release notes, installation/update instructions and support/recovery guidance.
- [ ] Publish only the platforms that passed their own release gates.

## 10. Operating rule

Build aggressively, release progressively. Preserve working code and student data. A UI, endpoint, branch, PR, green build or artifact is not proof of an end-to-end capability. A milestone is complete only when its acceptance evidence is recorded.
