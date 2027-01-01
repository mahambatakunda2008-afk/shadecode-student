# Shadecode Student release-readiness audit

**Audit date:** 25 December 2026  
**Repository baseline:** `main` at `8ab2f45c4d95c6328ccc7382a7d6bbd605433054`  
**Supabase project:** `shadecode-student` (`zczdtffwzkctkxwmvalb`), observed `ACTIVE_HEALTHY`  
**Method:** read-only GitHub repository, issue, PR, workflow, source and connected Supabase inspection.  
**Changes made during audit:** none to application code, production schema, learner data, secrets or deployed functions.

## Executive decision

**External beta remains blocked.** There are meaningful working foundations and recent automated checks, but the repository's own Beta Release Gate is stricter than "the build passes". The current evidence does not establish a fully restart-safe offline workflow on the supported web/PWA and Android clients, a complete user-facing account-deletion path, or reliable processing of exam-completion events.

The first repair should be the scheduled exam-outbox authentication failure because it is a concrete production operational failure with a narrow diagnostic path. In parallel, account-deletion/privacy work must remain a release blocker for public store release. The offline beta slice should then be narrowed to one subject and one end-to-end learner workflow.

## Verified findings

### P0. Scheduled exam-completion outbox is failing authentication

**Evidence**
- GitHub Actions workflow `.github/workflows/process-exam-outbox-supabase.yml` runs every 15 minutes and sends `x-cron-secret: $CRON_SECRET` to the Supabase Edge Function.
- The live Supabase project reports `process-exam-outbox` as ACTIVE, version 6, with JWT verification disabled because the function performs its own secret check.
- The deployed function reads the `x-cron-secret` header and compares it to its `CRON_SECRET` environment value using a SHA-256 digest comparison.
- The 25 Dec 2026 scheduled workflow log shows HTTP **401 Unauthorized** from that function. Multiple scheduled runs on 23–25 Dec have failed.
- The legacy Next.js route has a separate Bearer-token contract; it is not the endpoint called by this scheduled workflow.

**Conclusion**
The header contract matches between the scheduled workflow and the Edge Function. The most likely cause is that the GitHub Actions repository secret and Supabase Edge Function secret differ, or the deployed function secret is absent/stale. The secret values were not read or exposed, so this remains a diagnosis to confirm securely.

**Repair**
1. In the GitHub Actions secret settings and Supabase Edge Function secret settings, set the same newly generated high-entropy `CRON_SECRET` value in both places. Never paste it into issues, logs or chat.
2. Manually dispatch the workflow once.
3. Confirm the endpoint returns HTTP 200 and a JSON result with `claimed`, `completed`, and `failed`.
4. Confirm a pending test event is processed exactly once and its outbox lease is completed.
5. Observe at least two scheduled runs before marking the issue complete.

Do not weaken the endpoint authentication or expose the service-role key.

### P0. Account deletion and privacy disclosures are not release-ready

**Evidence**
- Issue [#551](https://github.com/mahambatakunda2008-afk/shadecode-student/issues/551) remains open.
- Current `public/privacy.html` still has an effective date of 4 May 2026. It says only optional profile name/email are stored, usage statistics are anonymous, and personal information is not shared with third parties. This does not accurately describe the documented Supabase, hosting, AI-provider, analytics and integration data flows.
- The current web Settings page has no deletion entry point. The inspected Android `MainActivity.kt`, `NativeApi.kt` and `NativeStore.kt` also contain no account-deletion entry point.
- PR [#721](https://github.com/mahambatakunda2008-afk/shadecode-student/pull/721) is open and unmerged. It adds server-side request intake and manual-review backend foundations, but explicitly excludes web/Android UI, Windows integration and a destructive deletion executor.
- PR [#723](https://github.com/mahambatakunda2008-afk/shadecode-student/pull/723) is open and unmerged. It adds extensive owner-scoped browser-local erasure primitives, but explicitly does not expose or wire a user-facing deletion flow and does not delete server data.
- Read-only live-schema investigation recorded in #551 comments identified 83 public tables with a `user_id` column, 21 identity/ownership-like columns without foreign keys, and 58 private `past-papers` Storage objects whose Storage owner columns are empty. These require application-level ownership and retention review; column names alone do not prove ownership.
- Shared school records, moderation/audit history, external platform identities and backups require retention, unlinking, reassignment or anonymisation rules. Blind cascade deletion is unsafe.

**Repair**
1. Reconcile the live ownership manifest against every writer, table, external identity, Storage path and backup class.
2. Review and validate PR #721 backend request/status and manual-review contracts, including two-account isolation, re-authentication, retries, partial failures and all table/Storage coverage.
3. Review PR #723 local erasure with current-head CI, offline navigation, cross-tab tests and owner-isolation tests.
4. Build the complete user-facing deletion request and status journey in web and Android, plus the public web URL required for store review. Add Windows integration before Windows public release.
5. Publish an accurate privacy policy only after the data inventory is complete. Reconcile Play Console Data Safety answers with actual SDK and provider behavior.
6. Keep destructive deletion disabled until the complete manifest, tested executor, retention rules, rollback/recovery and audit trail are approved.

Do not merge or deploy a partial deletion system as if it completes account erasure.

### P0. Offline beta acceptance is not yet proven

**Evidence**
- Issues [#627](https://github.com/mahambatakunda2008-afk/shadecode-student/issues/627) and [#573](https://github.com/mahambatakunda2008-afk/shadecode-student/issues/573) remain open.
- #627 documents the current architecture as a combination of service-worker route/page caching, a separate mutation queue and local-first store, plus Android Room/DataStore/WorkManager persistence. It explicitly requires queue ownership, restart recovery, account isolation and conflict handling to be verified.
- #573's acceptance contract requires airplane-mode verification and honest offline capability labels.
- Issue [#624](https://github.com/mahambatakunda2008-afk/shadecode-student/issues/624) remains open for Android process-death and reconnect verification of generated Learn lessons. The documented device tests have not been completed.
- The Beta Release Gate requires 100% offline availability of the agreed beta lesson set and its essential assets, verified after install/provisioning, restart and airplane-mode use. It does not require every subject in the product roadmap to be complete before a narrow pilot.
- Issue [#703](https://github.com/mahambatakunda2008-afk/shadecode-student/issues/703) is closed. Its final recorded deterministic browser test passed 9/9; this is useful web test evidence, not proof of native Android process-death recovery.
- PR #697's RSC prefetch work is open and unmerged; it is a web/PWA route-warmup improvement, not proof of a complete local-first data model.

**Repair**
1. Pick one Cambridge AS or ZIMSEC subject/workflow after a current-build smoke test.
2. Inventory every required lesson, question, diagram, answer and write operation for that workflow.
3. Provision the full agreed lesson pack without requiring the learner to open each page online.
4. Verify airplane mode, reload, app close/reopen, browser restart, Android force-stop/relaunch, reconnect and account switch.
5. Verify writes survive locally and sync idempotently with no lost or duplicated evidence.
6. Record device/build SHA, network conditions, storage footprint, transfer size and test artifacts. Do not mark #627/#624 complete on unit tests alone.

### P1. Whole-app reliability remains a broad unfinished programme

Issue [#605](https://github.com/mahambatakunda2008-afk/shadecode-student/issues/605) remains open. Its contract covers isolation, bounded operations, honest states, work preservation, idempotency, fallback, recovery, observability and accessibility across modules.

**Repair:** do not attempt a blanket rewrite of every module. First choose the critical pilot workflow and test its full failure/recovery paths. Then extend the same reliability contract to the next highest-use modules. Close issue #605 only when its module inventory and acceptance evidence justify it.

### P1. Windows native client is a substantial branch, not a released client

PR [#717](https://github.com/mahambatakunda2008-afk/shadecode-student/pull/717) is open and unmerged. It contains a Kotlin/Compose Desktop foundation, learner-scoped storage, authenticated Supabase access, lesson reading and study-planner work. The PR documents remaining media rendering, feature parity, physical Windows acceptance and current-head CI.

Its workflow creates an MSIX using a **CI-only placeholder publisher identity** for package validation. That is not the production publisher identity and does not mean the Microsoft Store submission is ready or approved.

**Repair:** validate current PR-head Windows tests and packaging, complete core workflow parity, test on a physical Windows machine, verify publisher/legal identity, then prepare the real Store package/listing/certification path. Keep direct MSI/EXE distribution separate from Store release.

### P1. Supabase security warnings require deliberate triage

The connected Supabase project currently reports:
- Leaked-password protection disabled.
- 27 SECURITY DEFINER functions callable by authenticated users.
- `pg_net` installed in the public schema.

These are linter findings, not proof that all 27 functions are exploitable. Each function needs an access-contract review, including its schema, owner checks, grants, call sites and intended role. Do not bulk-revoke grants or rewrite policies blindly. Enable leaked-password protection after checking the intended Auth configuration and user impact.

### P2. Curriculum completeness should be scoped to a verified pilot slice

Issue [#685](https://github.com/mahambatakunda2008-afk/shadecode-student/issues/685) remains open. The repository already has curriculum catalogues, official source assets and a 29-dimension completeness evaluator. Those foundations do not establish that every listed subject has verified syllabus coverage, assessments, marking, multimodal artifacts or offline packs.

**Repair:** certify one subject/topic workflow end-to-end for the pilot, preserving source/version provenance and independent review. Expand coverage in verified batches rather than making a broad unsupported completeness claim.

## CI and deployment evidence snapshot

- Current `main` head: `8ab2f45c4d95c6328ccc7382a7d6bbd605433054`, a documentation-only commit dated 23 Dec 2026.
- The prior main commit `45b2cd340a19ec80ce3117ffcf88d0642513f096` was documented as passing CI and Android App workflows. The current documentation-only head did not itself receive a new full CI/Android build run.
- Current scheduled exam-outbox runs fail with 401, as detailed above.
- PR #723 current head CI passed on 23 Dec; this does not replace the required offline-browser, CodeQL and complete account-deletion acceptance checks.
- PR #721 current head CI and Android App workflows passed on 23 Dec; its account-deletion contract, integration and safety conditions still need complete current-head verification. The PR remains unmerged and intentionally non-destructive.
- PR #717 is still unmerged; its PR body records earlier successful Windows build/package runs, but the latest planner/reminder changes require fresh current-head validation.

## Ranked repair sequence

| Order | Work item | Why now | Exit condition |
|---|---|---|---|
| 1 | Restore exam-outbox authentication | Repeated live 401s; small, concrete, production operational failure | Manual and scheduled runs return 200; test event completes exactly once |
| 2 | Finish account deletion/privacy release path | Public privacy claims are inaccurate and user deletion path is incomplete | Complete ownership manifest, tested request/status/deletion flow, web + Android entry points, public URL and accurate policy |
| 3 | Pass one complete offline beta workflow | Directly tests the product's strongest differentiator without boiling the ocean | Agreed lesson pack passes airplane-mode/restart/reconnect tests on web and Android |
| 4 | Close pilot-path reliability defects | Prevents lost work, false success and module crashes | Critical workflow passes bounded failure/recovery and data-integrity tests |
| 5 | Verify native release candidates | Product parity and platform distribution remain unproven | Android signed release gates pass; Windows current-head build, physical acceptance and Store identity path pass |
| 6 | Certify pilot curriculum slice | Avoids generic AI learning claims without curriculum correctness | One subject/topic has source-backed lessons, questions, marking and offline pack evidence |
| 7 | Triage security warnings individually | Reduce security risk without breaking intentional privileged workflows | Each finding has an owner, decision, test and verified remediation or documented accepted risk |

## Explicit non-actions

- No secrets were read, copied, rotated or disclosed.
- No production schema, Auth user, Storage object, learner record or deployed Edge Function was changed.
- No account was frozen or deleted.
- No PR was merged.
- No beta recruitment or public release is authorised by this audit.

**Audit status:** repository and connected-project inspection complete for this pass. Code-level repair and real-device acceptance remain separate work items.


---

## 26 December 2026 evidence update

This addendum supersedes time-sensitive statements above where newer evidence is available. The 25 December findings remain a historical snapshot, not a live status report.

**Current main baseline:** `0ad2c310a68987b02a0fe184eb84b8cfb572a106` (PR #741 merge).

### Exam-completion outbox: authentication and scheduled invocation recovered, event processing not yet demonstrated

- PR #741 was merged normally as `0ad2c310a68987b02a0fe184eb84b8cfb572a106`; the schedule is now `7,22,37,52 * * * *`.
- Scheduled GitHub Actions run #46 (`51888277506`) completed successfully on 26 Dec at 03:08:28Z.
- Its job log shows the deployed `process-exam-outbox` endpoint returned HTTP 200 with `{"claimed":0,"completed":0,"failed":0}`. Supabase function logs independently show the matching HTTP 200.
- This verifies the scheduled invocation and authentication path. It does **not** verify processing of a pending event: zero jobs were claimed. The original diagnosis that the GitHub and Supabase secrets probably differed is no longer an appropriate current conclusion; the precise cause of the earlier 401s remains unknown.

**Remaining exit condition:** safely arrange a known, non-production test event or otherwise observe a genuine pending event, then verify it is claimed and completed exactly once. Do not create or alter production learner records merely to manufacture this evidence.

### Offline acceptance: hosted browser evidence improved; native acceptance remains open

- PR #737 adds the timetable offline-save/reload/reconnect scenario and makes skipped authenticated checks explicitly report `NOT VERIFIED`.
- Its hosted Chromium run #1010 (`51922030773`) passed all 11 offline browser tests. Timetable evidence included offline save, offline reload recovery, successful `replace_own_timetable` RPC after reconnect (HTTP 204), exactly one POST, and visibility after a further reload.
- PR #737 compares 17 commits ahead / 0 behind current main; its three-file merge diff does not include the exam-outbox workflow.
- This is web browser evidence only. Physical Android process-death/restart, physical Windows acceptance, and cross-device sync remain unverified.

### Windows native foundation: fresh hosted validation passed, release gates remain

PR #717's integrated head `9f6c6eb7762e1ca0ad361e8a6fa57151667a0a51` has five successful hosted workflows on 26 Dec: general CI, Windows Native Foundation, Windows Store MSIX validation, Android App build, and Android emulator smoke. Seven database-contract jobs in general CI were skipped and are not passes. The MSIX uses a CI-only placeholder publisher identity. Physical Windows acceptance, production Partner Center identity/signing, Store certification/submission, and complete feature parity remain open. PR #717 remains draft and unmerged.

### QA credentials: authenticated offline test remains blocked

PR #743's latest recorded Offline navigation workflow failed at the dedicated QA sign-in preflight with an invalid email/password response. The actual offline suite was skipped and is **not verified** by that run. No secret values were read, changed, or exposed. The owner must restore the dedicated QA account's valid credentials in repository secrets before rerunning the suite; do not weaken the preflight or create accounts against the production Supabase project.

### Current release decision

**External beta remains blocked.** The outbox authentication/scheduling issue has improved but pending-event processing is unproven; native offline acceptance, account deletion/privacy release path, accurate privacy disclosures, and the other previously listed release gates remain open. No PR merge, deployment, production data change, secret rotation, or account operation was performed as part of this update.
