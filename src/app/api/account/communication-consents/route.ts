import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { syncCentralCommunicationConsent } from "@/lib/platform/central-communications-consent";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CHANNELS = ["whatsapp", "sms", "email"] as const;
const PURPOSES = [
  "study_session_reminder",
  "exam_approaching",
  "important_learning_alert",
] as const;

type Channel = (typeof CHANNELS)[number];
type Purpose = (typeof PURPOSES)[number];

function adminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Server database configuration is missing.");
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
}

async function authenticatedUser() {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  return error || !user ? null : user;
}

export async function GET() {
  const user = await authenticatedUser();
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  try {
    const { data, error } = await adminClient()
      .from("platform_channel_consents")
      .select("channel,purpose,status,granted_at,withdrawn_at,updated_at")
      .eq("user_id", user.id);
    if (error) throw error;

    const granted = new Set((data ?? [])
      .filter((row) => row.status === "granted")
      .map((row) => `${row.channel}:${row.purpose}`));

    return NextResponse.json({
      channels: CHANNELS,
      purposes: PURPOSES,
      consents: CHANNELS.flatMap((channel) =>
        PURPOSES.map((purpose) => ({
          channel,
          purpose,
          granted: granted.has(`${channel}:${purpose}`),
        })),
      ),
    }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Unable to load communication preferences." }, { status: 503 });
  }
}

export async function PUT(request: Request) {
  const user = await authenticatedUser();
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "Request body must be an object." }, { status: 400 });
  }

  const value = body as Record<string, unknown>;
  if (
    typeof value.channel !== "string" ||
    !CHANNELS.includes(value.channel as Channel) ||
    typeof value.purpose !== "string" ||
    !PURPOSES.includes(value.purpose as Purpose) ||
    typeof value.granted !== "boolean"
  ) {
    return NextResponse.json({ error: "A valid channel, purpose and granted boolean are required." }, { status: 400 });
  }

  const now = new Date().toISOString();
  const granted = value.granted;
  try {
    const admin = adminClient();

    let recipient: string | null = null;
    if (value.channel === "whatsapp" || value.channel === "sms") {
      const identityQuery = await admin
        .from("platform_channel_identities")
        .select("external_user_id,status")
        .eq("user_id", user.id)
        .eq("channel", value.channel)
        .order("linked_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (identityQuery.error) throw identityQuery.error;
      recipient = identityQuery.data?.external_user_id ?? null;

      if (granted && value.channel === "whatsapp" && identityQuery.data?.status !== "active") {
        return NextResponse.json({ error: "Link an active WhatsApp account before enabling WhatsApp notifications." }, { status: 409 });
      }
      if (granted && value.channel === "sms") {
        return NextResponse.json({ error: "SMS consent is unavailable until a phone number is verified for this account." }, { status: 409 });
      }
    }

    if (value.channel === "email") {
      recipient = user.email ?? null;
      if (granted && !user.email_confirmed_at) {
        return NextResponse.json({ error: "Verify your account email before enabling email notifications." }, { status: 409 });
      }
    }

    if (!recipient) {
      return NextResponse.json({ error: "A verified channel identity is required to update consent." }, { status: 409 });
    }

    // Synchronize the central delivery gate first. A failed revocation must
    // never leave a stale central grant that could authorize queued delivery.
    await syncCentralCommunicationConsent({
      channel: value.channel as Channel,
      recipient,
      purpose: value.purpose as Purpose,
      granted,
    });

    const { data, error } = await admin
      .from("platform_channel_consents")
      .upsert({
        user_id: user.id,
        channel: value.channel,
        purpose: value.purpose,
        status: granted ? "granted" : "withdrawn",
        source: "student_account_preferences",
        granted_at: granted ? now : null,
        withdrawn_at: granted ? null : now,
        updated_at: now,
      }, { onConflict: "user_id,channel,purpose" })
      .select("channel,purpose,status,granted_at,withdrawn_at")
      .single();

    if (error) throw error;
    return NextResponse.json({
      channel: data.channel,
      purpose: data.purpose,
      granted: data.status === "granted",
      updatedAt: data.granted_at ?? data.withdrawn_at,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Unable to update communication consent." }, { status: 503 });
  }
}
