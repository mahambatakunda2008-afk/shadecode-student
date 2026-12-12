import "server-only";
import { createClient } from "@supabase/supabase-js";
import { resolveUserChannelIdentity } from "@/lib/platform/channel-identity-store";

export type SharedMessageStatus = "accepted" | "queued" | "sending" | "sent" | "delivered" | "read" | "failed" | "unknown";

export type StudentCommunicationEvent =
  | "study_session_reminder"
  | "exam_approaching"
  | "important_learning_alert";

export interface QueueStudentWhatsAppInput {
  userId: string;
  eventId: string;
  eventType: StudentCommunicationEvent;
  message: string;
}

export type QueueStudentWhatsAppResult =
  | { status: "disabled" | "not_linked" | "not_consented" }
  | { status: SharedMessageStatus; messageId: string; duplicate: boolean };

const MAX_MESSAGE_LENGTH = 1000;

function communicationsConfig() {
  const url = process.env.SHADECODE_COMMUNICATIONS_API_URL?.trim();
  const key = process.env.SHADECODE_COMMUNICATIONS_API_KEY?.trim();
  return url && key ? { url, key } : null;
}

/**
 * SC Student's first shared-platform adapter.
 *
 * This function deliberately fails closed: it sends nothing unless the
 * central service is configured, the user's WhatsApp identity is active,
 * and a persisted consent record exists for this exact message purpose.
 */
export async function queueStudentWhatsAppMessage(
  input: QueueStudentWhatsAppInput,
): Promise<QueueStudentWhatsAppResult> {
  const config = communicationsConfig();
  if (!config) return { status: "disabled" };

  if (
    !input.userId.trim() ||
    !/^[a-zA-Z0-9._:-]{8,90}$/.test(input.eventId) ||
    !input.message.trim() ||
    input.message.length > MAX_MESSAGE_LENGTH
  ) {
    throw new Error("Invalid SC Student communication request.");
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error("SC Student consent storage is not configured.");
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: consent, error: consentError } = await admin
    .from("platform_channel_consents")
    .select("id")
    .eq("user_id", input.userId)
    .eq("channel", "whatsapp")
    .eq("purpose", input.eventType)
    .eq("status", "granted")
    .maybeSingle();

  if (consentError) throw new Error(`Unable to verify communication consent: ${consentError.message}`);
  if (!consent) return { status: "not_consented" };

  const identity = await resolveUserChannelIdentity("whatsapp", input.userId);
  if (!identity || identity.status !== "active") return { status: "not_linked" };

  const response = await fetch(config.url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      productId: "sc-student",
      channel: "whatsapp",
      recipient: identity.externalUserId,
      body: input.message.trim(),
      purpose: input.eventType,
      idempotencyKey: `sc-student:${input.eventType}:${input.eventId}`,
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });

  if (!response.ok) {
    throw new Error(`Shadecode Communications API rejected the request (${response.status}).`);
  }

  const result = (await response.json()) as {
    messageId?: unknown;
    duplicate?: unknown;
    status?: unknown;
  };

  if (typeof result.messageId !== "string" || !["accepted", "queued", "sending", "sent", "delivered", "read", "failed", "unknown"].includes(String(result.status))) {
    throw new Error("Shadecode Communications API returned an invalid response.");
  }

  return {
    status: result.status as SharedMessageStatus,
    messageId: result.messageId,
    duplicate: result.duplicate === true,
  };
}
