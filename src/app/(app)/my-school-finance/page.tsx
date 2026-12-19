"use client";

import { useEffect, useState } from "react";
import { formatMinorUnits } from "@/lib/money/currency";

type Entry = {
  id: string; entry_type: string; amount_minor: number | string; currency_code: string;
  description: string; reference: string | null; payment_status: string; effective_at: string;
};
type Balance = { currency: string; chargesMinor: string; confirmedPaymentsMinor: string; pendingPaymentsMinor: string; outstandingMinor: string };
type Institution = { institution_id: string; institution_name: string; institution_type: string; country_code: string | null; entries: Entry[]; balances: Record<string, Balance> };

use client";

import { useEffect, useState } from "react";
import { formatMinorUnits } from "@/lib/money/currency";

type Entry = {
  id: string; entry_type: string; amount_minor: number | string; currency_code: string;
  description: string; reference: string | null; payment_status: string; effective_at: string;
};
type Balance = { currency: string; chargesMinor: string; confirmedPaymentsMinor: string; pendingPaymentsMinor: string; outstandingMinor: string };
type Institution = { institution_id: string; institution_name: string; institution_type: string; country_code: string | null; entries: Entry[]; balances: Record<string, Balance> };

const MINOR_DIGITS: Record<string, number> = { JPY: 0, KRW: 0 };
function formatAmount(minor: string | number, currency: string) {
  const digits = MINOR_DIGITS[currency] ?? 2;
  return new Intl.NumberFormat(undefined, { style: "currency", currency, minimumFractionDigits: digits, maximumFractionDigits: digits })
    .format(Number(minor) / (10 ** digits));
}

export default function MySchoolFinancePage() {
  const [institutions, setInstitutions] = useState<Institution[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    fetch("/api/school/finance/my-ledger", { cache: "no-store" })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Could not load your school finance records");
        return data;
      })
      .then((data) => {
        if (!active) return;
        const items = (data.institutions ?? []) as Institution[];
        setInstitutions(items);
        setSelectedId(items[0]?.institution_id ?? "");
      })
      .catch((err) => { if (active) setError(err instanceof Error ? err.message : "Finance records could not be loaded"); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const selected = institutions.find((item) => item.institution_id === selectedId);

  return (
    <main className="mx-auto w-full max-w-5xl space-y-7 px-4 py-7 md:px-8">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--primary)]">School account</p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight">My school fees</h1>
          <p className="mt-1 max-w-2xl text-sm text-[var(--muted-foreground)]">View charges and payment records your school has recorded for you.</p>
        </div>
        {institutions.length > 1 && <label className="min-w-52 text-xs font-medium text-[var(--muted-foreground)]">Institution
          <select value={selectedId} onChange={(event) => setSelectedId(event.target.value)} className="mt-1 block w-full rounded-xl border border-[var(--card-border)] bg-[var(--card)] px-3 py-2.5 text-sm text-[var(--foreground)]">
            {institutions.map((item) => <option key={item.institution_id} value={item.institution_id}>{item.institution_name}</option>)}
          </select>
        </label>}
      </header>

      {loading && <p className="text-sm text-[var(--muted-foreground)]">Loading your school records…</p>}
      {error && <div role="alert" className="rounded-xl border border-red-500/30 bg-red-500/5 px-4 py-3 text-sm text-red-600">{error}</div>}
      {!loading && !error && !institutions.length && (
        <section className="rounded-2xl border border-[var(--card-border)] bg-[var(--card)] p-6">
          <h2 className="font-semibold">No school account linked</h2>
          <p className="mt-2 text-sm text-[var(--muted-foreground)]">When your school adds your account as an active learner, your fee records will appear here.</p>
        </section>
      )}
      {selected && (
        <>
          <div className="rounded-2xl border border-[var(--card-border)] bg-[var(--card)] px-5 py-4">
            <p className="text-xs text-[var(--muted-foreground)]">Your institution</p>
            <h2 className="mt-1 text-lg font-semibold">{selected.institution_name}</h2>
          </div>
          <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {Object.values(selected.balances).map((balance) => (
              <article key={balance.currency} className="rounded-2xl border border-[var(--card-border)] bg-[var(--card)] p-4">
                <p className="text-xs font-medium text-[var(--muted-foreground)]">{balance.currency} · Outstanding</p>
                <p className="mt-2 text-2xl font-semibold tabular-nums">{formatAmount(balance.outstandingMinor, balance.currency)}</p>
                <p className="mt-2 text-xs text-[var(--muted-foreground)]">Charges {formatAmount(balance.chargesMinor, balance.currency)}</p>
                <p className="mt-1 text-xs text-[var(--muted-foreground)]">Confirmed payments {formatAmount(balance.confirmedPaymentsMinor, balance.currency)}</p>
                <p className="mt-1 text-xs text-[var(--muted-foreground)]">Pending review {formatAmount(balance.pendingPaymentsMinor, balance.currency)}</p>
              </article>
            ))}
            {!Object.keys(selected.balances).length && <p className="text-sm text-[var(--muted-foreground)]">Your school has not recorded any fee activity yet.</p>}
          </section>
          <section className="space-y-3">
            <div><h2 className="font-semibold">Fee activity</h2><p className="text-xs text-[var(--muted-foreground)]">Only records belonging to your learner account are shown.</p></div>
            <div className="overflow-hidden rounded-2xl border border-[var(--card-border)] bg-[var(--card)]">
              {!selected.entries.length ? <p className="p-5 text-sm text-[var(--muted-foreground)]">No entries recorded yet.</p> : (
                <ul className="divide-y divide-[var(--card-border)]">
                  {selected.entries.map((entry) => (
                    <li key={entry.id} className="flex flex-wrap items-start justify-between gap-3 p-4">
                      <div className="min-w-0"><p className="text-sm font-medium">{entry.description}</p><p className="mt-1 text-xs text-[var(--muted-foreground)]">{new Date(entry.effective_at).toLocaleDateString()}{entry.reference ? ` · Ref: ${entry.reference}` : ""}</p></div>
                      <div className="text-right"><p className="text-sm font-semibold tabular-nums">{formatAmount(entry.amount_minor, entry.currency_code)}</p><p className="mt-1 text-xs capitalize text-[var(--muted-foreground)]">{entry.entry_type} · {entry.payment_status.replaceAll("_", " ")}</p></div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <p className="text-xs text-[var(--muted-foreground)]">If a record looks incorrect, contact your school administration. A reported payment is not counted as confirmed until the school verifies it.</p>
          </section>
        </>
      )}
    </main>
  );
}
