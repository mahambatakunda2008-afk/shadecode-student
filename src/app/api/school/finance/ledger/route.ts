import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const CURRENCY = /^[A-Z]{3}$/;

function errorResponse(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

function validId(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value);
}

function validAmount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

/**
 * Shared SCS finance API for web and native clients.
 * Payment reports are pending evidence until an authorized institution member
 * explicitly confirms them. This endpoint never initiates or settles payments.
 */
export async function GET(request: Request) {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return errorResponse("Authentication required", 401);

  const params = new URL(request.url).searchParams;
  const institutionId = params.get("institutionId");
  const learnerId = params.get("learnerId");
  if (!validId(institutionId)) return errorResponse("A valid institutionId is required");
  if (learnerId !== null && !validId(learnerId)) return errorResponse("learnerId must be a valid UUID");

  const { data, error } = await supabase.rpc("get_school_fee_ledger", {
    p_institution_id: institutionId,
    p_learner_id: learnerId,
  });
  if (error) {
    const status = error.code === "42501" ? 403 : error.code === "P0002" ? 404 : 400;
    return errorResponse(error.message, status);
  }
  const entries = data ?? [];
  const totals = new Map<string, { charges: bigint; confirmedPayments: bigint; pendingPayments: bigint }>();
  for (const entry of entries as Array<{ entry_type: string; amount_minor: number | string; currency_code: string; payment_status: string }>) {
    const current = totals.get(entry.currency_code) ?? { charges: 0n, confirmedPayments: 0n, pendingPayments: 0n };
    const amount = BigInt(entry.amount_minor);
    if (entry.entry_type === "charge") current.charges += amount;
    if (entry.entry_type === "payment" && entry.payment_status === "confirmed") current.confirmedPayments += amount;
    if (entry.entry_type === "payment" && entry.payment_status === "reported") current.pendingPayments += amount;
    totals.set(entry.currency_code, current);
  }
  const balances = Object.fromEntries([...totals.entries()].map(([currency, value]) => [currency, {
    currency,
    chargesMinor: value.charges.toString(),
    confirmedPaymentsMinor: value.confirmedPayments.toString(),
    pendingPaymentsMinor: value.pendingPayments.toString(),
    outstandingMinor: (value.charges - value.confirmedPayments).toString(),
  }]));
  return NextResponse.json({ entries, balances });
}

export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return errorResponse("Authentication required", 401);

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return errorResponse("A JSON object is required");
  const { action, institutionId, learnerId, amountMinor, currencyCode, description, reference, effectiveAt } = body as Record<string, unknown>;

  if (!validId(institutionId) || !validId(learnerId)) return errorResponse("Valid institutionId and learnerId are required");
  if (!validAmount(amountMinor)) return errorResponse("amountMinor must be a positive safe integer");
  if (typeof currencyCode !== "string" || !CURRENCY.test(currencyCode)) return errorResponse("currencyCode must be a three-letter uppercase code");
  if (typeof description !== "string" || description.trim().length < 1 || description.trim().length > 240) return errorResponse("description must contain 1 to 240 characters");
  if (reference !== undefined && reference !== null && (typeof reference !== "string" || reference.length > 120)) return errorResponse("reference must be 120 characters or fewer");
  if (effectiveAt !== undefined && effectiveAt !== null && (typeof effectiveAt !== "string" || Number.isNaN(Date.parse(effectiveAt)))) return errorResponse("effectiveAt must be a valid timestamp");

  const common = {
    p_institution_id: institutionId,
    p_learner_id: learnerId,
    p_amount_minor: amountMinor,
    p_currency_code: currencyCode,
    p_description: description.trim(),
    p_reference: typeof reference === "string" ? reference.trim() || null : null,
    p_effective_at: typeof effectiveAt === "string" ? effectiveAt : new Date().toISOString(),
  };

  if (action === "create_charge") {
    const { data, error } = await supabase.rpc("create_school_fee_charge", common);
    if (error) return errorResponse(error.message, error.code === "42501" ? 403 : 400);
    return NextResponse.json({ id: data, status: "posted" }, { status: 201 });
  }

  if (action === "report_payment") {
    const { data, error } = await supabase.rpc("report_school_fee_payment", common);
    if (error) return errorResponse(error.message, error.code === "42501" ? 403 : 400);
    return NextResponse.json({ id: data, status: "reported_pending_verification" }, { status: 201 });
  }

  return errorResponse("Unsupported action. Use create_charge or report_payment.");
}

export async function PATCH(request: Request) {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return errorResponse("Authentication required", 401);

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return errorResponse("A JSON object is required");
  const { institutionId, entryId, decision } = body as Record<string, unknown>;
  if (!validId(institutionId) || !validId(entryId)) return errorResponse("Valid institutionId and entryId are required");
  if (decision !== "confirm" && decision !== "reject") return errorResponse("decision must be confirm or reject");

  const { error } = await supabase.rpc("review_school_fee_payment", {
    p_institution_id: institutionId,
    p_entry_id: entryId,
    p_decision: decision,
  });
  if (error) return errorResponse(error.message, error.code === "42501" ? 403 : 400);
  return NextResponse.json({ id: entryId, status: decision === "confirm" ? "confirmed" : "rejected" });
}
