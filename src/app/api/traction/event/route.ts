import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const NAME_RE = /^[a-zA-Z0-9_.:-]{1,100}$/;
const CLIENT_EVENT_ID_RE = /^[a-zA-Z0-9_-]{1,120}$/;
/** Events come from the browser, so cap payload size on this unauthenticated endpoint. */
const MAX_PROPERTIES_CHARS = 4000;

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const name = typeof body?.name === "string" ? body.name.trim() : "";
    if (!NAME_RE.test(name)) {
      return NextResponse.json({ error: "Invalid event name" }, { status: 400 });
    }

    const clientEventId = typeof body?.clientEventId === "string" ? body.clientEventId.trim() : "";
    if (!CLIENT_EVENT_ID_RE.test(clientEventId)) {
      return NextResponse.json({ error: "Invalid client event id" }, { status: 400 });
    }

    const supabase = await createSupabaseServerClient();
    // Verify a signed-in visitor's JWT without an Auth user-record lookup on
    // every event. Anonymous visitors continue through the same ingestion path.
    const { data: claimsData, error: authError } = await supabase.auth.getClaims();
    const userId = !authError && typeof claimsData?.claims?.sub === "string"
      ? claimsData.claims.sub
      : null;

    const rawProperties = body?.properties && typeof body.properties === "object" && !Array.isArray(body.properties)
      ? body.properties
      : {};
    const properties = JSON.stringify(rawProperties).length <= MAX_PROPERTIES_CHARS
      ? rawProperties
      : { properties_dropped: true };

    // This is a server-only ingestion endpoint. Authenticate the optional user above,
    // then write through the service-role client so both anonymous funnel events and
    // verified learner events use one predictable, server-owned write path.
    const writer = createSupabaseAdminClient();
    if (!writer) {
      return NextResponse.json({ error: "Event ingestion is temporarily unavailable" }, { status: 503 });
    }

    const { error } = await writer.from("traction_events").upsert({
      client_event_id: clientEventId,
      user_id: userId,
      anonymous_id: typeof body?.anonymousId === "string" ? body.anonymousId.slice(0, 120) : null,
      session_id: typeof body?.sessionId === "string" ? body.sessionId.slice(0, 120) : null,
      name,
      path: typeof body?.path === "string" ? body.path.slice(0, 500) : null,
      properties,
    }, { onConflict: "client_event_id", ignoreDuplicates: true });

    // ON CONFLICT DO NOTHING treats retries as successful idempotent delivery
    // without filling Postgres error logs with expected duplicate-key errors.
    if (error) return NextResponse.json({ error: "Unable to record event" }, { status: 500 });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
}
