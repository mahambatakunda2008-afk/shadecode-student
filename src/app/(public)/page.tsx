"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight, BrainCircuit, BookOpen, FileCheck2, CheckCircle2, ChevronDown, ClipboardList, Download, GraduationCap, Sparkles, Target, WifiOff, Zap } from "lucide-react";
import { BrandLockup } from "@/components/brand/BrandLockup";
import { BrandMark } from "@/components/brand/BrandMark";
import { trackEvent } from "@/lib/traction/client";

const cta = (name: string) => () => { void trackEvent("landing_cta_clicked", { cta: name }); };

const features = [
  { icon: BrainCircuit, label: "Cortex", title: "Learning intelligence", body: "Learning activity becomes structured evidence for better next steps, without pretending that guesses are facts." },
  { icon: BookOpen, label: "Learn", title: "Curriculum-aware study", body: "Learn concepts, practise them, and keep the important context around the work you are doing." },
  { icon: Target, label: "Exam Simulation", title: "Practice that tells you something", body: "Practise timed papers, review your answers, and identify areas where further work may help." },
  { icon: FileCheck2, label: "Cortex Verify", title: "Mark work. Understand mistakes.", body: "Submit written or photographed work for feedback, inspect step-by-step reasoning, and switch into guided help when you need to rebuild understanding." },
  { icon: ClipboardList, label: "Project Studio", title: "Build real projects", body: "Move from problem to investigation, evidence, development, presentation and reflection with your work kept learner-owned." },
  { icon: WifiOff, label: "Offline", title: "Built for imperfect internet", body: "Shadecode is being engineered local-first so useful study state can survive unreliable connectivity." },
];

const loop = [["01", "Observe", "Capture meaningful study actions, attempts and evidence."], ["02", "Understand", "Turn those signals into a clearer learning state."], ["03", "Predict", "Identify what may need attention, with confidence grounded in evidence."], ["04", "Act", "Give the learner a concrete next action."], ["05", "Evaluate", "Check what happened after the intervention."], ["06", "Learn", "Feed the measured result back into the learning state."]];
const faqs = [["What is Shadecode Student?", "A personal learning system that brings lessons, practice, exams, projects, mistakes, planning and learning intelligence into one experience."], ["Who is it for?", "Shadecode is being designed as a family of education experiences: Discovery for Primary, Student for Secondary and exam-focused learning, and Campus for university, college and polytechnic/TVET study."], ["Does it work on phones?", "Yes. It is designed as a responsive PWA for phones, tablets and desktop browsers."], ["Does it work offline?", "Offline-first is a product requirement. Core learning state, selected content and learning actions are being designed to remain useful without an internet connection, with safe synchronization when connectivity returns."], ["Is everything AI-generated?", "No. Deterministic learning state, evidence and product rules stay separate from generative AI. AI is used where it genuinely helps."]];

export default function PublicHomePage() {
  const [openFaq, setOpenFaq] = useState<number | null>(null);
  return (
    <main className="dark min-h-screen overflow-x-clip bg-[var(--brand-ink)] text-slate-100">
      <header className="sticky top-0 z-50 border-b border-white/[0.08] bg-[var(--brand-ink)]/96">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link href="/" aria-label="Shadecode Student home"><BrandLockup compact /></Link>
          <nav className="hidden items-center gap-7 md:flex" aria-label="Primary navigation">
            {[["#intelligence", "Intelligence"], ["#features", "Features"], ["#platform", "Platform"], ["#future", "Direction"], ["#faq", "FAQ"]].map(([href, label]) => <a key={href} href={href} className="text-sm font-medium text-slate-400 transition hover:text-white">{label}</a>)}
          </nav>
          <div className="flex items-center gap-2">
            <Link href="/auth/login" onClick={cta("header_sign_in")} className="inline-flex min-h-11 items-center rounded-xl px-3 text-sm font-medium text-slate-300 transition hover:text-white sm:border sm:border-white/10 sm:px-3.5 sm:hover:border-white/20">Sign in</Link>
            <Link href="/download" onClick={cta("header_download")} className="hidden items-center gap-1.5 rounded-xl border border-white/10 px-3 py-2.5 text-sm font-semibold text-slate-200 transition hover:border-white/20 hover:bg-white/[0.04] sm:inline-flex"><Download size={16} aria-hidden="true" /> Get the app</Link><Link href="/auth/signup" onClick={cta("header_get_started")} className="ssc-public-cta ssc-public-cta--primary inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold">Get started <ArrowRight size={16} className="hidden sm:block" aria-hidden="true" /></Link>
          </div>
        </div>
      </header>

      <section className="relative border-b border-white/[0.07]">
        
        <div className="relative mx-auto grid max-w-7xl items-center gap-14 px-4 pb-24 pt-16 sm:px-6 lg:grid-cols-[1.05fr_.95fr] lg:px-8 lg:pb-32 lg:pt-24">
          <div>
            <div className="mb-7 hidden lg:block"><BrandLockup /></div>
            <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3.5 py-2 text-sm font-semibold tracking-wide text-slate-200"><Sparkles size={16} /> Study smarter. Live sharper.</div>
            <h1 className="max-w-3xl font-[var(--font-display)] text-5xl font-semibold leading-[1.02] tracking-[-.045em] text-white sm:text-6xl lg:text-7xl">Study for your Cambridge &amp; ZIMSEC exams <span className="ssc-brand-gradient">with a plan that adapts to you.</span></h1>
            <p className="mt-7 max-w-2xl text-[17px] leading-7 text-slate-300 sm:text-lg">Practise exam-style questions, study supported topics with step-by-step lessons, and review useful next steps for your learning. Free to start, and designed for phones, tablets and desktop browsers.</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/auth/signup" onClick={cta("hero_start_free")} className="ssc-public-cta ssc-public-cta--primary inline-flex items-center gap-2 rounded-xl px-5 py-3.5 font-semibold">Start studying free <ArrowRight size={18} /></Link>
              <Link href="/download" onClick={cta("hero_download")} className="inline-flex items-center gap-2 rounded-[10px] border border-white/12 bg-transparent px-5 py-3.5 font-medium text-white transition hover:bg-white/[0.05]"><Download size={18} aria-hidden="true" /> Get the app</Link><a href="#intelligence" className="inline-flex items-center gap-2 rounded-[10px] border border-white/12 bg-transparent px-5 py-3.5 font-medium text-white transition hover:bg-white/[0.05]">See how it works</a>
            </div>
            <div className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-sm text-slate-400"><span>Free to start</span><span>Works on any phone</span><span>Cambridge &amp; ZIMSEC</span><span>Exam practice &amp; lessons</span><span>Web app + Android pathway</span></div>
          </div>

          <div className="relative mx-auto w-full max-w-[540px]">
            <div className="absolute -inset-6 hidden" />
            <div className="relative rounded-[18px] border border-white/10 bg-[var(--brand-surface)] p-5 shadow-xl shadow-black/30">
              <div className="flex items-center justify-between border-b border-white/[0.08] pb-4">
                <div className="flex items-center gap-3"><BrandMark className="h-9 w-9 text-[var(--brand-blue)]" aria-hidden="true" /><div><div className="font-[var(--font-brand)] text-xs tracking-[.14em] text-white">SHADECODE</div><div className="mt-1 font-[var(--font-brand)] text-[11px] tracking-[.25em] text-slate-400">CORTEX OS</div></div></div>
                <span className="flex items-center gap-2 text-xs font-medium text-emerald-300"><span className="h-2 w-2 rounded-full bg-emerald-400" aria-hidden="true" /> Example preview</span>
              </div>
              <div className="grid grid-cols-3 gap-2 py-4"><Metric label="Today" value="Learn" /><Metric label="Focus" value="3 tasks" /><Metric label="State" value="Updating" /></div>
              <div className="rounded-2xl border border-blue-400/15 bg-white/[0.03] p-4.5">
                <div className="flex items-center justify-between"><div><div className="text-xs font-semibold uppercase tracking-[.1em] text-blue-200">Next action</div><div className="mt-1.5 text-base font-semibold text-white">Practise mechanics</div></div><Zap className="text-[var(--brand-blue)]" size={22} /></div>
                <p className="mt-2.5 text-sm leading-6 text-slate-400">Chosen from the learner's recent evidence, not a random prompt.</p>
                <div className="mt-4 flex items-center justify-between"><span className="flex items-center gap-1.5 text-sm font-semibold text-blue-200"><CheckCircle2 size={14} /> Evidence-backed</span><span className="rounded-lg bg-[var(--brand-gradient)] px-3 py-1.5 text-sm font-semibold text-white">Start</span></div>
              </div>
              <div className="mt-3 rounded-2xl border border-white/[0.08] bg-white/[0.025] p-4"><div className="flex items-center gap-2 text-sm font-semibold text-white"><BrainCircuit size={16} className="text-violet-300" /> Cortex</div><p className="mt-2 text-sm leading-6 text-slate-400">Observe → understand → act → measure → learn.</p></div>
            </div>
          </div>
        </div>
      </section>

      <section id="intelligence" className="mx-auto max-w-7xl px-4 py-24 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-2xl text-center"><span className="text-sm font-semibold uppercase tracking-[.16em] text-blue-300">The Cortex loop</span><h2 className="mt-4 font-[var(--font-display)] text-3xl font-semibold tracking-[-.03em] text-white sm:text-4xl">Not just an AI tutor. A learning system.</h2><p className="mt-5 text-[16px] leading-7 text-slate-400">The goal is not to make a chatbot sound clever. It is to make the next learning action more useful because the system remembers real evidence.</p></div>
        <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{loop.map(([number,title,body]) => <div key={number} className="rounded-2xl border border-white/[0.08] bg-white/[0.025] p-5.5 transition hover:border-blue-400/20 hover:bg-white/[0.04]"><span className="ssc-brand-gradient text-sm font-bold">{number}</span><h3 className="mt-3 font-[var(--font-display)] text-lg font-semibold text-white">{title}</h3><p className="mt-2.5 text-[15px] leading-6.5 text-slate-400">{body}</p></div>)}</div>
      </section>

      <section id="features" className="border-y border-white/[0.07] bg-white/[0.015]"><div className="mx-auto max-w-7xl px-4 py-24 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-2xl text-center"><span className="text-sm font-semibold uppercase tracking-[.16em] text-blue-300">The toolkit</span><h2 className="mt-4 font-[var(--font-display)] text-3xl font-semibold tracking-[-.03em] text-white sm:text-4xl">Many tools. One learning system.</h2></div>
        <div className="mt-12 grid gap-4 md:grid-cols-2 lg:grid-cols-3">{features.map(({ icon: Icon, label, title, body }) => <div key={label} className="rounded-2xl border border-white/[0.08] bg-[var(--brand-surface)]/75 p-6 transition hover:-translate-y-0.5 hover:border-blue-400/20"><div className="grid h-11 w-11 place-items-center rounded-xl bg-gradient-to-br from-cyan-400/10 via-blue-500/10 to-violet-500/10 text-blue-300"><Icon size={21} /></div><div className="mt-5 text-sm font-semibold uppercase tracking-[.12em] text-blue-200">{label}</div><h3 className="mt-2.5 font-[var(--font-display)] text-lg font-semibold text-white">{title}</h3><p className="mt-2.5 text-[15px] leading-6.5 text-slate-400">{body}</p></div>)}</div>
      </div></section>

      <section id="platform" className="border-b border-white/[0.07]"><div className="mx-auto max-w-7xl px-4 py-24 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-2xl text-center"><span className="text-sm font-semibold uppercase tracking-[.16em] text-violet-300">Product family direction</span><h2 className="mt-4 font-[var(--font-display)] text-3xl font-semibold tracking-[-.03em] text-white sm:text-4xl">Shadecode grows with the learner.</h2><p className="mt-5 text-[16px] leading-7 text-slate-400">The long-term direction is a connected family of learning experiences. Shadecode Student is the product available today; Discovery and Campus are planned experiences, not claims of currently released products.</p></div>
        <div className="mt-12 grid gap-4 md:grid-cols-3"><PlatformCard icon={Sparkles} name="Discovery" level="Primary" body="Curiosity, play, foundations, stories, reading, maths, science and safe exploration." /><PlatformCard icon={Target} name="Student" level="Secondary + exams" body="Subject mastery, revision, assignments, Cambridge/ZIMSEC preparation, past papers and projects." /><PlatformCard icon={GraduationCap} name="Campus" level="University + Polytechnic / TVET" body="Courses, modules, coursework, research, labs, projects, portfolios, skills and careers." /></div>
        <div className="mt-5 rounded-2xl border border-violet-400/15 bg-gradient-to-r from-cyan-400/[0.04] via-blue-500/[0.04] to-violet-500/[0.06] p-5 text-center text-[15px] leading-6.5 text-slate-400">Underneath them: <span className="font-semibold text-white">Cortex OS</span> with curriculum, learning evidence, mastery, memory, interventions and local-first intelligence.</div>
      </div></section>

      <section id="future" className="mx-auto max-w-7xl px-4 py-24 sm:px-6 lg:px-8"><div className="grid gap-12 lg:grid-cols-2 lg:items-center">
        <div><span className="text-sm font-semibold uppercase tracking-[.16em] text-blue-300">Product direction</span><h2 className="mt-4 max-w-xl font-[var(--font-display)] text-3xl font-semibold tracking-[-.03em] text-white sm:text-4xl">Build the learning state first. Then make it smarter.</h2><p className="mt-5 max-w-xl text-[16px] leading-7 text-slate-400">Reliable evidence and local-first state come first. Stronger curriculum coverage and assessment intelligence follow. Then increasingly adaptive interventions and efficient local models.</p></div>
        <div className="rounded-3xl border border-white/[0.08] bg-[var(--brand-surface)]/80 p-6"><div className="mb-5 text-sm font-semibold uppercase tracking-[.14em] text-violet-300">Research path</div>{["Learning State Engine","Adaptive Intervention Engine","Curriculum + Learning Graph","Offline / local intelligence","Model routing and compression"].map((item,index) => <div key={item} className="flex items-center gap-3 border-t border-white/[0.07] py-3.5 text-[15px] text-slate-300"><span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-gradient-to-br from-blue-500/10 to-violet-500/15 text-sm font-semibold text-blue-200">0{index+1}</span>{item}</div>)}</div>
      </div></section>

      <section id="faq" className="border-t border-white/[0.07] bg-white/[0.015]"><div className="mx-auto max-w-3xl px-4 py-24 sm:px-6"><div className="text-center"><span className="text-sm font-semibold uppercase tracking-[.16em] text-blue-300">FAQ</span><h2 className="mt-4 font-[var(--font-display)] text-3xl font-semibold text-white">Useful answers.</h2></div><div className="mt-10 divide-y divide-white/[0.07] rounded-2xl border border-white/[0.08] bg-[var(--brand-surface)]/70">{faqs.map(([question,answer],index) => <div key={question}><button type="button" onClick={() => setOpenFaq(openFaq === index ? null : index)} className="flex min-h-14 w-full items-center justify-between gap-4 px-5 py-5 text-left text-[15px] font-semibold text-white"><span>{question}</span><ChevronDown size={18} className={`shrink-0 text-blue-300 transition-transform ${openFaq === index ? "rotate-180" : ""}`} /></button>{openFaq === index && <p className="px-5 pb-5 text-[15px] leading-6.5 text-slate-400">{answer}</p>}</div>)}</div></div></section>

      <footer className="border-t border-white/[0.08]"><div className="mx-auto flex max-w-7xl flex-col gap-5 px-4 py-9 sm:px-6 md:flex-row md:items-center md:justify-between lg:px-8"><BrandLockup compact /><div className="text-sm text-slate-400">Study smarter. Live sharper. · Built for learners.</div><div className="flex flex-wrap gap-5 text-sm text-slate-400"><a href="/privacy.html" className="hover:text-white">Privacy</a><a href="/terms.html" className="hover:text-white">Terms</a><a href="/security.html" className="hover:text-white">Security</a><Link href="/auth/login" onClick={cta("footer_sign_in")} className="hover:text-white">Sign in</Link></div></div></footer>
    </main>
  );
}

function Metric({ label, value }: { label: string; value: string }) { return <div className="rounded-xl border border-white/[0.07] bg-white/[0.025] p-3.5"><div className="text-xs font-medium uppercase tracking-[.1em] text-slate-400">{label}</div><div className="mt-1 font-[var(--font-display)] text-lg font-semibold text-white">{value}</div></div>; }

function PlatformCard({ icon: Icon, name, level, body }: { icon: typeof Sparkles; name: string; level: string; body: string }) { return <div className="rounded-2xl border border-white/[0.08] bg-[var(--brand-surface)]/70 p-6 transition hover:-translate-y-0.5 hover:border-violet-400/20"><div className="flex items-start justify-between gap-4"><div className="grid h-11 w-11 place-items-center rounded-xl bg-gradient-to-br from-cyan-400/10 via-blue-500/10 to-violet-500/10 text-blue-300"><Icon size={21} /></div><span className="rounded-full border border-white/[0.09] bg-white/[0.02] px-2.5 py-1 text-xs font-semibold text-slate-400">{level}</span></div><h3 className="mt-5 font-[var(--font-display)] text-xl font-semibold text-white">Shadecode {name}</h3><p className="mt-2.5 text-[15px] leading-6.5 text-slate-400">{body}</p></div>; }
