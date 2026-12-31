# ShadeCode Student: Android ↔ Web parity audit

**Audit date:** 2026-12-31  
**Baseline:** `main` at `0a18daf23c1eae16d1ca6d095895481d016c9eab`  
**Status:** Source inspection only. No runtime or device test is implied.

## Product requirement

ShadeCode Student is one product across web and Android. Core capabilities, terminology, learner profile, curriculum semantics, workflows and information architecture must match. Android should use native Compose UI and platform capabilities; parity does not mean embedding the website in a WebView or forcing identical pixel layouts.

The web application is the current reference for the learner-facing information architecture. A route's existence is not proof that the feature is complete or production-ready. Before parity is claimed, each capability must be checked for actual behavior, data contract, permissions, offline behavior and tests on both clients.

## Evidence inspected

- `src/lib/navigation.ts`: experience-aware web navigation groups and route definitions.
- `src/components/layout/Sidebar.tsx`: desktop navigation, profile/XP/streak context, role-dependent school/learner finance links and task/exam badges.
- `src/components/layout/BottomNav.tsx`: experience-aware mobile primary navigation and a “More” sheet containing the remaining destinations.
- `src/app/(app)/layout.tsx`: authenticated app shell, learner/admin shell selection, offline status/warmup, learning-event sync, evidence recorder, experience guard/context, Cortex command bar, feedback and achievement UI.
- `android/.../StudentBottomNavigation.kt`: fixed six-item native navigation.
- `android/.../StudentDestinationHost.kt`: native destination routing and app-level scaffold.
- `android/README.md`: native architecture and documented capability limitations.
- `docs/roadmaps/SUBJECT_PERSONALIZATION_AND_ANDROID_RELEASE_REGISTER_2026-10-27.md`: existing parity and release requirements.

## Confirmed mismatch: navigation and shell

| Area | Web reference | Android source observed | Finding |
|---|---|---|---|
| Mobile primary navigation | Changes by academic experience. School: Home, Courses, Comp Lab, Exam Sim, More. | Fixed Home, Learn, Practice, Extract, Profile, Plan. | **P0 mismatch** |
| Secondary destinations | Experience-filtered “More” sheet with the same route catalogue as desktop sidebar. | No equivalent general destination browser in the inspected scaffold. Several destinations are hard-coded as header actions or transient Boolean overlays. | **P0 mismatch** |
| Desktop navigation model | Grouped sidebar: Study, Comp Lab, Practice, Connect, Tools, Progress (school experience), plus role-gated finance links. | Compact top bar with Cortex, Fees, messages and notifications; fixed bottom tabs. | **P1 mismatch** |
| Learner context | Sidebar profile card, study-stage terminology, streak and XP progress. | Profile screen exists; no equivalent persistent learner-context navigation card is evidenced in the inspected shell. | **P1 mismatch** |
| Badges | Shared nav badge hook for tasks and assessments. | Notification unread badge is in top bar; equivalent task/exam nav badges not evidenced. | **P1 mismatch** |
| App-wide shell | Offline status/warmup, lesson evidence recorder, experience guard/context, Cortex command bar, achievement toast, feedback widget. | Native scaffold, speech FAB, notification loading and feature-specific screens. | **P1 parity review** |

## Native capability inventory from source

The inspected native host directly renders:
- Dashboard
- Learn
- Practice/focus
- Snap & Extract
- Profile
- Timetable
- Tasks
- Exam Hub / past papers
- Exam Simulation
- Virtual Lab
- Cortex Chat
- Notifications
- Announcements
- School messages
- My School Finance
- Shadecode Speech dialog

The Android README explicitly records limitations in Snap & Extract: graph/diagram understanding, offline translation, audio/video transcription and pixel-level image redaction are not yet supported. These are capability gaps, not merely styling differences.

## Web navigation inventory

The web school experience declares these destinations in `src/lib/navigation.ts`:
- Home, Focus, Tasks, Assessments, Past Papers, Exam Sim, Cortex Verify
- Learn, Tutorials, Comp Lab, Courses, Projects
- StudySpace, Timetable, Study Plan, Progress, Leaderboard, Insights
- Study Session, Achievements, Share, WhatsApp, Virtual Lab, Biology Practical
- Settings

The actual available groups are filtered by learner experience, allowed routes and subject metadata. Do not show every destination to every learner. Also preserve role-gated School Administration, School Finance and My School Fees links.

## Dashboard parity findings (source-level)

Inspected the actual web dashboard chain:
- `src/app/(app)/dashboard/page.tsx` mounts `DashboardWatchdog`.
- `src/components/dashboard/DashboardWatchdog.tsx` mounts `ExperienceDashboard` and guards startup.
- `src/components/dashboard/DashboardReimagined.tsx` is the data-backed learner dashboard implementation.
- Android `MainActivity.kt` contains `DashboardScreen`, which composes `NativeCortexInsightsCard` and `NativeLearningAnalyticsCard`.

| Dashboard capability | Web implementation | Android implementation observed | Parity |
|---|---|---|---|
| Learner greeting/context | Time/activity-aware greeting and learner name | Generic greeting plus display name | Partial |
| Next best action | Cortex recommendation with reason, duration and Begin action; first-topic fallback for new learners | Cortex insight history, but no equivalent prioritized next-action card evidenced | Gap |
| Daily goals/review | Builds up to three goals from urgent exams (0–7 days), high-priority evidence-backed review, latest unfinished lesson, later exams (8–21 days), standard review and Cortex recommendations | Android now has a native daily-goal card ranking urgent exams, latest unfinished lesson and later exams from saved dates/progress; evidence-backed review and Cortex recommendation inputs remain unconnected | Partial |
| Streak and goal tracker | Canonical Cortex streak plus weekly focused-study-time goal | Android reads the canonical current/best streak and weekly freeze availability, and reads/saves the same focused-session goal and current-week duration; both native summaries currently require a connection | Partial |
| Progress and performance | Overall completion and average exam score metrics from student-intelligence services | Local lesson completion/practice summary; no equivalent exam-score metric evidenced | Partial |
| Subject progress | Subject tiles show completion percentage and completed/total lessons, opening the subject | Dashboard subject rows now show locally recorded completed/total lesson counts and a completion bar from Room lesson-progress records | Partial |
| Recent learning | Three most recently attempted lessons with subject, progress and resume action | Dashboard now resumes the latest in-progress cached lesson from account-scoped Room progress; currently one resume card, not the web three-item list | Partial |
| Upcoming exams | Next five dated exams from the account | Dashboard queries and displays the next five dated exams, with an account-scoped DataStore cache and explicit offline state | Partial |
| Weak areas and insight | Weak-topic focus card with score and practice action, plus latest Cortex insight | Saved Cortex insight feed; no equivalent scored weak-area action evidenced | Partial |
| Export | Exports a progress summary from dashboard | No dashboard export affordance evidenced | Gap |
| Resilience | Cached core/intelligence data, stale-data banner, independent retries and non-blocking secondary requests | Local Room/store data, account-scoped offline exam snapshot and independent secondary loading; streak still requires a connection and dashboard-wide freshness/retry behavior remains incomplete | Partial |

**Important distinction:** Android already has useful native learning-history and Cortex evidence surfaces. The gap is not “Android has no dashboard”; it is that the two dashboards prioritize different learner jobs and expose different evidence and actions. Do not duplicate web backend calculations blindly. Define shared data semantics first, then implement native equivalents using existing local-first repositories and canonical sync contracts.

### Dashboard implementation order
1. Align the top of the dashboard around a learner-specific next action, with a real destination and honest fallback when Cortex has no recommendation.
2. Subject-level completion counts and bars are surfaced from local Room records. The dashboard now also presents a real next action: the first unfinished task opens the task list; when no unfinished task exists, Continue learning opens the native Learn destination. This is an honest native fallback, not a claim that Android has web's Cortex-ranked recommendation engine. Recent-lesson resume now uses the canonical lesson ID stored in account-scoped Room progress and opens the native lesson reader. Android currently surfaces one latest in-progress lesson rather than the web's three-item recent-learning list.
3. Upcoming exams are displayed from the account-scoped `exams` table, ordered by date and limited to five. The native daily-goal card now applies the web goal's 21-day exam window, seven-day urgent tier, one-exam-per-subject rule and unfinished-lesson placement. The schedule is not cached offline yet. Review suggestions and Cortex recommendations are intentionally not fabricated: the authenticated web student-context route needs a supported app-origin configuration or a dedicated native/Edge contract before those inputs can be connected.
4. Add direct weak-topic navigation, full PDF/CSV/JSON export parity, and offline/recovery behavior for streak and weekly-goal summaries without inventing metrics or treating local activity as server-confirmed mastery.
5. Test cached, empty, error, offline and reconnect states on Android and web.


### Authenticated review/Cortex contract traced

The web dashboard requests `GET /api/cortex/student-context` with its authenticated browser session. The route also explicitly supports a native-style `Authorization: Bearer <Supabase access token>` request: it verifies JWT claims, resolves the learner's verified curriculum, and returns the scoped Cortex student context with `reviewSuggestions.items` and `reviewActivity.sessions`. The context is derived from learner-owned profile, Cortex memory, topic mastery and Cortex events under the authenticated Supabase client/RLS.

The Android `NativeApi` currently targets only `BuildConfig.SUPABASE_URL` and has no configured ShadeCode application-origin field. Therefore it cannot safely call the Next.js route yet. Do not send this request to the Supabase REST base URL, and do not hardcode a guessed Cloudflare hostname.

**Integration prerequisite:** provide the canonical Cloudflare Pages/custom-domain app origin as a build-time configuration (for example, a validated HTTPS `SHADECODE_APP_URL`), then add a bounded native GET client for `/api/cortex/student-context` with the current Supabase access token. Validate the origin, response schema version and account identity; keep review activity and suggestions account-scoped; fail closed to no review goal on 401/403/503; never persist raw tokens in logs. The native review launch must also create the same canonical review-session marker/event semantics used by web, rather than merely navigating to a topic.

This is now a traced integration path, not an unknown backend contract. It remains unimplemented until the canonical app origin is supplied by the Cloudflare deployment configuration and the native response/launch behavior is tested.

## Priority implementation sequence

### P0. One shared navigation contract
- Define a native destination catalogue keyed by stable route IDs, not integer positions.
- Derive visible destinations from the learner's stage/experience and selected subjects using semantics aligned with web `getExperienceNavGroups`.
- Implement a native “More” destination sheet and experience-appropriate primary navigation.
- Ensure notification/deep-link routes resolve to the same destination IDs.
- Keep native-only features discoverable without displacing shared core destinations.
- Do not expose destinations whose native screen is not implemented; mark them as unavailable/in development in the parity register rather than routing to a misleading screen.

### P1. Close the core learner workflow gaps
- Compare Dashboard, Learn, Courses/subject management, Exam Hub, Exam Sim, Tasks, Focus, Timetable, Cortex and Profile field-by-field.
- Use the same learner identity, subject IDs, study stage, curriculum/qualification and progress semantics.
- Add missing native screens only after the corresponding web workflow and data contract are understood.
- Preserve native offline-first behavior and show clear online/offline capability states.

### P1. Shell parity
- Bring persistent learner context, notification/task/exam badges, offline/sync state, achievements and feedback affordances into the native shell where appropriate.
- Keep native back behavior, accessibility, compact-screen ergonomics and Android system navigation correct.

### P2. Full destination parity
- Audit and implement Comp Lab, Projects, StudySpace, Study Plan, Analytics/Progress, Leaderboard, Insights, Achievements, Share, WhatsApp, Settings and Cortex Verify.
- Check role-gated school administration/finance separately; do not leak staff-only destinations to learners.
- Keep native-only capabilities (for example device OCR, local model management and speech) as additions, not substitutes for web capabilities.

## Acceptance gate

A feature is **parity complete** only when:
1. It is available to the same eligible learner cohort on both clients.
2. It uses the same canonical profile, subject, curriculum and learning-event semantics.
3. Core create/read/update/delete or learning flows behave consistently.
4. Loading, empty, error, offline and recovery states are handled.
5. Permissions and account isolation are equivalent.
6. Automated tests pass and Android build/CI passes.
7. Real-device smoke tests cover the user journey before a release claim.

## Latest-head verification update (2027-01-01)

The latest verified PR head is `dc99603c82b5d8119fe64cdfab0c26cf717d7e97`.

- CI run #53052333559 passed.
- Android emulator smoke run #53052333519 passed: unit tests, debug APK build, native runtime architecture verification, and Pixel 6 emulator install/launch.
- Android App packaging run #53052333568 passed: project validation, Android unit tests, instrumentation-test compilation, debug APK build, emulator install/launch, signed release APK and Play Store AAB build, signature/package metadata verification, checksum generation and artifact uploads.
- The signed release APK, Play Store AAB, debug APK and checksums are available from [workflow run #53052333568](https://github.com/mahambatakunda2008-afk/shadecode-student/actions/runs/53052333568). Release/AAB/checksum artifacts expire 2027-01-30; debug APK expires 2027-01-14.
- The emulator smoke workflow does **not** execute connected Android instrumentation tests. Packaging compiles instrumentation tests but does not execute them. Therefore the newly added Compose navigation instrumentation tests remain unverified on an emulator.
- The connected FileProvider instrumentation test covering TXT/CSV/JSON/PDF passed in emulator run #926 on earlier commit `b2f300114b4d09239f1959202633248492ae6501`; do not attribute that connected pass to the latest head.
- The topic-matching helper has unit coverage. A dedicated Compose end-to-end Dashboard → Learn navigation assertion remains outstanding.
- Exam-performance parser tests, native dashboard integration, Android unit tests, instrumentation-test compilation, debug install/launch and signed release packaging all passed on the latest head. This verifies the implemented exam-performance code's build and unit-test path, but does not establish connected instrumentation-test coverage or full web parity.

The previous “Immediate next work” checklist below is superseded by this update. Remaining parity and integration gaps are still listed above and are not considered complete.

## Explicit non-claims

- This audit does not assert that every listed web route is complete.
- This audit does not assert that every native screen has been runtime-tested.
- This audit does not claim a production deployment, Android release or real-device acceptance.


### Offline upcoming-exam cache

Android now persists the latest five upcoming exam records in DataStore under an account-specific key. The dashboard reads that learner's cached records immediately, refreshes from the authenticated Supabase API, and replaces the cache only after a successful response. If refresh fails, the dashboard retains the account-scoped snapshot and labels it as offline data. An authoritative empty server response is also saved, so previously removed exams do not reappear after a successful refresh.

The cache stores only exam ID, subject label and exam date; it does not store credentials or additional learner profile data. Account IDs are part of the preference key, and an empty account ID is rejected.

### Canonical study-streak display

Android now reads `current_streak`, `longest_streak` and `streak_freeze_week` from the learner's own `cortex_memory` row using the authenticated Supabase REST session. It displays the same current/best streak and weekly freeze availability concepts as web. This is deliberately read-only: native does not create or mutate streak records, so canonical streak transitions remain owned by the existing learning-event pipeline. A failed read is shown as unavailable rather than inventing a zero streak. The display currently requires a connection and does not yet have an offline cache.

### Recent learning, focus risk and progress sharing

Android now renders up to three most recently updated unfinished lessons with saved progress from account-scoped Room records. Each row resumes the corresponding native lesson. The focus-area card reads the learner's own `topic_mastery` rows and applies the same retention-risk heuristic as `src/lib/cortex/retentionRisk.ts`: weaker mastery increases decay sensitivity, elapsed days and a bounded downward-trend penalty determine risk, and only scores at or above the existing threshold are shown. The UI explicitly labels this as a prioritisation heuristic, not an exam-performance prediction. The action opens the native Learn destination; deep-linking directly to the selected topic remains a follow-up.

The dashboard now offers native TXT, CSV, JSON and PDF exports using currently available account-scoped data (weekly focused time, subject lesson completion and upcoming exams). Files are generated in app cache and shared through the existing FileProvider with read-only URI grants. The native focus-area action passes the selected subject and topic into Learn; Learn selects the matching subject, opens a matching saved lesson when available, or pre-fills the requested topic for native Cortex lesson generation when no saved lesson matches. The export share path has passed the connected emulator instrumentation test on commit `b2f3001`. Topic matching has passed unit tests on the same commit; a dedicated end-to-end Compose navigation assertion remains outstanding.


### Export sharing instrumentation coverage

Added `NativeProgressExporterInstrumentedTest` under `android/app/src/androidTest`. It creates TXT, CSV, JSON and PDF exports through the production share-intent path, checks the ACTION_SEND metadata and read-URI grant, opens each FileProvider URI through the app ContentResolver, and verifies non-empty format-specific content (including the PDF signature). This is stronger than serializer unit tests or app launch alone. The test passed as part of Android emulator workflow #926 on commit `b2f300114b4d09239f1959202633248492ae6501`.


### Native navigation instrumentation coverage (added 2027-01-01)

Added `StudentBottomNavigationTest` under `android/app/src/androidTest` with Compose UI test dependencies. It exercises three real composable interactions:
- Learn invokes the native destination-selection callback with destination index 1.
- More opens the sheet and selecting Tasks invokes the `tasks` destination callback.
- Exam Sim invokes its dedicated native action.

These tests are **added but not yet verified on an emulator**. The existing Android packaging workflow compiles instrumentation tests but does not execute them; the Android emulator smoke workflow does execute `:app:connectedDebugAndroidTest`. Do not mark this coverage as passed until that workflow reports success on the current branch head.

The dedicated weak-topic Dashboard → Learn end-to-end test remains separate and outstanding. The new navigation tests verify the bottom navigation and More-sheet callback wiring, not the dashboard's data-driven topic selection or lesson resume path.


## Exam performance parity (added 2027-01-01)

- Android now reads the signed-in user's `cortex_memory.exam_scores` array, the same canonical source used by the web `PerformanceService`.
- The native dashboard displays the overall percentage average, the average of the five most recent saved results, and the number of results.
- Legacy score-only entries remain supported using the web service's backward-compatible percentage interpretation.
- Empty history and sync failure have separate honest UI states; no synthetic zero score is shown.
- Parser tests cover empty history, chronological recent-five aggregation, legacy entries, and malformed rows.
- Latest-head CI and Android packaging passed on `dc99603c82b5d8119fe64cdfab0c26cf717d7e97`. The parser tests passed with Android unit tests; instrumentation tests compiled, and the APK installed/launched on Pixel 6. The emulator smoke workflow does not execute connected instrumentation tests, so no connected UI-test pass is claimed.
