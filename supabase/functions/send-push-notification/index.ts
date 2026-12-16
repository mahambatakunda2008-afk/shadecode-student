import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const headers = {
  "Access-Control-Allow-Origin": "https://shadecodestudent.vercel.app",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

function respond(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), { status, headers });
}

function base64Url(value: Uint8Array | string): string {
  const bytes = typeof value === "string" ? new TextEncoder().encode(value) : value;
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

function pemBytes(pem: string): Uint8Array {
  const body = pem.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g, "");
  const binary = atob(body);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

async function googleAccessToken(account: Record<string, string>): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const header = base64Url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = base64Url(JSON.stringify({
    iss: account.client_email,
    scope: "https://www.googleapis.com/auth/firebase.messaging",
    aud: account.token_uri || "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600,
  }));
  const unsigned = header + "." + claims;
  const key = await crypto.subtle.importKey(
    "pkcs8",
    pemBytes(account.private_key),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = new Uint8Array(await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    key,
    new TextEncoder().encode(unsigned),
  ));
  const assertion = unsigned + "." + base64Url(signature);
  const tokenResponse = await fetch(account.token_uri || "https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });
  if (!tokenResponse.ok) throw new Error("Google OAuth token exchange failed.");
  const tokenBody = await tokenResponse.json();
  if (typeof tokenBody.access_token !== "string") throw new Error("Google OAuth returned no access token.");
  return tokenBody.access_token;
}

function categoryEnabled(type: string, prefs: Record<string, unknown> | null): boolean {
  if (!prefs || prefs.enabled !== false) {
    const field = ({
      study_reminder: "study_reminders", streak: "streaks", achievement: "achievements",
      cortex_insight: "cortex_insights", lesson_ready: "lesson_ready", exam_ready: "exam_ready",
      exam_result: "exam_results", deadline: "deadlines", task_deadline: "deadlines",
      announcement: "announcements", teacher_feedback: "announcements", teacher_message: "announcements", study_session: "study_reminders", study_plan_ready: "study_reminders",
      lesson_progress: "lesson_ready", system: "system",
    } as Record<string, string>)[type.toLowerCase()] || "system";
    return !prefs || prefs[field] !== false;
  }
  return false;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (req.method !== "POST") return respond(405, { error: "Method not allowed." });

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const serviceAccountRaw = Deno.env.get("FCM_SERVICE_ACCOUNT_JSON");
  if (!supabaseUrl || !serviceRoleKey || !serviceAccountRaw) {
    return respond(503, { error: "Remote push delivery is not configured." });
  }
  if (req.headers.get("Authorization") !== `Bearer ${serviceRoleKey}`) {
    return respond(403, { error: "Internal service authorization required." });
  }

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return respond(400, { error: "Invalid JSON body." }); }
  const notificationId = typeof body.notification_id === "string" ? body.notification_id : "";
  if (!/^[0-9a-f-]{36}$/i.test(notificationId)) return respond(400, { error: "A valid notification ID is required." });

  let account: Record<string, string>;
  try { account = JSON.parse(serviceAccountRaw); } catch { return respond(503, { error: "Firebase service account configuration is invalid." }); }
  if (!account.project_id || !account.client_email || !account.private_key) {
    return respond(503, { error: "Firebase service account configuration is incomplete." });
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: notification, error: notificationError } = await admin
    .from("app_notifications")
    .select("id,user_id,type,read_at,expires_at")
    .eq("id", notificationId)
    .maybeSingle();
  if (notificationError || !notification) return respond(404, { error: "Notification not found." });
  if (notification.read_at) return respond(200, { success: true, sent: 0, skipped: "already_read" });
  if (notification.expires_at && new Date(notification.expires_at).getTime() <= Date.now()) {
    return respond(200, { success: true, sent: 0, skipped: "expired" });
  }

  const [{ data: preferences }, { data: devices, error: devicesError }] = await Promise.all([
    admin.from("notification_preferences").select("*").eq("user_id", notification.user_id).maybeSingle(),
    admin.from("push_device_tokens").select("id,fcm_token").eq("user_id", notification.user_id),
  ]);
  if (!categoryEnabled(String(notification.type || "system"), preferences)) {
    return respond(200, { success: true, skipped: "notification_preference_disabled", sent: 0 });
  }
  if (devicesError) return respond(500, { error: "Could not load registered devices." });
  if (!devices?.length) return respond(200, { success: true, sent: 0, skipped: "no_registered_devices" });

  let accessToken: string;
  try { accessToken = await googleAccessToken(account); } catch {
    return respond(502, { error: "Could not authenticate with Firebase." });
  }

  const results = await Promise.all(devices.map(async (device) => {
    const response = await fetch(
      `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(account.project_id)}/messages:send`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          message: {
            token: device.fcm_token,
            data: { notification_id: notificationId },
            android: { priority: "HIGH", ttl: "86400s" },
          },
        }),
      },
    );
    if (response.ok) return { sent: true, invalid: false };
    let status = "";
    try {
      const errorBody = await response.json();
      status = errorBody?.error?.details?.find?.((item: Record<string, unknown>) =>
        item.errorCode === "UNREGISTERED"
      )?.errorCode || errorBody?.error?.status || "";
    } catch { /* Keep response details private. */ }
    if (status === "UNREGISTERED") {
      await admin.from("push_device_tokens").delete().eq("id", device.id);
      return { sent: false, invalid: true };
    }
    return { sent: false, invalid: false };
  }));

  const failed = results.filter((result) => !result.sent && !result.invalid).length;
  return respond(failed > 0 ? 503 : 200, {
    success: failed === 0,
    sent: results.filter((result) => result.sent).length,
    removedInvalid: results.filter((result) => result.invalid).length,
    failed,
  });
});
