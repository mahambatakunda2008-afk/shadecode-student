import { NextResponse } from "next/server";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { applyRateLimit, RateLimiter } from "@/lib/rate-limit/limiter";
import { getBearerToken, getVerifiedUser } from "@/lib/supabase/auth-helpers";

export const dynamic = "force-dynamic";

const examAttemptSyncLimiter = new RateLimiter({ windowMs: 60_000, maxRequests: 120 });

function userClient(token: string) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error("Supabase client configuration is unavailable.");
  return createSupabaseClient(url, key, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });
}

function validAttemptPayload(value: unknown, userId: string, attemptId: string, status: string): value is Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const payload = value as Record<string, unknown>;
  return payload.userId === userId && payload.attemptId === attemptId && payload.status === status &&
    Array.isArray(payload.questions) && payload.questions.length > 0 &&
    Array.isArray(payload.answers) && Number.isFinite(payload.startedAt) &&
    typeof payload.subject === "string" && payload.subject.length <= 200 &&
    typeof payload.updatedAt === "string" && Number.isFinite(Date.parse(payload.updatedAt));
}

/** Return the signed-in learner's cloud attempts for missing-slot restoration only. */
export async function GET(req: Request) {
  try {
    const limited = await applyRateLimit(req, examAttemptSyncLimiter);
    if (limited) return limited;
    const token = getBearerToken(req);
    const { user, error } = await getVerifiedUser(req);
    if (!user || !token) return NextResponse.json({ error: error || "Unauthorized" }, { status: 401 });
    const { data, error: rpcError } = await userClient(token).rpc("get_my_exam_attempts");
    if (rpcError) {
      console.error("[exam-attempt-sync] Cloud restore failed:", rpcError.message);
      return NextResponse.json({ error: "Exam attempt cloud sync is not available yet." }, { status: 503 });
    }
    return NextResponse.json({ attempts: Array.isArray(data) ? data : [] }, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    console.error("[exam-attempt-sync] GET failed:", error);
    return NextResponse.json({ error: "Could not load cloud exam attempts." }, { status: 500 });
  }
}

/** Compare-and-swap one durable local snapshot against the server-owned revision. */
export async function POST(req: Request) {
  try {
    const limited = await applyRateLimit(req, examAttemptSyncLimiter);
    if (limited) return limited;
    const token = getBearerToken(req);
    const { user, error } = await getVerifiedUser(req);
    if (!user || !token) return NextResponse.json({ error: error || "Unauthorized" }, { status: 401 });

    const body = await req.json();
    const attemptId = typeof body?.attemptId === "string" ? body.attemptId.trim() : "";
    const baseServerRevision = body?.baseServerRevision;
    const operationId = typeof body?.operationId === "string" ? body.operationId : "";
    const deviceId = typeof body?.deviceId === "string" ? body.deviceId : "";
    const status = body?.status;
    if (!attemptId || attemptId.length > 200 ||
        !Number.isSafeInteger(baseServerRevision) || baseServerRevision < 0 ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(operationId) ||
        !deviceId || deviceId.length > 200 ||
        (status !== "active" && status !== "submitted") ||
        !validAttemptPayload(body?.payload, user.id, attemptId, status)) {
      return NextResponse.json({ error: "Invalid exam attempt sync request." }, { status: 400 });
    }
    const serialized = JSON.stringify(body.payload);
    if (serialized.length > 900_000) {
      return NextResponse.json({ error: "Exam attempt is too large to sync in one request." }, { status: 413 });
    }

    const { data, error: rpcError } = await userClient(token).rpc("sync_exam_attempt_cas", {
      p_attempt_id: attemptId,
      p_base_server_revision: baseServerRevision,
      p_operation_id: operationId,
      p_device_id: deviceId,
      p_status: status,
      p_payload: body.payload,
    });
    if (rpcError) {
      console.error("[exam-attempt-sync] CAS RPC failed:", rpcError.message);
      return NextResponse.json({ error: "Exam attempt sync could not be completed." }, { status: 503 });
    }
    if (!data || typeof data !== "object" || !["accepted", "already-applied", "conflict"].includes(data.status)) {
      return NextResponse.json({ error: "The sync service returned an invalid response." }, { status: 502 });
    }
    return NextResponse.json(data, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("[exam-attempt-sync] POST failed:", error);
    return NextResponse.json({ error: "Could not sync this exam attempt." }, { status: 500 });
  }
}
