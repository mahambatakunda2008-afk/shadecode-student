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
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !serviceKey || !anonKey) {
      return NextResponse.json({ error: "Assessment storage is unavailable." }, { status: 503 });
    }

    const admin = createSupabaseClient(url, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data: { user }, error: authError } = await admin.auth.getUser(token);
    if (authError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const body = await req.json().catch(() => null);
    const attemptId = body?.attemptId;
    const itemId = body?.itemId;
    const operationId = body?.operationId;
    const response = body?.response;

    if (!uuid(attemptId) || !uuid(operationId) ||
        typeof itemId !== "string" || !itemId.trim() || itemId.length > 160 ||
        !response || typeof response !== "object" || Array.isArray(response) ||
        !Number.isInteger(response.selectedIndex) || response.selectedIndex < 0 || response.selectedIndex > 3 ||
        (response.confidence !== undefined &&
          (typeof response.confidence !== "number" || !Number.isFinite(response.confidence) ||
            response.confidence < 0 || response.confidence > 1))) {
      return NextResponse.json({ error: "Invalid assessment response." }, { status: 400 });
    }

    const learner = createSupabaseClient(url, anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
    const { data, error } = await learner.rpc("save_learner_baseline_response", {
      p_attempt_id: attemptId,
      p_item_id: itemId,
      p_response: {
        selectedIndex: response.selectedIndex,
        ...(response.confidence === undefined ? {} : { confidence: response.confidence }),
      },
      p_operation_id: operationId,
    });

    if (error) {
      const missing = /not found|does not belong/i.test(error.message || "");
      const locked = /not editable/i.test(error.message || "");
      return NextResponse.json(
        { error: locked ? "This assessment is no longer editable." :
            missing ? "Assessment or question not found." : "Could not save this answer.", retryable: !locked && !missing },
        { status: locked ? 409 : missing ? 404 : 503 },
      );
    }

    return NextResponse.json(data);
  } catch (error) {
    console.error("Baseline response checkpoint failed:", error);
    return NextResponse.json({ error: "Could not save this answer.", retryable: true }, { status: 500 });
  }
}
