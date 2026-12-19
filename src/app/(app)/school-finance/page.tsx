"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

type Institution = { institution_id: string; institution_name: string; institution_type: string; country_code: string | null; membership_role: string };
type Learner = { id: string; name: string };
type Entry = {
  id: string; learner_id: string; learner_name: string; entry_type: "charge" | "payment" | "adjustment";
  amount_minor: number | string; currency_code: string; description: string; reference: string | null;
  payment_status: "not_applicable" | "reported" | "confirmed" | "rejected";
  effective_at: string; created_at: string; confirmed_at: string | null;
};
type Balance = { currency: string; chargesMinor: string; confirmedPaymentsMinor: string; pendingPaymentsMinor: string; outstandingMinor: string };

const MINOR_DIGITS: Record<string, number> = { JPY: 0, KRW: 0, USD: 2, ZWG: 2, ZWL: 2, ZAR: 2, BWP: 2, KES: 2, NGN: 2, GHS: 2, GBP: 2, EUR: 2 };

function toMinor(value: string, currency: string): number | null {
  const digits = MINOR_DIGITS[currency] ?? 2;
  if (!/^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(value.trim())) return null;
  const [whole, fraction = ""] = value.trim().split(".");
  if (fraction.length > digits) return null;
  const amount = BigInt(whole) * (10n ** BigInt(digits)) + BigInt((fraction + "0".repeat(digits)).slice(0, digits) || "0");
  return amount > 0n && amount <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(amount) : null;
}

function displayAmount(minor: string | number, currency: string) {
  const digits = MINOR_DIGITS[currency] ?? 2;
  const amount = Number(minor) / (10 ** digits);
  return new Intl.NumberFormat(undefined, { style: "currency", currency, minimumFractionDigits: digits, maximumFractionDigits: digits }).format(amount);
}

export default function SchoolFinancePage() {
  const [institutions, setInstitutions] = useState<Institution[]>([]);
  const [institutionId, setInstitutionId] = useState("");
  const [learners, setLearners] = useState<Learner[]>([]);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [balances, setBalances] = useState<Record<string, Balance>>({});
  const [learnerId, setLearnerId] = useState("");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState("USD");
  const [description, setDescription] = useState("");
  const [reference, setReference] = useState("");
  const [action, setAction] = useState<"create_charge" | "report_payment">("create_charge");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const selectedInstitution = useMemo(() => institutions.find((item) => item.institution_id === institutionId), [institutions, institutionId]);

  const loadLedger = useCallback(async (id: string) => {
    if (!id) return;
    const [rosterResponse, ledgerResponse] = await Promise.all([
      fetch(`/api/school/finance/institutions?institutionId=${encodeURIComponent(id)}`, { cache: "no-store" }),
      fetch(`/api/school/finance/ledger?institutionId=${encodeURIComponent(id)}`, { cache: "no-store" }),
    ]);
    const roster = await rosterResponse.json();
    const ledger = await ledgerResponse.json();
    if (!rosterResponse.ok) throw new Error(roster.error || "Could not load the learner roster");
    if (!ledgerResponse.ok) throw new Error(ledger.error || "Could not load the fee ledger");
    setLearners(roster.learners ?? []);
    setEntries(ledger.entries ?? []);
    setBalances(ledger.balances ?? {});
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const response = await fetch("/api/school/finance/institutions", { cache: "no-store" });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Could not load your school memberships");
        if (!alive) return;
        const available = (data.institutions ?? []) as Institution[];
        setInstitutions(available);
        if (available.length) setInstitutionId(available[0].institution_id);
      } catch (err) {
        if (alive) setError(err instanceof Error ? err.message : "Finance Desk could not start");
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (!institutionId) return;
    let alive = true;
    setError("");
    loadLedger(institutionId).catch((err) => { if (alive) setError(err instanceof Error ? err.message : "Could not load finance records"); });
    return () => { alive = false; };
  }, [institutionId, loadLedger]);

  async function submitEntry(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!institutionId || !learnerId) { setError("Choose a learner first."); return; }
    const amountMinor = toMinor(amount, currency);
    if (amountMinor === null) { setError(`Enter a positive amount using no more than ${MINOR_DIGITS[currency] ?? 2} decimal places.`); return; }
    if (!description.trim()) { setError("Add a short description."); return; }
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/school/finance/ledger", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, institutionId, learnerId, amountMinor, currencyCode: currency, description, reference: reference || null }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "The entry could not be saved");
      setAmount(""); setDescription(""); setReference("");
      setNotice(action === "report_payment" ? "Payment recorded as pending verification. The balance has not been reduced." : "Fee charge added to the ledger.");
      await loadLedger(institutionId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save this entry");
    } finally { setBusy(false); }
  }

  async function reviewPayment(entryId: string, decision: "confirm" | "reject") {
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/school/finance/ledger", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ institutionId, entryId, decision }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Payment review failed");
      setNotice(decision === "confirm" ? "Payment confirmed. The balance has been updated." : "Payment report rejected.");
      await loadLedger(institutionId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Payment review failed");
    } finally { setBusy(false); }
  }

  if (loading) return <main className="mx-auto max-w-6xl px-4 py-10 text-sm text-[var(--muted-foreground)]">Opening Finance Desk…</main>;

  return (
    <main className="mx-auto w-full max-w-6xl space-y-7 px-4 py-7 md:px-8">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--primary)]">School operations</p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight">Finance Desk</h1>
          <p className="mt-1 max-w-2xl text-sm text-[var(--muted-foreground)]">A clear record of school charges and reported payments. Every currency stays in its own ledger.</p>
        </div>
        {institutions.length > 0 && <label className="min-w-56 text-xs font-medium text-[var(--muted-foreground)]">Institution
          <select value={institutionId} onChange={(event) => setInstitutionId(event.target.value)} className="mt-1 block w-full rounded-xl border border-[var(--card-border)] bg-[var(--card)] px-3 py-2.5 text-sm text-[var(--foreground)]">
            {institutions.map((item) => <option key={item.institution_id} value={item.institution_id}>{item.institution_name}</option>)}
          </select>
        </label>}
      </header>

      {error && <div role="alert" className="rounded-xl border border-red-500/30 bg-red-500/5 px-4 py-3 text-sm text-red-600">{error}</div>}
      {notice && <div role="status" className="rounded-xl border border-[var(--primary)]/25 bg-[var(--primary)]/5 px-4 py-3 text-sm">{notice}</div>}

      {!institutions.length ? (
        <section className="rounded-2xl border border-[var(--card-border)] bg-[var(--card)] p-6">
          <h2 className="font-semibold">No finance workspace found</h2>
          <p className="mt-2 text-sm text-[var(--muted-foreground)]">This account does not currently have an active administrator or staff membership at a school. Ask your institution administrator to grant the appropriate role.</p>
        </section>
      ) : (
        <>
          <section className="grid gap-3 sm:grid-cols-3">
            {Object.values(balances).map((balance) => (
              <article key={balance.currency} className="rounded-2xl border border-[var(--card-border)] bg-[var(--card)] p-4">
                <p className="text-xs font-medium text-[var(--muted-foreground)]">{balance.currency} · Outstanding</p>
                <p className="mt-2 text-2xl font-semibold tabular-nums">{displayAmount(balance.outstandingMinor, balance.currency)}</p>
                <p className="mt-2 text-xs text-[var(--muted-foreground)]">Charges {displayAmount(balance.chargesMinor, balance.currency)} · Confirmed {displayAmount(balance.confirmedPaymentsMinor, balance.currency)}</p>
                <p className="mt-1 text-xs text-[var(--muted-foreground)]">Pending review {displayAmount(balance.pendingPaymentsMinor, balance.currency)}</p>
              </article>
            ))}
            {!Object.keys(balances).length && <p className="text-sm text-[var(--muted-foreground)]">No ledger activity yet. Add the first charge below.</p>}
          </section>

          <section className="grid gap-6 lg:grid-cols-[minmax(280px,0.8fr)_minmax(0,1.2fr)]">
            <form onSubmit={submitEntry} className="h-fit space-y-4 rounded-2xl border border-[var(--card-border)] bg-[var(--card)] p-5">
              <div>
                <h2 className="font-semibold">New ledger entry</h2>
                <p className="mt-1 text-xs text-[var(--muted-foreground)]">Record a fee charge or a payment reported to the school.</p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => setAction("create_charge")} className={`rounded-xl px-3 py-2 text-sm font-medium ${action === "create_charge" ? "bg-[var(--primary)] text-white" : "bg-[var(--surface-2)]"}`}>Add charge</button>
                <button type="button" onClick={() => setAction("report_payment")} className={`rounded-xl px-3 py-2 text-sm font-medium ${action === "report_payment" ? "bg-[var(--primary)] text-white" : "bg-[var(--surface-2)]"}`}>Report payment</button>
              </div>
              <label className="block text-xs font-medium">Learner
                <select required value={learnerId} onChange={(event) => setLearnerId(event.target.value)} className="mt-1 w-full rounded-xl border border-[var(--card-border)] bg-[var(--background)] px-3 py-2.5 text-sm">
                  <option value="">Select a learner</option>
                  {learners.map((learner) => <option key={learner.id} value={learner.id}>{learner.name}</option>)}
                </select>
              </label>
              <div className="grid grid-cols-[1fr_112px] gap-2">
                <label className="block text-xs font-medium">Amount
                  <input required inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="0.00" className="mt-1 w-full rounded-xl border border-[var(--card-border)] bg-[var(--background)] px-3 py-2.5 text-sm" />
                </label>
                <label className="block text-xs font-medium">Currency
                  <select value={currency} onChange={(event) => setCurrency(event.target.value)} className="mt-1 w-full rounded-xl border border-[var(--card-border)] bg-[var(--background)] px-2 py-2.5 text-sm">
                    {["USD","ZWG","ZWL","ZAR","BWP","KES","NGN","GHS","GBP","EUR"].map((code) => <option key={code}>{code}</option>)}
                  </select>
                </label>
              </div>
              <label className="block text-xs font-medium">Description
                <input required maxLength={240} value={description} onChange={(event) => setDescription(event.target.value)} placeholder={action === "create_charge" ? "e.g. Term 1 tuition" : "e.g. Bank transfer received"} className="mt-1 w-full rounded-xl border border-[var(--card-border)] bg-[var(--background)] px-3 py-2.5 text-sm" />
              </label>
              <label className="block text-xs font-medium">Reference <span className="font-normal text-[var(--muted-foreground)]">optional</span>
                <input maxLength={120} value={reference} onChange={(event) => setReference(event.target.value)} placeholder="Receipt or transaction reference" className="mt-1 w-full rounded-xl border border-[var(--card-border)] bg-[var(--background)] px-3 py-2.5 text-sm" />
              </label>
              {action === "report_payment" && <p className="rounded-lg bg-[var(--surface-2)] p-3 text-xs text-[var(--muted-foreground)]">Reported payments remain pending until an authorized staff member verifies them. They do not reduce the outstanding balance yet.</p>}
              <button disabled={busy || !learners.length} className="w-full rounded-xl bg-[var(--primary)] px-4 py-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50">{busy ? "Saving…" : action === "create_charge" ? "Post fee charge" : "Record reported payment"}</button>
            </form>

            <section className="min-w-0 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div><h2 className="font-semibold">Recent ledger activity</h2><p className="text-xs text-[var(--muted-foreground)]">{selectedInstitution?.institution_name ?? "Selected institution"}</p></div>
                <button onClick={() => loadLedger(institutionId).catch((err) => setError(err.message))} className="rounded-lg border border-[var(--card-border)] px-3 py-2 text-xs font-medium">Refresh</button>
              </div>
              <div className="overflow-hidden rounded-2xl border border-[var(--card-border)] bg-[var(--card)]">
                {!entries.length ? <p className="p-5 text-sm text-[var(--muted-foreground)]">No entries recorded yet.</p> : (
                  <ul className="divide-y divide-[var(--card-border)]">
                    {entries.map((entry) => (
                      <li key={entry.id} className="space-y-2 p-4">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="min-w-0"><p className="truncate text-sm font-medium">{entry.description}</p><p className="mt-1 text-xs text-[var(--muted-foreground)]">{entry.learner_name} · {new Date(entry.effective_at).toLocaleDateString()}</p>{entry.reference && <p className="mt-1 text-xs text-[var(--muted-foreground)]">Ref: {entry.reference}</p>}</div>
                          <div className="text-right"><p className="text-sm font-semibold tabular-nums">{displayAmount(entry.amount_minor, entry.currency_code)}</p><p className="mt-1 text-xs capitalize text-[var(--muted-foreground)]">{entry.entry_type.replace("_", " ")} · {entry.payment_status.replace("_", " ")}</p></div>
                        </div>
                        {entry.entry_type === "payment" && entry.payment_status === "reported" && (
                          <div className="flex flex-wrap justify-end gap-2 pt-1">
                            <button disabled={busy} onClick={() => reviewPayment(entry.id, "reject")} className="rounded-lg border border-[var(--card-border)] px-3 py-1.5 text-xs font-medium disabled:opacity-50">Reject</button>
                            <button disabled={busy} onClick={() => reviewPayment(entry.id, "confirm")} className="rounded-lg bg-[var(--primary)] px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50">Confirm payment</button>
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>
          </section>
        </>
      )}
    </main>
  );
}
