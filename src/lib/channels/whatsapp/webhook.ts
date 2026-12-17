import { createHmac, timingSafeEqual } from "node:crypto";

export function verifyWhatsAppSignature(rawBody: string, signature: string | null, appSecret: string): boolean {
  if (!signature || !appSecret) return false;
  const expected = `sha256=${createHmac("sha256", appSecret).update(rawBody, "utf8").digest("hex")}`;
  const provided = Buffer.from(signature, "utf8");
  const expectedBuffer = Buffer.from(expected, "utf8");
  return provided.length === expectedBuffer.length && timingSafeEqual(provided, expectedBuffer);
}

export function verifyWhatsAppChallenge(input: {
  mode: string | null;
  token: string | null;
  challenge: string | null;
  expectedToken: string;
}): string | null {
  if (input.mode !== "subscribe") return null;
  if (!input.token || input.token !== input.expectedToken) return null;
  return input.challenge;
}

export interface ParsedWhatsAppTextEvent {
  messageId: string;
  externalUserId: string;
  text: string;
  timestamp?: string;
  phoneNumberId: string;
}

export type WhatsAppInboundType =
  | "text" | "image" | "audio" | "video" | "document"
  | "location" | "contacts" | "interactive" | "button" | "reaction";

export interface ParsedWhatsAppInboundEvent {
  messageId: string;
  externalUserId: string;
  timestamp?: string;
  phoneNumberId: string;
  type: WhatsAppInboundType;
  text?: string;
  media?: {
    id: string;
    mimeType?: string;
    sha256?: string;
    filename?: string;
    caption?: string;
    voice?: boolean;
  };
  location?: {
    latitude: number;
    longitude: number;
    name?: string;
    address?: string;
  };
  interaction?: {
    id?: string;
    title?: string;
    description?: string;
  };
  reaction?: { messageId: string; emoji: string };
}

type UnknownRecord = Record<string, unknown>;

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asRecords(value: unknown): UnknownRecord[] {
  return Array.isArray(value) ? value.filter(isRecord) : [];
}

function optionalString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function parseInboundMessage(message: UnknownRecord, phoneNumberId: string): ParsedWhatsAppInboundEvent | null {
  const messageId = optionalString(message.id);
  const externalUserId = optionalString(message.from);
  const type = message.type;
  if (!messageId || !externalUserId || typeof type !== "string") return null;

  const base = {
    messageId,
    externalUserId,
    timestamp: optionalString(message.timestamp),
    phoneNumberId,
  };

  if (type === "text" && isRecord(message.text)) {
    const text = optionalString(message.text.body);
    return text ? { ...base, type, text } : null;
  }

  if (type === "image" || type === "audio" || type === "video" || type === "document") {
    const media = message[type];
    if (!isRecord(media)) return null;
    const id = optionalString(media.id);
    if (!id) return null;
    return {
      ...base,
      type,
      media: {
        id,
        mimeType: optionalString(media.mime_type),
        sha256: optionalString(media.sha256),
        filename: optionalString(media.filename),
        caption: optionalString(media.caption),
        voice: type === "audio" && media.voice === true,
      },
    };
  }

  if (type === "location" && isRecord(message.location)) {
    const latitude = message.location.latitude;
    const longitude = message.location.longitude;
    if (typeof latitude !== "number" || !Number.isFinite(latitude) ||
        typeof longitude !== "number" || !Number.isFinite(longitude) ||
        latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) return null;
    return {
      ...base,
      type,
      location: {
        latitude,
        longitude,
        name: optionalString(message.location.name),
        address: optionalString(message.location.address),
      },
    };
  }

  if (type === "interactive" && isRecord(message.interactive)) {
    const interactive = message.interactive;
    const selected = isRecord(interactive.button_reply)
      ? interactive.button_reply
      : isRecord(interactive.list_reply) ? interactive.list_reply : null;
    return {
      ...base,
      type,
      interaction: selected ? {
        id: optionalString(selected.id),
        title: optionalString(selected.title),
        description: optionalString(selected.description),
      } : {},
    };
  }

  if (type === "button" && isRecord(message.button)) {
    return {
      ...base,
      type,
      interaction: {
        id: optionalString(message.button.payload),
        title: optionalString(message.button.text),
      },
    };
  }

  if (type === "reaction" && isRecord(message.reaction)) {
    const reactedMessageId = optionalString(message.reaction.message_id);
    const emoji = optionalString(message.reaction.emoji);
    if (!reactedMessageId || !emoji) return null;
    return { ...base, type, reaction: { messageId: reactedMessageId, emoji } };
  }

  if (type === "contacts") return { ...base, type };
  return null;
}

/** Normalize supported inbound message types without downloading media or trusting client-supplied URLs. */
export function parseWhatsAppInboundEvents(payload: unknown): ParsedWhatsAppInboundEvent[] {
  if (!isRecord(payload)) return [];
  const events: ParsedWhatsAppInboundEvent[] = [];
  for (const entry of asRecords(payload.entry)) {
    for (const change of asRecords(entry.changes)) {
      const value = change.value;
      if (!isRecord(value)) continue;
      const metadata = isRecord(value.metadata) ? value.metadata : null;
      const phoneNumberId = optionalString(metadata?.phone_number_id) ?? "";
      if (!phoneNumberId) continue;
      for (const message of asRecords(value.messages)) {
        const event = parseInboundMessage(message, phoneNumberId);
        if (event) events.push(event);
      }
    }
  }
  return events;
}

/** Backward-compatible text adapter used by the current command responder. */
export function parseWhatsAppTextEvents(payload: unknown): ParsedWhatsAppTextEvent[] {
  return parseWhatsAppInboundEvents(payload)
    .filter((event): event is ParsedWhatsAppInboundEvent & { type: "text"; text: string } => event.type === "text" && !!event.text)
    .map(({ messageId, externalUserId, text, timestamp, phoneNumberId }) => ({
      messageId, externalUserId, text, timestamp, phoneNumberId,
    }));
}
