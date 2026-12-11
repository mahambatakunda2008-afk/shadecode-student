"use client";

import { useEffect, useRef, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import ExamWorkspace from "@/components/exam/ExamWorkspace";
import ExamAttemptLocalBridge from "@/components/exam/ExamAttemptLocalBridge";
import AcademicExamContext from "@/components/exam/AcademicExamContext";
import { examCompletedEvent, examStartedEvent, questionAttemptedEvent } from "@/lib/intelligence/emitLearningEvent";
import { trackEvent } from "@/lib/traction/client";
import { createClient } from "@/lib/supabase/client";
import { matchAllowedSubject, isGeneralSubject } from "@/lib/academic/subjectContract";
import { resolveCachedExamSubject } from "@/lib/exam/offlineSubject";
import type { ExamQuestion, ExamResults } from "@/lib/exam/types";
import { resolveExamLearningContext } from "@/lib/exam/learningContext";
import { normalizeLearningContext } from "@/lib/intelligence/learningContextKey";
import { clearPendingChallenge } from "@/lib/challenge/pending";
import { isValidGeneratedPaper } from "@/lib/exam/paperValidation";
import { defaultExamLevelIndex } from "@/lib/exam/defaultLevel";
import { useUser } from "@/contexts/UserContext";


function activeReviewSessionId(subject?: string, topic?: string): string | undefined {
  if (typeof window === "undefined") return undefined;
  try {
    const raw = window.sessionStorage.getItem("shadecode:cortex:active-review:v1");
    if (!raw) return undefined;
    const review = JSON.parse(raw) as { reviewSessionId?: unknown; subjectKey?: unknown; topicId?: unknown };
    const context = normalizeLearningContext(subject, topic);
    if (
      typeof review.reviewSessionId === "string" &&
      review.reviewSessionId.length > 0 &&
      review.reviewSessionId.length <= 100 &&
      review.subjectKey === context.subjectId &&
      review.topicId === context.topicId
    ) return review.reviewSessionId;
    return undefined;
  } catch { return undefined; }
}

function decode(value: string | null) {
  if (!value) return "";
  try { return decodeURIComponent(value); } catch { return value; }
}

export default function ExamSimulationClient() {
  const { profile } = useUser();
  const router = useRouter();
  const params = useSearchParams();
  const examInstanceId = useRef(`exam-sim:${crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`}`).current;
  const requestedSubject = decode(params.get("subject") || params.get("sub"));
  const topic = decode(params.get("topic"));
  const count = Number(params.get("count") || params.get("cnt") || 10);
  const safeCount = [5, 10, 15, 20].includes(count) ? count : 10;
  const challengeId = decode(params.get("cid"));
  const initialPaperId = decode(params.get("paperId"));
  const challengerName = decode(params.get("cname")) || "your friend";
  const [subject, setSubject] = useState("");
  const [battle, setBattle] = useState<{ won: boolean; percentage: number; verified: boolean } | null>(null);
  // undefined = still loading; null = no frozen set (older challenge), fall back to a normal exam.
  const [frozenQuestions, setFrozenQuestions] = useState<ExamQuestion[] | null | undefined>(challengeId ? undefined : null);
  // "server": the play set is keyless and the server marks (verified). "client": older self-reported challenge.
  const [marking, setMarking] = useState<"server" | "client">("client");
  const [challengeError, setChallengeError] = useState<string | null>(null);

  useEffect(() => {
    if (!challengeId) return;
    let cancelled = false;
    fetch(`/api/challenge/questions?id=${encodeURIComponent(challengeId)}`)
      .then((response) => {
        if (!response.ok) throw new Error("The saved challenge paper could not be loaded.");
        return response.json();
      })
      .then((data: { questions?: ExamQuestion[]; marking?: string } | null) => {
        if (cancelled) return;
        setMarking(data?.marking === "server" ? "server" : "client");
        const questions = Array.isArray(data?.questions) ? data.questions : [];
        if (questions.length && !isValidGeneratedPaper(questions, questions.length)) {
          setChallengeError("The saved challenge paper failed validation, so it has not been started. Return to the challenge and try again.");
          setFrozenQuestions(null);
          return;
        }
        setFrozenQuestions(questions.length ? questions : null);
      })
      .catch(() => {
        if (!cancelled) {
          setFrozenQuestions(null);
          setChallengeError("The saved challenge paper could not be loaded. Check your connection and try again.");
        }
      });
    return () => { cancelled = true; };
  }, [challengeId]);
  // With no subject requested we default to the learner's own first subject, so the room must wait for that lookup (bounded).
  const [subjectReady, setSubjectReady] = useState(Boolean(challengeId) && !requestedSubject);

  useEffect(() => {
    let cancelled = false;
    const resolveSubject = async () => {
      if (!requestedSubject) {
        // Challenge papers carry their own subject; everyone else starts on their own first subject.
        if (challengeId) {
          setSubject("");
          setSubjectReady(true);
          return;
        }
        if (!navigator.onLine) {
          setSubject(resolveCachedExamSubject("", profile?.subjects));
          setSubjectReady(true);
          return;
        }
        try {
          const lookup = (async () => {
            const supabase = createClient();
            const { data: { user } } = await supabase.auth.getUser();
            if (!user) return "";
            const { data: profile } = await supabase.from("profiles").select("subjects").eq("id", user.id).maybeSingle();
            return resolveCachedExamSubject("", profile?.subjects);
          })();
          const fallback = new Promise<string>((resolve) => setTimeout(() => resolve(resolveCachedExamSubject("", profile?.subjects)), 4000));
          const first = await Promise.race([lookup, fallback]);
          if (!cancelled) setSubject(first);
        } catch {
          if (!cancelled) setSubject(resolveCachedExamSubject("", profile?.subjects));
        } finally {
          if (!cancelled) setSubjectReady(true);
        }
        return;
      }
      if (isGeneralSubject(requestedSubject)) {
        setSubject("");
        setSubjectReady(true);
        return;
      }
      if (!navigator.onLine) {
        setSubject(resolveCachedExamSubject(requestedSubject, profile?.subjects));
        setSubjectReady(true);
        return;
      }
      try {
        const supabase = createClient();
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) {
          if (!cancelled) setSubject("");
          return;
        }
        const { data: profile } = await supabase
          .from("profiles")
          .select("subjects")
          .eq("id", user.id)
          .maybeSingle();
        if (cancelled) return;
        const match = matchAllowedSubject(requestedSubject, profile?.subjects);
        setSubject(match ?? "");
      } catch {
        if (!cancelled) setSubject(resolveCachedExamSubject(requestedSubject, profile?.subjects));
      } finally {
        if (!cancelled) setSubjectReady(true);
      }
    };
    void resolveSubject();
    return () => { cancelled = true; };
  }, [requestedSubject, challengeId, profile?.subjects]);

  useEffect(() => {
    if (!subjectReady) return;
    void examStartedEvent(examInstanceId, subject || undefined, topic || undefined);
    void trackEvent("exam_started", { examId: examInstanceId, subject: subject || null, topic: topic || null, questionCount: safeCount });
  }, [examInstanceId, safeCount, subject, subjectReady, topic]);

  const handleFinished = (result: ExamResults) => {
    const learningContext = resolveExamLearningContext(result, { subject, topic });
    const eventSubject = learningContext.subject;
    const eventTopic = learningContext.topic;
    if (challengeId && marking === "server") {
      // Verified battle: the server already marked and recorded this attempt and told us who won.
      if (typeof result.won === "boolean") { setBattle({ won: result.won, percentage: Math.round(result.percentage), verified: true }); clearPendingChallenge(); }
    } else if (challengeId) {
      // Server decides the winner from the stored challenge score; the browser only reports its own result.
      void fetch("/api/challenge/attempt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ challenge_id: challengeId, percentage: result.percentage, total_score: result.totalScore, max_score: result.maxScore, time_taken: result.timeTaken }),
      })
        .then((response) => (response.ok ? response.json() : null))
        .then((data: { won?: boolean } | null) => { if (data && typeof data.won === "boolean") { setBattle({ won: data.won, percentage: result.percentage, verified: false }); clearPendingChallenge(); } })
        .catch(() => undefined);
    }
    const reviewSessionId = activeReviewSessionId(eventSubject, eventTopic);
    for (const question of result.results) {
      const questionTopic = question.topic || eventTopic;
      const questionMatchesReview = reviewSessionId && normalizeLearningContext(eventSubject, questionTopic).topicId === normalizeLearningContext(eventSubject, eventTopic).topicId;
      void questionAttemptedEvent(examInstanceId, question.questionId, eventSubject, questionTopic, {
        correct: question.correct,
        score: question.score,
        maxScore: question.maxScore,
        percentage: question.maxScore > 0 ? Math.round((question.score / question.maxScore) * 100) : 0,
        mistakeId: question.mistakeId ?? null,
        responseSeconds: question.timeSpent ?? null,
        ...(questionMatchesReview ? { reviewSessionId, reviewSource: "cortex_suggestion" } : {}),
      });
    }
    void examCompletedEvent(examInstanceId, eventSubject, eventTopic, {
      percentage: result.percentage,
      totalScore: result.totalScore,
      maxScore: result.maxScore,
      timeTaken: result.timeTaken,
      questionCount: result.results.length,
      aggregateOnly: true,
      ...(reviewSessionId ? { reviewSessionId, reviewSource: "cortex_suggestion" } : {}),
    });
    if (reviewSessionId) {
      try { window.sessionStorage.removeItem("shadecode:cortex:active-review:v1"); } catch {}
    }
    void trackEvent("exam_completed", { examId: examInstanceId, subject: subject || null, topic: topic || null, percentage: result.percentage, questionCount: result.results.length });
  };

  if (!subjectReady || frozenQuestions === undefined) {
    return <div className="grid min-h-[60vh] place-items-center bg-[var(--background)] px-5 py-10 text-[var(--foreground)]" aria-busy="true"><p role="status" aria-live="polite" className="flex max-w-sm items-center gap-3 rounded-2xl border border-[var(--card-border)] bg-[var(--surface)] px-5 py-4 text-sm leading-6 text-[var(--muted-foreground)] shadow-sm"><span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 animate-pulse rounded-full bg-[var(--primary)]" />{frozenQuestions === undefined ? "Loading the challenge…" : "Preparing your subjects…"}</p></div>;
  }

  if (challengeError) {
    return <div className="mx-auto grid min-h-[60vh] max-w-2xl place-items-center bg-[var(--background)] px-5 py-10 text-[var(--foreground)]"><section role="alert" className="w-full rounded-2xl border border-amber-500/30 bg-[var(--surface)] p-6"><h1 className="text-xl font-bold">Challenge not ready</h1><p className="mt-2 text-sm leading-6 text-[var(--muted-foreground)]">{challengeError}</p><button type="button" onClick={() => router.push(`/challenge/${challengeId}`)} className="mt-5 min-h-11 rounded-xl bg-[var(--primary)] px-4 text-sm font-semibold text-[var(--primary-foreground)]">Return to challenge</button></section></div>;
  }

  return <>
    <ExamAttemptLocalBridge subject={subject} topic={topic} count={safeCount} level={1}><AcademicExamContext /><ExamWorkspace initialPaperId={initialPaperId || undefined} initialDifficulty={defaultExamLevelIndex({ educationStage: profile?.education_stage, studyLevel: profile?.study_level })} initialSubject={subject} initialTopic={topic} initialQuestionCount={safeCount} frozenQuestions={frozenQuestions ?? undefined} serverMarkChallengeId={challengeId && marking === "server" && frozenQuestions ? challengeId : undefined} onExit={() => router.push("/dashboard")} onFinished={handleFinished} /></ExamAttemptLocalBridge>;
    {battle && challengeId && (
      <aside role="status" aria-live="polite" className="fixed inset-x-4 bottom-4 z-50 mx-auto max-w-md rounded-2xl border border-white/10 bg-[var(--card)] p-5 shadow-lg backdrop-blur">
        <p className="text-sm font-semibold text-[var(--foreground)]">{battle.won ? `You beat ${challengerName}!` : `${challengerName} takes this one.`}</p>
        <p className="mt-1 text-xs font-medium text-[var(--muted-foreground)]">{battle.verified ? "✓ Verified marking" : "Self-reported result"}</p>
        <p className="mt-1 text-xs text-[var(--muted-foreground)]">You scored {battle.percentage}%. {battle.won ? "Share the win and send a rematch." : "Review your weak topics, then challenge them back."}</p>
        <a href={`/challenge/${challengeId}`} className="mt-3 inline-flex h-10 items-center rounded-xl bg-[var(--primary)] px-4 text-sm font-semibold text-[var(--primary-foreground)] transition-opacity hover:opacity-90">See the challenge</a>
      </aside>
    )}
  </>
}
