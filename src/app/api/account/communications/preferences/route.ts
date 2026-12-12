import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { resolveUserChannelIdentity } from "@/lib/platform/channel-identity-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PURPOSES = [
  "study_session_reminder",
  "exam_approaching",
  "important_learning_alert",
] as const;
type Purpose = (typeof PURPOSES)[number];

function adminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Communications preferences are not configured.");
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
}

async function currentUser() {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  return error || !user ? null : user;
}

export async function GET() {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  try {
    const [identity, result] = await Promise.all([
      resolveUserChannelIdentity("whatsapp", user.id),
      adminClient().from("platform_channel_consents").select("purpose,status").eq("user_id", user.id).eq("channel", "whatsapp"),
    ]);
    if (result.error) throw new Error(result.error.message);

    const granted = new Set((result.data ?? []).filter((row) => row.status === "granted").map((row) => row.purpose));
    return NextResponse.json({
      channel: "whatsapp",
      linked: identity?.status === "active",
      preferences: Object.fromEntries(PURPOSES.map((purpose) => [purpose, granted.has(purpose)])),
    }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Unable to load communication preferences." }, { status: 503 });
  }
}

export async function PATCH(request: Request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  let body: unknown;
  try { body = await request.json(); }
  catch { return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 }); }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "Invalid preference." }, { status: 400 });
  }
  const { purpose, enabled } = body as Record<string, unknown>;
  if (typeof purpose !== "string" || !PURPOSES.includes(purpose as Purpose) || typeof enabled !== "boolean") {
    return NextResponse.json({ error: "A valid purpose and enabled value are required." }, { status: 400 });
  }

  try {
    if (enabled) {
      const identity = await resolveUserChannelIdentity("whatsapp", user.id);
      if (!identity || identity.status !== "active") {
        return NextResponse.json({ error: "Link an active WhatsApp account before enabling messages." }, { status: 409 });
      }
    }

    const now = new Date().toISOString();
    const { error } = await adminClient().from("platform_channel_consents").upsert({
      user_id: user.id,
      channel: "whatsapp",
      purpose,
      status: enabled ? "granted" : "withdrawn",
      source: "student_settings",
      granted_at: enabled ? now : null,
      withdrawn_at: enabled ? null : now,
      updated_at: now,
    }, { onConflict: "user_id,channel,purpose" });
    if (error) throw new Error(error.message);

    return NextResponse.json({ purpose, enabled }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Unable to save communication preference." }, { status: 503 });
  }
}
