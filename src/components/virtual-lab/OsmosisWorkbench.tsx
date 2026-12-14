"use client";

import { useEffect, useRef, useState } from "react";
import { Plus, RotateCcw } from "lucide-react";
import { calculateOsmosisReading, estimateIsotonicConcentration, type OsmosisReading } from "@/lib/virtual-lab/simulations/osmosis";
import { getLocalLearnerId } from "@/lib/local-first/identity";
import { createVirtualLabAttempt, type VirtualLabAttempt } from "@/lib/virtual-lab/attempts";
import { listVirtualLabAttempts, saveVirtualLabAttempt } from "@/lib/virtual-lab/persistence";

type SaveState = "loading" | "saved" | "saving" | "error";

export default function OsmosisWorkbench() {
  const [concentration, setConcentration] = useState("0.20");
  const [initialMass, setInitialMass] = useState("2.00");
  const [finalMass, setFinalMass] = useState("");
  const [readings, setReadings] = useState<OsmosisReading[]>([]);
  const [attempt, setAttempt] = useState<VirtualLabAttempt | null>(null);
  const attemptRef = useRef<VirtualLabAttempt | null>(null);
  const [saveState, setSaveState] = useState<SaveState>("loading");
  const estimate = estimateIsotonicConcentration(readings);
  let preview: OsmosisReading | null = null;
  if (concentration.trim() !== "" && initialMass.trim() !== "" && finalMass.trim() !== "") {
    try {
      preview = calculateOsmosisReading({
        concentrationMolDm3: Number(concentration),
        initialMassG: Number(initialMass),
        finalMassG: Number(finalMass),
      });
    } catch { preview = null; }
  }

  useEffect(() => {
    let cancelled = false;
    async function restore() {
      const ownerId = getLocalLearnerId();
      if (!ownerId) { setSaveState("error"); return; }
      try {
        const attempts = await listVirtualLabAttempts(ownerId);
        const existing = attempts
          .filter(item => item.activityId === "biology.osmosis.potato-cylinders" && item.activityVersion === 1 && (item.status === "in_progress" || item.status === "paused"))
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
        const restored = existing ?? createVirtualLabAttempt({
          id: typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : "osmosis-" + Date.now(),
          ownerId, activityId: "biology.osmosis.potato-cylinders", activityVersion: 1, mode: "guided",
        });
        const saved = restored.evidence.find(item => item.id === "osmosis-current-state")?.payload;
        if (cancelled) return;
        attemptRef.current = restored;
        setAttempt(restored);
        if (typeof saved?.concentration === "string") setConcentration(saved.concentration);
        if (typeof saved?.initialMass === "string") setInitialMass(saved.initialMass);
        if (typeof saved?.finalMass === "string") setFinalMass(saved.finalMass);
        if (Array.isArray(saved?.readings)) {
          const valid = saved.readings.filter((item): item is OsmosisReading => !!item && typeof item === "object" &&
            typeof (item as OsmosisReading).concentrationMolDm3 === "number" &&
            typeof (item as OsmosisReading).initialMassG === "number" &&
            typeof (item as OsmosisReading).finalMassG === "number" &&
            typeof (item as OsmosisReading).massChangeG === "number" &&
            typeof (item as OsmosisReading).percentageChange === "number");
          setReadings(valid);
        }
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
      ...current,
      revision: current.revision + 1,
      updatedAt: now,
      evidence: [...current.evidence.filter(item => item.id !== "osmosis-current-state"), {
        id: "osmosis-current-state",
        kind: "data_table",
        evidenceType: "learner_recorded_measurement",
        createdAt: current.evidence.find(item => item.id === "osmosis-current-state")?.createdAt ?? now,
        updatedAt: now,
        payload: {
          concentration, initialMass, finalMass, readings,
          isotonicEstimateMolDm3: estimate?.concentrationMolDm3 ?? null,
          model: "potato-osmosis-measured-data-analysis-v1",
          dataOrigin: "learner-entered-measurements",
        },
      }],
    };
    setSaveState("saving");
    const timer = window.setTimeout(() => {
      void saveVirtualLabAttempt(current.ownerId, next).then(() => {
        if (!cancelled) { attemptRef.current = next; setSaveState("saved"); }
      }).catch(() => { if (!cancelled) setSaveState("error"); });
    }, 250);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [attempt, concentration, initialMass, finalMass, readings, estimate?.concentrationMolDm3]);

  const record = () => {
    if (!preview) return;
    setReadings(current => [...current, preview as OsmosisReading]);
    setFinalMass("");
  };
  const clearReadings = () => {
    setReadings([]);
    setConcentration("0.20");
    setInitialMass("2.00");
    setFinalMass("");
  };
  const points = readings.map(reading => ({ x: reading.concentrationMolDm3, y: reading.percentageChange }));
  const minX = points.length ? Math.min(...points.map(point => point.x)) : 0;
  const maxX = points.length ? Math.max(...points.map(point => point.x)) : 1;
  const minY = Math.min(0, ...points.map(point => point.y));
  const maxY = Math.max(0, ...points.map(point => point.y));
  const plotX = (value: number) => 34 + ((value - minX) / Math.max(0.001, maxX - minX)) * 292;
  const plotY = (value: number) => 142 - ((value - minY) / Math.max(1, maxY - minY)) * 112;

  return (
    <section className="overflow-hidden rounded-2xl border border-[var(--card-border)] bg-[var(--surface)]">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--card-border)] p-4 sm:p-5">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.15em] text-[var(--primary)]">Biology · Investigation 01</p>
          <h3 className="mt-2 text-xl font-bold">Osmosis in potato cylinders</h3>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-[var(--muted-foreground)]">Compare potato mass before and after immersion in sucrose solutions of different concentrations.</p>
        </div>
        <span className="rounded-full border border-[var(--card-border)] bg-[var(--surface-2)] px-2.5 py-1 text-[11px] text-[var(--muted-foreground)]" aria-live="polite">
          {saveState === "loading" ? "Restoring work…" : saveState === "saving" ? "Saving locally…" : saveState === "saved" ? "Saved on this device" : "Local save unavailable"}
        </span>
      </header>

      <div className="grid gap-5 p-4 sm:p-5 lg:grid-cols-[0.9fr_1.1fr]">
        <div className="space-y-4">
          <div className="rounded-xl border border-[var(--card-border)] bg-[var(--surface-2)] p-4">
            <p className="text-sm font-semibold">Record your measurements</p>
            <p className="mt-1 text-xs leading-5 text-[var(--muted-foreground)]">Enter measurements from your own practical. No experimental results are pre-filled or invented.</p>
            <label className="mt-4 block text-xs font-semibold" htmlFor="osmosis-concentration">Sucrose concentration (mol dm⁻³)</label>
            <input id="osmosis-concentration" inputMode="decimal" type="number" min="0" step="0.01" value={concentration} onChange={event => setConcentration(event.target.value)} className="mt-1 min-h-10 w-full rounded-lg border border-[var(--card-border)] bg-[var(--surface)] px-3 text-sm" />
            <label className="mt-3 block text-xs font-semibold" htmlFor="osmosis-initial">Initial mass (g)</label>
            <input id="osmosis-initial" inputMode="decimal" type="number" min="0.001" step="0.01" value={initialMass} onChange={event => setInitialMass(event.target.value)} className="mt-1 min-h-10 w-full rounded-lg border border-[var(--card-border)] bg-[var(--surface)] px-3 text-sm" />
            <label className="mt-3 block text-xs font-semibold" htmlFor="osmosis-final">Final mass (g)</label>
            <input id="osmosis-final" inputMode="decimal" type="number" min="0" step="0.01" value={finalMass} onChange={event => setFinalMass(event.target.value)} className="mt-1 min-h-10 w-full rounded-lg border border-[var(--card-border)] bg-[var(--surface)] px-3 text-sm" />
            {preview && <div className="mt-3 rounded-lg border border-[var(--card-border)] bg-[var(--surface)] p-3 text-xs">
              <p>Mass change: <strong>{preview.massChangeG >= 0 ? "+" : ""}{preview.massChangeG.toFixed(3)} g</strong></p>
              <p className="mt-1">Percentage change: <strong>{preview.percentageChange >= 0 ? "+" : ""}{preview.percentageChange.toFixed(2)}%</strong></p>
            </div>}
            <button type="button" onClick={record} disabled={!preview} className="mt-4 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--primary)] px-4 text-sm font-semibold text-[var(--primary-foreground)] disabled:opacity-40">
              <Plus size={16} /> Record measurement
            </button>
          </div>

          <div className="rounded-xl border border-[var(--card-border)] p-4">
            <p className="text-sm font-semibold">Practical method and controls</p>
            <ol className="mt-2 list-decimal space-y-1 pl-4 text-xs leading-5 text-[var(--muted-foreground)]">
              <li>Cut equal-sized potato cylinders and measure each initial mass.</li>
              <li>Place each cylinder in a measured sucrose concentration for the same duration.</li>
              <li>Remove, gently blot consistently, then measure final mass.</li>
              <li>Repeat trials at each concentration and compare percentage mass change.</li>
            </ol>
            <p className="mt-3 text-xs leading-5 text-[var(--muted-foreground)]">Control cylinder dimensions, solution volume, immersion time, temperature and blotting method. Use a scalpel only with teacher supervision.</p>
          </div>
        </div>

        <div className="space-y-4">
          <div className="rounded-xl border border-[var(--card-border)] p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-semibold">Percentage mass change</p>
              <span className="text-[11px] text-[var(--muted-foreground)]">Your measurements</span>
            </div>
            {readings.length === 0 ? (
              <div className="mt-4 rounded-lg bg-[var(--surface-2)] p-6 text-center text-xs text-[var(--muted-foreground)]">Record a measurement to build your graph.</div>
            ) : (
              <svg viewBox="0 0 360 175" role="img" aria-label="Graph of percentage mass change against sucrose concentration" className="mt-3 w-full">
                <path d="M34 10 V142 H340" fill="none" stroke="currentColor" opacity=".45" />
                <path d={"M34 " + plotY(0) + " H340"} fill="none" stroke="currentColor" strokeDasharray="4 4" opacity=".45" />
                {points.map((point, index) => <circle key={index} cx={plotX(point.x)} cy={plotY(point.y)} r="4.5" fill="#0ea5e9" />)}
                <text x="185" y="169" textAnchor="middle" fontSize="10" fill="currentColor">Concentration (mol dm⁻³)</text>
                <text x="10" y="78" transform="rotate(-90 10 78)" textAnchor="middle" fontSize="10" fill="currentColor">% mass change</text>
              </svg>
            )}
            <p className="mt-2 text-xs leading-5 text-[var(--muted-foreground)]">Positive values indicate mass gain; negative values indicate mass loss. The isotonic point is where percentage mass change is approximately zero.</p>
          </div>

          {estimate ? (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide">Estimated isotonic concentration</p>
              <p className="mt-2 text-2xl font-bold tabular-nums">{estimate.concentrationMolDm3.toFixed(3)} mol dm⁻³</p>
              <p className="mt-2 text-xs leading-5 text-[var(--muted-foreground)]">{estimate.method === "exact-zero" ? "A recorded point has zero percentage mass change." : "Estimated by linear interpolation between the two recorded concentrations on either side of zero percentage mass change."} This is an estimate, not a directly measured value.</p>
            </div>
          ) : (
            <div className="rounded-xl border border-[var(--card-border)] bg-[var(--surface-2)] p-4 text-xs leading-5 text-[var(--muted-foreground)]">
              {readings.length < 2 ? "Record measurements at two or more concentrations to begin estimating the isotonic point." : "Your current readings do not bracket zero percentage mass change. Add a concentration with a result on the other side of zero."}
            </div>
          )}

          <div className="overflow-hidden rounded-xl border border-[var(--card-border)]">
            <div className="flex items-center justify-between border-b border-[var(--card-border)] p-3">
              <div><p className="text-sm font-semibold">Results table</p><p className="text-[11px] text-[var(--muted-foreground)]">{readings.length} recorded measurement(s)</p></div>
              <button type="button" onClick={clearReadings} disabled={readings.length === 0} className="inline-flex items-center gap-1 rounded-lg border border-[var(--card-border)] px-2.5 py-1.5 text-xs disabled:opacity-40"><RotateCcw size={13}/> Clear</button>
            </div>
            {readings.length === 0 ? <p className="p-4 text-xs text-[var(--muted-foreground)]">Your data will appear here.</p> : <div className="overflow-x-auto"><table className="w-full text-left text-xs">
              <thead className="bg-[var(--surface-2)] text-[var(--muted-foreground)]"><tr><th className="p-2">[Sucrose]</th><th className="p-2">Initial (g)</th><th className="p-2">Final (g)</th><th className="p-2">Δ mass (g)</th><th className="p-2">Change (%)</th></tr></thead>
              <tbody>{readings.map((reading, index) => <tr key={index} className="border-t border-[var(--card-border)]"><td className="p-2 tabular-nums">{reading.concentrationMolDm3.toFixed(2)}</td><td className="p-2 tabular-nums">{reading.initialMassG.toFixed(2)}</td><td className="p-2 tabular-nums">{reading.finalMassG.toFixed(2)}</td><td className="p-2 tabular-nums">{reading.massChangeG >= 0 ? "+" : ""}{reading.massChangeG.toFixed(3)}</td><td className="p-2 tabular-nums">{reading.percentageChange >= 0 ? "+" : ""}{reading.percentageChange.toFixed(2)}</td></tr>)}</tbody>
            </table></div>}
          </div>

          <div className="rounded-xl border border-[var(--card-border)] p-3 text-xs leading-5 text-[var(--muted-foreground)]">
            <p className="font-semibold text-[var(--foreground)]">Interpretation</p>
            Water moves across partially permeable cell membranes from higher water potential to lower water potential. In dilute external solutions potato tissue tends to gain mass; in more concentrated solutions it tends to lose mass.
          </div>
        </div>
      </div>
      <footer className="border-t border-[var(--card-border)] bg-[var(--surface-2)] px-4 py-3 text-xs leading-5 text-[var(--muted-foreground)]">
        This is a measurement-analysis workbench, not a live biological simulation. The graph and isotonic estimate use only the measurements you enter. Biological variation, cylinder geometry, temperature, immersion time and measurement uncertainty affect results.
      </footer>
    </section>
  );
}
