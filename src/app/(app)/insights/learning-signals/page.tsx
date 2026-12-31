"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, BrainCircuit, RefreshCw, AlertCircle, TrendingUp, CalendarClock, ShieldCheck } from "lucide-react";

type Skill = {
  skillId: string;
  skillLabel: string;
  attempts: number;
  masteryEstimate: number;
  uncertainty80: [number, number];
  evidenceLevel: "early" | "developing" | "established";
  observedAccuracy: number;
  recentAccuracy: number | null;
  previousAccuracy: number | null;
  trend: "not-enough-history" | "improving" | "needs-attention" | "steady";
  medianDurationSeconds: number | null;
  nextReviewAt: string;
  recommendation: { action: string; reason: string };
  priority: number;
};
type Report = {
  engine: string;
  version: number;
  generatedAt: string;
  totalAttempts: number;
  skillCount: number;
  skills: Skill[];
  limitations: string[];
};
type Payload = { report?: Report; source?: { canonicalEventsRead: number; verifiedAttemptsAnalysed: number; truncatedAtLimit: boolean }; error?: string };

function percent(value: number) {
  return `${Math.round(value * 100)}%`;
}
function trendLabel(trend: Skill["trend"]) {
  switch (trend) {
    case "improving": return "Improving";
    case "needs-attention": return "Needs practice";
    case "steady": return "Steady";
    default: return "Building evidence";
  }
}
function dateLabel(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Not available" : date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export default function LearningSignalsPage() {
  const [report, setReport] = useState<Report | null>(null);
  const [source, setSource] = useState<Payload["source"]>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 20000);
      try {
        const response = await fetch("/api/intelligence/learning-signals", {
          method: "GET",
          cache: "no-store",
          credentials: "same-origin",
          headers: { Accept: "application/json" },
          signal: controller.signal,
        });
        const data = await response.json() as Payload;
        if (!response.ok) throw new Error(data.error || (response.status === 401 ? "Sign in again to view your learning signals." : "Learning signals are temporarily unavailable."));
        if (!data.report || !Array.isArray(data.report.skills)) throw new Error("The learning signal response was incomplete. Please retry.");
        setReport(data.report);
        setSource(data.source);
      } finally {
        window.clearTimeout(timeout);
      }
    } catch (cause) {
      setError(cause instanceof Error && cause.name === "AbortError"
        ? "This request took too long. Check your connection and retry."
        : cause instanceof Error ? cause.message : "Could not load learning signals.");
      setReport(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  return (
    <main className="min-h-screen bg-[var(--background)] px-4 py-7 text-[var(--foreground)] sm:px-6">
      <div className="mx-auto max-w-3xl">
        <Link href="/insights/history" className="mb-5 inline-flex min-h-10 items-center gap-2 text-sm text-[var(--muted-foreground)] hover:text-[var(--foreground)]">
          <ArrowLeft size={16} /> Cortex insight history
        </Link>

        <header className="mb-6 flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="grid h-11 w-11 place-items-center rounded-xl bg-[var(--primary-glow)] text-[var(--primary)]"><BrainCircuit size={22} /></span>
            <div>
              <h1 className="text-2xl font-bold">Learning signals</h1>
              <p className="mt-1 text-sm text-[var(--muted-foreground)]">Evidence-based patterns from your recorded practice.</p>
            </div>
          </div>
          <button type="button" onClick={() => void load()} disabled={loading} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-[var(--card-border)] px-3 text-sm font-semibold disabled:opacity-50">
            <RefreshCw size={15} className={loading ? "animate-spin" : ""} /> Refresh
          </button>
        </header>

        <section className="mb-5 rounded-2xl border border-[var(--card-border)] bg-[var(--surface)] p-4">
          <div className="flex items-start gap-3">
            <ShieldCheck size={19} className="mt-0.5 shrink-0 text-[var(--primary)]" />
            <div>
              <h2 className="text-sm font-semibold">Your evidence stays yours</h2>
              <p className="mt-1 text-xs leading-5 text-[var(--muted-foreground)]">This read-only view analyses your own verified canonical learning events. It does not change your official topic mastery, grades, or study plan. Small samples are uncertain, and these estimates are not exam predictions.</p>
            </div>
          </div>
        </section>

        {loading && <div className="rounded-2xl border border-[var(--card-border)] p-8 text-center text-sm text-[var(--muted-foreground)]" role="status">Analysing your recorded practice…</div>}
        {error && !loading && <div className="flex items-start gap-3 rounded-2xl border border-amber-500/25 bg-amber-500/[0.06] p-4" role="alert"><AlertCircle size={18} className="mt-0.5 shrink-0" /><div><p className="text-sm font-semibold">Could not load learning signals</p><p className="mt-1 text-sm">{error}</p><button type="button" onClick={() => void load()} className="mt-3 text-sm font-semibold underline">Try again</button></div></div>}

        {!loading && !error && report && <>
          <div className="mb-5 grid grid-cols-2 gap-3">
            <div className="rounded-2xl border border-[var(--card-border)] bg-[var(--surface)] p-4"><p className="text-xs text-[var(--muted-foreground)]">Verified attempts</p><p className="mt-1 text-2xl font-bold tabular-nums">{report.totalAttempts}</p></div>
            <div className="rounded-2xl border border-[var(--card-border)] bg-[var(--surface)] p-4"><p className="text-xs text-[var(--muted-foreground)]">Skills observed</p><p className="mt-1 text-2xl font-bold tabular-nums">{report.skillCount}</p></div>
          </div>

          {report.skills.length === 0 ? <section className="rounded-2xl border border-[var(--card-border)] bg-[var(--surface)] p-7 text-center">
            <BrainCircuit size={26} className="mx-auto text-[var(--muted-foreground)]" />
            <h2 className="mt-3 font-semibold">More practice data needed</h2>
            <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-[var(--muted-foreground)]">There are no verified scored attempts to analyse yet. Complete topic-based practice and return here when your evidence has synced.</p>
            <Link href="/learn" className="mt-4 inline-flex min-h-10 items-center rounded-xl bg-[var(--primary)] px-4 text-sm font-semibold text-[var(--primary-foreground)]">Continue learning</Link>
          </section> : <div className="space-y-3">
            {report.skills.map((skill) => <article key={skill.skillId} className="rounded-2xl border border-[var(--card-border)] bg-[var(--surface)] p-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div><h2 className="font-semibold">{skill.skillLabel}</h2><p className="mt-1 text-xs text-[var(--muted-foreground)]">{skill.attempts} verified attempt{skill.attempts === 1 ? "" : "s"} · {skill.evidenceLevel} evidence</p></div>
                <span className="rounded-full bg-[var(--surface-2)] px-3 py-1 text-xs font-semibold">{trendLabel(skill.trend)}</span>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
                <div><p className="text-xs text-[var(--muted-foreground)]">Estimated mastery</p><p className="mt-1 text-xl font-bold tabular-nums">{percent(skill.masteryEstimate)}</p></div>
                <div><p className="text-xs text-[var(--muted-foreground)]">Observed accuracy</p><p className="mt-1 text-xl font-bold tabular-nums">{percent(skill.observedAccuracy)}</p></div>
                <div><p className="text-xs text-[var(--muted-foreground)]">Next review</p><p className="mt-1 flex items-center gap-1 text-sm font-semibold"><CalendarClock size={14} />{dateLabel(skill.nextReviewAt)}</p></div>
              </div>
              <div className="mt-4 h-2 overflow-hidden rounded-full bg-[var(--surface-2)]" role="img" aria-label={`Estimated mastery ${percent(skill.masteryEstimate)}`}>
                <div className="h-full rounded-full bg-[var(--primary)]" style={{ width: `${Math.max(0, Math.min(100, skill.masteryEstimate * 100))}%` }} />
              </div>
              <p className="mt-2 text-xs text-[var(--muted-foreground)]">Approximate 80% uncertainty range: {percent(skill.uncertainty80[0])} to {percent(skill.uncertainty80[1])}</p>
              <div className="mt-4 rounded-xl bg-[var(--surface-2)] p-3">
                <p className="flex items-center gap-2 text-sm font-semibold"><TrendingUp size={15} /> Suggested next step: {skill.recommendation.action}</p>
                <p className="mt-1 text-xs leading-5 text-[var(--muted-foreground)]">{skill.recommendation.reason}</p>
              </div>
            </article>)}
          </div>}

          {source?.truncatedAtLimit && <p className="mt-4 rounded-xl border border-amber-500/25 p-3 text-xs text-[var(--muted-foreground)]">This analysis reached its 5,000-event read limit. Older events may not be represented.</p>}
          <div className="mt-5 rounded-2xl border border-[var(--card-border)] p-4">
            <h2 className="text-sm font-semibold">How to read these signals</h2>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-xs leading-5 text-[var(--muted-foreground)]">
              <li>Mastery is an estimate, not an official grade.</li>
              <li>Uncertainty is wider when evidence is limited.</li>
              <li>Recommendations are suggestions, not automatically assigned work.</li>
              <li>Only supported, scored, topic-linked events enter this analysis.</li>
            </ul>
            {report.limitations?.length > 0 && <p className="mt-3 text-xs text-[var(--muted-foreground)]">{report.limitations.join(" ")}</p>}
            <p className="mt-3 text-[10px] text-[var(--muted-foreground)]">Generated {dateLabel(report.generatedAt)} · ShadeCode Cortex Learning Signals v{report.version}</p>
          </div>
        </>}
      </div>
    </main>
  );
}
