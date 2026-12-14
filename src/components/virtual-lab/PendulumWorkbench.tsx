"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Play, Square, RotateCcw, Timer } from "lucide-react";
import ExperimentScatterPlot from "./ExperimentScatterPlot";
import CortexReviewPanel from "./CortexReviewPanel";
import { calculatePendulumGravity, simulateSimplePendulum } from "@/lib/virtual-lab/simulations/pendulum";
import { getLocalLearnerId } from "@/lib/local-first/identity";
import { createVirtualLabAttempt, type VirtualLabAttempt } from "@/lib/virtual-lab/attempts";
import { listVirtualLabAttempts, saveVirtualLabAttempt } from "@/lib/virtual-lab/persistence";

type PendulumReading = { lengthM: number; oscillations: number; timeSeconds: number; periodSquared: number; gravityMs2: number };

export default function PendulumWorkbench() {
  const [lengthM, setLengthM] = useState(0.75);
  const [oscillations, setOscillations] = useState(20);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState<number | null>(null);
  const [readings, setReadings] = useState<PendulumReading[]>([]);
  const [attempt, setAttempt] = useState<VirtualLabAttempt | null>(null);
  const attemptRef = useRef<VirtualLabAttempt | null>(null);
  const [saveState, setSaveState] = useState<"loading" | "saved" | "saving" | "error">("loading");
  const theory = useMemo(() => simulateSimplePendulum({ lengthM, oscillations }), [lengthM, oscillations]);
  const calculatedG = elapsedSeconds === null ? null : calculatePendulumGravity(lengthM, elapsedSeconds, oscillations);

  useEffect(() => {
    let cancelled = false;
    async function restore() {
      const ownerId = getLocalLearnerId();
      if (!ownerId) { setSaveState("error"); return; }
      try {
        const attempts = await listVirtualLabAttempts(ownerId);
        const existing = attempts.filter(item => item.activityId === "physics.simple-pendulum" && item.activityVersion === 1 && (item.status === "in_progress" || item.status === "paused")).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
        const restored = existing ?? createVirtualLabAttempt({
          id: typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `pendulum-${Date.now()}`,
          ownerId, activityId: "physics.simple-pendulum", activityVersion: 1, mode: "guided",
        });
        const saved = restored.evidence.find(item => item.id === "pendulum-current-state")?.payload;
        if (cancelled) return;
        attemptRef.current = restored;
        setAttempt(restored);
        if (typeof saved?.lengthM === "number" && saved.lengthM >= 0.1 && saved.lengthM <= 1.5) setLengthM(saved.lengthM);
        if (typeof saved?.oscillations === "number" && Number.isInteger(saved.oscillations) && saved.oscillations >= 5 && saved.oscillations <= 50) setOscillations(saved.oscillations);
        if (typeof saved?.elapsedSeconds === "number" && saved.elapsedSeconds > 0) setElapsedSeconds(saved.elapsedSeconds);
        if (Array.isArray(saved?.readings)) setReadings(saved.readings.filter((item): item is PendulumReading => !!item && typeof item === "object" && typeof (item as PendulumReading).lengthM === "number" && typeof (item as PendulumReading).oscillations === "number" && typeof (item as PendulumReading).timeSeconds === "number" && typeof (item as PendulumReading).periodSquared === "number" && typeof (item as PendulumReading).gravityMs2 === "number"));
        setSaveState("saved");
      } catch { if (!cancelled) setSaveState("error"); }
    }
    void restore();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!attempt) return;
    let cancelled = false;
    const current = attemptRef.current ?? attempt;
    const now = new Date().toISOString();
    const next: VirtualLabAttempt = {
      ...current, revision: current.revision + 1, updatedAt: now,
      evidence: [...current.evidence.filter(item => item.id !== "pendulum-current-state"), {
        id: "pendulum-current-state", kind: "simulation_result", evidenceType: "simulated_activity",
        createdAt: current.evidence.find(item => item.id === "pendulum-current-state")?.createdAt ?? now,
        updatedAt: now,
        payload: { lengthM, oscillations, elapsedSeconds, readings, calculatedGravityMs2: calculatedG, model: "ideal-simple-pendulum-small-angle-v1" },
      }],
    };
    setSaveState("saving");
    const timer = window.setTimeout(() => {
      void saveVirtualLabAttempt(current.ownerId, next).then(() => {
        if (!cancelled) { attemptRef.current = next; setSaveState("saved"); }
      }).catch(() => { if (!cancelled) setSaveState("error"); });
    }, 250);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [attempt, lengthM, oscillations, elapsedSeconds, readings, calculatedG]);

  const reset = () => { setStartedAt(null); setElapsedSeconds(null); };
  const recordReading = () => {
    if (elapsedSeconds === null || calculatedG === null) return;
    const period = elapsedSeconds / oscillations;
    setReadings(current => [...current, { lengthM, oscillations, timeSeconds: elapsedSeconds, periodSquared: period ** 2, gravityMs2: calculatedG }]);
  };
  return (
    <section className="overflow-hidden rounded-2xl border border-[var(--card-border)] bg-[var(--surface)]">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--card-border)] p-4 sm:p-5">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.15em] text-[var(--primary)]">Physics · Investigation 01</p>
          <h3 className="mt-2 text-xl font-bold">The simple pendulum</h3>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-[var(--muted-foreground)]">Investigate how pendulum length affects its period, then estimate gravitational field strength from your timing.</p>
        </div>
        <span className="rounded-full border border-[var(--card-border)] bg-[var(--surface-2)] px-2.5 py-1 text-[11px] text-[var(--muted-foreground)]" aria-live="polite">{saveState === "loading" ? "Restoring work…" : saveState === "saving" ? "Saving locally…" : saveState === "saved" ? "Saved on this device" : "Local save unavailable"}</span>
      </header>
      <div className="grid gap-5 p-4 sm:p-5 lg:grid-cols-[0.9fr_1.1fr]">
        <div className="rounded-xl border border-[var(--card-border)] bg-[var(--surface-2)] p-4">
          <p className="text-sm font-semibold">Pendulum model</p>
          <div className="flex min-h-56 items-center justify-center">
            <svg viewBox="0 0 260 220" role="img" aria-label={`Pendulum schematic with length ${lengthM.toFixed(2)} metres`} className="h-56 w-full max-w-xs">
              <path d="M65 28 H195" stroke="currentColor" strokeWidth="5" strokeLinecap="round" opacity=".55"/>
              <circle cx="130" cy="31" r="5" fill="currentColor"/>
              <path d={`M130 31 L${130 + Math.sin(0.24) * (70 + lengthM * 65)} ${31 + Math.cos(0.24) * (70 + lengthM * 65)}`} stroke="#0ea5e9" strokeWidth="2.5"/>
              <circle cx={130 + Math.sin(0.24) * (70 + lengthM * 65)} cy={31 + Math.cos(0.24) * (70 + lengthM * 65)} r="13" fill="#0ea5e9" stroke="#0284c7" strokeWidth="2"/>
              <path d={`M130 31 V${31 + 70 + lengthM * 65}`} stroke="currentColor" strokeDasharray="4 5" opacity=".25"/>
              <text x="145" y="120" fill="currentColor" fontSize="11">L = {lengthM.toFixed(2)} m</text>
            </svg>
          </div>
          <label className="block text-xs font-semibold" htmlFor="pendulum-length">Length: {lengthM.toFixed(2)} m</label>
          <input id="pendulum-length" className="mt-2 w-full accent-[var(--primary)]" type="range" min="0.1" max="1.5" step="0.05" value={lengthM} onChange={event => { setLengthM(Number(event.target.value)); reset(); }} />
          <div className="mt-1 flex justify-between text-[10px] text-[var(--muted-foreground)]"><span>0.10 m</span><span>1.50 m</span></div>
          <label className="mt-5 block text-xs font-semibold" htmlFor="pendulum-count">Complete oscillations to time</label>
          <select id="pendulum-count" className="mt-2 min-h-10 w-full rounded-lg border border-[var(--card-border)] bg-[var(--surface)] px-3 text-sm" value={oscillations} onChange={event => { setOscillations(Number(event.target.value)); reset(); }}>
            {[5, 10, 15, 20, 25, 30, 40, 50].map(value => <option key={value} value={value}>{value} oscillations</option>)}
          </select>
          <p className="mt-4 text-xs leading-5 text-[var(--muted-foreground)]">Measure length from the pivot to the centre of the bob. One complete oscillation is a return to the starting position moving in the same direction.</p>
        </div>
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-[var(--card-border)] p-3"><p className="text-xs text-[var(--muted-foreground)]">Predicted period</p><p className="mt-1 text-2xl font-bold tabular-nums">{theory.periodSeconds.toFixed(3)} s</p><p className="text-[11px] text-[var(--muted-foreground)]">per oscillation</p></div>
            <div className="rounded-xl border border-[var(--card-border)] p-3"><p className="text-xs text-[var(--muted-foreground)]">Predicted total time</p><p className="mt-1 text-2xl font-bold tabular-nums">{theory.totalTimeSeconds.toFixed(2)} s</p><p className="text-[11px] text-[var(--muted-foreground)]">for {oscillations} oscillations</p></div>
          </div>
          <div className="rounded-xl border border-[var(--card-border)] bg-[var(--surface-2)] p-4">
            <div className="flex items-center gap-2"><Timer size={17}/><p className="text-sm font-semibold">Stopwatch</p></div>
            <p className="mt-3 text-3xl font-bold tabular-nums">{elapsedSeconds === null ? "Ready" : `${elapsedSeconds.toFixed(2)} s`}</p>
            <p className="mt-1 text-xs leading-5 text-[var(--muted-foreground)]">Start timing as the bob passes a reference point. Stop after the selected number of complete oscillations. This stopwatch measures your interaction time.</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <button type="button" disabled={startedAt !== null} onClick={() => { setElapsedSeconds(null); setStartedAt(Date.now()); }} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-[var(--primary)] px-4 text-sm font-semibold text-[var(--primary-foreground)] disabled:opacity-50"><Play size={15}/> Start</button>
              <button type="button" disabled={startedAt === null} onClick={() => { const startTime = startedAt ?? Date.now(); setElapsedSeconds((Date.now() - startTime) / 1000); setStartedAt(null); }} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-[var(--card-border)] px-4 text-sm font-semibold disabled:opacity-50"><Square size={14}/> Stop</button>
              <button type="button" onClick={reset} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-[var(--card-border)] px-4 text-sm font-semibold"><RotateCcw size={14}/> Reset timing</button>
            </div>
          </div>
          {calculatedG !== null && (
            <div className="rounded-xl border border-[var(--card-border)] p-4">
              <p className="text-sm font-semibold">Your calculated gravitational field strength</p>
              <p className="mt-2 text-3xl font-bold tabular-nums">{calculatedG.toFixed(2)} m s⁻²</p>
              <p className="mt-2 text-xs leading-5 text-[var(--muted-foreground)]">T = t / N, then g = 4π²L / T². Compare your estimate with 9.81 m s⁻². Reaction time and swing amplitude introduce uncertainty.</p>
              <button type="button" onClick={recordReading} className="mt-3 min-h-10 w-full rounded-lg bg-[var(--primary)] px-3 text-sm font-semibold text-[var(--primary-foreground)]">Record this reading</button>
            </div>
          )}
          {readings.length > 0 && (
            <div className="overflow-hidden rounded-xl border border-[var(--card-border)]">
              <div className="border-b border-[var(--card-border)] p-3"><p className="text-sm font-semibold">Investigation data</p><p className="mt-1 text-xs text-[var(--muted-foreground)]">Readings are saved locally. Change the length and repeat.</p></div>
              <div className="overflow-x-auto"><table className="w-full text-left text-xs">
                <thead className="bg-[var(--surface-2)] text-[var(--muted-foreground)]"><tr><th className="p-2">L (m)</th><th className="p-2">t (s)</th><th className="p-2">T² (s²)</th><th className="p-2">g (m s⁻²)</th></tr></thead>
                <tbody>{readings.map((reading, index) => <tr key={index} className="border-t border-[var(--card-border)]"><td className="p-2 tabular-nums">{reading.lengthM.toFixed(2)}</td><td className="p-2 tabular-nums">{reading.timeSeconds.toFixed(2)}</td><td className="p-2 tabular-nums">{reading.periodSquared.toFixed(3)}</td><td className="p-2 tabular-nums">{reading.gravityMs2.toFixed(2)}</td></tr>)}</tbody>
              </table></div>
            </div>
          )}
          {readings.length > 0 && (
            <div className="rounded-xl border border-[var(--card-border)] p-4">
              <p className="text-sm font-semibold">Period-squared relationship</p>
              <p className="mt-1 text-xs leading-5 text-[var(--muted-foreground)]">Plot T² against length. The simple-pendulum model predicts a straight-line relationship through the origin.</p>
              <ExperimentScatterPlot
                points={readings.map(reading => ({ x: reading.lengthM, y: reading.periodSquared }))}
                xLabel="Length, L (m)"
                yLabel="Period², T² (s²)"
                connectPoints
                ariaLabel="Graph of period squared against pendulum length"
              />
            </div>
          )}
          <div className="rounded-xl border border-[var(--card-border)] p-4">
            <p className="text-xs font-bold uppercase tracking-[0.13em] text-[var(--muted-foreground)]">Model assumptions</p>
            <ul className="mt-2 list-disc space-y-1 pl-4 text-xs leading-5 text-[var(--muted-foreground)]"><li>Small angular displacement.</li><li>Light, inextensible string and a point-mass bob.</li><li>Negligible air resistance and pivot friction.</li><li>Uniform gravitational field, reference g = 9.81 m s⁻².</li></ul>
          </div>
        </div>
      </div>
      <div className="border-t border-[var(--card-border)] p-4 sm:p-5">
        <CortexReviewPanel activityId="physics.simple-pendulum" activityVersion={1} ready={saveState === "saved"} />
      </div>
    </section>
  );
}
