export interface GeminiMediaPart {
  mimeType: string;
  data: string;
  label?: string;
}

export interface GeminiGenerateContentOptions {
  prompt: string;
  media?: GeminiMediaPart[];
  maxTokens: number;
  temperature: number;
  jsonResponse?: boolean;
}

/** Build the body for Google's generateContent protocol without binding it to fetch or secrets. */
export function buildGeminiGenerateContentBody(options: GeminiGenerateContentOptions): Record<string, unknown> {
  return {
    contents: [{
      parts: [
        { text: options.prompt },
        ...(options.media ?? []).slice(0, 40).flatMap(part => [
          ...(part.label ? [{ text: `SOURCE PAGE IMAGE: ${part.label}. Inspect this page image as part of the supplied paper.` }] : []),
          { inlineData: { mimeType: part.mimeType, data: part.data } },
        ]),
      ],
    }],
    generationConfig: {
      maxOutputTokens: options.maxTokens,
      temperature: options.temperature,
      ...((options.media?.length && options.jsonResponse) ? { responseMimeType: "application/json" } : {}),
    },
  };
}

export type GeminiContentResult =
  | { kind: "blocked"; reason: string }
  | { kind: "content"; text: string | null };

/** Parse Gemini's content envelope while preserving explicit safety/recitation block signals. */
export function readGeminiGenerateContent(payload: unknown): GeminiContentResult {
  if (!payload || typeof payload !== "object") return { kind: "content", text: null };
  const response = payload as {
    promptFeedback?: { blockReason?: unknown };
    candidates?: Array<{ finishReason?: unknown; content?: { parts?: Array<{ text?: unknown }> } }>;
  };
  if (response.promptFeedback?.blockReason) {
    return { kind: "blocked", reason: String(response.promptFeedback.blockReason).slice(0, 120) };
  }
  const candidate = response.candidates?.[0];
  if (candidate?.finishReason === "SAFETY" || candidate?.finishReason === "RECITATION") {
    return { kind: "blocked", reason: String(candidate.finishReason) };
  }
  const parts = Array.isArray(candidate?.content?.parts) ? candidate.content.parts : [];
  const textParts = parts
    .map(part => typeof part?.text === "string" ? part.text : "")
    .filter(Boolean);
  return { kind: "content", text: textParts.length ? textParts.join("\n") : null };
}
