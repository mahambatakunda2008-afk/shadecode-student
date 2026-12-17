export const DEFAULT_SPEECH_VOICE = "Kore";
export const DEFAULT_SPEECH_STYLE =
  "Clear, natural educational narration. Speak the supplied text exactly.";
export const SUPPORTED_SPEECH_LANGUAGE = "en-ZW";

const ALLOWED_PREBUILT_VOICES = new Set([
  "Achernar",
  "Achird",
  "Algenib",
  "Algieba",
  "Alnilam",
  "Aoede",
  "Autonoe",
  "Callirrhoe",
  "Charon",
  "Despina",
  "Enceladus",
  "Erinome",
  "Fenrir",
  "Gacrux",
  "Iapetus",
  "Kore",
  "Laomedeia",
  "Leda",
  "Orus",
  "Puck",
  "Pulcherrima",
  "Rasalgethi",
  "Sadachbia",
  "Sadaltager",
  "Schedar",
  "Sulafat",
  "Umbriel",
  "Vindemiatrix",
  "Zephyr",
  "Zubenelgenubi",
]);

export type SpeechSynthesisInput = {
  text: string;
  voice: string;
  style: string;
};

export type SpeechSynthesisValidation =
  | { ok: true; value: SpeechSynthesisInput }
  | { ok: false; status: number; error: string };

/**
 * This endpoint currently supports English narration only. Keep the language
 * contract explicit so a future caller cannot accidentally route Shona,
 * isiNdebele, Ndau, Tonga or Kalanga text through an English-only voice path.
 */
export function validateSpeechSynthesisInput(
  value: unknown,
): SpeechSynthesisValidation {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { ok: false, status: 400, error: "Invalid speech request." };
  }

  const body = value as Record<string, unknown>;
  if (
    body.language !== undefined &&
    body.language !== SUPPORTED_SPEECH_LANGUAGE
  ) {
    return {
      ok: false,
      status: 422,
      error: "This speech endpoint currently supports English (Zimbabwe) only.",
    };
  }

  const text = typeof body.text === "string" ? body.text.trim() : "";
  if (!text || text.length > 3000) {
    return {
      ok: false,
      status: 400,
      error: "Text must contain 1 to 3000 characters.",
    };
  }

  const voice = body.voice === undefined ? DEFAULT_SPEECH_VOICE : body.voice;
  if (typeof voice !== "string" || !ALLOWED_PREBUILT_VOICES.has(voice)) {
    return { ok: false, status: 400, error: "Unsupported speech voice." };
  }

  const style = body.style === undefined ? DEFAULT_SPEECH_STYLE : body.style;
  if (
    typeof style !== "string" ||
    !style.trim() ||
    style.trim().length > 240 ||
    /[\u0000-\u001f\u007f]/u.test(style)
  ) {
    return {
      ok: false,
      status: 400,
      error: "Speech style must be plain text of at most 240 characters.",
    };
  }

  return {
    ok: true,
    value: { text, voice, style: style.trim() },
  };
}
