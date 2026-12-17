import { createClient } from "npm:@supabase/supabase-js@2.103.3";
import { callGemini } from "../_shared/gemini.ts";

const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, apikey, content-type",
  "access-control-allow-methods": "POST, OPTIONS",
  "cache-control": "no-store",
  "content-type": "application/json; charset=utf-8",
};
function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: cors });
}
function validWav(bytes: Uint8Array): boolean {
  if (bytes.length < 44 || String.fromCharCode(...bytes.subarray(0, 4)) !== "RIFF" ||
      String.fromCharCode(...bytes.subarray(8, 12)) !== "WAVE" ||
      String.fromCharCode(...bytes.subarray(12, 16)) !== "fmt " ||
      String.fromCharCode(...bytes.subarray(36, 40)) !== "data") return false;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return view.getUint32(4, true) === bytes.length - 8 &&
    view.getUint32(16, true) === 16 &&
    view.getUint16(20, true) === 1 &&
    view.getUint16(22, true) === 1 &&
    view.getUint32(24, true) === 16000 &&
    view.getUint32(28, true) === 32000 &&
    view.getUint16(32, true) === 2 &&
    view.getUint16(34, true) === 16 &&
    view.getUint32(40, true) === bytes.length - 44;
}
function decodeBase64(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);

  const token = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  if (!token) return json({ error: "Sign in to use online speech recognition." }, 401);
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return json({ error: "Speech service is not configured." }, 503);
  }

  const supabase = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  try {
    const { data: { user }, error: authError } = await supabase.auth.getUser(token);
    if (authError || !user) return json({ error: "Invalid or expired session." }, 401);

    const body = await request.json().catch(() => null);
    if (!body || body.audioConsent !== true) {
      return json({ error: "Explicit audio-upload consent is required." }, 403);
    }
    const encoded = typeof body.audioBase64 === "string" ? body.audioBase64 : "";
    if (!encoded || encoded.length > 7_200_000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) {
      return json({ error: "Audio payload is invalid or too large." }, 413);
    }
    let wav: Uint8Array;
    try {
      wav = decodeBase64(encoded);
    } catch {
      return json({ error: "Audio payload is not valid base64." }, 400);
    }
    if (wav.length > 5 * 1024 * 1024 || !validWav(wav)) {
      return json({ error: "Audio must be a WAV recording with mono 16 kHz PCM16 samples under 5 MB." }, 400);
    }

    const { data: allowed, error: limitError } = await admin.rpc(
      "consume_native_ai_generation_slot",
      { p_user_id: user.id },
    );
    if (limitError) {
      console.error("[native-speech-transcribe] rate-limit check failed:", limitError.message);
      return json({ error: "Speech service is temporarily unavailable." }, 503);
    }
    if (allowed !== true) return json({ error: "Too many speech requests. Please wait and try again." }, 429);

    // Do not log, persist, or cache the recording. It is forwarded only because the
    // authenticated learner explicitly consented to audio upload for this request.
    const prompt = `Transcribe this classroom or everyday recording VERBATIM.
Preserve the speaker's actual words, including modern conversational Shona, regional forms,
slang, and natural Shona-English code-switching. Do not translate, paraphrase, formalize,
or silently correct grammar. Keep English words in English and Shona words in Shona.
Use punctuation only where reasonably clear. If a short span is genuinely unintelligible,
mark it as [unclear] rather than inventing words. Return only the transcript, without
headings, commentary, summaries, speaker guesses, or language explanations.
The recording may contain Shona and Zimbabwean English.`;

    const result = await callGemini(prompt, {
      media: [{ mimeType: "audio/wav", data: encoded }],
      models: ["gemini-3.6-flash"],
      maxOutputTokens: 4096,
      temperature: 0,
      timeoutMs: 20_000,
      maxElapsedMs: 60_000,
    });
    if (!result.ok || !result.text.trim()) {
      console.warn("[native-speech-transcribe] provider unavailable:", result.ok ? "empty_response" : result.reason);
      return json({ error: "Online speech recognition is temporarily unavailable." }, 503);
    }
    return json({
      transcript: result.text.trim().slice(0, 30_000),
      provider: "gemini",
      model: result.model,
      audioStored: false,
    });
  } catch {
    // Never log request bodies, audio bytes, or provider payloads.
    console.error("[native-speech-transcribe] unexpected_failure");
    return json({ error: "Speech recognition could not be completed." }, 500);
  }
});
