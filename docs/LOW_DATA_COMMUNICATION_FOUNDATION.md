# SC Student Low-Data Communication Foundation

## Product rule

Low-data operation is a first-class product requirement, not a separate Lite edition. Existing native/offline capabilities remain the foundation. This work extends them with explicit data-cost policy and adaptive content delivery.

## Transport-independent architecture

Feature code submits typed operations to a communication layer. The layer selects an available transport and policy:

- local device storage for offline reads and queued writes;
- authenticated HTTPS/Supabase for cloud synchronization;
- future local-network and peer transports for permitted educational resources;
- live-classroom transports added only after their bandwidth and reconnect behavior are measured.

Feature code must not assume that internet connectivity is always available.

## Data classes

1. Essential mutations: small task/progress/message changes. May sync on a metered connection.
2. Interactive requests: user-initiated lookups or submissions. Allowed on a connected network, with compact payloads.
3. Bulk content: lesson-library prefetch, media, large models and course packs. Unmetered by default; metered transfer requires an explicit user action/override.
4. Live media: starts text/vector-first. Audio is opt-in/adaptive. Video is never autoplayed and requires an explicit request.

## Native Android policy

NativeDataPolicy is a pure policy layer with unit tests. NativeConnectionMonitor reads Android connectivity, metering, Data Saver restriction and downstream-bandwidth signals locally. NativeContentSyncWorker is bulk background prefetch and therefore requires NetworkType.UNMETERED. NativeSyncWorker remains available on connected networks for queued essential changes.

The content worker uses versioned WorkManager names and cancels legacy jobs so a previously scheduled CONNECTED-only refresh cannot continue downloading the lesson library over mobile data after upgrade.

Do not change small mutation sync to UNMETERED. That would strand user-created work on mobile data.

## Initial media adaptation thresholds

These are conservative starting heuristics, not guarantees:

- offline: cached text and vector content;
- metered or Data Saver: text/vector by default;
- unmetered below 96 kbps measured downstream: text/vector;
- 96–511 kbps: text plus optional compressed audio;
- 512 kbps and above: video may be offered, but only after explicit learner action.

A live session must continuously adapt and must not infer quality from Wi-Fi status alone.

## Acceptance criteria

- Background lesson-library refresh never runs on metered mobile data.
- Essential queued mutations can still synchronize on metered data.
- Large downloads require an explicit metered-data override.
- Video never autoplays.
- Offline lessons and local progress remain usable.
- Tests cover metered, unmetered, Data Saver, offline and explicit-download cases.

## Future classroom visual broadcasting direction

The planned ASCII/vector animation engine should become the visual foundation for live classroom broadcasting, rather than a standalone animation feature.

### One lesson stream, several renderings

A teacher publishes a sequenced stream of semantic classroom events: text, board strokes, shapes, arrows, equations, chart updates, object positions, animation state changes, polls and annotations. Students subscribe to the same lesson timeline. Their native clients render the events using the richest representation that their current connection, device and data budget permit:

- **Text/ASCII:** compact character grids, symbols, labels and simple diagrams for very weak or metered connections.
- **Vector:** lines, paths, shapes, graphs and animated objects for a clearer visual experience at low bandwidth.
- **Still images / sampled visual frames:** optional for demonstrations where a diagram or real-world scene carries information that cannot be expressed cleanly as vectors.
- **Audio:** optional and adaptive, with text captions/transcripts as the fallback.
- **Conventional video:** optional, explicitly enabled and never required to follow the lesson.

The stream should describe meaning and state changes, not repeatedly transmit complete rendered frames. Use compact event deltas, periodic state snapshots, sequence numbers and replay from the last acknowledged event. A late or disconnected student can recover the latest snapshot and continue without restarting the whole class.

### Adaptation happens per student

The teacher should not have to create separate lessons for different network speeds. Each student client independently chooses a rendering and media profile based on measured throughput, metering, Data Saver, recent loss/latency, device capability and the learner's data budget. The class remains synchronized to one authoritative lesson timeline even when students receive different visual fidelity.

ASCII is especially useful for schematic teaching: equations, circuit states, coordinate plots, labelled experiments and simple motion. It is not a universal replacement for camera footage. Where visual detail matters, the system should offer a sampled still, vector reconstruction, audio explanation or explicitly requested video instead of pretending an ASCII conversion preserves everything.

### Ordinary camera-based lessons and board understanding

This is not limited to diagrams or pre-authored vector lessons. A teacher should be able to teach normally in front of a physical board, use a phone/laptop camera, write equations, annotate a map, solve a calculation, draw a table, explain a passage, or demonstrate an object. The system turns the captured lesson into a structured, synchronized classroom representation.

A teacher-side capture pipeline should:

1. Capture camera frames at a controlled rate and detect meaningful board/scene changes instead of treating every frame as a video frame that must be uploaded.
2. Detect board regions, text blocks, handwriting, equations, tables, graphs, drawings, labels and annotations. Preserve their relative positions and reading order.
3. Recognize handwriting and printed text, with math-aware equation recognition where possible. Keep the original crop or a sampled source frame as evidence when recognition confidence is low.
4. Convert sufficiently confident content into editable text, structured equations, vector strokes, shapes and layout events. Retain teacher stroke order and incremental changes when available.
5. Publish periodic visual snapshots plus compact deltas so students joining late or reconnecting can reconstruct the current board without downloading the whole session.
6. Keep a source-image/keyframe fallback for content that cannot be faithfully reconstructed, such as a physical object, intricate handwriting, a science apparatus or a detailed photograph.

Do not silently replace uncertain recognition with guessed content. Mark uncertain regions, preserve the source crop, and allow the teacher to correct the transcription or publish the image unchanged. A teacher can continue teaching naturally; the capture system should assist rather than force a special presentation workflow.

### Speech-to-text, captions and local read-aloud

Speech is a first-class classroom channel. On a very weak connection, students should still be able to follow what the teacher says even when live audio cannot be delivered reliably.

- Capture teacher speech and produce timestamped, incremental captions. Prefer speech recognition on the teacher's device when a suitable on-device model is available; a server-side recognition fallback may be offered when permitted and connected.
- Send compact caption events, not raw audio, as the lowest-bandwidth speech representation. Include sequence IDs, timestamps, speaker identity where appropriate, punctuation revisions and replay/recovery support.
- Keep the original transcript alongside optional normalized forms for mathematical expressions, units, symbols, names and technical vocabulary. For example, a spoken equation should be represented as readable words and, when confidently parsed, a structured mathematical expression. Never discard the verbatim transcript.
- Students can read captions live, inspect the transcript later, or have **SC Student itself** read captions and lesson text aloud through an app-managed offline text-to-speech engine. Do not delegate speech synthesis to Android's system TextToSpeech provider, Google TTS, a browser, or a network service.
- Ship at least one compact baseline offline voice with SC Student so read-aloud works immediately after installation, including with no internet connection and no separately installed device voice. SC Student owns voice discovery, selection, storage, updates, playback and error handling.
- Additional language/accent voice packs may be downloaded and managed inside SC Student, with an explicit action and a clear size estimate. They are optional additions, never a prerequisite for the bundled baseline voice. Voice assets must be versioned, integrity-checked and stored in app-private storage.
- The speech runtime and voice format must be selected for Android compatibility, offline operation, acceptable APK/storage footprint, CPU/RAM use and licensing. The engine runs on the device, but it must not depend on a device-provided TTS service. Be transparent when a device is too constrained to synthesize smoothly; keep captions available.
- Preserve caption timestamps so SC Student's own speech playback can track the teacher's pace. Provide pause, replay and adjustable speech rate; avoid reading every tiny interim recognition revision aloud.
- Audio remains an optional richer path for students who want the teacher's original voice. Use efficient encoding and adapt its bitrate independently of captions. A learner on a poor connection should not be forced to receive audio to understand the lesson.

This gives the classroom multiple layers: board understanding, live captions, optional local read-aloud, and optional original teacher audio. The student can use one or combine them according to accessibility needs, device capability and network conditions.

### Privacy, accuracy and teacher control

Camera and microphone capture must be visible and explicitly controlled by the teacher. Provide clear recording/broadcast state, consent and retention controls, and avoid retaining raw classroom media by default when the structured lesson representation is sufficient. Respect school policy and applicable privacy requirements. Recognition must expose uncertainty, especially for equations, numbers, units, names and exam-critical wording. Teacher review/correction takes priority over automated guesses.

### Delivery and classroom behavior

- Prefer one compact classroom event stream with per-student rendering decisions, not a separate teacher broadcast for every quality tier.
- Keep the board and lesson state useful offline; queue learner annotations, answers and reactions for reconnect.
- Use bounded event batches, compression, deduplication and back-pressure.
- Support live follow mode and independent replay/pause without losing the teacher's current position.
- Never let a video/audio upgrade silently consume a learner's mobile bundle.
- Add local-network relay later as an optional transport, while retaining the same event protocol.

This direction belongs to the existing roadmap: efficient content delivery first, then the ASCII/vector engine, then live classroom messaging and broadcasting. It is an architectural target only; no classroom broadcast implementation is claimed by the current data-budget milestone.

## Milestone 3: efficient lesson and content delivery

The native lesson transport retrieves a subject snapshot in bounded pages for first-time cache creation, then uses a durable per-learner change feed for subsequent refreshes.

- Lesson requests negotiate gzip using `Accept-Encoding: gzip`; compressed responses are decompressed before JSON parsing.
- First-time snapshots are fetched in stable keyset pages of 100 rows, ordered by server update time and ID. The next page uses the last row's `(updated_at, id)` cursor rather than OFFSET. The client probes beyond the 1,000-row safety cap and refuses to replace the existing offline snapshot if the subject exceeds that cap.
- After the first snapshot, a trigger-backed `native_lesson_changes` feed records inserts, updates, subject moves and deletions. Each learner has an isolated monotonically ordered revision stream. Deletions are explicit tombstones, so a later delta can remove stale offline lessons without downloading the full subject again.
- The first snapshot captures its feed watermark before downloading. Changes committed during that snapshot remain eligible for the next delta pass, avoiding a race between the snapshot and cursor initialization.
- Room stores one revision cursor per subject in the account-isolated database. Each complete change page and its cursor are committed atomically; a crash safely replays the page instead of skipping changes. Changes are fetched in batches of 100 and checked against the local data budget between requests.
- A subject cache is replaced only after the complete page sequence succeeds. Network errors, cancellation, data-budget pauses, and over-cap snapshots leave the previously saved offline lessons intact.
- Background prefetch rechecks the local data budget between pages. If the budget is reached or Android stops providing reliable counters, the current subject refresh pauses without clearing its cached content.
- Local lesson ordering now uses the server's `updated_at` timestamp rather than the time the student happened to download the lesson.
- The worker still prefetches all selected subjects only on an unmetered connection. Essential sync remains separate and available on connected metered networks.

Current scope: bounded compressed initial snapshots, trigger-backed incremental lesson synchronization, resumable offline paper transfers, and learner-controlled topic packs are implemented. The native Data screen opens a topic-pack manager: it fetches a lightweight topic catalogue in stable keyset pages of 100 metadata rows (with a 10,000-row safety cap), downloads only the selected topic in small lesson pages, and atomically replaces that topic while preserving every other cached topic. A learner can also remove one topic's remote offline copy without deleting local lessons or other topics. Pack downloads are explicit, respect the daily budget and Data Saver, request confirmation on metered connections or after the warning threshold, and leave the previous pack intact if a page fails or the budget is reached. Topic packs refresh as complete topic snapshots; the background subject feed remains the incremental refresh path. Learner-requested topic packs now run in a dedicated WorkManager job, so leaving the screen does not cancel the transfer. The job persists the account, subject, topic and explicit metered-data approval, uses a unique work key per account/subject/topic, and rechecks connectivity, Data Saver and the daily budget between pages. A metered connection is usable only when the learner approved that metered transfer; switching from an unmetered to a metered network mid-transfer pauses the job unless that approval was recorded. The existing topic is replaced only after all pages complete and a final policy check succeeds. Per-lesson asset manifests and resumable large media downloads remain later improvements.

Acceptance checks:
- The topic catalogue contains only topic names and row IDs, is keyset-paged in stable topic/ID order, and lesson bodies are fetched only after a learner chooses a pack.
- A topic pack request is filtered by authenticated user, subject and exact topic, and uses bounded keyset pages.
- Replacing a topic pack is atomic and cannot delete other topics or locally created lessons.
- A failed, interrupted or budget-paused topic transfer leaves the previous saved topic unchanged.
- Metered pack downloads require an explicit confirmation, and that approval is carried into the background job; a later switch to metered connectivity cannot silently upgrade an unmetered-only request. Data Saver and unsupported or exhausted usage counters pause optional downloads.
- A learner-requested topic pack continues as WorkManager background work after the learner leaves the screen, with a unique job per account, subject and topic.
- Removing one topic pack does not remove another topic or local lesson.
- A subject with multiple pages is assembled before the local snapshot and initial revision cursor are replaced.
- Incremental changes include inserts, updates, subject moves and deletion tombstones.
- Every applied delta page and its revision cursor commit atomically in Room.
- The next delta page starts strictly after the last applied revision.
- Equal update timestamps are traversed deterministically by ID, without OFFSET-based page shifting.
- A pause or failed page never deletes a learner's existing offline lessons.
- A subject exceeding the supported 1,000-row snapshot cap fails visibly and safely instead of silently truncating.
- Budget checks occur between pages, not only between subjects.
- Server timestamps are retained for stable ordering.

## Not included in this first increment

- Carrier zero-rating / WhatsApp bundle access (requires operator approval).
- Live classroom signaling/media server.
- Adaptive audio encoding.

- Peer-to-peer transport.

These are subsequent increments built on the policy and transport boundaries above.


## Milestone 2: on-device data accounting and budgets

The native client now includes a device-local daily usage estimate and a configurable daily budget.

- Reads Android UID receive/transmit byte counters. The estimate covers all Shadecode Student app traffic, not individual features or lessons.
- Persists daily deltas, the selected budget, and warning percentage in private app preferences. No usage telemetry or new backend table is introduced.
- Samples whenever the native app returns to the foreground, when the data screen opens or resumes, after paper transfers, and when the learner manually refreshes. No polling timer is used.
- Default budget is 50 MiB/day; learners can set 1–10,240 MiB and a warning threshold from 1% to 100%.
- The background lesson prefetch worker pauses when counters are unsupported or the daily budget has been reached, and rechecks after each profile, subject, and lesson response before continuing. The shared offline-paper download layer checks the daily budget before starting, caps the received PDF bytes to the remaining budget, and samples usage again after success or failure. This covers individual papers, paper opening when no offline copy exists, and multi-file exam bundles because they all use the same store. Essential sync remains permitted. Interrupted paper downloads retain validator-backed partial files and resume with HTTP Range/If-Range when the source supports it. A changed representation, missing validator, invalid Content-Range, or server that ignores Range safely restarts or rejects the partial response rather than corrupting the PDF. Retries charge only bytes transferred in the current attempt against the current daily allowance, while the complete file remains subject to the 50 MiB per-paper cap and integrity checks.
- Android UID counters are cumulative since boot and can reset after a device restart. This estimate is therefore best-effort, not carrier billing data. A counter reset establishes a new baseline while retaining already accumulated daily deltas. The first sample after a local-day rollover also establishes the day's baseline, so traffic before that sample may be undercounted.
- UI entry: the native app header's **Data** control. Exam Hub shows a confirmation warning before optional paper downloads, bundles, and the offline starter pack when the configured warning threshold has been reached; already-saved offline papers open without a network-budget prompt.

Verification: unit tests cover budget warnings, optional-transfer approval, unsupported counters, and the essential-sync exception. GitHub Actions run 3271 passed Android project validation, all unit tests, instrumentation-test compilation, debug APK assembly, and ARMv7 runtime packaging. Emulator launch was skipped because the optional emulator smoke test is not enabled.


### Topic-pack background status

- Each requested account/subject/topic has a deterministic unique WorkManager identity, and unit tests verify stable identity plus isolation across all three dimensions.
- The native topic-pack screen observes WorkManager state and distinguishes queued and running jobs after navigation or process recreation. It deliberately does not infer the latest terminal result from retained historical work records, which could otherwise display a stale success or failure.
- The saved lesson count is read from Room, so it remains the source of truth for what is actually available offline. Learners can retry a pack that is not fully saved; interrupted transfers retain the previous complete copy.
- The status indicator is intentionally indeterminate: the worker currently does not expose trustworthy byte or page progress, so the UI does not invent a percentage.

## Milestone 4: native ASCII and vector scene engine

The first native rendering increment is now in the Android app.

- `NativeVectorScene` defines a declarative, non-executable scene model with line, arrow, polyline, circle, rectangle and text primitives.
- The parser bounds scene dimensions, element count, points per element, labels, coordinates, palette tokens and animation duration. Invalid or empty scenes are rejected safely.
- `NativeVectorSceneView` renders the scene locally with Jetpack Compose Canvas and progressively reveals its elements. It does not require a web view, raster asset, remote renderer or network request.
- A deterministic animation clock supports a reduced-motion final-frame mode.
- `renderNativeVectorAscii` produces a bounded text-only fallback for constrained surfaces.
- `NativeVectorPresets` now supplies named offline diagrams for forces, waves, graphs, circuits, particle models, flowcharts, animal-cell and plant-cell structure, plane-mirror reflection, a beaker, titration apparatus, series and parallel circuits, an AND logic gate and a simple algorithm trace. Lesson blocks can reference a preset by name or carry explicit validated geometry.
- Unit tests cover scene validation, coordinate bounds, animation timing, ASCII rendering for every preset, and optional lesson-block integration.

The current production lesson records do not yet contain visual objects or media URLs. The new contract is additive; no existing lesson is falsely marked as illustrated. Timed scenes now expose learner pause, resume and replay controls, preserve the current frame when paused, and respect Android's animator-duration scale. The native scene parser now exposes strict validation diagnostics for authored geometry, IDs, palettes and limits. The lesson reader exposes a learner-controlled text-diagram fallback, and deterministic ASCII line rasterization now has a golden-grid unit test; shared teacher-side integration, screenshot rendering tests and low-end device profiling remain follow-up work. See `docs/NATIVE_ASCII_VECTOR_ENGINE.md` for the scene contract and constraints.
