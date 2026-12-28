"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

type Question = { id: string; type: "single" | "scale" | "text"; label: string; options?: string[]; min?: number; max?: number };
type Survey = { id: string; title: string; prompt: string; questions: Question[] };
const DISMISS_DAYS = 7;
const SURVEY_DELAY_MS = 20_000;
const ACTIVE_LEARNING_ROUTES = [
  "/learn", "/study", "/study-plan", "/timetable", "/tasks", "/focus",
  "/exam-sim", "/exams", "/past-papers", "/studyspace", "/virtual-lab", "/comp-lab",
];

function isActiveLearningRoute(pathname: string): boolean {
  return ACTIVE_LEARNING_ROUTES.some((route) => pathname === route || pathname.startsWith(`${route}/`));
}

export default function InAppSurvey() {
  const pathname = usePathname() ?? "";
  const activeLearningRoute = isActiveLearningRoute(pathname);
  const [survey, setSurvey] = useState<Survey | null>(null);
  const [answers, setAnswers] = useState<Record<string, string | number>>({});
  const [busy, setBusy] = useState(false);
  const [closed, setClosed] = useState(false);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    if (activeLearningRoute) {
      setSurvey(null);
      setExpanded(false);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch("/api/surveys", { cache: "no-store" });
        const data = response.ok ? await response.json() : null;
        const next = data?.survey as Survey | null;
        if (!next || cancelled) return;
        const dismissedAt = Number(window.localStorage.getItem(`shadecode_survey_dismissed_${next.id}`) ?? 0);
        if (dismissedAt && Date.now() - dismissedAt < DISMISS_DAYS * 24 * 60 * 60 * 1000) return;
        if (!cancelled) {
          setExpanded(false);
          setSurvey(next);
        }
      } catch {
        // Survey delivery is optional and must never interrupt learning.
      }
    }, SURVEY_DELAY_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [activeLearningRoute, pathname]);

  if (!survey || closed || activeLearningRoute) return null;
  const currentSurvey = survey;

  function dismiss() {
    window.localStorage.setItem(`shadecode_survey_dismissed_${currentSurvey.id}`, String(Date.now()));
    setClosed(true);
  }

  async function submit() {
    setBusy(true);
    try {
      const response = await fetch("/api/surveys/respond", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ surveyId: currentSurvey.id, answers }) });
      if (!response.ok) throw new Error("submit failed");
      window.localStorage.removeItem(`shadecode_survey_dismissed_${currentSurvey.id}`);
      setClosed(true);
    } catch { setBusy(false); }
  }

  return !expanded ? (
    <div className="fixed right-3 top-20 z-40 flex items-center gap-2 rounded-full border border-white/10 bg-zinc-950/95 px-3 py-2 text-white shadow-lg">
      <button type="button" onClick={() => setExpanded(true)} className="text-xs font-semibold text-cyan-300">Quick feedback</button>
      <button type="button" aria-label="Dismiss survey" onClick={dismiss} className="text-zinc-400 hover:text-white">×</button>
    </div>
  ) : (
    <section aria-label="Quick feedback survey" className="fixed right-3 top-20 z-40 max-h-[min(70vh,36rem)] w-[min(24rem,calc(100vw-1.5rem))] overflow-y-auto rounded-2xl border border-white/10 bg-zinc-950 p-5 text-white shadow-2xl">
      <div className="mb-4 flex items-start justify-between gap-4"><div><p className="text-xs font-semibold uppercase tracking-wider text-cyan-300">Quick check-in</p><h2 className="mt-1 text-lg font-bold">{currentSurvey.title}</h2><p className="mt-1 text-sm text-zinc-300">{currentSurvey.prompt}</p></div><button aria-label="Close survey" onClick={() => setExpanded(false)} className="text-zinc-400 hover:text-white">×</button></div>
      <div className="space-y-4">
        {currentSurvey.questions.map((q) => <div key={q.id}><label className="mb-2 block text-sm font-medium">{q.label}</label>{q.type === "single" && <div className="grid gap-2">{(q.options ?? []).map((option) => <button key={option} type="button" onClick={() => setAnswers((a) => ({ ...a, [q.id]: option }))} className={`rounded-xl border px-3 py-2 text-left text-sm ${answers[q.id] === option ? "border-cyan-400 bg-cyan-400/10" : "border-white/10 bg-white/5"}`}>{option}</button>)}</div>}{q.type === "scale" && <div className="flex gap-2">{Array.from({ length: (q.max ?? 5) - (q.min ?? 1) + 1 }, (_, i) => (q.min ?? 1) + i).map((value) => <button key={value} type="button" onClick={() => setAnswers((a) => ({ ...a, [q.id]: value }))} className={`h-10 w-10 rounded-full border text-sm ${answers[q.id] === value ? "border-cyan-400 bg-cyan-400/10" : "border-white/10 bg-white/5"}`}>{value}</button>)}</div>}{q.type === "text" && <textarea value={String(answers[q.id] ?? "")} onChange={(e) => setAnswers((a) => ({ ...a, [q.id]: e.target.value }))} rows={3} className="w-full rounded-xl border border-white/10 bg-white/5 p-3 text-sm outline-none focus:border-cyan-400" />}</div>)}
      </div>
      <div className="mt-4 flex items-center justify-between gap-3"><button type="button" onClick={dismiss} className="text-xs text-zinc-500 hover:text-zinc-300">Maybe later</button><button disabled={busy || Object.keys(answers).length === 0} onClick={submit} className="rounded-xl bg-cyan-400 px-4 py-3 font-semibold text-zinc-950 disabled:cursor-not-allowed disabled:opacity-40">{busy ? "Saving…" : "Send feedback"}</button></div>
    </section>
  );
}
