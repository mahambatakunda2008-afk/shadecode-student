# Offline-first product acceptance requirements

Status: mandatory product requirement, not an optional enhancement
Date: 2026-12-12
Applies to: Shadecode Student web/PWA and native clients

## Non-negotiable outcome

After installation and the initial account/curriculum provisioning have completed while connected, a learner must be able to disconnect completely and use the app without first visiting individual pages, lessons, subjects, or features to make them available.

The learner must not have to manually open a page to cache it. Offline readiness is prepared automatically by the app.

**Every published lesson available to that learner's selected curriculum and entitlement must be fully readable offline.** "Fully" includes lesson text, structured blocks, worked examples, diagrams/images, notes, attached learning resources, and lesson-linked quizzes/activities required to complete the lesson. A cached route shell, title, thumbnail, or loading skeleton does not count as an offline lesson.

## Required behaviour

1. **Automatic first-run provisioning**
   - On first successful sign-in, resolve the learner's curriculum, level, subjects, and permitted lesson catalogue.
   - Automatically provision the application shell, route code, essential fonts/icons, curriculum index, lesson metadata, and lesson content in the background.
   - Do not depend on a learner opening routes or tapping each lesson.
   - Do not silently skip essential provisioning because the connection is slow or data-saver is enabled. Use resumable, low-concurrency batches and show a quiet, truthful readiness state.
   - Keep the app usable while provisioning; never block the learner behind a full-screen download gate.

2. **Complete lesson availability**
   - Download all lessons in the learner's assigned/published curriculum catalogue, not only recently viewed or individually selected lessons.
   - Persist structured lesson content in durable local storage (IndexedDB on web; equivalent durable storage on native).
   - Download and verify all lesson-linked assets. Store asset checksums/size and lesson-pack version so partial or corrupt packs are not marked ready.
   - Include notes, examples, diagrams, and lesson-linked quizzes/activities. A lesson is "offline ready" only when every required dependency is present and verified.
   - Resume interrupted downloads and update changed lessons without destroying valid existing offline copies.
   - Prioritise text and essential diagrams first; optional large media can be separately identified, but must never be misrepresented as part of a complete lesson pack.

3. **Whole-app offline operation**
   - The app shell and every core learning/study workflow must launch and navigate offline after provisioning.
   - Offline reads must come from local stores, not from API calls that happen to succeed in a warm browser session.
   - Learning, lesson navigation, quizzes, Verify where local question data exists, study plans, tasks, focus, timetable, saved papers, and progress capture must have explicit offline behaviour.
   - AI/network-only capabilities must degrade gracefully to deterministic/local capabilities. Never make cloud AI or a live session check a prerequisite for reading a downloaded lesson or using locally available learning tools.
   - Queue learner mutations locally and synchronise idempotently after reconnection. Preserve work across reloads, browser restarts, and temporary authentication/network failures.

4. **Storage, privacy, and account boundaries**
   - Keep offline data scoped to the correct learner. Account switching/sign-out must not expose another learner's lesson progress or private data.
   - Do not clear valid lesson packs during ordinary app updates or service-worker version changes.
   - Detect storage quota failures and report incomplete packs accurately. Never label a partially saved lesson as ready.
   - Use storage estimates and bounded, resumable batches suitable for low-end devices and metered connections. The product requirement is complete coverage of the learner's assigned lesson catalogue, not an unbounded download of unrelated curricula.

5. **No manual cache-warming dependency**
   - Route warming may improve navigation speed but is not the source of lesson availability.
   - Service-worker HTML/RSC caches are supplementary only. Lesson content must be saved as structured local data and be readable without cached HTML/RSC responses.
   - First-run provisioning must automatically enqueue all assigned lesson packs. A user opening a page must not be a prerequisite.

## Acceptance tests (release blocking)

Run against a clean browser profile/device with empty Cache Storage, IndexedDB, and service-worker state.

1. Install/open the app and sign in while online. Do not manually open any lesson or feature page.
2. Allow automatic provisioning to complete; verify the app reports all assigned lesson packs ready, with counts and failed items.
3. Close the app/browser. Disable networking completely.
4. Reopen the app directly at its normal entry point. It must restore the learner and render the app without network access.
5. Navigate directly to every assigned subject and lesson from the curriculum index. Open every lesson and verify all text, examples, diagrams, notes, resources, and quizzes render without network requests.
6. Complete and save a lesson activity/quiz offline; reload and restart the app. Work must remain intact.
7. Reconnect. Verify queued progress synchronises exactly once and does not overwrite newer local work.
8. Repeat with a throttled connection, interruption mid-download, storage quota pressure, app update, and account switch.
9. Capture coverage metrics: assigned lesson count, fully verified offline lesson count, missing/corrupt assets, pending bytes/items, and provisioning failures.

Release gate: **100% of the learner's assigned published lessons must pass the offline content check before the product claims complete offline lesson support.** Any missing lesson or required asset is a failed gate, not a warning.

## Current implementation status

The pilot branch automatically retrieves the learner's complete saved Learn catalogue through the authenticated, paginated `/api/learn?offlineCatalogue=1` endpoint and provisions complete saved/generated lessons into owner-scoped IndexedDB after sign-in, without opening lesson routes. Incomplete work retries on the next launch or reconnection.

It also retrieves curriculum knowledge only when its exact board, qualification, level, syllabus ID, syllabus version and subject ID match the learner's saved `profiles.curriculum_subjects` selection. The endpoint returns only rows marked `verified`; the client stores these records in a separate owner-scoped IndexedDB store. This is an offline curriculum reference pack, **not a complete lesson pack**: it does not convert objectives or scope statements into full teaching lessons.

A lesson is only marked `offlineReady` after its structured blocks validate and all detected media assets have been saved. Same-origin assets and external HTTP(S) assets that permit CORS fetching are included; an inaccessible required asset makes the lesson incomplete. Before skipping an existing lesson, the downloader rechecks that its recorded Cache Storage assets still exist. Refreshing lesson content preserves locally recorded progress and pending sync metadata.

The offline curriculum endpoint now also exposes a separate paginated collection of approved `published_learning_assets` matched to the learner's verified selected curriculum versions. The client provisions approved lesson assets into the same owner-scoped lesson store, checks the published asset version before reusing a local copy, and includes published lesson routes in background warm-up. Draft and in-review assets are excluded server-side. The legacy shared lesson bank was imported as 85 editorial drafts (5 Biology, 13 Computer Science, 13 Mathematics, 54 Physics); one Accounting lesson remains unmapped because there is no verified Accounting curriculum version. None of these drafts is learner-visible or eligible for offline provisioning until reviewed and published. See `docs/LEARNING_ASSET_EDITORIAL_WORKFLOW.md`.

The app automatically requests offline quiz packages for saved/generated lessons and approved published curriculum lessons. Published lesson quiz requests are authorized against the learner's configured subjects and use the shared published asset content; the offline-package path does not create a quiz attempt. Only deterministic quiz-engine results are accepted by background provisioning; this path does not invoke an AI provider. Lessons without an existing deterministic quiz bank are explicitly counted as unavailable, not ready.

The service worker warms visible/core app routes on any connection, uses low concurrency, requires a failure-free warm-up before recording success, and can prewarm dynamic `/learn/{lessonId}` documents in the background. Route warm-up is capped at 1,000 routes and 1,100 cached pages; exceeding that cap is reported as a failure rather than a successful complete warm-up.

This is a substantial implementation step, **not proof of the full product requirement**. The verified curriculum knowledge catalogue is not a published lesson catalogue; `lesson_library` is populated only from lessons that passed the existing usage threshold. The app still lacks a complete, versioned, published lesson catalogue for every topic in every assigned syllabus. The imported 85 legacy lessons are drafts, not published syllabus coverage. Deterministic quiz coverage is also partial. External assets without CORS support remain incomplete. Clean-profile no-pages-opened E2E testing, full published-lesson coverage, complete activity coverage, and every core app workflow remain release-blocking.

Do not treat passing service-worker, route-warming, or app-shell tests as proof that all lesson content is offline-ready.
