"use client";

import { useEffect, useState } from "react";
import { BrainCircuit, RefreshCw, ShieldAlert } from "lucide-react";
import { getLocalLearnerId } from "@/lib/local-first/identity";
import { listVirtualLabAttempts, listVirtualLabAnalyses, saveVirtualLabAnalysis } from "@/lib/virtual-lab/persistence";
import type { VirtualLabAnalysis } from "@/lib/virtual-lab/analysis";

type Props = {
  activityId: string;
  activityVersion: number;
  ready: boolean;
};

export default function CortexReviewPanel({ activityId, activityVersion, ready }: Props) {
  const [ownerId, setOwnerId] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<VirtualLabAnalysis | null>(null);
  const [state, setState] = useState<"loading" | "idle" | "analysing" | "error">("loading");
  const [message, setMessage] = useState("");

  useEffect(() => {
    let cancelled = false;
    async function restore() {
      const id = getLocalLearnerId();
      if (!id) {
        if (!cancelled) { setOwnerId(null); setState("idle"); }
        return;
      }
      try {
        const attempts = await listVirtualLabAttempts(id);
        const current = attempts
          .filter(item => item.activityId === activityId && item.activityVersion === activityVersion && item.evidence.length > 0)
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
        if (!current) {
          if (!cancelled) { setOwnerId(id); setState("idle"); }
          return;
        }
        const reviews = await listVirtualLabAnalyses(id, current.id);
        if (!cancelled) {
          setOwnerId(id);
          setAnalysis(reviews.sort((a, b) => b.analysedAt.localeCompare(a.analysedAt))[0] ?? null);
          setState("idle");
        }
      } catch {
        if (!cancelled) { setOwnerId(id); setState("error"); setMessage("Could not load the saved Cortex review."); }
      }
    }
    void restore();
    return () => { cancelled = true; };
  }, [activityId, activityVersion]);

  const runAnalysis = async () => {
    if (!ownerId || ownerId.startsWith("device:")) {
      setMessage("Sign in to use server-side Cortex review. Device-only work stays saved locally.");
      return;
    }
    if (!ready) {
      setMessage("Wait until this investigation is saved on this device before requesting a review.");
      return;
    }
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setMessage("Cortex review needs an internet connection. Your saved investigation is still available offline.");
      return;
    }
    setState("analysing");
    setMessage("");
    try {
      const attempts = await listVirtualLabAttempts(ownerId);
      const attempt = attempts
        .filter(item => item.activityId === activityId && item.activityVersion === activityVersion && item.evidence.length > 0)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
      if (!attempt) throw new Error("No saved evidence was found for this investigation.");
      const response = await fetch("/api/virtual-lab/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ activityId, activityVersion, attempt }),
      });
      const payload = await response.json().catch(() => null) as { ok?: boolean; analysis?: VirtualLabAnalysis; error?: string } | null;
      if (!response.ok || !payload?.ok || !payload.analysis) {
        throw new Error(payload?.error || (response.status === 401 ? "Sign in to use Cortex review." : "Cortex review is unavailable right now."));
      }
      await saveVirtualLabAnalysis(ownerId, attempt, payload.analysis);
      setAnalysis(payload.analysis);
      setMessage("Review saved separately. Your original measurements were not changed.");
      setState("idle");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Cortex review failed. Your original work remains saved.");
      setState("error");
    }
  };

  return (
    <section className="rounded-xl border border-[var(--card-border)] bg-[var(--surface)] p-4" aria-live="polite">
      <div className="flex items-start gap-3">
        <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-[var(--surface-2)]"><BrainCircuit size={18} /></div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">Cortex practical review</p>
          <p className="mt-1 text-xs leading-5 text-[var(--muted-foreground)]">Checks your saved evidence, calculations, data quality and conclusions. AI-assisted feedback is not teacher verification.</p>
        </div>
      </div>
      {analysis && (
        <div className="mt-4 space-y-3 border-t border-[var(--card-border)] pt-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">Saved review · {analysis.overall.replaceAll("_", " ")}</p>
            <p className="mt-1 text-sm leading-6">{analysis.summary}</p>
          </div>
          {analysis.findings.map(finding => (
            <div key={finding.id} className="rounded-lg bg-[var(--surface-2)] p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold">{finding.title}</p>
                <span className="text-[10px] uppercase tracking-wide text-[var(--muted-foreground)]">{finding.severity} · {Math.round(finding.confidence * 100)}% confidence</span>
              </div>
              <p className="mt-1 text-xs leading-5">{finding.explanation}</p>
              <p className="mt-2 text-xs leading-5 text-[var(--muted-foreground)]">Next: {finding.correction}</p>
            </div>
          ))}
          {analysis.nextSteps.length > 0 && <div><p className="text-xs font-semibold">Suggested next steps</p><ul className="mt-1 list-disc space-y-1 pl-4 text-xs leading-5 text-[var(--muted-foreground)]">{analysis.nextSteps.map((step, index) => <li key={index}>{step}</li>)}</ul></div>}
          {analysis.limitations.length > 0 && <p className="text-[11px] leading-5 text-[var(--muted-foreground)]">Limitations: {analysis.limitations.join(" ")}</p>}
        </div>
      )}
      {message && <p className="mt-3 flex items-start gap-2 text-xs leading-5 text-[var(--muted-foreground)]"><ShieldAlert size={14} className="mt-0.5 shrink-0" />{message}</p>}
      <button
        type="button"
        onClick={runAnalysis}
        disabled={state === "loading" || state === "analysing" || !ready}
        className="mt-4 inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-lg bg-[var(--primary)] px-3 text-sm font-semibold text-[var(--primary-foreground)] disabled:cursor-not-allowed disabled:opacity-50"
      >
        <RefreshCw size={15} className={state === "analysing" ? "animate-spin" : ""} />
        {state === "analysing" ? "Cortex is reviewing…" : analysis ? "Review latest evidence" : "Review with Cortex"}
      </button>
      <p className="mt-2 text-[10px] leading-4 text-[var(--muted-foreground)]">Your evidence remains the source of truth. A saved review may not include edits made after it was generated. Reviews are stored separately and can be regenerated.</p>
    </section>
  );
}
