import { describe, expect, it } from "vitest";
import { buildGeminiGenerateContentBody, readGeminiGenerateContent } from "./gemini-content";

describe("buildGeminiGenerateContentBody", () => {
  it("builds text-only requests", () => {
    expect(buildGeminiGenerateContentBody({ prompt: "Teach", maxTokens: 500, temperature: 0.35 })).toEqual({
      contents: [{ parts: [{ text: "Teach" }] }],
      generationConfig: { maxOutputTokens: 500, temperature: 0.35 },
    });
  });

  it("bounds media and includes labels and JSON mode only when requested", () => {
    const media = Array.from({ length: 42 }, (_, index) => ({ mimeType: "image/png", data: String(index), label: index === 0 ? "Page 1" : undefined }));
    const body = buildGeminiGenerateContentBody({ prompt: "Read paper", media, maxTokens: 900, temperature: 0.1, jsonResponse: true });
    const parts = (body.contents as Array<{ parts: unknown[] }>)[0].parts;
    expect(parts).toHaveLength(42);
    expect(parts[1]).toEqual({ inlineData: { mimeType: "image/png", data: "0" } });
    expect(body.generationConfig).toMatchObject({ responseMimeType: "application/json" });
  });
});

describe("readGeminiGenerateContent", () => {
  it("joins every text part", () => {
    expect(readGeminiGenerateContent({ candidates: [{ content: { parts: [{ text: "A" }, { text: "B" }] } }] }))
      .toEqual({ kind: "content", text: "A\nB" });
  });

  it("preserves prompt-level and candidate-level blocks", () => {
    expect(readGeminiGenerateContent({ promptFeedback: { blockReason: "OTHER" } }))
      .toEqual({ kind: "blocked", reason: "OTHER" });
    expect(readGeminiGenerateContent({ candidates: [{ finishReason: "SAFETY" }] }))
      .toEqual({ kind: "blocked", reason: "SAFETY" });
  });

  it("returns null for missing or non-text candidates", () => {
    expect(readGeminiGenerateContent({})).toEqual({ kind: "content", text: null });
    expect(readGeminiGenerateContent({ candidates: [{ content: { parts: [{ inlineData: {} }] } }] }))
      .toEqual({ kind: "content", text: null });
  });
});
