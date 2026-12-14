"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { RotateCcw, Plus, Minus, FlaskConical, CheckCircle2 } from "lucide-react";
import CortexReviewPanel from "./CortexReviewPanel";
import { simulateStrongAcidBaseTitration } from "@/lib/virtual-lab/simulations/titration";
import { getLocalLearnerId } from "@/lib/local-first/identity";
import { createVirtualLabAttempt, type VirtualLabAttempt } from "@/lib/virtual-lab/attempts";
import { listVirtualLabAttempts, saveVirtualLabAttempt } from "@/lib/virtual-lab/persistence";

const ACID_VOLUME_ML = 25;
const ACID_CONCENTRATION = 0.1;
const UNKNOWN_BASE_CONCENTRATION = 0.1;
const MAX_VOLUME_ML = 50;

export default function TitrationWorkbench() {
  const [baseAddedMl, setBaseAddedMl] = useState(0);
  const [recordedTitre, setRecordedTitre] = useState<number | null>(null);
  const [recordedTitres, setRecordedTitres] = useState<number[]>([]);
  const [attempt, setAttempt] = useState<VirtualLabAttempt | null>(null);
  const attemptRef = useRef<VirtualLabAttempt | null>(null);
  const [saveState, setSaveState] = useState<"loading" | "saved" | "saving" | "error">("loading");
  const result = useMemo(() => simulateStrongAcidBaseTitration({
    acidVolumeMl: ACID_VOLUME_ML,
    acidConcentrationMolDm3: ACID_CONCENTRATION,
    baseConcentrationMolDm3: UNKNOWN_BASE_CONCENTRATION,
    baseAddedMl,
  }), [baseAddedMl]);

  useEffect(() => {
    let cancelled = false;
    async function restore() {
      const ownerId = getLocalLearnerId();
      if (!ownerId) { setSaveState("error"); return; }
      try {
        const attempts = await listVirtualLabAttempts(ownerId);
        const existing = attempts
          .filter(item => item.activityId === "chemistry.titration.hcl-naoh" && item.activityVersion === 1 && (item.status === "in_progress" || item.status === "paused"))
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
        const restored = existing ?? createVirtualLabAttempt({
          id: typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `titration-${Date.now()}`,
          ownerId,
          activityId: "chemistry.titration.hcl-naoh",
          activityVersion: 1,
          mode: "guided",
        });
        const stateEvidence = restored.evidence.find(item => item.id === "titration-current-state");
        const savedVolume = Number(stateEvidence?.payload.baseAddedMl ?? 0);
        const savedTitre = stateEvidence?.payload.recordedTitre;
        const savedTitres = stateEvidence?.payload.recordedTitres;
        if (cancelled) return;
        attemptRef.current = restored;
        setAttempt(restored);
        setBaseAddedMl(Number.isFinite(savedVolume) ? Math.max(0, Math.min(MAX_VOLUME_ML, savedVolume)) : 0);
        setRecordedTitre(typeof savedTitre === "number" && Number.isFinite(savedTitre) ? savedTitre : null);
        setRecordedTitres(Array.isArray(savedTitres) ? savedTitres.filter((value): value is number => typeof value === "number" && Number.isFinite(value) && value > 0) : (typeof savedTitre === "number" && Number.isFinite(savedTitre) ? [savedTitre] : []));
        setSaveState("saved");
      } catch {
        if (!cancelled) setSaveState("error");
      }
    }
    void restore();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!attempt) return;
    let cancelled = false;
    const currentAttempt = attemptRef.current ?? attempt;
    const now = new Date().toISOString();
    const existingEvidence = currentAttempt.evidence.filter(item => item.id !== "titration-current-state");
    const nextAttempt: VirtualLabAttempt = {
      ...currentAttempt,
      revision: currentAttempt.revision + 1,
      updatedAt: now,
      evidence: [...existingEvidence, {
        id: "titration-current-state",
        kind: "simulation_result",
        evidenceType: "simulated_activity",
        createdAt: currentAttempt.evidence.find(item => item.id === "titration-current-state")?.createdAt ?? now,
        updatedAt: now,
        payload: {
          baseAddedMl,
          pH: result.pH,
          indicator: result.indicator,
          excess: result.excess,
          equivalenceVolumeMl: result.equivalenceVolumeMl,
          recordedTitre,
          recordedTitres,
          model: "strong-acid-strong-base-1-to-1-v1",
        },
      }],
    };
    setSaveState("saving");
    const timer = window.setTimeout(() => {
      void saveVirtualLabAttempt(currentAttempt.ownerId, nextAttempt).then(() => {
        if (!cancelled) { attemptRef.current = nextAttempt; setSaveState("saved"); }
      }).catch(() => { if (!cancelled) setSaveState("error"); });
    }, 250);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [attempt, baseAddedMl, recordedTitre, recordedTitres, result]);
  const add = (amount: number) => {
    setBaseAddedMl(current => Math.max(0, Math.min(MAX_VOLUME_ML, Math.round((current + amount) * 100) / 100)));
    setRecordedTitre(null);
  };
  const reset = () => { setBaseAddedMl(0); setRecordedTitre(null); };
  const recordTitre = () => {
    if (!result.endpointReached || recordedTitre !== null) return;
    const titre = Math.round(baseAddedMl * 100) / 100;
    setRecordedTitre(titre);
    setRecordedTitres(current => [...current, titre]);
  };
  const startNewTrial = () => { setBaseAddedMl(0); setRecordedTitre(null); };
  const liquidHeight = Math.max(4, 100 - (baseAddedMl / MAX_VOLUME_ML) * 88);
  const flaskColour = result.indicator === "pink" ? "#ec4899" : result.indicator === "faint_pink" ? "#f9a8d4" : "#dbeafe";

  return (
    <section className="overflow-hidden rounded-2xl border border-[var(--card-border)] bg-[var(--surface)]">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--card-border)] p-4 sm:p-5">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.15em] text-[var(--primary)]"><FlaskConical size={15} /> First interactive practical</div>
          <h3 className="mt-2 text-xl font-bold">Acid-base titration</h3>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-[var(--muted-foreground)]">Add sodium hydroxide from the burette to hydrochloric acid in the flask. Find the first persistent pale-pink endpoint using phenolphthalein.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2"><span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-[11px] font-semibold text-amber-700 dark:text-amber-300">Simulation prototype</span><span className="rounded-full border border-[var(--card-border)] bg-[var(--surface-2)] px-2.5 py-1 text-[11px] text-[var(--muted-foreground)]" aria-live="polite">{saveState === "loading" ? "Restoring work…" : saveState === "saving" ? "Saving locally…" : saveState === "saved" ? "Saved on this device" : "Local save unavailable"}</span></div>
      </div>

      <div className="grid gap-5 p-4 sm:p-5 lg:grid-cols-[1fr_0.9fr]">
        <div className="rounded-xl border border-[var(--card-border)] bg-[var(--surface-2)] p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-semibold">Apparatus</p>
            <p className="text-xs text-[var(--muted-foreground)]">Schematic view</p>
          </div>
          <div className="mt-4 flex min-h-64 items-end justify-center gap-8 sm:gap-14">
            <div className="flex h-60 flex-col items-center">
              <div className="mb-2 text-center text-[11px] font-semibold text-[var(--muted-foreground)]">Burette</div>
              <div className="relative h-44 w-12 rounded-b-md border-2 border-slate-400/80 bg-[var(--surface)]">
                <div className="absolute inset-x-1 top-1 rounded-b-sm bg-sky-400/50 transition-all" style={{ height: `${liquidHeight}%` }} />
                <div className="absolute inset-y-0 left-1/2 border-l border-dashed border-slate-500/70" />
                {Array.from({ length: 9 }, (_, index) => <span key={index} className="absolute left-0 h-px w-3 bg-slate-500" style={{ top: `${12 + index * 10}%` }} />)}
              </div>
              <div className="h-3 w-1 bg-slate-400" />
              <div className="h-3 w-7 rounded-b bg-slate-400" />
              <span className="mt-2 text-[10px] text-[var(--muted-foreground)]">NaOH</span>
            </div>
            <div className="mb-2 flex flex-col items-center">
              <div className="mb-2 text-center text-[11px] font-semibold text-[var(--muted-foreground)]">Conical flask</div>
              <div className="relative h-36 w-32">
                <div className="absolute left-[42px] top-0 h-12 w-12 border-x-2 border-slate-400/80 bg-[var(--surface)]" />
                <div className="absolute bottom-0 left-1 right-1 h-28 overflow-hidden rounded-b-[2.4rem] border-2 border-slate-400/80 bg-[var(--surface)]" style={{ clipPath: "polygon(32% 0,68% 0,100% 100%,0 100%)" }}>
                  <div className="absolute inset-x-0 bottom-0 h-[62%] transition-colors" style={{ backgroundColor: flaskColour, opacity: 0.9 }} />
                </div>
                <div className="absolute bottom-3 left-0 right-0 text-center text-[10px] font-semibold text-slate-700">HCl + indicator</div>
              </div>
              <span className="mt-2 text-[10px] text-[var(--muted-foreground)]">25.00 mL acid</span>
            </div>
          </div>
          <div className="mt-3 rounded-lg border border-[var(--card-border)] bg-[var(--surface)] px-3 py-2 text-xs leading-5 text-[var(--muted-foreground)]">
            The apparatus drawing is schematic and not to scale. The model calculates solution chemistry independently of the illustration.
          </div>
        </div>

        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-[var(--card-border)] p-3">
              <p className="text-[11px] text-[var(--muted-foreground)]">Volume of NaOH added</p>
              <p className="mt-1 text-2xl font-bold tabular-nums">{baseAddedMl.toFixed(2)} <span className="text-sm font-medium">mL</span></p>
            </div>
            <div className="rounded-xl border border-[var(--card-border)] p-3">
              <p className="text-[11px] text-[var(--muted-foreground)]">Calculated pH</p>
              <p className="mt-1 text-2xl font-bold tabular-nums">{result.pH.toFixed(2)}</p>
            </div>
          </div>
          <div className="rounded-xl border border-[var(--card-border)] p-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-semibold">Indicator observation</p>
              <span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${result.endpointReached ? "bg-pink-500/15 text-pink-700 dark:text-pink-300" : "bg-slate-500/10 text-[var(--muted-foreground)]"}`}>
                {result.indicator === "colourless" ? "Colourless" : result.indicator === "faint_pink" ? "Faint pink" : "Pink"}
              </span>
            </div>
            <p className="mt-2 text-xs leading-5 text-[var(--muted-foreground)]" aria-live="polite">
              {result.indicator === "colourless" ? "The solution remains colourless. Continue adding the alkali carefully." : result.indicator === "faint_pink" ? "A faint pink colour has appeared. This is the first endpoint region. Add alkali dropwise and observe whether the colour persists." : "The solution is pink. You have passed the phenolphthalein endpoint region."}
            </p>
          </div>
          <div>
            <p className="mb-2 text-xs font-semibold text-[var(--muted-foreground)]">Add sodium hydroxide</p>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => add(1)} disabled={baseAddedMl >= MAX_VOLUME_ML} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[var(--card-border)] px-3 text-sm font-semibold hover:bg-[var(--surface-2)] disabled:opacity-40"><Plus size={15} /> 1.00 mL</button>
              <button type="button" onClick={() => add(0.05)} disabled={baseAddedMl >= MAX_VOLUME_ML} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[var(--card-border)] px-3 text-sm font-semibold hover:bg-[var(--surface-2)] disabled:opacity-40"><Plus size={15} /> 0.05 mL drop</button>
              <button type="button" onClick={() => add(-1)} disabled={baseAddedMl <= 0} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[var(--card-border)] px-3 text-sm font-semibold hover:bg-[var(--surface-2)] disabled:opacity-40"><Minus size={15} /> Undo 1.00 mL</button>
              <button type="button" onClick={reset} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[var(--card-border)] px-3 text-sm font-semibold hover:bg-[var(--surface-2)]"><RotateCcw size={15} /> Reset</button>
            </div>
          </div>
          <div className="rounded-xl border border-[var(--card-border)] p-3">
            <p className="text-xs font-semibold">Experimental conditions</p>
            <dl className="mt-2 grid grid-cols-2 gap-y-1 text-xs text-[var(--muted-foreground)]">
              <dt>Acid in flask</dt><dd className="text-right text-[var(--foreground)]">25.00 mL HCl</dd>
              <dt>Known acid concentration</dt><dd className="text-right text-[var(--foreground)]">0.100 mol dm⁻³</dd>
              <dt>Alkali in burette</dt><dd className="text-right text-[var(--foreground)]">NaOH, unknown</dd>
              <dt>Indicator</dt><dd className="text-right text-[var(--foreground)]">Phenolphthalein</dd>
            </dl>
          </div>
          <button type="button" onClick={recordTitre} disabled={!result.endpointReached || recordedTitre !== null} className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--primary)] px-4 text-sm font-semibold text-[var(--primary-foreground)] disabled:cursor-not-allowed disabled:opacity-40">
            <CheckCircle2 size={16} /> Record endpoint titre
          </button>
          {recordedTitres.length > 0 && (
            <div className="rounded-xl border border-[var(--card-border)] p-3">
              <p className="text-sm font-semibold">Recorded titres</p>
              <ol className="mt-2 space-y-1 text-xs text-[var(--muted-foreground)]">{recordedTitres.map((titre, index) => <li key={index} className="flex justify-between"><span>Trial {index + 1}</span><span className="font-semibold tabular-nums text-[var(--foreground)]">{titre.toFixed(2)} mL</span></li>)}</ol>
              <p className="mt-2 border-t border-[var(--card-border)] pt-2 text-sm font-semibold">Mean of all recorded titres: {(recordedTitres.reduce((sum, titre) => sum + titre, 0) / recordedTitres.length).toFixed(2)} mL</p>
              <p className="mt-1 text-[11px] leading-5 text-[var(--muted-foreground)]">Review concordance before reporting a final mean. This displayed mean includes every recorded trial.</p>
            </div>
          )}
          {recordedTitre !== null && (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm" aria-live="polite">
              <p className="font-semibold">Titre recorded: {recordedTitre.toFixed(2)} mL</p>
              <p className="mt-2 text-xs text-[var(--muted-foreground)]">For a 1:1 reaction, CₐVₐ = CᵦVᵦ.</p>
              <p className="mt-1 text-lg font-bold tabular-nums">Calculated NaOH concentration: {(ACID_CONCENTRATION * ACID_VOLUME_ML / recordedTitre).toFixed(4)} mol dm⁻³</p>
              <p className="mt-1 text-xs leading-5 text-[var(--muted-foreground)]">This uses your recorded titre and the known acid concentration. Repeat the titration and use concordant readings for a more reliable mean in a full practical.</p>
              <button type="button" onClick={startNewTrial} className="mt-3 inline-flex min-h-10 w-full items-center justify-center rounded-lg border border-[var(--card-border)] px-3 text-xs font-semibold hover:bg-[var(--surface-2)]">Start next trial</button>
            </div>
          )}
        </div>
      </div>
      <div className="border-t border-[var(--card-border)] bg-[var(--surface-2)] px-4 py-3 text-xs leading-5 text-[var(--muted-foreground)]">
        Model: strong monoprotic acid + strong monobasic base, 1:1 stoichiometry, ideal dilute solutions and 25 °C. Indicator transition is approximated as pH 8.2–10.0. Heat effects, activity coefficients, endpoint overshoot and glassware uncertainty are not modelled. This is a learning simulation, not a record of physical practical competence.
      </div>
      <div className="border-t border-[var(--card-border)] p-4 sm:p-5">
        <CortexReviewPanel activityId="chemistry.titration.hcl-naoh" activityVersion={1} ready={saveState === "saved"} />
      </div>
    </section>
  );
}
