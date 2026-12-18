# Native Platform Parity Audit

**Reviewed:** 2026-12-18  
**Comparison:** web `main` versus `native/windows-port-mainline`  
**Status:** Initial source-level audit. Not a release certification.

## Release rule

Android and Windows must retain the complete learner-facing capability set available in the web product. Native delivery adds device integration and durable offline continuity; it does not remove online capabilities. When connected, native clients must still provide the applicable cloud AI, curriculum/content, account, synchronization, communication, assessment and service workflows. When disconnected, supported learning and learner-owned work must remain usable locally and reconcile safely later.

A route, Kotlin class, navigation item, or successful compilation is not proof that a complete user workflow works. Every capability below needs end-to-end acceptance evidence before it can be called parity-complete.

## Web product surface observed on `main`

The repository README and App Router tree expose these capability families:

| Capability family | Web source surface observed |
|---|---|
| Learner home and onboarding | dashboard, overview, onboarding, baseline, curriculum, subjects, courses |
| Learning and curriculum | learn, curriculum, courses, subjects, study, revision components |
| Cortex and learner intelligence | Cortex APIs, intelligence events, analytics, insights, memory insights, recommendations |
| Assessment and exam workflows | exam-hub, exam-sim, exams, challenges, results, exam sharing |
| Capture and verification | cortex-verify, workmate, math-checker, math-cortex, SNAP & EXTRACT related workflows |
| Practical and technical learning | practical-practice, comp-lab, code-lab, virtual-lab |
| Creation and project work | projects, project components, exports |
| Study organisation | study-plan, focus, tasks, timetable, goals |
| Collaboration and communication | studyspace, whatsapp, teacher, teacher-review, join-teacher, challenge |
| Engagement | achievements, leaderboard, daily challenge, streaks, XP-related components |
| Career and support | careers, support, feedback |
| Account and platform | settings, account APIs, sync, offline/PWA, sharing, notifications and exports |
| School-facing surfaces | teacher, teacher-review, join-teacher and related APIs |

The README also names Cortex, AI-assisted Learn, Exam Simulation, Exam Hub, Cortex Verify, Project Studio, study organisation, gamification and Careers Explorer as the current product surface. The master roadmap explicitly warns that maturity varies. This audit does not promote roadmap or prototype items to shipped status.

## Android source inventory

The native Android branch contains source implementations or dedicated modules for:
- Dashboard, Learn, practice, timetable, profile and learner setup.
- Exam Hub and Exam Simulation.
- Virtual Lab.
- SNAP & EXTRACT / Verify capture, OCR and editable extraction.
- Cortex, Cortex Insights, routing/orchestration and cloud Cortex integration.
- Offline lesson/content sync, task persistence, paper/rubric stores and exam-attempt storage.
- Notifications, notification sync, teacher messages and announcements.
- Speech capture, recognition, synthesis and local/cloud speech routing.
- The latest mainline speech additions: pronunciation submission and revision, contributor-owned history, reviewer queues and independent review decisions, voice-pack catalog/lifecycle management, and server-side policy/audit endpoints with schema and tests.
- Local model catalog, model manager and runtime.

**Speech availability boundary:** English has the built-in offline baseline and optional consent-based online neural synthesis. Shona, isiNdebele, Ndau, Tonga and Kalanga are not silently substituted with English. Their offline neural routes require an approved installed voice pack; the current synthesis UI reports approved-but-not-installed packs and does not yet enable pack installation in this build. Pronunciation contributions and review workflows do not themselves mean a production voice model is available.

The persistent bottom navigation currently exposes Home, Learn, Practice, Extract, Profile and Plan. Other source modules are entered through additional routes/actions in the destination host. Their presence is a source-level finding only; each workflow still needs functional and online/offline verification.

## Windows source inventory

The native Windows client is a Kotlin/Compose desktop application, not a web wrapper. The inspected implementation has functional native screens for:
- Sign-in and session restoration.
- Learn, downloaded lesson access and local progress/outbox.
- Tasks with local persistence.
- Study plan and one-shot Windows Task Scheduler reminders.
- Basic Home.

The Windows Home screen now reads account-scoped subject, lesson, completed-lesson and open-task counts from SQLite. Courses opens the native subject/lesson browser, Timetable currently shares the native Study Plan schedule, Focus has a native 15/25/50/90-minute timer with per-account atomic local persistence for duration, remaining time, running deadline and completed-session count; it resumes after app restart. Insights shows local per-subject lesson completion plus account-scoped saved Cortex observations and recent past-paper activity. Windows still does not have the full Cortex generation, prediction, recommendation and learning-decision loop. Insights is not full Cortex intelligence. A first native Past Papers workflow has now been added: account-subject-filtered syllabus browsing, level/session/year facets, catalogue search, authenticated signed-URL retrieval, bounded PDF download, account-scoped local storage and opening through the registered Windows PDF viewer. The signed-URL route is the existing Supabase `native-exam-paper` Edge Function, which verifies the learner's selected subjects before issuing a short-lived link. The initial implementation compiled and packaged in Windows CI; a follow-up change moved network/filesystem work off the Compose UI thread and aligned subject aliases with the shared matcher, and its CI is pending. Live Supabase/RLS/download and installed-Windows acceptance have not yet been run. A native Windows Exam Simulation workflow is now connected to navigation: authenticated secured-paper generation and marking through the existing native-exam-sim Supabase Edge Function, timed question navigation, written/MCQ answers, local attempt snapshots, process-restart restoration, retry-safe submission and result/weak-topic review. Windows compilation, local-persistence tests and MSI/EXE packaging passed in run #50339909373. This is build evidence only; live generation/marking and installed-device acceptance remain untested. Question bank, saved question workflows and full account management remain unfinished or incomplete. Windows Settings now loads and updates the existing profile display name, study level and subject list through the authenticated profile REST endpoint; academic curriculum identity editing, onboarding, a full recurring weekly timetable, assessments, full Cortex decision/generation workflows and notification preferences/recurring reminders remain unfinished or incomplete.

## Parity assessment

| Domain | Android | Windows | Required acceptance |
|---|---|---|---|
| Sign-in, account and profile | Source exists; verify full lifecycle | Sign-in exists; profile/setup incomplete | Create/sign in, refresh, account switch, sign out, recovery and scoped data |
| Home/dashboard | Source exists | Live local subject/lesson/progress/task counts; actions to Learn and Study Plan | Real learner state, actionable links, loading/error/empty states |
| Learn and courses | Learn source exists | Learn is functional; courses scaffold | Full curriculum selection, lessons, practice, media, AI help, save/reopen |
| Cortex intelligence | Cortex modules exist | Reads saved `cortex_insights` and `learner_brain_events` practice history; no native Cortex generation/decision loop yet | Cloud + local decisions, evidence provenance, recommendations and measured outcomes |
| Exam Hub / past papers | Native Exam Hub source exists | First native paper browser/download/offline-PDF slice implemented; live integration and installed-app acceptance pending | Search/download/read papers, mark schemes, provenance, saved papers/questions, attempts and offline access |
| Exam Simulation | Native source exists; end-to-end verification pending | Native timed workflow implemented and Windows CI build-verified; live service/device tests pending | Timed papers, answer writing, autosave, resume, marking, secure evidence recording and distinct retakes; verify online/offline and retry behaviour |
| Verify / SNAP & EXTRACT | OCR/capture source exists | Not connected | Mark + Help modes, correction, source recovery, document handling and evidence handoff |
| Virtual/practical labs | Native Virtual Lab source exists | Not connected | Experiment workflows, controls, results, graphing and saved work |
| Projects / StudySpace / Canvas | Not yet proven complete | Not connected | Project planning, evidence, canvas, exports and recovery |
| Tasks / focus / timetable | Tasks and timetable source exists; focus embedded in Practice | Tasks and study plan functional; Timetable shares Study Plan; native focus timer | Recurrence, independent weekly timetable, focus persistence/background alerts, durable reminders and offline edits |
| Insights / analytics | Cortex Insights source exists | Local per-subject progress plus account-scoped saved Cortex insights and past-paper activity | Accurate learner history, Cortex-derived signals and evidence-backed analytics |
| Achievements / leaderboard / challenges | Not yet proven complete | Not connected | Correct scoring, sync, safe sharing and anti-duplication |
| Careers | Not yet proven | Not connected | Search, save and recommendation workflows |
| Teacher/parent/school messaging | Announcements and school messages source exists | Not connected | Authenticated conversations, announcements, attachments and notifications |
| Sharing, files and exports | Platform source needs audit | Not connected | Native share sheet, file picker, import/export and permission handling |
| Notifications | Android notification center/sync source exists | Reminder adapter exists; delivery/identity gate unresolved | Device delivery, preferences, deep links, recurring schedules and offline queue |
| Offline and synchronization | Substantial local stores/workers exist; full acceptance pending | SQLite/outbox for selected domains | Fresh-install bootstrap, airplane-mode work, restart recovery, conflict/replay and account isolation |
| Online capability parity | Must be tested for every applicable service | Not achieved across scaffolded modules | AI/provider routing, cloud services, content refresh, account features and sync retained when connected |

## Build and release evidence

- Shared Kotlin tests, Android debug compilation/unit tests and Windows desktop compilation/persistence tests have passed in prior CI runs.
- The Android validation workflow now builds and uploads a debug APK for installation testing. This is a validation output, not a signed production release. The first native packaging attempt exposed an upstream Flite install target that tried to copy an unused host-only `flite_time` executable. Reconciliation adopts mainline's stricter `flite/install.cmake` helper, which installs the exact required headers and static libraries and fails if any required archive is missing. This fix awaits CI verification.
- Windows workflow run [#291](https://github.com/mahambatakunda2008-afk/shadecode-student/actions/runs/50330346412) passed end to end on 2026-12-18: desktop compilation, local-persistence tests, MSI packaging, EXE packaging, MSI Start Menu shortcut AppUserModelID registration, and artifact upload. The installer log explicitly confirmed registration of `com.shadecode.student.desktop` on the generated MSI shortcut. The MSI and EXE outputs are retained in [artifact 17241059668](https://github.com/mahambatakunda2008-afk/shadecode-student/actions/runs/50330346412/artifacts/17241059668). This verifies MSI metadata registration in CI, not actual toast delivery, installed-app upgrade/uninstall behavior, or Windows-device acceptance.
- Windows Past Papers UI-thread/subject-alias follow-up and native Exam Simulation implementation are included in commits through bb0540534c78532dc86797b7686eda1e657e8a30. Windows desktop compilation, persistence tests, MSI/EXE packaging, shortcut identity registration and artifact upload passed in [#50339909373](https://github.com/mahambatakunda2008-afk/shadecode-student/actions/runs/50339909373). The companion Android/shared integration run [#50339909182](https://github.com/mahambatakunda2008-afk/shadecode-student/actions/runs/50339909182) passed its Windows job; the Android/shared Kotlin and Android app build was still running at the time of this audit update and is not counted as a pass.
- No source-level audit can substitute for installation and real-device acceptance. Android device testing and Windows installed-app acceptance remain required.

## Branch reconciliation

**Reconciliation completed during this pass.** The native branch had 153 mainline commits missing and 115 native-only commits. A comparison against the common ancestor found exactly one overlapping changed path: `android/app/src/main/cpp/CMakeLists.txt`. The merge preserved the latest mainline CMake file and its dedicated `flite/install.cmake` helper, which installs only the required headers and static archives rather than invoking Flite's host-tool install target. The 44 other native-changed files were overlaid onto the latest main tree, and a two-parent merge commit was created: `9c8d7a0ccf94fd782825af3c09ea3a57aee96c97`. The native branch is now reconciled with `main` and has zero commits behind it; subsequent native audit commits remain ahead.

This brings the latest mainline speech pronunciation APIs, voice-pack lifecycle, Supabase functions/schema/tests, current progress-service changes and exam workspace update into the native branch while preserving the native Android/Windows implementation. The merge is structurally complete; CI and end-to-end verification remain required.

## Live Supabase backend verification

Read-only inspection of the connected `shadecode-student` project found:
- Project status is `ACTIVE_HEALTHY`.
- The database has 238 recorded migrations, latest `20261217152733`.
- No public speech-pronunciation contribution tables are present.
- No deployed Edge Functions named `native-speech-pronunciation`, `native-speech-synthesize` or `native-speech-transcribe` are present.
- The repository contains speech function code and a pronunciation schema SQL file, but the pronunciation schema is not yet represented by an applied migration. The Android contribution/reviewer panels are intentionally disabled by default. Do not enable them until the migration, Edge Functions, reviewer identities and security checks are in place.
- No Supabase schema or function deployment was performed during this pass.

The Supabase security advisor also reports `public.leaderboard_profiles` as a critical SECURITY DEFINER view and reports leaked-password protection disabled. Repository migration `20261116000200_profiles_private_read_leaderboard_projection.sql` deliberately restores an owner-executed, narrow six-column leaderboard projection because an invoker view would require anonymous access to the base `profiles` table. The advisor finding is therefore a known, documented design trade-off that needs deliberate security review, not an automatic instruction to flip the view to invoker mode. No security changes were made. Other SECURITY DEFINER function warnings were left untouched pending function-by-function authorization review.

## Release acceptance gates

A native release is not parity-complete until:
- Every applicable web capability has a native destination and a complete working workflow, not just a screen.
- Online-only services remain available when connected; offline behavior is additive.
- Supported offline content is provisioned without requiring each page to be opened first.
- Local writes survive app/process/device restart and reconnect without loss, duplication or silent overwrite.
- Account data is isolated and protected; sign-out/account switching cannot expose another learner's local data.
- Native calendar, clock, notifications, file access, sharing, audio, camera and document workflows use OS integrations where applicable.
- Android builds produce signed release artifacts and pass installation/upgrade tests on supported devices.
- Windows MSI/EXE installers install, upgrade, uninstall and deliver notifications correctly on a real Windows machine.
- Every parity row has a named test, result, and evidence link.

**Current decision:** neither native platform is ready to be described as a full web-parity release. Android has a wider implementation footprint than Windows, but both still require end-to-end parity verification and additional work.

## 2026-12-18 native Windows continuation

- Commit `8a6af9c520f7ca9762b21897a4aceccc93705bcf` adds account-scoped Focus timer persistence. Windows CI [#50395022421](https://github.com/mahambatakunda2008-afk/shadecode-student/actions/runs/50395022421) passed compilation, persistence tests, MSI and EXE packaging, and installer shortcut identity registration.
- Profile editing is implemented in Settings on the native branch: load and update `profiles.display_name`, `profiles.study_level` and `profiles.subjects` using the signed-in user's bearer token and the existing RLS-governed REST endpoint. This is not yet build-verified or live-account tested.
- Insights now loads the signed-in learner's saved `cortex_insights` and recent `learner_brain_events` past-paper completion history alongside local lesson progress. This is a read-only integration of existing Cortex evidence, not a replacement for the web Cortex engine or full native Cortex parity. This is not yet build-verified or live-account tested.
- The Android/shared Kotlin job from the Focus change was cancelled by subsequent pushes before its result could be established. A fresh final-commit run is required to verify the current profile and insights changes together.
