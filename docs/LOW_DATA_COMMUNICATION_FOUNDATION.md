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

### Delivery and classroom behavior

- Prefer one compact classroom event stream with per-student rendering decisions, not a separate teacher broadcast for every quality tier.
- Keep the board and lesson state useful offline; queue learner annotations, answers and reactions for reconnect.
- Use bounded event batches, compression, deduplication and back-pressure.
- Support live follow mode and independent replay/pause without losing the teacher's current position.
- Never let a video/audio upgrade silently consume a learner's mobile bundle.
- Add local-network relay later as an optional transport, while retaining the same event protocol.

This direction belongs to the existing roadmap: efficient content delivery first, then the ASCII/vector engine, then live classroom messaging and broadcasting. It is an architectural target only; no classroom broadcast implementation is claimed by the current data-budget milestone.

## Not included in this first increment

- Carrier zero-rating / WhatsApp bundle access (requires operator approval).
- Live classroom signaling/media server.
- ASCII/vector animation wire protocol.
- Adaptive audio encoding.
- Native data-usage dashboard.
- Peer-to-peer transport.

These are subsequent increments built on the policy and transport boundaries above.


## Milestone 2: on-device data accounting and budgets

The native client now includes a device-local daily usage estimate and a configurable daily budget.

- Reads Android UID receive/transmit byte counters. The estimate covers all Shadecode Student app traffic, not individual features or lessons.
- Persists daily deltas, the selected budget, and warning percentage in private app preferences. No usage telemetry or new backend table is introduced.
- Samples whenever the native app returns to the foreground, when the data screen opens or resumes, after paper transfers, and when the learner manually refreshes. No polling timer is used.
- Default budget is 50 MiB/day; learners can set 1–10,240 MiB and a warning threshold from 1% to 100%.
- The background lesson prefetch worker pauses when counters are unsupported or the daily budget has been reached, and rechecks after each profile, subject, and lesson response before continuing. The shared offline-paper download layer checks the daily budget before starting, caps the received PDF bytes to the remaining budget, and samples usage again after success or failure. This covers individual papers, paper opening when no offline copy exists, and multi-file exam bundles because they all use the same store. Essential sync remains permitted.
- Android UID counters are cumulative since boot and can reset after a device restart. This estimate is therefore best-effort, not carrier billing data. A counter reset establishes a new baseline while retaining already accumulated daily deltas. The first sample after a local-day rollover also establishes the day's baseline, so traffic before that sample may be undercounted.
- UI entry: the native app header's **Data** control. Exam Hub shows a confirmation warning before optional paper downloads, bundles, and the offline starter pack when the configured warning threshold has been reached; already-saved offline papers open without a network-budget prompt.

Verification: unit tests cover budget warnings, optional-transfer approval, unsupported counters, and the essential-sync exception. Android build/device verification remains pending.
