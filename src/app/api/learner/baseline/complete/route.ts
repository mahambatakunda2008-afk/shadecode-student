import { NextResponse } from "next/server";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { applyRateLimit, aiEndpointLimiter } from "@/lib/rate-limit/limiter";

export const dynamic = "force-dynamic";

function bearer(req: Request) {
  const value = req.headers.get("authorization");
  return value?.startsWith("Bearer ") ? value.slice(7).trim() || null : null;
}

function uuid(value: unknown): value is string {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export async function POST(req: Request) {
  try {
    const limited = await applyRateLimit(req, aiEndpointLimiter);
    if (limited) return limited;

    const token = bearer(req);
    if (!token) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !anonKey) {
      return NextResponse.json({ error: "Assessment completion is unavailable." }, { status: 503 });
    }

    const body = await req.json().catch(() => null);
    if (!uuid(body?.attemptId)) {
      return NextResponse.json({ error: "A valid assessment attempt is required." }, { status: 400 });
    }

    const learner = createSupabaseClient(url, anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
    const { data: { user }, error: authError } = await learner.auth.getUser(token);
    if (authError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { data, error } = await learner.rpc("complete_learner_baseline_attempt", {
      p_attempt_id: body.attemptId,
    });
    if (error || !data) {
      const missing = /not found/i.test(error?.message ?? "");
      const incomplete = /every baseline question|invalid baseline|verified curriculum mapping/i.test(error?.message ?? "");
      return NextResponse.json({
        error: missing ? "Assessment not found." :
          incomplete ? "This assessment is not ready to be completed. Your saved answers are still there." :
          "Could not complete this assessment. Your saved answers are still there.",
        retryable: !missing,
      }, { status: missing ? 404 : incomplete ? 409 : 503 });
    }

    return NextResponse.json(data, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("Baseline completion failed:", error);
    return NextResponse.json({ error: "Could not complete this assessment. Your saved answers are still there.", retryable: true }, { status: 500 });
  }
}
