"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, CheckCircle2, Cloud, CloudOff, LoaderCircle } from "lucide-react";
import { useUser } from "@/contexts/UserContext";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  baselineLocalStore,
  type BaselinePublicQuestion,
  type LocalBaselineAttempt,
} from "@/lib/learner/baseline/localStore";

type BaselineResult = {
  attemptId: string;
  score: number;
  correctCount: number;
  questionCount: number;
  topics: Array<{ topic: string; knowledgeKey: string; questionCount: number; correctCount: number; score: number }>;
  questions: Array<{ id: string; question: string; correct: boolean; selectedIndex: number; correctIndex: number; explanation: string; topic: string }>;
};

const PILOT_SYLLABUS = "cambridge-9702";

function hasPilotCurriculum(value: unknown): boolean {
  if (!Array.isArray(value)) return false;
  return value.some((item) => {
    if (!item || typeof item !== "object") return false;
    const row = item as Record<string, unknown>;
    return row.boardId === "cambridge"
      && row.qualificationId === "cambridge-as-a-level"
      && row.syllabusId === PILOT_SYLLABUS
      && row.syllabusVersion === "2025-2027"
      && row.subjectId === "physics";
  });
}

export default function BaselineAssessment() {
  const { user, profile, loading: userLoading } = useUser();
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const [attempt, setAttempt] = useState<LocalBaselineAttempt | null>(null);
  const [result, setResult] = useState<BaselineResult | null>(null);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [online, setOnline] = useState(typeof navigator === "undefined" ? true : navigator.onLine);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  const eligible = hasPilotCurriculum(profile?.curriculum_subjects);
  const questions = attempt?.questions ?? [];
  const responses = attempt?.responses ?? {};
  const current = questions[currentIndex];
  const answeredCount = questions.filter((question) => responses[question.id] !== undefined).length;

  const refreshSession = useCallback(async () => {
    if (!navigator.onLine || !user?.id) {
      setAccessToken(null);
      return null;
    }
    const { data: { session } } = await supabase.auth.getSession();
    if (!session || session.user.id !== user.id) {
      setAccessToken(null);
      return null;
    }
    setAccessToken(session.access_token);
    return session.access_token;
  }, [supabase, user?.id]);

  const syncPending = useCallback(async (active: LocalBaselineAttempt, token: string | null) => {
    if (!token || !navigator.onLine) return;
    const sync = await baselineLocalStore.flushPending(active.ownerId, active.attemptId, token);
    if (sync.remaining > 0) setMessage("Your answers are saved on this device and will sync when the connection is ready.");
    else if (sync.synced > 0) setMessage("All answers saved.");
  }, []);

  const startOrResume = useCallback(async () => {
    if (!user?.id) {
      setMessage("Sign in to start a new baseline. Your other learning areas remain available.");
      return;
    }

    const localAttempts = await baselineLocalStore.listAttempts(user.id).catch(() => []);
    const localActive = localAttempts.find((item) => item.status === "in_progress" && item.syllabusId === PILOT_SYLLABUS);
    if (localActive) {
      setAttempt(localActive);
    }

    const token = await refreshSession();
    if (!token) {
      if (!localActive) setMessage("Connect once to start this assessment. After it starts, your answers can be saved on this device.");
      return;
    }

    const { data: subject, error: subjectError } = await supabase.from("subjects")
      .select("id,name")
      .eq("user_id", user.id)
      .ilike("name", "Physics")
      .limit(1)
      .maybeSingle();

    if (subjectError || !subject?.id) {
      setMessage("Add Physics to your subjects before starting this baseline.");
      return;
    }

    const response = await fetch("/api/learner/baseline/attempt", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ subjectId: subject.id, syllabusId: PILOT_SYLLABUS }),
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok || !payload?.attemptId || !Array.isArray(payload.questions)) {
      if (!localActive) setMessage(payload?.error ?? "The baseline is not available yet. You can keep using Learn normally.");
      return;
    }

    const saved = await baselineLocalStore.saveAttempt({
      ownerId: user.id,
      attemptId: payload.attemptId,
      subjectId: payload.subjectId,
      syllabusId: payload.syllabusId,
      assessmentVersion: payload.assessmentVersion,
      questions: payload.questions as BaselinePublicQuestion[],
      responses: payload.responses ?? {},
      status: payload.status ?? "in_progress",
    });
    setAttempt(saved);
    await syncPending(saved, token);
    if (payload.resumed) setMessage("Your previous assessment has been restored.");
  }, [user?.id, refreshSession, supabase, syncPending]);

  useEffect(() => {
    const handleOnline = () => {
      setOnline(true);
      void refreshSession().then((token) => {
        if (attempt && token) void syncPending(attempt, token);
      });
    };
    const handleOffline = () => setOnline(false);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [attempt, refreshSession, syncPending]);

  useEffect(() => {
    let mounted = true;
    async function initialize() {
      if (userLoading) return;
      let hasCompletedLocalAttempt = false;
      try {
        if (user?.id) {
          const local = await baselineLocalStore.listAttempts(user.id).catch(() => []);
          const completed = local.find((item) => item.status === "completed" && item.syllabusId === PILOT_SYLLABUS);
          const active = local.find((item) => item.status === "in_progress" && item.syllabusId === PILOT_SYLLABUS);
          if (mounted && (active || completed)) {
            const restored = active ?? completed ?? null;
            setAttempt(restored);
            if (completed?.result) {
              setResult(completed.result as BaselineResult);
              hasCompletedLocalAttempt = true;
            }
          }
        }
        if (mounted && eligible && !hasCompletedLocalAttempt) await startOrResume();
      } catch {
        if (mounted) setMessage("The assessment could not be opened. Your other learning areas are unaffected.");
      } finally {
        if (mounted) setLoading(false);
      }
    }
    void initialize();
    return () => { mounted = false; };
  }, [user?.id, userLoading, eligible, startOrResume]);

  async function chooseAnswer(selectedIndex: number) {
    if (!attempt || !current || saving || attempt.status !== "in_progress") return;
    setSaving(true);
    setMessage("");
    try {
      const operation = await baselineLocalStore.checkpointResponse(
        attempt.ownerId,
        attempt.attemptId,
        current.id,
        { selectedIndex },
      );
      const next: LocalBaselineAttempt = {
        ...attempt,
        responses: { ...attempt.responses, [current.id]: { selectedIndex } },
        updatedAt: operation.createdAt,
      };
      setAttempt(next);
      if (accessToken && online) await syncPending(next, accessToken);
    } catch {
      setMessage("This answer could not be checkpointed. It has not been marked as saved.");
    } finally {
      setSaving(false);
    }
  }

  async function finishAssessment() {
    if (!attempt || saving) return;
    if (answeredCount !== questions.length) {
      setMessage(`Answer all ${questions.length} questions before finishing. Your current answers are saved.`);
      return;
    }
    setSaving(true);
    setMessage("");
    try {
      const token = await refreshSession();
      if (!token || !online) {
        setMessage("Your answers are safe on this device. Reconnect to submit and receive your results.");
        return;
      }
      const sync = await baselineLocalStore.flushPending(attempt.ownerId, attempt.attemptId, token);
      if (sync.remaining > 0) {
        setMessage("Some answers are still syncing. Keep this assessment open and try again shortly.");
        return;
      }
      const response = await fetch("/api/learner/baseline/complete", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ attemptId: attempt.attemptId }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        setMessage(payload?.error ?? "The assessment could not be completed. Your answers are still saved.");
        return;
      }
      setResult(payload as BaselineResult);
      const completed = { ...attempt, status: "completed" as const, result: payload, updatedAt: new Date().toISOString() };
      await baselineLocalStore.saveAttempt(completed);
      setAttempt(completed);
    } catch {
      setMessage("The assessment could not be completed. Your answers are still saved.");
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <main className="mx-auto max-w-3xl px-4 py-12"><p className="text-sm text-[var(--muted-foreground)]">Preparing your starting check…</p></main>;

  if (!eligible) return (
    <main className="mx-auto max-w-3xl px-4 py-12">
      <Link href="/dashboard" className="inline-flex items-center gap-2 text-sm text-[var(--muted-foreground)]"><ArrowLeft className="h-4 w-4" /> Dashboard</Link>
      <section className="mt-8 rounded-3xl border border-[var(--card-border)] bg-[var(--surface)] p-7">
        <p className="text-xs font-bold uppercase tracking-wider text-[var(--primary)]">Starting check</p>
        <h1 className="mt-3 text-2xl font-bold text-[var(--foreground)]">A clearer picture of how you learn.</h1>
        <p className="mt-3 text-sm leading-6 text-[var(--muted-foreground)]">Baseline checks are being added syllabus by syllabus. Your current learning tools are ready to use, and nothing is locked while coverage expands.</p>
        <Link href="/learn" className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[var(--primary)] px-4 py-3 text-sm font-semibold text-white">Go to Learn <ArrowRight className="h-4 w-4" /></Link>
      </section>
    </main>
  );

  if (result) return (
    <main className="mx-auto max-w-4xl px-4 py-10">
      <Link href="/dashboard" className="inline-flex items-center gap-2 text-sm text-[var(--muted-foreground)]"><ArrowLeft className="h-4 w-4" /> Dashboard</Link>
      <section className="mt-6 rounded-3xl border border-[var(--card-border)] bg-[var(--surface)] p-7">
        <CheckCircle2 className="h-7 w-7 text-[var(--primary)]" />
        <p className="mt-4 text-xs font-bold uppercase tracking-wider text-[var(--primary)]">Starting snapshot complete</p>
        <h1 className="mt-2 text-3xl font-black text-[var(--foreground)]">{result.score}%</h1>
        <p className="mt-2 text-sm text-[var(--muted-foreground)]">{result.correctCount} of {result.questionCount} questions correct. This is a snapshot of sampled topics, not a whole-subject grade.</p>
        <div className="mt-6 grid gap-3 sm:grid-cols-2">
          {result.topics.map((topic) => <div key={topic.knowledgeKey} className="rounded-xl border border-[var(--card-border)] bg-[var(--surface-2)] p-4"><p className="text-sm font-semibold text-[var(--foreground)]">{topic.topic}</p><p className="mt-1 text-xs text-[var(--muted-foreground)]">{topic.correctCount}/{topic.questionCount} correct · {topic.score}%</p></div>)}
        </div>
        <Link href="/learn" className="mt-7 inline-flex items-center gap-2 rounded-xl bg-[var(--primary)] px-4 py-3 text-sm font-semibold text-white">Start learning <ArrowRight className="h-4 w-4" /></Link>
      </section>
    </main>
  );

  return (
    <main className="mx-auto max-w-4xl px-4 py-8">
      <div className="flex items-center justify-between gap-3">
        <Link href="/dashboard" className="inline-flex items-center gap-2 text-sm text-[var(--muted-foreground)]"><ArrowLeft className="h-4 w-4" /> Dashboard</Link>
        <span className="inline-flex items-center gap-2 text-xs text-[var(--muted-foreground)]">{online ? <Cloud className="h-4 w-4" /> : <CloudOff className="h-4 w-4" />}{online ? "Sync available" : "Device saving"}</span>
      </div>
      <section className="mt-6 rounded-3xl border border-[var(--card-border)] bg-[var(--surface)] p-6 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div><p className="text-xs font-bold uppercase tracking-wider text-[var(--primary)]">Cambridge 9702 · Physics</p><h1 className="mt-2 text-2xl font-black text-[var(--foreground)]">Your starting snapshot</h1><p className="mt-2 max-w-xl text-sm leading-6 text-[var(--muted-foreground)]">A short check across selected topics helps Cortex begin with evidence. It is optional, and it is not a full-syllabus grade.</p></div>
          <div className="rounded-xl bg-[var(--surface-2)] px-3 py-2 text-right"><p className="text-xs text-[var(--muted-foreground)]">Progress</p><p className="text-lg font-bold tabular-nums text-[var(--foreground)]">{answeredCount}/{questions.length}</p></div>
        </div>
        <div className="mt-6 h-2 overflow-hidden rounded-full bg-[var(--surface-2)]"><div className="h-full rounded-full bg-[var(--primary)] transition-all" style={{ width: questions.length ? `${answeredCount / questions.length * 100}%` : "0%" }} /></div>

        {current && (
          <div className="mt-7">
            <div className="flex items-center justify-between gap-3"><p className="text-xs font-semibold text-[var(--muted-foreground)]">Question {currentIndex + 1} of {questions.length}</p><p className="text-xs text-[var(--muted-foreground)]">{current.topic}</p></div>
            <h2 className="mt-4 text-lg font-semibold leading-7 text-[var(--foreground)]">{current.question}</h2>
            <div className="mt-5 grid gap-3">
              {current.options.map((option, index) => {
                const selected = responses[current.id]?.selectedIndex === index;
                return <button key={index} type="button" disabled={saving || attempt?.status !== "in_progress"} onClick={() => void chooseAnswer(index)} className={`w-full rounded-xl border px-4 py-3 text-left text-sm transition ${selected ? "border-[var(--primary)] bg-[var(--primary)]/10 text-[var(--foreground)]" : "border-[var(--card-border)] bg-[var(--surface-2)] text-[var(--foreground)] hover:border-[var(--primary)]/50"}`}>
{option}
                </button>;
              })}
            </div>
            <div className="mt-7 flex flex-wrap items-center justify-between gap-3">
              <button type="button" disabled={currentIndex === 0} onClick={() => setCurrentIndex((value) => Math.max(0, value - 1))} className="inline-flex items-center gap-2 rounded-xl border border-[var(--card-border)] px-4 py-2.5 text-sm font-semibold text-[var(--foreground)] disabled:opacity-40"><ArrowLeft className="h-4 w-4" /> Previous</button>
              {currentIndex < questions.length - 1
                ? <button type="button" onClick={() => setCurrentIndex((value) => Math.min(questions.length - 1, value + 1))} className="inline-flex items-center gap-2 rounded-xl bg-[var(--primary)] px-4 py-2.5 text-sm font-semibold text-white">Next <ArrowRight className="h-4 w-4" /></button>
                : <button type="button" disabled={saving || answeredCount !== questions.length} onClick={() => void finishAssessment()} className="inline-flex items-center gap-2 rounded-xl bg-[var(--primary)] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-40">{saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />} Finish snapshot</button>}
            </div>
          </div>
        )}
        {message && <p role="status" className="mt-5 rounded-xl bg-[var(--surface-2)] px-4 py-3 text-sm text-[var(--muted-foreground)]">{message}</p>}
      </section>
      <p className="mt-4 text-center text-xs text-[var(--muted-foreground)]">Your answers are checkpointed on this device before sync. You can leave and resume later.</p>
    </main>
  );
}
