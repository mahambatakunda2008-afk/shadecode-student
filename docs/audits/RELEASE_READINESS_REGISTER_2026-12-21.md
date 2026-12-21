# Shadecode Student Release Readiness Register

**Audit checkpoint:** 2026-12-21 15:15 Africa/Harare  
**Repository:** `mahambatakunda2008-afk/shadecode-student`  
**Default branch:** `main` (latest base SHA observed during this checkpoint: `669e679f375388100a0aacf769c065f2007913ed`)  
**Purpose:** Separate first-release blockers from the wider Cortex OS capability roadmap. This is an evidence-backed checkpoint, not a claim that every source file, production service, device, or learner journey has been exhaustively audited.

## 1. Status rules

| Status | Meaning |
|---|---|
| **Verified** | The named acceptance evidence passed for the stated commit/environment. It does not imply production rollout or physical-device acceptance unless explicitly stated. |
| **Implemented, verification pending** | Code or package exists, but required current-head, end-to-end, production, or physical verification is missing. |
| **In progress** | Active implementation is visible in the repository/PRs. |
| **Blocked** | A known dependency, failed check, missing capability, or unresolved decision prevents release. |
| **Planned / deferred** | Agreed broader-scope work, not required to ship the focused first release unless it becomes a dependency. |

A PR, a green general CI job, a design document, or an artifact from an earlier commit is not by itself proof of a completed learner-facing capability.

## 2. Repository workload snapshot

- **59 open issues** were returned by the repository-scoped open-issue search.
- **132 open pull requests** were found across the two pages of the open-PR listing: **104 draft** and **28 non-draft**.
- The PR count is a backlog signal, not a count of unfinished features. Several PRs overlap or represent successive iterations; they must be grouped by capability before merging.
- The two published releases currently visible are Android previews from 15 August 2026. No Windows release is published in the repository releases list.
- The master tracker remains open by design: [issue #299](https://github.com/mahambatakunda2008-afk/shadecode-student/issues/299).

## 3. First-release gates

| Area | Current status | Evidence / remaining acceptance |
|---|---|---|
| Web core / production Learn | **Implemented, verification pending** | Follow-up read-only production evidence posted to #619 on 20 Dec confirms the deployed `learn_lessons` schema and canonical Web/Android query selections now agree; the canonical Web route selects deployed columns, joins subject display names through `subject_id`, and rejects non-UUID lesson IDs. A 24-hour log slice showed no matching Learn schema failures. Remaining acceptance is authenticated Web and Android list/open/generate/save/progress/reopen, legacy-client review, and post-session production-log verification. Do not perform a blind schema change or claim the full Learn journey verified. |
| Web offline and sync | **Implemented, verification pending** | Offline navigation checks and selected local-first flows exist. Complete learner-facing offline acceptance for lessons, quiz attempts, progress, account switching, retries, idempotency, conflict handling, process restart, and reconnect on supported browsers/devices. |
| Android build and packaging | **Verified in CI on PR #717 head** | Android App workflow #4760 passed: unit tests, debug APK, signed release APK, Play AAB, signature/package metadata checks, and its emulator install/launch step. These are CI artifacts from that PR head, not a published production release. |
| Android dedicated emulator smoke | **Blocked / investigate** | Separate Android emulator smoke workflow #587 failed in Android test-runner initialization after ADB/emulator startup errors. Do not treat this as proof of an app-code defect; reconcile the runner failure and obtain a clean repeat. Physical Android device acceptance remains outstanding. |
| Windows native foundation | **Implemented, verification pending** | PR #717 establishes Kotlin/Compose Desktop, shared contracts, learner-scoped local storage and planner flows. On head `4e7e0231b9d9c74616f6a2cff6424a7749c89a33`, shared Kotlin tests, Windows local-storage tests, native desktop compilation, MSI/EXE packaging, and CI MSIX structural packaging passed. The Windows Native Foundation job failed because its CI-only MSIX install/launch/uninstall step timed out after 15 minutes. A real Windows machine acceptance pass is still required. |
| Windows Store package | **Implemented, verification pending** | Windows Store MSIX workflow #40 successfully built and structurally validated an **unsigned CI-only** MSIX and upload archive. It is not signed, certified, or published. Confirm Store identity and publisher, produce the correctly signed Store submission package, complete Partner Center certification/listing/submission, and verify install/update. |
| Windows remaining parity | **In progress** | PR #717 still lists lesson media rendering, OS notifications/background scheduling, file integration, remaining learning workflows, Android adapter over shared contracts, and physical Windows acceptance. Do not claim full Windows parity. |
| Account deletion and privacy | **Blocked (P0)** | Open issue #551 requires a complete data inventory, authenticated and confirmed deletion workflow, cascade/storage coverage, public deletion-request URL, accurate privacy disclosures, tests, and Play Data Safety reconciliation. Current erasure PRs are draft/in progress. Do not publish speculative privacy claims or deploy an incomplete privileged deletion endpoint. |
| Supabase security and schema | **Blocked (P0)** | Open trackers include production `SECURITY DEFINER` grant/auth hardening, `learn_lessons` schema/query mismatch, migration-ledger reconciliation, RLS/query performance, answer-key and challenge-table boundaries, and Cortex learner-memory isolation. Review against live schema and production state before calling complete. |
| Hosting / deployment | **Blocked** | A Vercel status check on a reviewed commit reported “Account is blocked.” No completed production migration is evidenced. Cloudflare Pages is not a drop-in Node.js runtime replacement for the current Next.js app. Select a compatible host only after route/dependency audit, deployed-SHA verification, parity/load tests, rollback plan, and explicit approval. |
| Curriculum and content | **Partial** | Cambridge/ZIMSEC are core targets, but the master roadmap and open trackers show gaps in authoritative-source provenance, syllabus/topic coverage, content verification, and cross-platform parity. Expose only clearly labelled verified coverage in the first release. |
| Product UX and core journeys | **Partial** | Learn, Exam Hub/Simulation, Workmate/Verify, Comp Lab, StudySpace, Focus, Tasks, Timetable, onboarding and dashboard exist at varying maturity. Complete the release-critical learner journeys and verify them on web and native platforms. Avoid expanding every roadmap surface before the core loop is reliable. |
| Microsoft Store distribution | **Blocked / external gate** | Store package generation is now present in CI, but package identity, publisher eligibility/account path, signing, Partner Center certification, listing and actual submission are not evidenced as complete. Store publication remains mandatory for the Windows release. |
| Google Play distribution | **Implemented, verification pending** | CI built and uploaded signed APK/AAB artifacts on the reviewed PR head. Play Console listing, policy/Data Safety accuracy, deletion URL, review/certification and production rollout are not evidenced as complete. |
| Physical acceptance | **Blocked** | No verified physical Android or Windows learner acceptance report is attached to the reviewed evidence. CI emulator/runner success is not a substitute. |

## 4. Important current CI evidence

Reviewed the latest workflow run listing and job steps available at the checkpoint.

### Windows Native Foundation workflow #308
Commit: `4e7e0231b9d9c74616f6a2cff6424a7749c89a33`

Passed:
- Shared Kotlin tests
- Windows local-learning storage tests
- Native Windows desktop compilation
- MSI and EXE packaging
- CI MSIX build and structural validation

Failed:
- CI-only MSIX install, launch and uninstall step timed out after 15 minutes while creating/trusting its temporary test certificate. The logs do not establish a product launch defect; the timeout must be investigated and the install path rerun.

### Windows Store MSIX workflow #40
Same reviewed PR head. Passed package generation, structural validation and upload of an unsigned CI artifact. This is useful packaging progress, not a Microsoft Store submission or certification result.

### Android App workflow #4760
Same reviewed PR head. Passed Android unit tests, debug APK creation, signed release APK/AAB creation, signature and package metadata checks, and its emulator install/launch step. This does not replace physical-device testing or Play review.

### Separate Android emulator smoke workflow #587
Failed at the dedicated instrumentation stage. Logs show ADB/emulator startup errors and Android test-runner initialization failure. Re-run after diagnosing runner setup; retain the successful Android App workflow evidence separately rather than flattening the two results into a single pass/fail claim.

### Current erasure PR #723
At the time of this audit, CI and offline-navigation workflows were still in progress on head `64bd3630158d35fbefe91e1cc0a51967d6174d21`. Earlier attempts on preceding commits failed. Do not record the current branch as green until both workflows complete successfully on the final head.

## 5. Windows foundation PR #717: remaining work

PR #717 is open and draft. Its description records substantial implementation:
- Shared learner/session and local-learning contracts.
- Native Compose Desktop shell and Windows MSI/EXE packaging.
- Learner-scoped local lesson/progress storage with atomic writes.
- DPAPI-protected refresh credentials; access tokens memory-only.
- Authenticated Supabase reads and learner-scoped lesson cache.
- Offline lesson discovery, progress persistence and retryable sync.
- Study planner with local-first completion, quick sessions, week navigation, iCalendar import/export and local reminders.
- Tests for ownership, persistence, stale writes, retries and concurrent reminder claims.

The PR itself explicitly leaves media rendering, full OS notification/background behavior, file integration, remaining learning workflows, Android shared-contract adapter, physical Windows acceptance and current-head release validation outstanding. The latest planner/calendar/reminder changes must be validated on the final PR head, not inferred from earlier passing commits.

### Account-deletion implementation map (reviewed 21 Dec 2026)

The work is now split across multiple drafts; none should be treated as a complete, shippable deletion lifecycle:

- **PR #721** is a clean-main backend rebuild with 52 files and 7,341 additions. It implements authenticated request intake, write barriers, retention migrations, PostgreSQL contracts and a non-destructive manual-review queue. Its own description explicitly excludes destructive execution, web/Android local-erasure integration, Windows integration and automatic scheduling. Its migration/schema inventory still needs independent revalidation against current `main`; it remains draft and its latest checks were queued.
- **PR #723** adds owner-scoped Web local erasure primitives. It is deliberately not wired to a user-facing deletion flow or server deletion request. Its latest general CI run failed and offline-navigation was still running at this checkpoint. It only quiesces the current page instance; cross-tab coordination and independent local-write paths remain open. Clearing origin-wide service-worker cache buckets can also remove cached pages for another account on the same browser, so this must be explicitly handled in product design.
- **PR #722** scopes Cortex local learner memory to the active account, but does not implement server deletion or account lifecycle.
- **PR #719** adds exact-owner Windows local erasure, but is a dependent draft targeting the Windows foundation branch and is not a user-facing lifecycle. Its current workflow runs were queued/in progress at the checkpoint; earlier runs on related heads had failures, so require a clean current-head pass.
- **PR #553** is the older, broad account-deletion request/worker implementation. It has a non-current branch and cannot be accepted as equivalent to the clean-main rebuild without reconciling its 182-commit divergence and revalidating all SQL/ownership coverage.
- **PR #552** adds public and in-app request entry points and disclosure work, but its current described behavior sends requests for operator fulfillment by email. It is not automated deletion.

**Integration decision:** treat #721 as the backend integration candidate, #723/#722 as web local-data components, #719 as the Windows local-data component, and #552 as the request/disclosure UI candidate. Reconcile them against one reviewed ownership inventory and one lifecycle contract before integration. No production migrations, account freezes, destructive worker activation, or real account deletions are authorised by this audit.

### PR #721 source-level review (21 Dec 2026)

A separate implementation review is now committed at [ACCOUNT_DELETION_PR721_IMPLEMENTATION_REVIEW_2026-12-21.md](ACCOUNT_DELETION_PR721_IMPLEMENTATION_REVIEW_2026-12-21.md), and the findings are posted on PR #721.

- All 15 GitHub Actions runs on the reviewed PR head passed.
- The request intake, recent-auth requirement, owner-scoped status lookup, idempotent request creation, leased queue and manual-review-only worker are sound foundations.
- Keep the PR draft. The included schema manifest still names the older branch and calls its 98-column / 95-table inventory provisional. Refresh it against the exact current main schema before any executor work.
- The Auth BEFORE DELETE handler creates transaction-scoped cleanup/retention permits but does not clean them after FK cascades. Define safe post-cascade permit cleanup and an explicit retention/tombstone policy for raw UUIDs in deletion request/lifecycle metadata.
- Destructive execution, Storage cleanup, client local erasure and end-to-end deletion remain unimplemented.

This review found no reason to enable a destructive worker or run production migrations. It is a source-level review, not production-schema verification.

### Live production Supabase metadata (read-only, 21 Dec 2026)

The connected ShadeCode Student production database was inspected through read-only catalog metadata. No user rows or content were queried and no DDL was applied.

- **138** public base tables.
- **108** candidate account/identity columns across **98** tables under a broader explicit name pattern.
- **17** such columns have no declared FK on that exact column and require explicit classification.
- The live applied migration ledger has **245** entries and ends at `20261220134822` (`leaderboard_view_reads_public_projection`). PR #721's deletion migrations are not applied in production.
- The production schema still has `community_uploads.contributor_id NOT NULL`; the nullable retained-attribution change in PR #721 is not live.

The metadata-only inventory is committed at [PRODUCTION_ACCOUNT_IDENTITY_SCHEMA_SNAPSHOT_2026-12-21.md](PRODUCTION_ACCOUNT_IDENTITY_SCHEMA_SNAPSHOT_2026-12-21.md). The old PR manifest's 98-column/95-table count uses a narrower prior-branch inventory and is explicitly provisional; it must be regenerated/reconciled before any deletion executor.

The current Supabase security lint also reports four finding categories: leaked-password protection disabled (warning), 26 SECURITY DEFINER functions callable by authenticated users (warning, each needs authorization review rather than blanket removal), pg_net installed in public (warning), and 18 RLS-enabled tables with no policies (info, classify as intentionally service-only or broken access). These are live baseline findings, not findings introduced by the unmerged PR #721.

### Production FK, Storage and automation review (read-only, 21 Dec 2026)
A targeted fix was then committed to the PR #721 branch: `exam_question_topic_proposals.reviewer_id` now has a proposed `ON DELETE SET NULL` migration plus a two-account PostgreSQL contract test and dedicated workflow. The workflow was queued on PR head `d29020d0ec3f901886df99cb041ceefbfd6f4f9d`; verification is pending. The two unresolved direct NO ACTION blockers are now `exam_results.user_id` and `feedback.user_id`, whose data-retention decisions must not be guessed.

A migration-by-migration comparison of PR #721 against the live FK catalog subsequently found **three unresolved Auth-delete blockers** in the branch: `exam_results.user_id`, `feedback.user_id`, and `exam_question_topic_proposals.reviewer_id` (all NO ACTION). The other six direct blockers have proposed retention handling in the school-record, announcement and role-assignment migrations. The teacher-media cleanup queue also retains raw `account_id` and `object_name`; post-cleanup retention/erasure is not defined. See the updated PR #721 implementation review for exact requirements. Keep the PR draft.


A second live metadata pass expanded the account-erasure map beyond identity columns. Full snapshot: [PRODUCTION_ERASURE_FK_STORAGE_AUTOMATION_2026-12-21.md](PRODUCTION_ERASURE_FK_STORAGE_AUTOMATION_2026-12-21.md).

- **100** FK column relationships reference `auth.users`: 76 CASCADE, 15 SET NULL, 4 NO ACTION and 5 RESTRICT.
- **9 direct NO ACTION / RESTRICT blockers** require deliberate handling before Auth deletion: exam question reviewer, exam result owner, feedback owner, school announcement author, attendance actor and learner, attendance session creator/updater, and role assignment actor.
- Four private Storage buckets exist: `community-uploads-pending`, `past-papers`, `shadecode-backups`, and `teacher-media`. Exact-key/version deletion and shared-content retention must be implemented through Storage APIs, not broad metadata SQL.
- Storage ownership is represented through both `owner` and `owner_id`, while path conventions also encode user IDs. Both must be reconciled.
- Live triggers can enqueue push work, create analytics/Cortex events, sync revisions and update projections after writes. Deletion must fence and drain these effects.
- Four active pg_cron jobs dispatch push work and enqueue learning engagement/task/streak notifications. No account-deletion worker schedule is present in production.
- PR #721 remains manual-review only and is not deployed.

No production data, objects, migrations, cron jobs or account state were changed.

## 6. Critical issue clusters to close

1. **Data trust and production correctness:** authenticated Learn end-to-end acceptance and legacy-client review (the canonical schema/query mismatch appears corrected in current code and recent production evidence), canonical event-store/migration drift, production RLS/RPC grants, answer-key/challenge authorization, learner isolation and production query behaviour.
2. **Privacy and account lifecycle:** complete data inventory, user-facing deletion, server-side ownership and re-authentication, retries/cascade coverage, public deletion URL, accurate policy and Play Data Safety alignment.
3. **Offline integrity:** durable local persistence, account-scoped queues, idempotent replay, version/conflict policy, process-death recovery, reconnect and honest pending-state UI.
4. **Core learning loop:** generated lesson recovery, source grounding, reliable quiz/exam attempt save/resume, verified marking evidence, mastery transfer and useful next action.
5. **Platform parity:** real Android workflows and genuine Windows native workflows, with platform-specific adapters rather than pretending web parity equals native parity.
6. **Distribution and operations:** compatible hosting cutover, Android release readiness, Windows Store publisher/signing/certification, public product claims, support and monitoring.

## 7. Recommended release sequence

### P0: make the existing product trustworthy
- Complete authenticated Web/Android Learn end-to-end acceptance and legacy-client review; the canonical schema/query mismatch appears corrected in current code and recent production evidence.
- Complete privacy/data inventory and safe account deletion.
- Close critical Supabase/RLS/RPC and migration issues.
- Finish core Learn and exam-attempt persistence/recovery.
- Prove local-first sync and account isolation.

### P1: close the two native release lanes
- Consolidate overlapping PRs into capability groups; merge only reviewed, non-duplicative changes with current-head green CI.
- Re-run Windows MSIX install/launch/uninstall validation and complete physical Windows acceptance.
- Re-run the dedicated Android emulator smoke workflow, then complete physical Android acceptance.
- Confirm the signed Android release package and Play Console requirements.
- Complete Microsoft Store identity, signing, certification, listing and submission. Keep direct MSI/EXE artifacts as a separate distribution lane.

### P1: production web and hosting
- Prove the selected host can run every required Next.js API route, scheduled task, file/PDF/image dependency and long-running workflow.
- Verify deployed commit SHA, auth, storage, AI routing, offline behavior, monitoring and rollback.
- Do not switch production API origins or DNS until parity and rollback are proven.

### P2: expand after a reliable first release
- Broader Cambridge/ZIMSEC and additional curriculum coverage.
- Five-subject Virtual Lab, advanced Paper-to-Learning, deeper Cortex interventions and local AI.
- Discovery, Campus, teacher/parent/school experiences, WhatsApp/SMS expansion and ShadeNet.
- Linux and other future platforms.

## 8. Release definition

The first release is ready only when:
- P0 security/privacy/data integrity gates are closed with evidence.
- The core learner journeys pass end-to-end on web and Android, and the agreed Windows subset passes on Windows.
- Offline/reconnect/account-switch behaviour is tested rather than inferred.
- Current-head CI is green for all required workflows.
- Android distribution is approved and the Windows Microsoft Store path is genuinely submitted/published, not merely packaged.
- Production deployment, monitoring, support, privacy disclosures and rollback are ready.
- Physical acceptance is recorded for Android and Windows.

The full Cortex OS roadmap is intentionally larger than the first release. It should remain visible as a roadmap, but it must not prevent a safe, useful first release once these gates are satisfied.

## 9. Audit limitations

This checkpoint inspected repository metadata, two pages of open PRs, open issue search results, current workflow runs and selected job logs, the master roadmap, capability registry, work register, infrastructure plan, README and key release issues/PRs. It did **not** exhaustively inspect every source file, every PR diff, live production database, every deployed route, all connected provider accounts, or physical devices. Statuses above are therefore conservative and explicitly evidence-scoped.

## 10. Primary repository references

- [Master finish-line issue #299](https://github.com/mahambatakunda2008-afk/shadecode-student/issues/299)
- [Windows native foundation PR #717](https://github.com/mahambatakunda2008-afk/shadecode-student/pull/717)
- [Windows client acceptance issue #704](https://github.com/mahambatakunda2008-afk/shadecode-student/issues/704)
- [Account deletion and privacy issue #551](https://github.com/mahambatakunda2008-afk/shadecode-student/issues/298)
- [Android release issue #298](https://github.com/mahambatakunda2008-afk/shadecode-student/issues/551)
- [Current erasure PR #723](https://github.com/mahambatakunda2008-afk/shadecode-student/pull/723)
- [Master roadmap](../MASTER_SHADECODE_ROADMAP_2026-09-01.md)
- [Capability registry](../CAPABILITY_REGISTRY.md)
- [Master work register](../MASTER_WORK_REGISTER_AND_GROWTH_PLAN_2026-10-24.md)
- [Zero-cost infrastructure validation plan](../ZERO_COST_INFRASTRUCTURE_AND_AI_CAPACITY_PLAN_2026-12-19.md)
