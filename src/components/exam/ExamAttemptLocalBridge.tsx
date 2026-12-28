"use client";

import { useEffect, useState, type ReactNode } from "react";
import { createClient } from "@/lib/supabase/client";
import { getExamAttempt, saveExamAttempt, type ExamAnswerBookletPage, type ExamPaperPageAnnotations, type ExamPaperSource, type LocalExamAttempt } from "@/lib/local-first/exam-attempt";
import { localFirstStore } from "@/lib/local-first/store";
import { buildGuaranteedExam } from "@/lib/exam/guaranteedExam";
import { syncQueuedExamSubmissions } from "@/lib/local-first/exam-submission-queue";
import { resolveExamAttemptConflict, syncExamAttempts } from "@/lib/local-first/exam-attempt-sync";

const LEGACY_KEY = "shadecode-exam-workspace";

type LegacyExam = {
  workId: string;
  subject: string;
  topic?: string;
  questions: LocalExamAttempt["questions"];
  answers: LocalExamAttempt["answers"];
  current: number;
  seconds: number;
  totalSeconds: number;
  startedAt: number;
  flags?: number[];
  canvas?: string;
  level?: number;
  count?: number;
  paperMode?: LocalExamAttempt["paperMode"];
  paperSource?: ExamPaperSource;
  paperAnnotations?: ExamPaperPageAnnotations[];
  answerBooklet?: ExamAnswerBookletPage[];
  paperProof?: string | null;
  paperSubjectId?: string | null;
};

type Props = { children: ReactNode; subject?: string; topic?: string; count?: number; level?: number };

function parse(raw: string | null): LegacyExam | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<LegacyExam>;
    if (!value.workId || !value.subject || !Array.isArray(value.questions) || !value.questions.length) return null;
    if (!Array.isArray(value.answers) || !Number.isFinite(value.startedAt)) return null;
    return {
      workId: value.workId,
      subject: value.subject,
      topic: value.topic || "",
      questions: value.questions,
      answers: value.answers,
      current: Number.isFinite(value.current) ? Number(value.current) : 0,
      seconds: Number.isFinite(value.seconds) ? Number(value.seconds) : 0,
      totalSeconds: Number.isFinite(value.totalSeconds) ? Number(value.totalSeconds) : Number(value.seconds || 0),
      startedAt: Number(value.startedAt),
      flags: Array.isArray(value.flags) ? value.flags : [],
      canvas: typeof value.canvas === "string" ? value.canvas : "",
      level: Number.isFinite(value.level) ? Number(value.level) : 1,
      count: Number.isFinite(value.count) ? Number(value.count) : value.questions.length,
      paperMode: value.paperMode,
      paperSource: value.paperSource,
      paperAnnotations: Array.isArray(value.paperAnnotations) ? value.paperAnnotations : [],
      answerBooklet: Array.isArray(value.answerBooklet) ? value.answerBooklet : [],
      paperProof: typeof value.paperProof === "string" ? value.paperProof : null,
      paperSubjectId: typeof value.paperSubjectId === "string" ? value.paperSubjectId : null,
    };
  } catch { return null; }
}

function toAttempt(saved: LegacyExam, userId: string): LocalExamAttempt {
  const totalSeconds = Math.max(0, Math.floor(Number(saved.totalSeconds) || 0));
  const count = Math.max(1, Math.floor(Number(saved.count) || saved.questions.length));
  return {
    attemptId: saved.workId,
    userId,
    subject: saved.subject,
    topic: saved.topic || "",
    level: Math.max(0, Math.min(2, Math.floor(Number(saved.level) || 0))),
    count,
    questions: saved.questions,
    answers: saved.answers,
    current: Math.max(0, Math.min(saved.questions.length - 1, Math.floor(Number(saved.current) || 0))),
    seconds: Math.max(0, Math.min(totalSeconds, Math.floor(Number(saved.seconds) || 0))),
    totalSeconds,
    startedAt: Number(saved.startedAt),
    flags: saved.flags || [],
    canvas: saved.canvas || "",
    paperMode: saved.paperMode,
    paperSource: saved.paperSource,
    paperAnnotations: saved.paperAnnotations || [],
    answerBooklet: saved.answerBooklet || [],
    paperProof: saved.paperProof ?? null,
    paperSubjectId: saved.paperSubjectId ?? null,
    status: "active",
    updatedAt: new Date().toISOString(),
  };
}

function toLegacy(attempt: LocalExamAttempt): LegacyExam {
  return {
    workId: attempt.attemptId,
    subject: attempt.subject,
    topic: attempt.topic,
    questions: attempt.questions,
    answers: attempt.answers,
    current: attempt.current,
    seconds: attempt.seconds,
    totalSeconds: attempt.totalSeconds,
    startedAt: attempt.startedAt,
    flags: attempt.flags,
    canvas: attempt.canvas,
    level: attempt.level,
    count: attempt.count,
    paperMode: attempt.paperMode,
    paperSource: attempt.paperSource,
    paperAnnotations: attempt.paperAnnotations,
    answerBooklet: attempt.answerBooklet,
    paperProof: attempt.paperProof ?? null,
    paperSubjectId: attempt.paperSubjectId ?? null,
  };
}

function seedOfflineAttempt(subject: string, topic: string, count: number, level: number): LegacyExam | null {
  if (!subject.trim()) return null;
  const difficulty = level >= 2 ? "hard" : level <= 0 ? "easy" : "medium";
  const generated = buildGuaranteedExam(subject, topic, difficulty, count);
  if (!generated || !generated.questions.length) return null;
  const questions = generated.questions.map((question, index) => ({ id: index + 1, type: question.type, question: question.question, options: question.options, marks: question.marks, topic: question.topic, modelAnswer: question.modelAnswer, markingCriteria: question.markingCriteria, numeric: question.numeric })) as LocalExamAttempt["questions"];
  const totalSeconds = Math.max(300, Math.round(generated.durationMinutes * 60));
  return { workId: `exam:offline:${crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`}`, subject, topic, questions, answers: [], current: 0, seconds: totalSeconds, totalSeconds, startedAt: Date.now(), flags: [], canvas: "", level: Math.max(0, Math.min(2, Math.floor(Number(level) || 0))), count: questions.length };
}

export default function ExamAttemptLocalBridge({ children, subject = "", topic = "", count = 10, level = 1 }: Props) {
  const [userId, setUserId] = useState<string | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [hydratedUserId, setHydratedUserId] = useState<string | null>(null);
  const [syncConflicts, setSyncConflicts] = useState<LocalExamAttempt[]>([]);
  const [resolvingConflict, setResolvingConflict] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    const supabase = createClient();
    const { data: authListener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!alive) return;
      setUserId(session?.user?.id ?? null);
      setAuthReady(true);
    });
    void supabase.auth.getSession()
      .then(({ data }) => { if (alive) setUserId(data.session?.user?.id ?? null); })
      .finally(() => { if (alive) setAuthReady(true); });
    return () => {
      alive = false;
      authListener.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!authReady) return;
    if (!userId) { setHydrated(true); setHydratedUserId(null); setSyncConflicts([]); return; }
    let cancelled = false;
    setHydrated(false);
    setSyncConflicts([]);
    const hydrate = async () => {
      try {
        const key = `${LEGACY_KEY}:${userId}`;
        let raw: string | null = null;
        try { raw = localStorage.getItem(key); } catch { /* Continue with the account-scoped IndexedDB attempt store. */ }
        if (raw) {
          const saved = parse(raw);
          if (saved) {
            const existing = await getExamAttempt(userId, saved.workId);
            if (!existing) await saveExamAttempt(userId, toAttempt(saved, userId));
            return;
          }
        }
        const records = await localFirstStore.list(userId);
        const active = records.filter((record) => record.entity === "exam_attempt" && !record.deletedAt).map((record) => record.payload as LocalExamAttempt).filter((attempt) => attempt.status === "active").sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))[0];
        if (active && !cancelled) {
          const legacy = JSON.stringify(toLegacy(active));
          try { localStorage.setItem(key, legacy); } catch { /* The attempt remains recoverable from IndexedDB. */ }
          return;
        }
        if (!navigator.onLine && subject.trim() && !cancelled) {
          const seeded = seedOfflineAttempt(subject, topic, count, level);
          if (seeded) { const legacy = JSON.stringify(seeded); try { localStorage.setItem(key, legacy); } catch { /* IndexedDB is the primary recovery store. */ } await saveExamAttempt(userId, toAttempt(seeded, userId)); }
        }
      } catch { /* Local recovery is best-effort and must never make the route hang. */ }
      finally {
        if (!cancelled) {
          try {
            const attempts = await localFirstStore.list<LocalExamAttempt>("exam_attempt", userId);
            if (!cancelled) setSyncConflicts(attempts
              .filter((record) => record.userId === userId && !record.deletedAt && record.payload?.sync?.conflict)
              .map((record) => record.payload));
          } catch { /* A persisted conflict remains in IndexedDB if the list read is temporarily unavailable. */ }
          if (!cancelled) { setHydrated(true); setHydratedUserId(userId); }
        }
      }
    };
    void hydrate();
    return () => { cancelled = true; };
  }, [authReady, count, level, subject, topic, userId]);

  useEffect(() => {
    if (!authReady || !hydrated || !userId || hydratedUserId !== userId || typeof window === "undefined") return;
    let active = true;
    let syncing = false;
    const sync = async () => {
      if (!navigator.onLine || syncing) return;
      syncing = true;
      try {
        const { data } = await createClient().auth.getSession();
        if (!active || data.session?.user?.id !== userId || !data.session.access_token) return;
        const stillThisAccount = async () => {
          if (!active) return false;
          const { data: current } = await createClient().auth.getSession();
          return active && current.session?.user?.id === userId;
        };
        await syncQueuedExamSubmissions(userId, data.session.access_token, stillThisAccount);
        await syncExamAttempts(userId, data.session.access_token, stillThisAccount);
        if (active) {
          const attempts = await localFirstStore.list<LocalExamAttempt>("exam_attempt", userId);
          setSyncConflicts(attempts.filter((record) => record.userId === userId && !record.deletedAt && record.payload?.sync?.conflict).map((record) => record.payload));
        }
      } catch { /* Keep the durable queue for the next reconnect attempt. */ }
      finally { syncing = false; }
    };
    const onOnline = () => { void sync(); };
    window.addEventListener("online", onOnline);
    const retryInterval = window.setInterval(() => { void sync(); }, 30000);
    void sync();
    return () => { active = false; window.removeEventListener("online", onOnline); window.clearInterval(retryInterval); };
  }, [authReady, hydrated, hydratedUserId, userId]);

  const resolveConflict = async (attemptId: string, choice: "keep-local" | "use-cloud") => {
    if (!userId || resolvingConflict) return;
    setResolvingConflict(attemptId);
    try {
      await resolveExamAttemptConflict(userId, attemptId, choice);
      const attempts = await localFirstStore.list<LocalExamAttempt>("exam_attempt", userId);
      setSyncConflicts(attempts.filter((record) => record.userId === userId && !record.deletedAt && record.payload?.sync?.conflict).map((record) => record.payload));
      if (choice === "keep-local" && navigator.onLine) {
        const { data } = await createClient().auth.getSession();
        if (data.session?.user?.id === userId && data.session.access_token) {
          await syncExamAttempts(userId, data.session.access_token, async () => {
            const { data: current } = await createClient().auth.getSession();
            return current.session?.user?.id === userId;
          });
          const refreshed = await localFirstStore.list<LocalExamAttempt>("exam_attempt", userId);
          setSyncConflicts(refreshed.filter((record) => record.userId === userId && !record.deletedAt && record.payload?.sync?.conflict).map((record) => record.payload));
        }
      }
    } catch (error) {
      console.error("[exam-attempt-sync] Conflict resolution failed:", error);
    } finally { setResolvingConflict(null); }
  };

  if (!hydrated) return null;
  return <>
    {syncConflicts.filter((attempt) => attempt.userId === userId).length > 0 && (
      <section aria-label="Exam attempt sync conflicts" className="mx-auto mb-4 w-full max-w-5xl space-y-3 px-3 sm:px-4">
        {syncConflicts.filter((attempt) => attempt.userId === userId).map((attempt) => {
          const conflict = attempt.sync?.conflict;
          if (!conflict) return null;
          const cloudSubmitted = conflict.cloudSnapshot?.status === "submitted";
          const localSubmitted = attempt.status === "submitted";
          return (
            <div key={attempt.attemptId} role="alert" className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-current">
              <p className="font-semibold">This exam attempt has changes on another device.</p>
              <p className="mt-1 opacity-80">{attempt.subject} · {attempt.topic || "Exam Sim"} · Cloud revision {conflict.serverRevision}{conflict.cloudSnapshot ? ` · ${cloudSubmitted ? "Cloud copy submitted" : "Cloud copy active"}` : " · Cloud copy unavailable"}.</p>
              <p className="mt-2 opacity-80">This device: {attempt.answers.length} saved answers · {new Date(attempt.updatedAt).toLocaleString()}.</p>
              {conflict.cloudSnapshot && <p className="mt-1 opacity-80">Cloud: {conflict.cloudSnapshot.answers.length} saved answers · {new Date(conflict.updatedAt).toLocaleString()}.</p>}
              <p className="mt-1 opacity-80">Your local answers are safe. Choose which version should remain. Nothing has been overwritten automatically.</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {conflict.cloudSnapshot && !(localSubmitted && !cloudSubmitted) && (
                  <button type="button" disabled={resolvingConflict === attempt.attemptId} onClick={() => void resolveConflict(attempt.attemptId, "use-cloud")} className="rounded-lg border border-current/20 px-3 py-2 font-medium disabled:opacity-50">
                    Restore cloud version
                  </button>
                )}
                {!cloudSubmitted && (
                  <button type="button" disabled={resolvingConflict === attempt.attemptId} onClick={() => void resolveConflict(attempt.attemptId, "keep-local")} className="rounded-lg bg-current px-3 py-2 font-medium text-background disabled:opacity-50">
                    Keep this device's work
                  </button>
                )}
              </div>
              {(cloudSubmitted || localSubmitted) && <p className="mt-2 text-xs opacity-75">{cloudSubmitted ? "The cloud attempt has already been submitted and cannot be replaced by an active copy." : "This device has already submitted the attempt. Keep the submitted local version rather than reopening it."}</p>}
            </div>
          );
        })}
      </section>
    )}
    {children}
  </>;
}
