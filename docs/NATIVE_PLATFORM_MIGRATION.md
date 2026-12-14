# Native Platform Migration

## Product direction

Native Android and native desktop are the target product platforms. The web application is a temporary reference for feature discovery, behaviour, business rules, content, and API contracts during migration. It is not the long-term runtime or UI fallback.

**Non-negotiable:** no WebView-based app shell, browser redirects, external web-page substitutes, or feature-completing links. Rebuild workflows with native platform UI and integrations. Shared backend services and APIs may remain where they are platform-neutral; native clients own presentation, navigation, local state, files, offline behaviour, notifications, and platform integration.

## Completion gates

1. Inventory every web route, interaction, API call, data model, permission, and background task.
2. Implement equivalent native workflows in Android and desktop. Preserve functionality, not merely route names or screenshots.
3. Establish shared domain contracts and persistence rules without coupling native UI to Next.js pages.
4. Verify sign-in, account recovery, sync, offline-first operation, conflict handling, data export, accessibility, and low-end-device performance.
5. Run automated unit/integration/UI tests and real-device smoke tests for each migrated feature.
6. Retire web runtime dependencies only after all required features have native replacements and migration data is safe.

## Current Android foundation

The following native files exist on `main`. Their presence does not by itself establish feature parity or runtime correctness:

- `LlamaCppRuntime.kt`
- `MainActivity.kt`
- `NativeApi.kt`
- `NativeCloudCortex.kt`
- `NativeCortex.kt`
- `NativeCortexInsights.kt`
- `NativeCortexOrchestrator.kt`
- `NativeCortexRouter.kt`
- `NativeExamAttemptStore.kt`
- `NativeExamHub.kt`
- `NativeExamSimulation.kt`
- `NativeExtractStore.kt`
- `NativeLessonReader.kt`
- `NativeLessonSync.kt`
- `NativeLocalModelCatalog.kt`
- `NativeLocalModelManager.kt`
- `NativeLocalModelRuntime.kt`
- `NativeOfflineMarker.kt`
- `NativeOfflinePaperStore.kt`
- `NativeOfflineRubricStore.kt`
- `NativePdfViewer.kt`
- `NativePractice.kt`
- `NativeRoom.kt`
- `NativeRuntimeContext.kt`
- `NativeStore.kt`
- `NativeSubjectCatalog.kt`
- `NativeSubjectMatcher.kt`
- `NativeSubjectRepository.kt`
- `NativeSyncWorker.kt`
- `NativeVerifyApi.kt`
- `NativeVirtualLab.kt`
- `SessionStore.kt`
- `ShadecodeStudentApplication.kt`
- `StudentBottomNavigation.kt`
- `StudentDestinationHost.kt`
- `StudentTheme.kt`

## Existing native coverage signals

| Area | Existing native code | Current assessment |
|---|---|---|
| dashboard | `MainActivity.kt` | Partial native shell; parity not yet verified |
| learn | `NativeLessonReader.kt`, `NativeLessonSync.kt`, `NativeCortex.kt` | Partial native implementation |
| exam-hub | `NativeExamHub.kt`, `NativePdfViewer.kt`, `NativeOfflinePaperStore.kt`, `NativeOfflineRubricStore.kt` | Partial native implementation |
| exam-sim | `NativeExamSimulation.kt` | Native implementation exists; parity audit required |
| virtual-lab | `NativeVirtualLab.kt` | Native implementation exists; catalogue/activity parity audit required |
| practice | `NativePractice.kt` | Partial native implementation |
| cortex | `NativeCortex.kt`, `NativeCloudCortex.kt`, `NativeCortexInsights.kt`, `NativeCortexOrchestrator.kt`, `NativeCortexRouter.kt` | Native foundations exist; route-by-route parity required |
| subjects | `NativeSubjectCatalog.kt`, `NativeSubjectRepository.kt`, `NativeSubjectMatcher.kt` | Native data foundations; UI parity required |
| auth | `MainActivity.kt`, `SessionStore.kt` | Native entry/session flow; full auth parity audit required |
| extract | `NativeExtractStore.kt` | Native storage foundation; native capture/processing parity audit required |
| offline | `NativeSyncWorker.kt`, `NativeOfflineMarker.kt`, `NativeStore.kt` | Native foundations; end-to-end offline audit required |

## Current Android navigation audit

The current Compose destination host exposes six top-level destinations:

| Native destination | Implemented screen entry point | Web areas that still need explicit parity mapping |
|---|---|---|
| Home | `DashboardScreen` | Dashboard, discovery, projects, careers, support, overview |
| Learn | `LearnNativeScreen` | Lessons, quizzes, lesson history, paper sessions, tutorials, courses, curriculum, baseline |
| Practice | `NativePracticeScreen` | Practice, focus, tasks, study plans, revision, study library, assessments, analytics |
| Extract | `SnapExtractScreen` | Verify/Cortex Verify, resources, OCR, Math Checker, Math Cortex, feedback |
| Profile | `ProfileNativeScreen` | Settings, achievements, leaderboard, insights history, account and data controls |
| Plan | `NativeTimetableScreen` | Timetable, study plan, WhatsApp, StudySpace, collaboration |

Additional native destinations currently reachable from the dashboard are Exam Hub (`NativeExamHubScreen`), Exam Simulation (`NativeExamSimulationScreen`), and Virtual Lab (`NativeVirtualLabScreen`). These are real native entry points, but the full web workflows behind each area still require parity testing.

**Important gap:** the six-tab shell is not the complete product information architecture. The route register above includes many areas that are not yet represented as dedicated native destinations. They must be added to native navigation or deliberately consolidated into clear native workflows without losing functionality.

## Web route migration register

Web page routes discovered in `src/app`: **90**. Each route below must be classified as a student feature, shared flow, admin/teacher workflow, public/support page, or obsolete route, then mapped to a native destination or explicitly retired with an approved replacement.

- [ ] `/(app)/achievements/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/(app)/admin/exam-hub/boards/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/(app)/admin/exam-hub/manage/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/(app)/admin/exam-hub/moderation/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/(app)/admin/exam-hub/questions/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/(app)/admin/exam-hub/upload/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/(app)/admin/feedback/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/(app)/analytics/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/(app)/baseline/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/(app)/careers/[slug]/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/(app)/careers/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/(app)/code-lab/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/(app)/comp-lab/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/(app)/cortex-verify/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/(app)/cortex-verify/resources/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/(app)/curriculum/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/(app)/dashboard/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/(app)/discovery/activity/[activityId]/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/(app)/discovery/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/(app)/exam-hub/contribute/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/(app)/exam-hub/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/(app)/exam-hub/papers/[paperId]/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/(app)/exam-hub/papers/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/(app)/exam-hub/questions/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/(app)/exam-hub/saved/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/(app)/exam-hub/weak-topics/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/(app)/exam-sim/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/(app)/exams/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/(app)/feedback/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/(app)/focus/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/(app)/insights/history/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/(app)/leaderboard/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/(app)/learn/[lessonId]/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/(app)/learn/[lessonId]/quiz/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/(app)/learn/history/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/(app)/learn/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/(app)/learn/paper/[sessionId]/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/(app)/learn/paper/new/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/(app)/learn/subjects/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/(app)/learn/tutorials/[id]/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/(app)/learn/tutorials/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/(app)/math-checker/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/(app)/math-cortex/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/(app)/practical-practice/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/(app)/projects/[id]/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/(app)/projects/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/(app)/settings/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/(app)/study-plan/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/(app)/study/library/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/(app)/study/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/(app)/study/revise/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/(app)/studyspace/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/(app)/subjects/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/(app)/support/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/(app)/tasks/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/(app)/timetable/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/(app)/virtual-lab/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/(app)/whatsapp/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/(app)/workmate/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/(public)/auth/forgot-password/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/(public)/auth/login/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/(public)/auth/reset-password/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/(public)/auth/signup/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/(public)/auth/verify/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/(public)/download/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/(public)/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/admin/ai-usage/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/admin/analytics/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/admin/careers/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/admin/curriculum/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/admin/growth/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/admin/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/admin/traction/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/challenge/[id]/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/courses/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/exam-hub/sources/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/join-teacher/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/offline/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/onboarding/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/overview/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/results/[id]/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/share/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/sync/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/teacher-review/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/teacher/invites/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/teacher/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/teacher/review/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/teacher/tutorials/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/teacher/tutorials/review/page.tsx` | Native destination: TBD | Status: Not audited
- [ ] `/win/page.tsx` | Native destination: TBD | Status: Not audited

## Native desktop

No dedicated native desktop application source tree was found in the repository during this inventory. Desktop is therefore a platform workstream to establish, not a capability to assume. Evaluate a shared Kotlin Multiplatform domain/data layer with native desktop UI, reusing business logic where appropriate while keeping platform UI genuinely native.

## Working rules

- Web remains a reference until native parity is demonstrated; do not silently remove web capabilities during migration.
- Android and desktop are first-class and must not depend on opening the web deployment to finish a task.
- Prefer shared domain logic, data contracts, validation, and sync rules; keep platform-specific UI and integrations native.
- Every migration item needs implementation evidence and tests before being marked complete.
- Do not claim parity based on a screen existing. Verify complete user journeys and persisted outcomes.
- Keep commits small and direct to `main`; avoid overlapping pushes that cancel validation runs.
