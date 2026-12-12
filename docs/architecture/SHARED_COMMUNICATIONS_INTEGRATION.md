# SC Student shared communications integration

SC Student remains an independent student product. Its learning workflows, WhatsApp commands, in-app notifications, preferences, and user experience stay inside SC Student. The shared Shadecode Communications Platform is a delivery service underneath the product, not a school-facing feature set.

## Existing WhatsApp capability

SC Student already owns:
- WhatsApp account linking and unlinking.
- Signed inbound webhook verification.
- Inbound learning commands and Cortex context.
- Message receipt deduplication and response delivery tracking.

Those capabilities remain in SC Student. The shared platform is for outbound delivery initiated by product events. Do not route inbound WhatsApp commands through the outbound queue.

## Integration client

`src/lib/platform/shared-communications.ts` provides a server-only adapter for SC Student outbound WhatsApp notifications.

It fails closed unless:
1. `SHADECODE_COMMUNICATIONS_API_URL` and `SHADECODE_COMMUNICATIONS_API_KEY` are configured server-side.
2. The user has an active linked WhatsApp identity.
3. A persisted consent record exists for WhatsApp and the exact event purpose.

The first permitted event categories are study-session reminders, exam-approaching alerts, and important learning alerts. The client uses stable event-based idempotency keys so retries do not create duplicate queue entries.

## Required deployment configuration

Set these only after the central Communications API is deployed and its database migration is applied:

- `SHADECODE_COMMUNICATIONS_API_URL`: full URL to the central `POST /api/communications/v1/messages` endpoint.
- `SHADECODE_COMMUNICATIONS_API_KEY`: server-only product key scoped to the SC Student tenant and `sc-student` product.

Never expose the key through `NEXT_PUBLIC_*`, client components, logs, or source control.

## Current boundary

The adapter is an integration seam only. No notification event is wired to it yet, and no message is sent while configuration is absent. The consent table is now present, but the user-facing consent controls and authenticated grant/withdraw endpoints are not yet implemented. Add those, plus quiet-hour/rate policies, before wiring event producers. SMS must additionally require a verified phone number. Real delivery remains disabled until the central platform has a real provider adapter and Zimbabwe-specific delivery, sender-ID, onboarding, and cost checks are complete.

## Account consent controls

The account settings card reads and updates the authenticated `/api/account/communication-consents` endpoint. Consent is stored per user, channel, and purpose in `platform_channel_consents`; defaults are off. Every grant and withdrawal is also synchronized to the central Communications consent gate before the local preference is changed. Unlinking a channel revokes all active central purpose grants before marking the identity unlinked. WhatsApp consent can only be granted while an active WhatsApp identity is linked. SMS grants are rejected until a verified phone identity is available, and email grants require a verified account email. Unlinking a channel withdraws its existing consents.

The consent migrations in both repositories must be applied before deploying these route changes. Configure `SHADECODE_COMMUNICATIONS_API_URL` as the full central messages endpoint and `SHADECODE_COMMUNICATIONS_API_KEY` as the product-scoped server key. The central service must also have `COMMUNICATIONS_CONSENT_HASH_SECRET` configured. Until the migrations and configuration are in place, keep the integration disabled.
