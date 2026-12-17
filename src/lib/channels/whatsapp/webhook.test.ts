import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  parseWhatsAppInboundEvents,
  parseWhatsAppTextEvents,
  verifyWhatsAppChallenge,
  verifyWhatsAppSignature,
} from "./webhook";

describe("WhatsApp webhook contract", () => {
  it("accepts a valid signature and rejects tampering", () => {
    const body = JSON.stringify({ object: "whatsapp_business_account" });
    const secret = "test-secret";
    const signature = `sha256=${createHmac("sha256", secret).update(body, "utf8").digest("hex")}`;
    expect(verifyWhatsAppSignature(body, signature, secret)).toBe(true);
    expect(verifyWhatsAppSignature(body + "x", signature, secret)).toBe(false);
    expect(verifyWhatsAppSignature(body, "sha256=bad", secret)).toBe(false);
    expect(verifyWhatsAppSignature(body, null, secret)).toBe(false);
  });

  it("only accepts the expected verification challenge", () => {
    expect(verifyWhatsAppChallenge({ mode: "subscribe", token: "verify-token", challenge: "123456", expectedToken: "verify-token" })).toBe("123456");
    expect(verifyWhatsAppChallenge({ mode: "subscribe", token: "wrong", challenge: "123456", expectedToken: "verify-token" })).toBeNull();
    expect(verifyWhatsAppChallenge({ mode: "unsubscribe", token: "verify-token", challenge: "123456", expectedToken: "verify-token" })).toBeNull();
  });

  it("extracts only valid text messages for the existing command adapter", () => {
    const payload = {
      object: "whatsapp_business_account",
      entry: [{ changes: [{ field: "messages", value: {
        metadata: { phone_number_id: "phone-123" },
        messages: [
          { id: "wamid-1", from: "263771234567", timestamp: "1720000000", type: "text", text: { body: "  LEARN Mathematics: functions  " } },
          { id: "wamid-2", from: "263771234567", type: "image", image: { id: "media-1" } },
          { id: "wamid-3", from: "263771234567", type: "text", text: { body: "" } },
        ],
      } }] }],
    };
    expect(parseWhatsAppTextEvents(payload)).toEqual([{
      messageId: "wamid-1", externalUserId: "263771234567", text: "LEARN Mathematics: functions",
      timestamp: "1720000000", phoneNumberId: "phone-123",
    }]);
  });

  it("normalizes text, image, voice note, document, video, location, and reactions", () => {
    const payload = {
      entry: [{ changes: [{ value: {
        metadata: { phone_number_id: "phone-123" },
        messages: [
          { id: "text-1", from: "263771234567", type: "text", text: { body: "Hello" } },
          { id: "image-1", from: "263771234567", type: "image", image: { id: "media-image", mime_type: "image/jpeg", caption: "Diagram" } },
          { id: "audio-1", from: "263771234567", type: "audio", audio: { id: "media-audio", mime_type: "audio/ogg", voice: true } },
          { id: "doc-1", from: "263771234567", type: "document", document: { id: "media-doc", filename: "notes.pdf" } },
          { id: "video-1", from: "263771234567", type: "video", video: { id: "media-video", mime_type: "video/mp4" } },
          { id: "location-1", from: "263771234567", type: "location", location: { latitude: -17.82, longitude: 31.05, name: "Harare" } },
          { id: "reaction-1", from: "263771234567", type: "reaction", reaction: { message_id: "text-1", emoji: "👍" } },
        ],
      } }] }],
    };
    const events = parseWhatsAppInboundEvents(payload);
    expect(events.map((event) => event.type)).toEqual(["text", "image", "audio", "document", "video", "location", "reaction"]);
    expect(events[1].media).toMatchObject({ id: "media-image", mimeType: "image/jpeg", caption: "Diagram" });
    expect(events[2].media?.voice).toBe(true);
    expect(events[3].media?.filename).toBe("notes.pdf");
    expect(events[5].location).toMatchObject({ latitude: -17.82, longitude: 31.05, name: "Harare" });
    expect(events[6].reaction).toEqual({ messageId: "text-1", emoji: "👍" });
  });

  it("rejects malformed media and invalid coordinates", () => {
    const payload = {
      entry: [{ changes: [{ value: {
        metadata: { phone_number_id: "phone-123" },
        messages: [
          { id: "image-bad", from: "263771234567", type: "image", image: {} },
          { id: "location-bad", from: "263771234567", type: "location", location: { latitude: 999, longitude: 31 } },
        ],
      } }] }],
    };
    expect(parseWhatsAppInboundEvents(payload)).toEqual([]);
  });

  it("fails closed for malformed or unsupported payloads", () => {
    expect(parseWhatsAppTextEvents(null)).toEqual([]);
    expect(parseWhatsAppTextEvents({ entry: "not-an-array" })).toEqual([]);
    expect(parseWhatsAppTextEvents({ entry: [{ changes: [{ value: { messages: [{ type: "text" }] } }] }] })).toEqual([]);
  });
});
