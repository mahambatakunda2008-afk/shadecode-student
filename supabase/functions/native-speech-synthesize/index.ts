import { createClient } from "npm:@supabase/supabase-js@2.103.3";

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

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);
  const token = request.headers.get("authorization")?.match(/^Bearer\\s+(.+)$/i)?.[1]?.trim();
  if (!token) return json({ error: "Sign in to use online speech." }, 401);

  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anonKey || !serviceRoleKey) return json({ error: "Speech service is not configured." }, 503);
  const userClient = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const admin = createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  try {
    const { data: { user }, error: authError } = await userClient.auth.getUser(token);
    if (authError || !user) return json({ error: "Invalid or expired session." }, 401);
    const declaredLength = Number(request.headers.get("content-length") ?? "0");\n    if (declaredLength > 20_000) return json({ error: "Speech request is too large." }, 413);\n    const body = await request.json().catch(() => null);
    if (!body || body.textConsent !== true) return json({ error: "Explicit text-processing consent is required." }, 403);
    const text = typeof body.text === "string" ? body.text.trim() : "";
    if (!text || text.length > 3000) return json({ error: "Text must contain 1 to 3000 characters." }, 400);
    const voice = typeof body.voice === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(body.voice) ? body.voice : "Kore";
    const style = typeof body.style === "string" ? body.style.slice(0, 240) : "Clear, natural educational narration. Speak the supplied text exactly.";

    const { data: allowed, error: limitError } = await admin.rpc(
      "consume_native_ai_generation_slot",
      { p_user_id: user.id },
    );
    if (limitError) {
      console.error("[native-speech-synthesize] rate-limit check failed:", limitError.message);
      return json({ error: "Speech service is temporarily unavailable." }, 503);
    }
    if (allowed !== true) return json({ error: "Too many speech requests. Please wait and try again." }, 429);

    const keys = [
      Deno.env.get("GEMINI_API_KEY_4"),
      Deno.env.get("GEMINI_API_KEY"),
      Deno.env.get("GEMINI_API_KEY_2"),
      Deno.env.get("GEMINI_API_KEY_3"),
    ].filter((key): key is string => Boolean(key?.trim()));
    if (!keys.length) return json({ error: "Online voice is not configured." }, 503);

    const prompt = {
      contents: [{ role: "user", parts: [{ text, speechMetadata: { style } }] }],
      generationConfig: {
        responseModalities: ["AUDIO"],
        speechConfig: { voiceConfig: { voice } },
      },
    };
    let audioBase64 = "";
    let providerStatus = 0;
    for (const key of keys) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 45_000);
      try {
        const response = await fetch(
          "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash-lite-tts:generateContent",
          {
            method: "POST",
            headers: { "content-type": "application/json", "x-goog-api-key": key },
            body: JSON.stringify(prompt),
            signal: controller.signal,
          },
        );
        if (!response.ok) {
          providerStatus = response.status;
          if ([400, 401, 403, 429].includes(response.status)) continue;
          break;
        }
        const payload = await response.json();
        const parts = payload?.candidates?.[0]?.content?.parts ?? [];
        const audio = parts.find((part: { inlineData?: { mimeType?: string; data?: string } }) =>
          typeof part.inlineData?.data === "string" &&
          (part.inlineData.mimeType ?? "").toLowerCase().startsWith("audio/wav")
        );
        if (audio?.inlineData?.data) audioBase64 = audio.inlineData.data;
        break;
      } catch {
        providerStatus = 0;
        break;
      } finally {
        clearTimeout(timer);
      }
    }
    if (audioBase64.length > 12_000_000) return json({ error: "Generated speech exceeded the response size limit." }, 502);\n    if (!audioBase64) {
      console.warn("[native-speech-synthesize] provider unavailable:", providerStatus || "network_or_empty_response");
      return json({ error: "Online voice generation is temporarily unavailable." }, 503);
    }
    // No prompt/audio logging, storage, or cache. The returned audio is transient.
    return json({ audioBase64, mimeType: "audio/wav", provider: "gemini", model: "gemini-3.8-flash-lite-tts" });
  } catch {
    console.error("[native-speech-synthesize] unexpected_failure");
    return json({ error: "Speech could not be generated." }, 500);
  }
});
