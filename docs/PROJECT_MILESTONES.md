# Shadecode Student Project Milestones

**Canonical planning and acceptance register**  
**Last updated:** 2026-12-19  
**Applies to:** Web, Android, Windows, Cortex OS and the low-data programme

This file is the single durable reference for project scope, milestone order, status and acceptance evidence. Update it in the same change whenever a milestone is added, split, reordered, materially re-scoped, or completed. Do not rely on chat history as the project register.

## Status rules

- **Not started:** no implementation work evidenced.
- **In progress:** implementation exists but required acceptance evidence is incomplete.
- **Implemented, verification pending:** code is present; the stated tests or live workflow have not all been verified.
- **Verified:** acceptance criteria have passing, reproducible evidence recorded in this file or linked evidence.
- **Blocked:** a named dependency prevents progress.

A navigation item, source file, successful compile, or generated package alone does not establish end-to-end completion. Never mark a milestone verified from an assumed or stale CI result. Record commit SHA, workflow/run, test scope and remaining limitations.

## Programme A: Low-data learning roadmap

The sequence below is deliberate. Complete each stage in order unless a dependency requires a documented adjustment. In particular, do not ship delta sync until every lesson mutation path has durable change tracking and deletion tombstones.

| # | Milestone | Current status | Exit criteria |
|---:|---|---|---|
| A1 | Network detection and data policy | Implemented, verification evidence to consolidate | Reliable connectivity classification; user/data policy applied consistently; safe behavior across network changes. |
| A2 | Data usage accounting and budgets | Implemented, verification evidence to consolidate | Usage accounting and configurable budgets enforced at all relevant download boundaries; tests cover budget exhaustion and reset. |
| A3 | Efficient lesson and content delivery | **In progress** | Pagination verified; complete insert/update/delete revision capture; safe delta sync; compact manifests; selective retrieval; resumable downloads; cache integrity and offline snapshot recovery. |
| A4 | ASCII/vector learning engine | Not started | Lightweight text/vector rendering path supports low-data lessons and educational diagrams with tested fallback behavior. |
| A5 | Live classroom system | Not started | Low-bandwidth classroom communication and lesson participation workflows with reconnect/recovery behavior. |
| A6 | Adaptive audio and SC Student-managed speech | In progress at programme level; native integration and packaged voice verification pending | App-owned speech pipeline, voice assets, voice selection and playback; offline operation without reliance on Android system TTS providers or Windows system voices; documented storage, CPU, language and licensing constraints. |
| A7 | Optional video delivery | Not started | Explicitly optional, budget-aware video with adaptive quality, resumability and non-video fallback. |
| A8 | Local-network infrastructure | Not started | Useful local-network content/service exchange with discovery, security, integrity and no-internet workflows. |
| A9 | WhatsApp integration | Not started | Permissioned, reliable communication integration with clear data/cost controls. |
| A10 | Carrier partnerships | Not started | Partnership proposition and technical/commercial evidence for affordable or sponsored access. |

### A3 implementation guardrails

- Keep existing pagination safety: bounded page sizes, hard row caps, timestamp ordering, budget re-checks between pages, and preservation of the previous offline snapshot if a page fails, a budget is exceeded, or a safety cap is reached.
- Audit every lesson insert, update and delete path, including admin/content tooling, imports, Edge Functions, database jobs and direct database operations.
- Revision history must be durable and transactionally coupled to the mutation. Deletes require tombstones retained long enough for offline clients to observe them.
- Only then introduce revision-cursor delta sync. Handle cursor expiry, missing revisions, duplicate delivery, interrupted pages and full-resync fallback.
- Use compact manifests and fetch only requested content; make downloads resumable and validate content before replacing a known-good cache.
- Keep offline lessons and learner work available without requiring a page to have been opened online first.

## Programme B: Native platform parity and release

Android and Windows must retain the applicable learner-facing capabilities of the web product. Native delivery adds durable local storage and device integration; it must not silently remove online capabilities. Connected native clients must retain applicable cloud AI, curriculum/content, account, sync, communication and assessment workflows. Offline operation must preserve supported learning and learner-owned work and reconcile safely later.

| # | Milestone | Current status | Exit criteria |
|---:|---|---|---|
| B1 | Android capability parity | In progress | Capability-by-capability workflow parity with web, tested on supported Android versions and real devices. |
| B2 | Windows capability parity | In progress | Capability-by-capability workflow parity with web, tested in installed builds on supported Windows systems. |
| B3 | Durable local-first storage and recovery | In progress | Account-scoped persistence, atomic writes, restart recovery, safe sync/conflict behavior and tested data migration. |
| B4 | Cortex OS learning loop | In progress | Observe → Understand → Predict → Act → Evaluate → Learn is backed by real learner evidence, explainable decisions, feedback and measurable outcomes. |
| B5 | Native notifications and device workflows | In progress | Permissioned, reliable reminders and relevant native integrations; no false success when permissions or platform services are unavailable. |
| B6 | Release verification and distribution | Not started | Reproducible release builds, signing, install/upgrade tests, offline and online acceptance, artifact integrity, versioning and documented rollback/recovery. |

### Native acceptance rules

- A feature is not complete merely because a screen or route exists.
- Verify both connected and disconnected workflows, persistence across restart, account isolation, failure recovery and accessibility where applicable.
- Distinguish source-level checks, CI compilation/tests, packaging checks, service integration tests and physical-device acceptance.
- Where a real device or live service is unavailable, record the exact pending acceptance rather than claiming parity.

## Programme C: Cross-cutting product requirements

These requirements apply to every relevant milestone and must be preserved when scope changes.

1. **Offline-first, not offline-only:** connected users retain web-equivalent online capabilities; offline users retain supported learning and saved work.
2. **SC Student owns speech:** do not depend on Android's installed TTS provider or Windows system voices. The app-managed engine runs on device CPU and requires voice assets; plan storage, performance and supported languages honestly.
3. **Data thrift:** avoid unnecessary network requests, large payloads and surprise media downloads. Make expensive/optional transfers explicit and budget-aware.
4. **Data integrity:** use atomic persistence, validation, account isolation, safe retry and recovery. Never replace a valid offline snapshot with a partial or corrupt one.
5. **Cortex scientific inspiration:** use implementable principles such as specialized processing, feedback, associative memory, prediction/error correction, attention, plasticity, consolidation and uncertainty/self-monitoring. Do not make literal claims that the software is a human brain.
6. **Learner usefulness first:** prioritize reliable study workflows and verified learning outcomes over adding more menu items.

## Current active work queue

1. **Finish A3 before advancing the low-data sequence:** the lesson change-feed and compact-manifest PostgreSQL contract has passed; the topic-manifest migration is deployed and its production function permissions were verified. The latest CI run `50461055266` is running and Android App workflow `50461055335` is queued. Room v14 migration, Android unit/build verification and device restart recovery remain outstanding.
2. Durable checkpoint/staging is now implemented for both topic packs and the initial full-subject snapshot in `NativeContentSyncWorker`; each stages bounded pages, resumes from a revision-matched cursor, checks the watermark, validates the staged digest and publishes atomically. Verify Room migration and interruption/restart behavior in Android CI and on-device.
3. Audit remaining server-side lesson writers and verify pagination, snapshot replacement, delta cursor recovery and account isolation end to end. Measure actual compressed transfer bytes for selected-topic downloads versus full-subject downloads.
4. Compact topic manifest RPC and Android catalogue integration are implemented and deployed. The topic-pack worker now fetches the manifest under the same subject revision, downloads only the selected topic, and verifies the completed keyset scan count against the manifest before publication. A mismatch discards only staging and retries, preserving the previous offline pack. Parser/count tests are added. Selective retrieval is implemented; measured transfer-byte savings, Room v14 migration tests, Android build and restart recovery still require verification.
5. After A3 is verified, proceed to A4, ASCII/vector learning engine.
5. Keep native Android/Windows parity work tracked in Programme B without treating it as a reason to skip Programme A.

- **2026-12-19:** A3 transfer audit found the current Android topic-pack worker still accumulates a full topic in memory and only commits after the final page. This correctly preserves the previous pack on interruption, but it does **not** persist page checkpoints and WorkManager currently treats a policy pause as successful completion. The snapshot fetch also does not yet bind its page sequence to a captured change-feed watermark. Durable resumability therefore remains an explicit A3 blocker; next implementation must persist staged pages and cursor state, invalidate stale checkpoints when the subject revision changes, recheck the data policy per page, and atomically publish only a validated complete pack. Existing account-specific Room database files provide the isolation boundary. The latest CI run at commit `3763c4aaa355d7be6bcecbdf77f4222bcd4d2a85` passed both the native lesson change-feed database contract and the general typecheck/lint/test/build job. The Android App workflow for the same commit is still pending with no jobs yet. No claim of Android build success or A3 completion is made.

- **2026-12-19:** Latest Android workflow compiled production and test Kotlin successfully but failed one unit assertion in `NativeVectorSceneTest`: the negative-case fixture attempted a case-sensitive replacement using lowercase `work`, while the source sentence begins with uppercase `Work`. Corrected the fixture to mutate the actual sentence. This is a test-fixture correction, not a production-code change; a fresh workflow run is required to verify it.

- **2026-12-19:** Implemented the first durable A3 topic-pack resume path on Android: Room schema v13 adds account-database-local checkpoint and staged-lesson tables; migration 12→13 preserves existing data; each keyset page and its cursor are saved in one Room transaction; resumed transfers continue after the last committed cursor; a changed subject revision invalidates staged rows; the final watermark is checked again before an atomic publish replaces the prior topic. Pauses and transient failures retain staging and retry. Added unit coverage for revision checkpoint matching and stable pack keys. **Verification pending:** Android CI must compile and run tests; Room migration and worker restart behavior still need device/instrumentation coverage. The previous Android test-fixture case bug was corrected in commit 7390d3e.

- **2026-12-19:** Added fail-closed validation for persisted resume cursors: a zero-row checkpoint must have no cursor, while a nonzero checkpoint must contain both the timestamp and lesson ID and remain within the 1,000-row safety cap. Unit tests cover incomplete, inconsistent and over-limit cursor states. The API now enforces this contract before making a resumed request.

## Change log
- **2026-12-19:** A3 lesson-writer audit pass traced the existing authenticated `apply_sync_mutation` RPC as a direct server-side `learn_lessons` insert/update/delete path; its writes execute normal table triggers. The native lesson-generation Edge Function inspected in this pass generates and validates lesson content but does not directly write `learn_lessons`; the learning-engagement Edge Function only reads lessons. The lesson-library trigger is a downstream projection, not a second lesson writer. The new `AFTER INSERT OR UPDATE OR DELETE` change-feed trigger therefore captures these direct mutations, including progress updates, regardless of whether they originate through the RPC or another authorized table writer. **Audit remains open** for every remaining RPC, admin/content workflow and external service-role writer, plus end-to-end cursor/account isolation tests.
- **2026-12-19:** Tightened A3 selective topic-pack publication. The Android worker now fetches the compact topic manifest after capturing the subject change-feed watermark, then requests lesson pages with an exact topic filter. Before publication it compares the fully scanned row count with the manifest count; if the catalogue and transfer disagree, it discards only incomplete staging and retries, leaving the previously published offline pack untouched. Added a pure count-validation helper and unit tests for matching, mismatch, zero and invalid counts. This binds selective retrieval to the compact catalogue instead of trusting a topic-filtered response alone. **Verification pending:** fresh Android/full CI and measured HTTP transfer sizes.
- **2026-12-19:** Added compact topic manifests for A3. New authenticated, RLS-scoped RPC `get_native_lesson_topic_manifest` returns only topic, lesson count and estimated content bytes, with a hard 501-row ceiling; lesson bodies are fetched only after a learner chooses a pack. Android now uses the aggregate RPC instead of scanning every lesson row for distinct topics, and the offline-pack catalogue displays approximate size before download. Added SQL coverage for aggregate counts/size and cross-account isolation, wired the migration into the PostgreSQL CI contract, and added Android parser tests for ordering, invalid metadata, catalogue-size limits and preserving case-distinct topic labels. **Production migration applied:** Supabase project `shadecode-student` recorded migration version `20261219073814` (`native_lesson_topic_manifest`). A live catalog query confirmed the function exists as `SECURITY INVOKER`, executable by `authenticated` and not executable by `anon`. The repository migration filename and CI reference were aligned to that exact deployed version to avoid migration-history drift. **Verification pending:** fresh Android and full CI for the latest commit; actual selective-download byte measurements remain pending.
- **2026-12-19:** A3 cache-integrity hardening added for resumable full-subject and topic-pack downloads. Each staged snapshot now stores a deterministic SHA-256 digest and lesson count in its Room checkpoint; page commits recompute both atomically. Resume verifies the staged rows against the checkpoint and resets only the staging transfer if integrity fails. Final publication rechecks the checkpoint digest and identity before replacing the known-good offline content. Room schema advanced from v13 to v14 with a migration. Unit coverage added for digest stability, ordering independence and payload-change detection. Android CI and Room migration verification pending.

- **2026-12-19:** Android CI on commit `a0a246f06ee855f31342f9b0cc889ffa73e55e72` exposed a Kotlin visibility error: public `NativeApi.loadLessons` exposed the internal `NativeLessonPackPage` callback type. Restricted the paged loader to module-internal visibility because it is an implementation detail used by native sync workers. Full CI passed on that commit; Android workflow failed at compilation before unit tests. Fix committed separately; Android CI rerun is required.

- **2026-12-19:** Extended durable A3 transfer handling to the initial full-subject library snapshot. The first snapshot now captures a change-feed watermark, stages bounded keyset pages in the existing account-local Room staging tables, commits each page with its cursor, resumes from a matching revision checkpoint, rejects stale snapshots when the watermark changes, and atomically publishes the complete subject snapshot together with its delta-sync revision. Existing remote lesson content is retained until publication; local teacher tutorials are preserved. Added a test for the dedicated full-subject staging namespace. Android CI and migration/restart verification are pending.

- **2026-12-19:** Established this canonical milestone register, restoring the ten-stage low-data roadmap and recording native parity, Cortex OS, release acceptance and cross-cutting speech/offline requirements. Initial statuses are conservative and must be updated only with evidence.
- **2026-12-19:** A3 audit confirmed the existing `native_lesson_changes` trigger records direct `learn_lessons` inserts, updates and deletes transactionally, including tombstones and subject reassignment; Android bounded revision delta-sync code is already present. Added SQL regression coverage for subject reassignment, an isolated PostgreSQL fixture and a dedicated CI contract job on this branch. The isolated PostgreSQL contract job passed in CI run `50453281299` at commit `07bb224bf4b9c8291c127e68fa44a6c85d53a4dc`, covering insert, update, delete, subject reassignment, watermark and RLS contract against the fixture and migrations. This validates the test fixture/migration contract in CI, not deployment to the live Supabase project. Android compilation and deployed-migration verification remain outstanding. A3 is not marked verified.

- **2026-12-19:** Fixed the Android Kotlin compilation blocker in `NativeVectorPresets.kt` by converting the subjectless boolean `when` description matcher into a subject-based `when (key)` matcher. Commit `659636ab182f2349f1d2fbe6f950a0591c9aa5c8`; Android CI rerun pending. No A3 completion status change.

- **2026-12-19:** Full CI run `50454964588` passed on commit `3763c4aaa355d7be6bcecbdf77f4222bcd4d2a85`: both `Native lesson change-feed database contract` and `Typecheck, lint, test, build` completed successfully. Android App run `50454964593` remains pending at the same commit, so Android compilation/tests and device acceptance are not yet verified. A3 remains open.

- **2026-12-19:** CI run `50453281299` passed the `Native lesson change-feed database contract` job on commit `07bb224bf4b9c8291c127e68fa44a6c85d53a4dc`. The isolated PostgreSQL fixture applied the three lesson change-feed migrations and the SQL regression assertions passed, including subject reassignment and RLS isolation. This is CI contract evidence only; target-project migration deployment remains unverified.


- **2026-12-19:** Corrected the Android workflow emulator smoke-test gate to run by default unless the repository variable `RUN_ANDROID_EMULATOR_SMOKE_TEST` is explicitly set to `false`. The prior run on commit `7390d3e` passed all 119 Android unit tests and compiled instrumentation tests, but skipped emulator installation/launch because the previous condition required the variable to be explicitly `true`. Its signed release packaging step stopped reporting updates and remains unverified. New workflow verification is required for this change.

- **2026-12-19:** Fresh full CI run `50461186459` passed on commit `a40ad1d43eca58ed3a025f2bb8fd9b0d803ad6eb`: the PostgreSQL lesson change-feed/manifest contract and the complete typecheck, lint, test and build job all passed. Android App run `50461186490` reached unit tests but failed Kotlin compilation because public `NativeApi.loadLessonTopicManifest` exposed internal return type `NativeLessonTopicManifest`. Restricted that API to module-internal visibility in commit `adba62e7819d315fff9bb8019d3b9bf4811ad2aa`. A fresh Android workflow must verify the fix; instrumentation, APK packaging, emulator smoke test and signed release outputs were skipped by the failed compile. A3 remains in progress.

- **2026-12-19:** Android workflow `50461602489` on commit `adba62e7819d315fff9bb8019d3b9bf4811ad2aa` passed project validation, all Android unit tests and instrumentation-test compilation after the topic-manifest visibility fix. The APK build had started when subsequent implementation commits superseded the run; no APK artifact, emulator launch or signed release result is claimed. Follow-up A3 hardening now shares the 1,000-row offline snapshot cap between the API and UI. Topic manifests above that cap are visibly marked as online-only and the download action is disabled instead of queuing a transfer guaranteed to overflow. Added a bounded-limit unit assertion. Fresh Android and full CI for these follow-up changes are pending.

- **2026-12-19:** Follow-up source review caught stale `MAX_LESSON_ROWS` references in `NativeApi.loadLessons` after centralizing the cap. Replaced them with `NATIVE_MAX_OFFLINE_LESSON_ROWS` so API pagination, cursor validation, overflow detection and the UI all use the same constant. Commit: `d6c47f43a5bf9abc4afe45f841d60ac93b6a8154`. This is a compile-critical correction; prior workflow runs do not verify this commit. New CI and Android runs required.

- **2026-12-19:** Fresh full CI run `50463138981` passed on milestone-register commit `b00dd9cdebb5b2b026c383212ecc46668767cd8b`: the PostgreSQL lesson change-feed/manifest contract and complete typecheck, lint, test and build job both succeeded. A subsequent run `50463500640` also passed both jobs on commit `40adffe4e9e4796db70b2b49ce08706fda97c08c`, including the new progress-only mutation assertion. This verifies the shared offline-row-cap correction and progress-only change capture in CI, but does not replace Android-specific compilation or instrumentation. Android App run `50463138983` is still pending with no jobs reported; no Android build artifact or device launch is claimed.
- **2026-12-19:** Continued the lesson-writer audit. In addition to `apply_sync_mutation`, inspected the atomic lesson-completion/XP migration, generated-lesson sync migration, curriculum objective progress sync, institution-admin workflow migration, teacher tutorial publish workflow and lesson-library projection migrations. Confirmed at least one additional direct lesson update path in the atomic completion function; these direct table updates are covered by the row-level `learn_lessons` change-feed trigger. The lesson-library path is downstream publication, not a primary lesson writer. This is a targeted audit, not proof that every RPC, administrative workflow or service-role writer has been enumerated; the writer inventory and end-to-end cursor/account isolation coverage remain open.

- **2026-12-19:** Extended the isolated PostgreSQL A3 regression contract to assert that the `learn_lessons` change-feed trigger exists and is enabled, and that a progress-only update emits a new feed event carrying the updated progress. This explicitly exercises the mutation shape used by the authenticated lesson-progress sync path. Commit: `40adffe4e9e4796db70b2b49ce08706fda97c08c`. Fresh PostgreSQL contract and full CI verification are pending; Android workflow still needs a clean run without superseding pushes.

- **2026-12-19:** Rechecked the active `feat/low-data-foundation` branch directly. The A3 worker implementation is present: topic-pack and initial full-subject downloads stage bounded keyset pages in account-scoped Room storage, persist each page with its cursor, bind checkpoints to a subject revision, verify staged SHA-256 integrity, recheck the final watermark, and publish atomically. The compact topic manifest and row-count validation are also present. Branch CI run `50463500640` at commit `40adffe4e9e4796db70b2b49ce08706fda97c08c` passed. The corresponding Android App run `50463500559` was cancelled, so it provides no Android compilation, unit-test, instrumentation or packaging evidence. A separate main-branch run `50450618890` passed Android unit tests, instrumentation compilation, signed APK/AAB packaging and signature checks, but it does not replace verification of this feature branch. **A3 remains in progress; trigger a fresh Android run on this branch and verify Room migration/restart recovery before changing status.**

- **2026-12-19:** Extended the A3 PostgreSQL contract with a bounded one-row pagination sequence over three distinct lesson events. The test now advances the returned revision cursor through successive pages and asserts that no already-delivered event is returned again. This checks the RPC's ordered page/cursor contract in addition to existing insert/update/progress/delete, subject reassignment, manifest and RLS assertions. Fresh CI verification is pending. Android App workflow run `50465275189` is queued on the branch and must complete without a superseding push.

## 2026-12-19 — A3 Room publication verification added

- Added Android instrumentation coverage for the Room-backed lesson-pack publication boundary.
- The test seeds an already-published offline topic, stages a replacement page with its checkpoint, verifies the staged count and digest, publishes it, and checks that the replacement is visible while staging/checkpoint records are cleared.
- The same test submits an unreadable staged lesson and verifies publication fails without deleting the previously published offline topic.
- This is source-level test coverage; it is not yet evidence that the instrumentation test has executed on an Android device or emulator.
- A3 remains in progress until the feature branch Android workflow succeeds and the instrumentation test is executed. Existing app-start scheduling and the 12-hour unmetered refresh remain the retry/recovery mechanisms for paused full-subject sync.

### Verification update — 2026-12-19

- GitHub CI run for the Room publication test commit `f127b378e81067019c4f90344c968d8831da7a7d` completed successfully: [CI run 50465434456](https://github.com/mahambatakunda2008-afk/shadecode-student/actions/runs/50465434456).
- The CI run covered the repository's database contract and application typecheck/lint/test/build jobs. This is not an Android Gradle build.
- The Android App workflow for the same commit was cancelled before a job was created (run 50465434460); therefore Android compilation, instrumentation execution, and APK packaging remain unverified on this branch.
- The new Room instrumentation test is committed and included in the Android workflow's `assembleDebugAndroidTest` compilation path when that workflow runs.

- **2026-12-19:** Hardened learner-requested topic-pack scheduling so a download that has not been explicitly approved for metered data now waits for an unmetered network at the WorkManager constraint layer. Previously it could repeatedly start on a metered connection, immediately detect the policy block, and enter exponential retry without transferring data. Explicitly approved metered downloads retain the connected-network constraint and still pass the per-page data-saver/budget checks. Commit: `40ed44d68c28ac19c2ceccfd18cbb88aa168f43f`. Fresh Android workflow verification is pending.

- **2026-12-19:** Strengthened A3 Android acceptance coverage. Added an Android instrumentation regression for the Room v13→v14 checkpoint migration, asserting that existing checkpoint identity/cursor data survives and the new integrity columns receive safe defaults. The Android emulator workflow now installs the compiled instrumentation APK and executes the suite (including atomic lesson-pack publication and cache-integrity tests) after launching the app; this replaces compile-only evidence with runtime assertions. Emulator validation is a required gate by default and can be explicitly disabled only through the repository variable. Verification is pending on the active feature-branch Android run and the subsequent run containing this change.

- **2026-12-19:** Corrected shell quoting in the emulator instrumentation runner's carriage-return stripping, test-component extraction and result assertion. The instrumentation execution remains pending; this correction prevents escaped regular-expression tokens from being interpreted as literal backslashes. The earlier queued run was superseded before starting, so only a fresh run on the corrected workflow can verify it.

- **2026-12-19:** Added Android Room instrumentation coverage for a rejected non-monotonic lesson-pack checkpoint advance. The test asserts the failed transaction preserves the last committed checkpoint, staged page contents and SHA-256 integrity, so a bad cursor cannot silently advance or partially append data. Source added; execution remains pending an Android workflow run. Test commit: `298e2c0ed45694703cc9960ad2bded2768e5ad58`.

- **2026-12-19:** Android App workflow `50466207928` on `ba8ae31e615c714e4e4035c86f539644fa0d7dc2` passed project validation, all Android unit tests, instrumentation-test compilation, debug APK build and ARMv7 runtime packaging; it uploaded the debug APK artifact. The required emulator step failed before app installation because the API 35 Pixel 6 emulator remained `adb: device offline` and timed out waiting for boot. Instrumentation tests did not execute and signed release APK/AAB packaging was skipped. Adjusted the hosted emulator gate to use a lighter API 30 Google APIs Pixel 2 x86_64 image, extended boot allowance to 300 seconds and the step timeout to 15 minutes, and bounded emulator memory/cores while retaining the required instrumentation gate. Fresh workflow verification is required; A3 and release acceptance remain in progress.
