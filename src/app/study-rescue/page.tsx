"use client";

import { useMemo, useState } from "react";

type RescueResult = {
  diagnosis: string;
  misconception: string;
  prerequisite: string;
  explanation: string;
  hint: string;
  practice: string;
  successCriteria: string;
};

const subjects = ["Mathematics", "Physics", "Computer Science"];

export default function StudyRescuePage() {
  const [subject, setSubject] = useState(subjects[0]);
  const [question, setQuestion] = useState("");
  const [attempt, setAttempt] = useState("");
  const [result, setResult] = useState<RescueResult | null>(null);
  const [phase, setPhase] = useState<"diagnose" | "verify">("diagnose");
  const [followUp, setFollowUp] = useState("");
  const [feedback, setFeedback] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const canDiagnose = useMemo(() => question.trim().length >= 8 && attempt.trim().length >= 1, [question, attempt]);

  async function submit(mode: "diagnose" | "verify") {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/study-rescue", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode, subject, question, attempt,
          previousDiagnosis: result,
          followUp,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Cortex couldn't complete that step. Please try again.");
      if (mode === "diagnose") {
        setResult(data.result);
        setPhase("verify");
        setFollowUp("");
      } else {
        setFeedback(data.feedback || "Your response has been evaluated.");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setLoading(false);
    }
  }

  function reset() {
    setResult(null); setFeedback(""); setFollowUp(""); setPhase("diagnose"); setError("");
  }

  return (
    <main className="min-h-screen bg-[#080d18] text-slate-100">
      <div className="mx-auto max-w-6xl px-5 py-8 sm:px-8">
        <header className="flex items-center justify-between border-b border-white/10 pb-5">
          <a href="/" className="flex items-center gap-3 text-sm font-semibold tracking-wide">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-cyan-400 via-blue-500 to-violet-500 text-lg font-black text-slate-950">S</span>
            SHADECODE <span className="text-slate-500">/ CORTEX</span>
          </a>
          <span className="rounded-full border border-cyan-300/20 bg-cyan-300/10 px-3 py-1 text-xs text-cyan-200">STUDY RESCUE · BETA</span>
        </header>

        <section className="grid gap-10 py-12 lg:grid-cols-[1fr_0.85fr] lg:items-end">
          <div>
            <p className="mb-4 text-xs font-bold uppercase tracking-[0.24em] text-cyan-300">Understand the gap. Close it.</p>
            <h1 className="max-w-2xl text-4xl font-semibold leading-tight tracking-tight sm:text-6xl">Don’t just get the answer.<br/><span className="bg-gradient-to-r from-cyan-300 to-violet-400 bg-clip-text text-transparent">Find out what you missed.</span></h1>
            <p className="mt-5 max-w-xl text-base leading-7 text-slate-400">Cortex studies your attempt, looks for the idea underneath the mistake, then helps you repair it and prove you understand.</p>
          </div>
          <div className="grid grid-cols-3 gap-2 text-center">
            {["DIAGNOSE", "REPAIR", "VERIFY"].map((item, i) => <div key={item} className="rounded-2xl border border-white/10 bg-white/[0.035] p-3"><div className="mb-2 text-xs text-cyan-300">0{i+1}</div><div className="text-xs font-semibold tracking-wider">{item}</div></div>)}
          </div>
        </section>

        <div className="grid gap-5 lg:grid-cols-[1.05fr_0.95fr]">
          <section className="rounded-3xl border border-white/10 bg-[#101827] p-5 shadow-2xl shadow-black/20 sm:p-7">
            <div className="mb-6 flex items-center justify-between">
              <div><p className="text-xs font-semibold uppercase tracking-widest text-slate-500">Your learning session</p><h2 className="mt-1 text-xl font-semibold">Start with your attempt</h2></div>
              <span className="rounded-full bg-white/5 px-3 py-1 text-xs text-slate-400">Step 01 / 03</span>
            </div>
            <label className="mb-2 block text-sm text-slate-300">Subject</label>
            <div className="mb-5 flex flex-wrap gap-2">{subjects.map(s => <button key={s} onClick={() => setSubject(s)} className={`rounded-xl border px-4 py-2 text-sm transition ${subject === s ? "border-cyan-300/50 bg-cyan-300/10 text-cyan-100" : "border-white/10 bg-white/[0.03] text-slate-400 hover:border-white/25"}`}>{s}</button>)}</div>
            <label htmlFor="question" className="mb-2 block text-sm text-slate-300">What question are you working on?</label>
            <textarea id="question" value={question} onChange={e => setQuestion(e.target.value)} rows={4} maxLength={3000} placeholder="Paste the question, including any diagram details or given values..." className="mb-5 w-full resize-y rounded-2xl border border-white/10 bg-[#0a111e] p-4 text-sm leading-6 text-white outline-none transition placeholder:text-slate-600 focus:border-cyan-300/50"/>
            <label htmlFor="attempt" className="mb-2 block text-sm text-slate-300">Show Cortex what you tried</label>
            <textarea id="attempt" value={attempt} onChange={e => setAttempt(e.target.value)} rows={4} maxLength={3000} placeholder="Your working, answer, or where you got stuck. Wrong answers are useful evidence." className="w-full resize-y rounded-2xl border border-white/10 bg-[#0a111e] p-4 text-sm leading-6 text-white outline-none transition placeholder:text-slate-600 focus:border-cyan-300/50"/>
            <div className="mt-4 flex items-center justify-between gap-3"><span className="text-xs text-slate-500">Your attempt helps diagnose the thinking, not just mark the answer.</span><button disabled={!canDiagnose || loading} onClick={() => submit("diagnose")} className="shrink-0 rounded-xl bg-cyan-300 px-5 py-3 text-sm font-bold text-slate-950 transition hover:bg-cyan-200 disabled:cursor-not-allowed disabled:opacity-40">{loading ? "Analysing…" : "Diagnose my gap ↗"}</button></div>
            {error && <p role="alert" className="mt-4 rounded-xl border border-rose-400/20 bg-rose-400/10 p-3 text-sm text-rose-200">{error}</p>}
          </section>

          <section className="rounded-3xl border border-white/10 bg-[#101827] p-5 sm:p-7">
            <div className="mb-6 flex items-center justify-between"><div><p className="text-xs font-semibold uppercase tracking-widest text-slate-500">Cortex reasoning</p><h2 className="mt-1 text-xl font-semibold">Your recovery path</h2></div><span className="text-xs text-slate-500">LIVE SESSION</span></div>
            {!result ? <div className="flex min-h-[410px] flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 bg-white/[0.02] px-7 text-center"><div className="mb-5 grid h-16 w-16 place-items-center rounded-2xl bg-cyan-300/10 text-3xl text-cyan-200">⌁</div><h3 className="text-lg font-semibold">Your thinking is the starting point.</h3><p className="mt-2 max-w-sm text-sm leading-6 text-slate-500">Submit a question and your attempt. Cortex will map the likely misconception, explain the missing idea and create a fresh check.</p><div className="mt-7 flex gap-2 text-[10px] font-semibold tracking-widest text-slate-600"><span>OBSERVE</span><span>·</span><span>UNDERSTAND</span><span>·</span><span>ADAPT</span></div></div> :
              <div className="space-y-4">
                <div className="rounded-2xl border border-cyan-300/20 bg-cyan-300/[0.06] p-4"><p className="text-xs font-bold uppercase tracking-widest text-cyan-300">Diagnosis</p><p className="mt-2 text-sm leading-6 text-slate-200">{result.diagnosis}</p></div>
                <div className="rounded-2xl border border-white/10 bg-white/[0.025] p-4"><p className="text-xs font-bold uppercase tracking-widest text-violet-300">Possible misconception</p><p className="mt-2 text-sm leading-6 text-slate-300">{result.misconception}</p></div>
                <div className="rounded-2xl border border-white/10 bg-white/[0.025] p-4"><p className="text-xs font-bold uppercase tracking-widest text-slate-400">Prerequisite to strengthen</p><p className="mt-2 text-sm leading-6 text-slate-300">{result.prerequisite}</p></div>
                <div className="rounded-2xl border border-white/10 bg-white/[0.025] p-4"><p className="text-xs font-bold uppercase tracking-widest text-emerald-300">Repair the idea</p><p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-300">{result.explanation}</p><p className="mt-3 border-l-2 border-cyan-300/50 pl-3 text-sm text-cyan-100">Hint: {result.hint}</p></div>
                <div className="rounded-2xl border border-white/10 bg-[#0a111e] p-4"><p className="text-xs font-bold uppercase tracking-widest text-amber-300">Fresh understanding check</p><p className="mt-2 text-sm leading-6 text-slate-200">{result.practice}</p><p className="mt-2 text-xs text-slate-500">Show your reasoning, not just the final answer.</p><textarea value={followUp} onChange={e=>setFollowUp(e.target.value)} rows={3} placeholder="Work through the new question here..." className="mt-3 w-full rounded-xl border border-white/10 bg-[#101827] p-3 text-sm text-white outline-none focus:border-cyan-300/50"/><button onClick={()=>submit("verify")} disabled={!followUp.trim() || loading} className="mt-3 w-full rounded-xl border border-cyan-300/30 bg-cyan-300/10 px-4 py-3 text-sm font-semibold text-cyan-100 hover:bg-cyan-300/15 disabled:opacity-40">{loading ? "Checking your reasoning…" : "Check my understanding"}</button>{feedback && <p className="mt-3 whitespace-pre-wrap rounded-xl bg-emerald-300/10 p-3 text-sm leading-6 text-emerald-100">{feedback}</p>}<p className="mt-3 text-xs leading-5 text-slate-500">Success looks like: {result.successCriteria}</p></div>
                <button onClick={reset} className="text-sm text-slate-500 underline decoration-slate-700 underline-offset-4 hover:text-slate-300">Start another rescue session</button>
              </div>}
          </section>
        </div>
        <footer className="mt-8 flex flex-col justify-between gap-2 border-t border-white/10 pt-5 text-xs text-slate-600 sm:flex-row"><span>Built in Zimbabwe · Shadecode Cortex</span><span>AI supports learning. Always check important answers against your syllabus and teacher.</span></footer>
      </div>
    </main>
  );
}
