# Teacher Tutorial Studio

## Goal
Give teachers one cross-platform authoring and review workflow for lessons that combine text, images, sketches, diagrams, graphs, tables, audio and video. This is a separate author-owned content system; it does not write directly into the learner-facing `lesson_library`.

## Content contract
A tutorial is an ordered array of versioned blocks. Each block has a stable `id`, a `type`, and type-specific fields. Initial supported types:

- `text`: rich plain text / Markdown-safe content
- `image`: private media asset, alt text, caption and optional credit
- `diagram` / `sketch`: image-backed visual with a descriptive caption
- `video`: provider (`youtube` or `drive`), validated provider ID or file ID, title, caption, optional transcript
- `audio`: provider-hosted or uploaded audio with transcript
- `graph`: structured axes, labels, ranges and plotted series, rendered natively
- `table`: structured headings and rows

Unknown block types must be rejected by server validation, not silently rendered. Media URLs are not trusted as arbitrary HTML or iframe markup. Text and graph blocks may carry an optional `visual` object using the native vector-scene contract: either a named offline preset or bounded custom geometry. This lets an explanation place a diagram directly beside the teaching text, while graph blocks can combine plotted data with an illustration. The server validates this object before draft save or review submission.

## Workflow
`draft -> in_review -> verified -> published`

A reviewer may instead return `changes_requested` or `rejected`. A changed tutorial increments its version. A verified/published version is immutable; edits require a new draft/version. Reviews are tied to the exact version. Publication is an admin action and must not be conflated with review approval.

## Media and low-data rules
- Storage bucket `teacher-media` is private.
- Object paths are scoped to the uploader: `<auth-user-id>/<tutorial-id>/<random-file-id>.<ext>`.
- Upload allowlist and 50 MiB hard ceiling are enforced in storage and must also be enforced in the API.
- Signed read URLs are short-lived and issued only after authorization.
- YouTube/Drive embeds are click-to-load, never eager-load. Show provider, duration when known, captions/transcript availability and a data-use warning.
- No autoplay. Respect reduced motion and user data-saver preferences.
- Text, captions, transcripts and structured diagrams remain useful without video playback.

## Security and publication
- RLS separates author drafts from reviewer queues.
- Teacher/admin role checks are server-side; client-supplied role, owner, status or publication fields are never trusted.
- Reviews are append-only evidence for the exact tutorial version.
- Students must not read drafts or in-review assets through a public storage URL.
- The tutorial system must be integrated into the existing subject-access gate before student delivery.

## Implementation sequence
1. Schema, RLS and private bucket (this migration).
2. Server-side validation for block payloads and provider URLs.
3. Teacher draft CRUD API and editor shell, including curated native presets and custom vector-scene preview.
4. Authenticated media upload + signed preview URLs.
5. Video provider parsers and click-to-play renderer.
6. Review queue, version-bound verdicts and admin publication.
7. Student delivery through subject access and offline caching for text/images.
8. E2E tests across desktop, narrow mobile and Android WebView.

## Important boundary
This migration intentionally does not modify `lesson_library`, publish any tutorial, or grant new roles. Applying it to production requires a separate reviewed deployment step.


## Native vector authoring

- Text and graph blocks expose the native vector-scene editor. A text block can place a named offline preset or bounded custom diagram alongside its explanation; a graph block can combine plotted data with an illustration. No raster image upload is required.
- The API validates every optional `visual` object using `src/lib/teacher/native-vector-scene.ts`. Preset names, dimensions, primitive types, point counts, coordinates, IDs, palette tokens, labels, and animation duration are bounded before persistence.
- The teacher editor offers preset selection; the server validator also accepts valid custom geometry for future authoring tools. Native Android validation remains the final rendering gate.
- This is authoring infrastructure only. It does not automatically publish teacher tutorials into the learner lesson library or claim that existing production lessons now contain these illustrations.


## Native learner compatibility

- The teacher review screen now renders custom vector scenes using the same bounded scene model and shows named presets as offline native references.
- Android lesson-block parsing already accepts an optional `visual` object. Instrumentation-independent unit tests now cover a teacher-shaped custom graph scene and a named offline preset, including preservation of the surrounding lesson text.
- This verifies payload compatibility between the authoring format and native parser. It does not publish teacher tutorials into learner accounts or make the teacher tutorial table a learner content source. That integration needs a deliberate shared-curriculum access model and subject authorization, rather than copying reviewed content into individual `learn_lessons` rows.


## Native learner delivery

- Published tutorials are now readable by the native Android client through the authenticated Supabase Data API. A consolidated database RLS SELECT policy retains author and reviewer access while exposing to learners only rows with `status = 'published'` whose subject matches the signed-in learner's own `profiles.subjects` array. Learners receive read-only access; draft, review, verification and publication permissions remain unchanged.
- Native Learn requests a compact published-tutorial index for the selected subject. Opening an item fetches its current published version, stores its supported text/vector blocks in the account's local Room database, and opens it in the existing native lesson reader.
- Downloaded teacher tutorials use a distinct local ID namespace, remain separate from generated/learner lessons, and are not sent to the learner lesson-create or progress-sync endpoints. Their reading progress is device-local.
- If a later network request fails, a previously downloaded tutorial remains readable. A successful response that says the tutorial is no longer available does not fall back to stale cached content.
- The first native delivery slice supports text and validated graph blocks carrying a native `visual` scene. Text blocks can now carry a visual directly, so a concept explanation and its diagram stay together in the same offline lesson block. Other media types are deliberately not represented as downloaded assets yet; the reader adds a clear note when a tutorial includes unsupported media. This does not claim video, audio, image or external file offline delivery.
- New database contract test: `supabase/tests/native_teacher_tutorial_access.test.sql`.


## Version-aware native cache

- The native Room lesson row stores the teacher tutorial's published version separately from the publication timestamp. Database migration 11→12 adds the version column with a safe default for existing cached rows.
- The published index compares the server version with the locally cached version and labels a newer publication as an update. Opening the tutorial fetches the current published detail and atomically replaces the local copy only when a supported detail is returned.
- If the network request fails, the existing offline copy remains readable. A successful empty/unauthorized response still does not expose stale cached content.
- Existing cached rows without version metadata are treated as version 0 and are refreshed the next time they are opened online.


## Private media access for learners

- Teacher assets use the existing private Supabase Storage bucket `teacher-media`; the bucket is not made public.
- Storage object paths use the author ID as the first folder and tutorial ID as the second folder. Learners may read an object only when the path owner matches the tutorial author, the tutorial is published, and its normalized subject matches one of the learner's configured profile subjects.
- Existing author, teacher-reviewer and admin access is retained. The learner policy grants read access only and does not grant upload, update or delete permissions.
- The current bucket permits JPEG, PNG, WebP and AVIF images (along with other existing media types) and has a 50 MiB object limit. Native low-data delivery will still need learner-controlled downloads and smaller image budgets; the bucket limit is not a recommended download size.
- At the time this access slice was verified, the bucket contained zero teacher-media objects and the teacher tutorial table contained zero rows. Policy infrastructure is live, but no real learner media transfer has yet been demonstrated.


## Native image delivery slice

- Native parsing accepts only image/diagram/sketch blocks whose storage path is nested under the exact tutorial author and tutorial IDs. Supported native formats are JPEG, PNG and WebP; unsafe paths and unsupported formats remain explicit unsupported-media notes.
- Learners can download each image individually. Each transfer is capped at 2 MiB, requires a connected network, respects Data Saver and the local daily data budget, and asks before using a metered connection.
- Downloaded images are stored in app-private, account-scoped storage and rendered from the local cache on later opens. No public Storage URL or external image host is used.
- Images are decoded with dimension/pixel bounds and downsampled for display. Video, audio, PDF, AVIF and remote streaming remain outside this initial native image slice.
- The current live teacher-media bucket has no objects and the tutorial table has no rows, so end-to-end transfer awaits a real published tutorial with an uploaded image.


## Background offline image packs in the native reader

- The lesson reader checks the private image cache and decodes cached images on an IO dispatcher; it does not perform file validation or bitmap decoding during Compose state initialization on the UI thread.
- For a published teacher tutorial, learners can request a background image pack from the lesson reader. The pack is limited to four distinct image paths, with each image capped at 2 MiB (maximum theoretical pack size: 8 MiB).
- WorkManager persists the account, approved metered-data choice and bounded path list. Work has a deterministic identity per account/tutorial, so leaving the lesson does not cancel it and repeated taps do not create duplicate concurrent jobs.
- The worker rechecks connection, Data Saver and the local daily data budget before each image. Metered access is used only after explicit learner confirmation. It skips already-cached valid images.
- Each image is validated and committed independently to the app-private account cache. If the job pauses or fails part-way through, completed images remain usable offline; the worker does not claim an all-or-nothing pack transaction. The reader observes background work and reports the terminal result.
- The pack worker and cache use only authenticated private Storage access. No public bucket, signed public URL or third-party image host is introduced.
- Live content is still empty at the time of this implementation: the published tutorial table and private bucket previously contained no rows/objects. This feature is infrastructure ready for the first real published tutorial with images; it is not an end-to-end content test.
