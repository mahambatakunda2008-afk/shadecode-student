import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/**
 * Read-only student finance view. Institution IDs are discovered from the
 * caller's own active student memberships, never supplied by the client.
 */
export async function GET() {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

  const { data: institutions, error: institutionError } = await supabase.rpc("list_my_school_student_institutions");
  if (institutionError) return NextResponse.json({ error: institutionError.message }, { status: 400 });

  let results: Array<Record<string, unknown>>;
  try {
    results = await Promise.all((institutions ?? []).map(async (institution: {
    institution_id: string; institution_name: string; institution_type: string; country_code: string | null;
  }) => {
    const { data, error } = await supabase.rpc("get_school_fee_ledger", {
      p_institution_id: institution.institution_id,
      p_learner_id: user.id,
    });
    if (error) throw new Error(error.message);
    const entries = data ?? [];
    const totals = new Map<string, { charges: bigint; confirmed: bigint; pending: bigint }>();
    for (const entry of entries as Array<{ entry_type: string; amount_minor: number | string; currency_code: string; payment_status: string }>) {
      const total = totals.get(entry.currency_code) ?? { charges: 0n, confirmed: 0n, pending: 0n };
      const amount = BigInt(entry.amount_minor);
      if (entry.entry_type === "charge") total.charges += amount;
      if (entry.entry_type === "payment" && entry.payment_status === "confirmed") total.confirmed += amount;
      if (entry.entry_type === "payment" && entry.payment_status === "reported") total.pending += amount;
      totals.set(entry.currency_code, total);
    }
    const balances = Object.fromEntries([...totals.entries()].map(([currency, total]) => [currency, {
      currency,
      chargesMinor: total.charges.toString(),
      confirmedPaymentsMinor: total.confirmed.toString(),
      pendingPaymentsMinor: total.pending.toString(),
      outstandingMinor: (total.charges - total.confirmed).toString(),
    }]));
    return { ...institution, entries, balances };
    }));
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not load your fee ledger" }, { status: 400 });
  }

  return NextResponse.json({ institutions: results });
}
