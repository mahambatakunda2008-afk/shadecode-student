# SC Student WhatsApp Client

## Product decision

SC Student will provide a first-class WhatsApp-connected communication client using the official WhatsApp Business Platform (Cloud API). It is a Shadecode communication surface, not an unofficial replacement for the personal WhatsApp application and not an interface to a learner's private WhatsApp inbox.

The existing command-based Shadecode WhatsApp bot is a starting point only. It is not considered a completed client.

## Core experience

Build a native-first, low-data conversation experience with:

- A conversation inbox with contact identity, latest message, timestamp, unread state, and delivery state.
- One-to-one conversations with persistent message history and pagination.
- Text messages, replies/quoted messages, and safe link previews.
- Image, document, audio/voice-note, and video message support through official media endpoints, with explicit download/play controls and data-size disclosure.
- Location sharing and contact cards where supported by the official API and the user's permissions.
- Message states: queued, sending, sent, delivered, read, and failed, without falsely claiming delivery.
- Retry for transient failures, idempotency for inbound and outbound events, and deduplication.
- Notifications for new messages, with user-controlled notification and data settings.
- Search across conversation names and locally available message text.
- Block/report/opt-out handling and clear controls to unlink the WhatsApp identity.
- Accessibility, responsive native UI, local caching, and reconnect-safe message composition.

## Low-data defaults

- Text-first rendering; no autoplay for audio or video.
- Never fetch media until the user opens or downloads it.
- Show media size before download when the provider supplies it.
- Compress outbound images and resize them before upload, with the original kept only when the user explicitly chooses it.
- Prefer thumbnails and progressive loading where available.
- Queue drafts and retryable outbound messages locally during connectivity loss.
- Use pagination and bounded sync windows; never fetch an entire conversation history on every open.
- Respect Android Data Saver and the SC Student data budget.
- Do not silently send large attachments over metered connections.

## Platform and policy boundaries

- Use the official WhatsApp Business Platform APIs and signed webhooks.
- The Cloud API is a business messaging interface, not a general personal-account client.
- Do not collect WhatsApp personal-account credentials, scrape WhatsApp Web, automate a consumer account, or impersonate an official WhatsApp client.
- Do not promise native WhatsApp voice/video calling, personal group chats, Status, or access to a user's existing private chats through the Business Platform.
- Keep SC Student's own in-app communication system separate and fully owned by Shadecode. It can later provide its own group conversations and live classroom features without pretending those are WhatsApp features.
- Respect WhatsApp conversation windows, approved templates, opt-in/opt-out, quality rules, and provider pricing.

## Implementation sequence

1. Expand inbound webhook parsing beyond text and add typed event normalization.
2. Persist inbound and outbound conversation messages with provider IDs, timestamps, media metadata, and delivery receipts.
3. Add authenticated, paginated inbox and conversation APIs with strict per-user authorization.
4. Add the native Android inbox and conversation screen, local cache, draft queue, and reconnect handling.
5. Add outbound text, reply, media upload, and supported location/contact messages.
6. Add secure media retrieval, bounded downloads, size warnings, and low-data playback controls.
7. Add notifications, search, block/report/opt-out, and settings.
8. Verify provider webhooks, idempotency, retention, RLS, privacy, and actual carrier-data usage before release.

## Release gate

The feature is not complete merely because the bot replies to commands. A release requires a real inbox, durable history, reliable two-way text delivery, correct message states, offline-safe drafts, secure media handling, opt-in enforcement, and verified tests. Provider delivery remains disabled until production credentials, webhook verification, reconciliation, consent, and rate/spend controls are configured.
