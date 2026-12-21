"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter, useParams } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { normalizeLearningContext } from "@/lib/intelligence/learningContextKey";
import { ShareQuizResult } from "@/components/share/ShareQuizResult";
import { gradeForPercentage } from "@/lib/challenge/fromResult";
import { trackEvent } from "@/lib/traction/client";
import { recordVerifyLearningSignal } from "@/lib/cortex/verify/learner-model-store";
import { clearVerifyInterventionReceipt, getVerifyInterventionReceipt } from "@/lib/cortex/verify/intervention-tracker";
import { getQuizAttemptCheckpoint, getQuizAttemptResults, saveQuizAttemptCheckpoint, saveQuizAttemptResult, type SavedQuizAttemptResult } from "@/lib/learn/quizAttemptCheckpoint";
import { offlineStorage } from "@/lib/offline/storage";
import { getLocalLearnerId } from "@/lib/local-first/identity";
import {
  ArrowLeft, CheckCircle2, XCircle, Sparkles,
  ArrowRight, RotateCcw, Trophy, Brain,
} from "lucide-react";

interface QuizQuestion {
  id: number | string;
  question: string;
  options: string[];
  correctIndex?: number;
  explanation: string;
}

type Phase = "loading" | "generating" | "quiz" | "results" | "error";

interface QuizAttemptHistoryItem {
  attemptId: string;
  correct: number;
  total: number;
  percentage: number;
  completedAt: string;
  offlinePractice: boolean;
  verified: boolean;
}

function xpForScore(correct: number, total: number): number {
  const pct = correct / total;
  if (pct === 1)  return 50;
  if (pct >= 0.8) return 35;
  if (pct >= 0.6) return 20;
  if (pct >= 0.4) return 10;
  return 5;
}

function gradeInfo(pct: number) {
  if (pct === 100) return { label: "Perfect! 🎯",       color: "var(--warning)" };
  if (pct >= 80)   return { label: "Excellent! 🔥",     color: "var(--success)" };
  if (pct >= 60)   return { label: "Good job 👍",       color: "var(--info)" };
  if (pct >= 40)   return { label: "Keep going 📚",     color: "var(--primary)" };
  return               { label: "Review needed 🔁",  color: "var(--danger)" };
}

export default function QuizPage() {
  const router   = useRouter();
  const params   = useParams();
  const lessonId = params?.lessonId as string;
  const quizAttemptIdRef = useRef<string>("");
  const reviewSessionIdRef = useRef<string | undefined>(undefined);
  // State updates are asynchronous; this ref serializes rapid answer/save events
  // so two overlapping IndexedDB writes cannot leave the confirmation UI locked.
  const checkpointSavingRef = useRef(false);

  const createQuizAttemptId = () => {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
    return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  };

  if (!quizAttemptIdRef.current) quizAttemptIdRef.current = createQuizAttemptId();

  const [phase,       setPhase]       = useState<Phase>("loading");
  const [questions,   setQuestions]   = useState<QuizQuestion[]>([]);
  const [current,     setCurrent]     = useState(0);
  const [selected,    setSelected]    = useState<number | null>(null);
  const [answers,     setAnswers]     = useState<number[]>([]);
  const [confirmed,   setConfirmed]   = useState(false);
  const [token,       setToken]       = useState<string | null>(null);
  const [quizUserId,  setQuizUserId]  = useState("");
  const [lessonTitle, setLessonTitle] = useState("");
  const [lessonSubject, setLessonSubject] = useState("");
  const [lessonTopic, setLessonTopic] = useState("");
  const [errMsg,      setErrMsg]      = useState("");
  const [submissionError, setSubmissionError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [checkpointSaving, setCheckpointSaving] = useState(false);
  const [offlinePractice, setOfflinePractice] = useState(false);
  const [attemptHistory, setAttemptHistory] = useState<QuizAttemptHistoryItem[]>([]);

  async function applyVerifiedResult(
    result: Record<string, unknown>,
    sourceQuestions: QuizQuestion[],
    submittedAnswers: number[],
    userId: string,
    subject: string,
    topic: string,
  ): Promise<void> {
    const verifiedQuestions = Array.isArray(result.questions)
      ? result.questions as Array<Record<string, unknown>>
      : [];
    if (verifiedQuestions.length !== sourceQuestions.length) {
      throw new Error("The server returned an incomplete verified result.");
    }
    const completedQuestions = sourceQuestions.map((question, index) => ({
      ...question,
      correctIndex: Number(verifiedQuestions[index].correctIndex),
      explanation: typeof verifiedQuestions[index].explanation === "string"
        ? String(verifiedQuestions[index].explanation)
        : question.explanation,
    }));
    const finalAnswers = verifiedQuestions.map((question, index) => {
      const selectedIndex = Number.isInteger(question.selectedIndex)
        ? Number(question.selectedIndex)
        : submittedAnswers[index] ?? 0;
      return selectedIndex >= 0 && selectedIndex <= 3 ? selectedIndex : 0;
    });
    const correct = completedQuestions.reduce(
      (count, question, index) => count + (finalAnswers[index] === question.correctIndex ? 1 : 0),
      0,
    );
    const percentage = Math.round((correct / completedQuestions.length) * 100);
    if (userId && subject && topic && typeof window !== "undefined") {
      const evidenceKey = "shadecode:learn:verified-quiz-evidence:v1:" + encodeURIComponent(userId);
      try {
        const stored = JSON.parse(localStorage.getItem(evidenceKey) || "[]") as unknown;
        const seen = Array.isArray(stored) ? stored.filter((value) => typeof value === "string").slice(-499) as string[] : [];
        if (!seen.includes(quizAttemptIdRef.current)) {
          recordVerifyLearningSignal(userId, { subject, topic, score: percentage, occurredAt: new Date().toISOString() });
          localStorage.setItem(evidenceKey, JSON.stringify([...seen, quizAttemptIdRef.current].slice(-500)));
        }
      } catch {
        // Local adaptation is best-effort; the server-verified result remains saved.
      }
    }
    void trackEvent("quiz_completed", { source: "lesson_quiz", subject: subject || undefined, correct, total: completedQuestions.length, percentage });
    // Finish the device recovery write before mounting the results screen,
    // so the attempt history reads the newly archived result immediately.
    try {
      await saveQuizAttemptResult(userId, {
        attemptId: quizAttemptIdRef.current,
        lessonId,
        questions: completedQuestions,
        answers: finalAnswers,
        correct,
        total: completedQuestions.length,
        percentage,
        offlinePractice: false,
        completedAt: new Date().toISOString(),
      });
    } catch {
      // The server-verified result remains authoritative if local storage fails.
    }
    setQuestions(completedQuestions);
    setAnswers(finalAnswers);
    setPhase("results");
  }

  function applyArchivedResult(result: SavedQuizAttemptResult) {
    setQuestions(result.questions as QuizQuestion[]);
    setAnswers(result.answers);
    setCurrent(Math.max(0, result.total - 1));
    setSelected(result.answers[result.answers.length - 1] ?? null);
    setConfirmed(true);
    setOfflinePractice(result.offlinePractice);
    setPhase("results");
  }

  useEffect(() => {
    if (phase !== "results" || !quizUserId || !lessonId) return;
    let active = true;
    const loadHistory = async () => {
      const localResults = await getQuizAttemptResults(quizUserId, lessonId).catch(() => []);
      const merged = new Map<string, QuizAttemptHistoryItem>();
      for (const result of localResults) {
        merged.set(result.attemptId, {
          attemptId: result.attemptId,
          correct: result.correct,
          total: result.total,
          percentage: result.percentage,
          completedAt: result.completedAt,
          offlinePractice: result.offlinePractice,
          verified: !result.offlinePractice,
        });
      }

      // Account history is authoritative for server-verified attempts and
      // makes completed results available when the learner changes devices.
      if (token) {
        try {
          const response = await fetch(`/api/learn/quiz/attempt/history?lessonId=${encodeURIComponent(lessonId)}`, {
            headers: { Authorization: `Bearer ${token}` },
            credentials: "include",
          });
          if (response.ok) {
            const body = await response.json();
            if (Array.isArray(body.attempts)) {
              for (const attempt of body.attempts) {
                if (typeof attempt?.attemptId !== "string" ||
                    !Number.isInteger(attempt.correct) || !Number.isInteger(attempt.total) ||
                    attempt.total < 1 || attempt.correct < 0 || attempt.correct > attempt.total ||
                    !Number.isFinite(attempt.percentage) || typeof attempt.completedAt !== "string") continue;
                merged.set(attempt.attemptId, {
                  attemptId: attempt.attemptId,
                  correct: attempt.correct,
                  total: attempt.total,
                  percentage: attempt.percentage,
                  completedAt: attempt.completedAt,
                  offlinePractice: false,
                  verified: true,
                });
              }
            }
          }
        } catch {
          // Device history remains available when the account history is offline.
        }
      }
      const sorted = [...merged.values()].sort(
        (a, b) => Date.parse(b.completedAt) - Date.parse(a.completedAt),
      );
      if (active) setAttemptHistory(sorted);
    };
    void loadHistory();
    return () => { active = false; };
  }, [phase, quizUserId, lessonId, token]);

  async function saveCheckpoint(
    nextAnswers: number[],
    nextCurrent: number,
    nextSelected: number | null,
    nextConfirmed: boolean,
    nextQuestions = questions,
    completedOffline = false,
  ): Promise<boolean> {
    if (!quizUserId || !lessonId || !quizAttemptIdRef.current || !nextQuestions.length) return false;
    try {
      await saveQuizAttemptCheckpoint(quizUserId, {
        attemptId: quizAttemptIdRef.current,
        lessonId,
        questions: nextQuestions,
        answers: nextAnswers,
        current: nextCurrent,
        selected: nextSelected,
        confirmed: nextConfirmed,
        offlinePractice,
        completedOffline,
        updatedAt: new Date().toISOString(),
      });
      return true;
    } catch {
      setSubmissionError("Local recovery could not be saved on this device. Keep this page open until the quiz is submitted.");
      return false;
    }
  }

  useEffect(() => {
    (async () => {
      // Restore the device-owned quiz before touching Supabase auth. A slow,
      // expired or unavailable session must never hold the learner at a spinner.
      const localUserId = getLocalLearnerId();
      if (localUserId) {
        setQuizUserId(localUserId);
        const localCheckpoint = await getQuizAttemptCheckpoint(localUserId, lessonId).catch(() => null);
        if (localCheckpoint) {
          quizAttemptIdRef.current = localCheckpoint.attemptId;
          const archived = await getQuizAttemptResults(localUserId, lessonId).catch(() => []);
          const savedResult = archived.find((result) => result.attemptId === localCheckpoint.attemptId);
          if (savedResult) {
            applyArchivedResult(savedResult);
          } else {
            setQuestions(localCheckpoint.questions);
            setAnswers(localCheckpoint.completedOffline && localCheckpoint.selected !== null
              ? [...localCheckpoint.answers, localCheckpoint.selected]
              : localCheckpoint.answers);
            setCurrent(localCheckpoint.current);
            setSelected(localCheckpoint.selected);
            setConfirmed(localCheckpoint.confirmed);
            setOfflinePractice(localCheckpoint.offlinePractice === true);
            setPhase(localCheckpoint.offlinePractice && localCheckpoint.completedOffline ? "results" : "quiz");
          }
        } else {
          const localQuiz = await offlineStorage.getQuiz(lessonId, localUserId).catch(() => null);
          if (localQuiz?.questions?.length) {
            const localQuestions = localQuiz.questions.map(question => ({
              id: question.id,
              question: question.question,
              options: question.options,
              correctIndex: question.correctIndex,
              explanation: question.explanation,
            }));
            const localAttemptId = createQuizAttemptId();
            try {
              await saveQuizAttemptCheckpoint(localUserId, {
                attemptId: localAttemptId, lessonId, questions: localQuestions, answers: [],
                current: 0, selected: null, confirmed: false, offlinePractice: true,
                updatedAt: new Date().toISOString(),
              });
              quizAttemptIdRef.current = localAttemptId;
              setQuestions(localQuestions);
              setAnswers([]);
              setCurrent(0);
              setSelected(null);
              setConfirmed(false);
              setOfflinePractice(true);
              setPhase("quiz");
            } catch {
              setErrMsg("The downloaded quiz could not be saved for recovery on this device.");
              setPhase("error");
              return;
            }
          }
        }
      }

      let session = null as Awaited<ReturnType<ReturnType<typeof createClient>["auth"]["getSession"]>>["data"]["session"];
      try {
        const sb = createClient();
        const { data: { session: storedSession } } = await sb.auth.getSession();
        session = storedSession;
        if (session?.expires_at && session.expires_at * 1000 <= Date.now() + 60_000) {
          const refreshed = await sb.auth.refreshSession();
          session = refreshed.error ? null : refreshed.data.session;
        }
      } catch {
        // Session restoration is optional for device-local quiz practice.
        session = null;
      }
      if (!session) {
        // A missing/expired session never blocks a quiz already stored on this
        // device. This identity scopes local recovery only; server grading still
        // requires a verified session.
        const rememberedUserId = getLocalLearnerId();
        if (!rememberedUserId) {
          setErrMsg("This device could not open its local study space. Allow site storage and try again.");
          setPhase("error");
          return;
        }

        setQuizUserId(rememberedUserId);
        const checkpoint = await getQuizAttemptCheckpoint(rememberedUserId, lessonId).catch(() => null);
        if (checkpoint) {
          const archived = await getQuizAttemptResults(rememberedUserId, lessonId).catch(() => []);
          const savedResult = archived.find((result) => result.attemptId === checkpoint.attemptId);
          if (savedResult) {
            quizAttemptIdRef.current = checkpoint.attemptId;
            applyArchivedResult(savedResult);
            return;
          }
          quizAttemptIdRef.current = checkpoint.attemptId;
          setQuestions(checkpoint.questions);
          setAnswers(checkpoint.answers);
          setCurrent(checkpoint.current);
          setSelected(checkpoint.selected);
          setConfirmed(checkpoint.confirmed);
          // Only a downloaded answer key permits local grading. An ordinary
          // server-issued attempt can still resume and save answers locally;
          // verification waits until the account session is available.
          setOfflinePractice(checkpoint.offlinePractice === true);
          if (checkpoint.offlinePractice && checkpoint.completedOffline && checkpoint.selected !== null) {
            setAnswers([...checkpoint.answers, checkpoint.selected]);
            setPhase("results");
          } else {
            setPhase("quiz");
          }
          return;
        }

        const cachedQuiz = await offlineStorage.getQuiz(lessonId, rememberedUserId).catch(() => null);
        if (!cachedQuiz?.questions?.length) {
          setErrMsg("This quiz has not been downloaded to this device yet. Open it while online to prepare offline practice.");
          setPhase("error");
          return;
        }
        const localQuestions = cachedQuiz.questions.map((question) => ({
          id: question.id,
          question: question.question,
          options: question.options,
          correctIndex: question.correctIndex,
          explanation: question.explanation,
        }));
        const attemptId = createQuizAttemptId();
        try {
          await saveQuizAttemptCheckpoint(rememberedUserId, {
            attemptId,
            lessonId,
            questions: localQuestions,
            answers: [],
            current: 0,
            selected: null,
            confirmed: false,
            offlinePractice: true,
            updatedAt: new Date().toISOString(),
          });
        } catch {
          setErrMsg("The downloaded quiz could not be saved for recovery on this device.");
          setPhase("error");
          return;
        }
        quizAttemptIdRef.current = attemptId;
        setQuestions(localQuestions);
        setAnswers([]);
        setCurrent(0);
        setSelected(null);
        setConfirmed(false);
        setOfflinePractice(true);
        setPhase("quiz");
        return;
      }
      setToken(session.access_token);
      setQuizUserId(session.user.id);
      let resolvedSubject = "";
      let resolvedTopic = "";

      // fetch lesson title
      try {
        const r = await fetch(`/api/learn?lessonId=${lessonId}`, { headers: { Authorization: `Bearer ${session.access_token}` } });
        if (r.ok) {
          const d = await r.json();
          const lesson = d.lesson ?? {};
          setLessonTitle(lesson.title ?? "");
          resolvedSubject = typeof lesson.subject === "string" && lesson.subject !== "Unknown subject" ? lesson.subject : "";
          resolvedTopic = typeof lesson.topic === "string" ? lesson.topic : "";
          setLessonSubject(resolvedSubject);
          setLessonTopic(resolvedTopic);
          try {
            const rawReview = sessionStorage.getItem("shadecode:cortex:active-review:v1");
            if (rawReview) {
              const review = JSON.parse(rawReview) as { reviewSessionId?: unknown; subjectKey?: unknown; topicId?: unknown };
              const lessonContext = normalizeLearningContext(
                typeof lesson.subject === "string" ? lesson.subject : "",
                typeof lesson.topic === "string" ? lesson.topic : "",
              );
              if (
                typeof review.reviewSessionId === "string" &&
                review.reviewSessionId.length <= 100 &&
                review.subjectKey === lessonContext.subjectId &&
                review.topicId === lessonContext.topicId
              ) {
                reviewSessionIdRef.current = review.reviewSessionId;
              } else {
                sessionStorage.removeItem("shadecode:cortex:active-review:v1");
              }
            }
          } catch { reviewSessionIdRef.current = undefined; }
        }
      } catch {}

      // Recover the last user-scoped attempt before issuing a new one.
      const checkpoint = await getQuizAttemptCheckpoint(session.user.id, lessonId).catch(() => null);
      if (checkpoint) {
        quizAttemptIdRef.current = checkpoint.attemptId;
        if (checkpoint.offlinePractice && checkpoint.completedOffline && checkpoint.selected !== null) {
          setQuestions(checkpoint.questions);
          setAnswers([...checkpoint.answers, checkpoint.selected]);
          setCurrent(checkpoint.current);
          setSelected(checkpoint.selected);
          setConfirmed(true);
          setOfflinePractice(true);
          setPhase("results");
          return;
        }
        try {
          const recoveryResponse = await fetch(`/api/learn/quiz/attempt/${encodeURIComponent(checkpoint.attemptId)}`, {
            headers: { Authorization: `Bearer ${session.access_token}` },
          });
          const recovery = await recoveryResponse.json();
          if (recoveryResponse.ok && recovery.lessonId === lessonId) {
            if (recovery.status === "completed" && recovery.result) {
              await applyVerifiedResult(recovery.result, checkpoint.questions, checkpoint.answers, session.user.id, resolvedSubject, resolvedTopic);
              return;
            }
            if (recovery.status === "processing" && Array.isArray(recovery.answers)) {
              const retryReceiptId = getVerifyInterventionReceipt({ userId: session.user.id, subject: resolvedSubject, topic: resolvedTopic });
              const retryResponse = await fetch("/api/learn/quiz/submit", {
                method: "POST",
                headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
                body: JSON.stringify({ attemptId: checkpoint.attemptId, answers: recovery.answers, ...(retryReceiptId ? { verifyInterventionReceiptId: retryReceiptId } : {}) }),
              });
              const retryResult = await retryResponse.json();
              if (retryResponse.ok) {
                if (retryReceiptId && retryResult.verifyInterventionLinked === true) clearVerifyInterventionReceipt(session.user.id, retryReceiptId);
                await applyVerifiedResult(retryResult, checkpoint.questions, recovery.answers, session.user.id, resolvedSubject, resolvedTopic);
                return;
              }
              setSubmissionError(retryResult?.error || "Your submitted answers are saved. Retry verification when online.");
              setQuestions(checkpoint.questions);
              setAnswers(recovery.answers.slice(0, -1));
              setCurrent(checkpoint.questions.length - 1);
              setSelected(recovery.answers[recovery.answers.length - 1] ?? null);
              setConfirmed(true);
              setPhase("quiz");
              return;
            }
            if (recovery.status === "issued") {
              setQuestions(checkpoint.questions);
              setAnswers(checkpoint.answers);
              setCurrent(checkpoint.current);
              setSelected(checkpoint.selected);
              setConfirmed(checkpoint.confirmed);
              setOfflinePractice(checkpoint.offlinePractice === true);
              setPhase("quiz");
              return;
            }
          } else if (recoveryResponse.status === 404) {
            const archived = await getQuizAttemptResults(session.user.id, lessonId).catch(() => []);
            const savedResult = archived.find((result) => result.attemptId === checkpoint.attemptId);
            if (savedResult) {
              applyArchivedResult(savedResult);
              return;
            }
            // A missing server attempt must never erase the learner's local work.
            // Keep the checkpoint usable, while making clear that server grading
            // may not be possible for this particular attempt.
            setQuestions(checkpoint.questions);
            setAnswers(checkpoint.answers);
            setCurrent(checkpoint.current);
            setSelected(checkpoint.selected);
            setConfirmed(checkpoint.confirmed);
            setOfflinePractice(checkpoint.offlinePractice === true);
            setSubmissionError("The server no longer has this quiz attempt. Your saved answers remain on this device; verified grading may require a new attempt.");
            setPhase("quiz");
            return;
          } else if (!recoveryResponse.ok) {
            throw new Error(recovery?.error || "Could not recover your saved quiz. Your local answers remain safe.");
          } else {
            throw new Error("The recovered quiz belongs to a different lesson. Your local answers remain safe.");
          }
        } catch (recoveryError) {
          const archived = await getQuizAttemptResults(session.user.id, lessonId).catch(() => []);
          const savedResult = archived.find((result) => result.attemptId === checkpoint.attemptId);
          if (savedResult) {
            applyArchivedResult(savedResult);
            return;
          }
          // A local checkpoint remains the source of truth whenever the server
          // cannot be reached or recovered. Transient online failures must not
          // turn a recoverable attempt into an error screen or delete its work.
          setQuestions(checkpoint.questions);
          setAnswers(checkpoint.answers);
          setCurrent(checkpoint.current);
          setSelected(checkpoint.selected);
          setConfirmed(checkpoint.confirmed);
          setOfflinePractice(checkpoint.offlinePractice === true);
          setSubmissionError(recoveryError instanceof Error ? recoveryError.message : "Could not recover your saved quiz. Your local answers remain safe.");
          setPhase("quiz");
          return;
        }
      }

      // If the local checkpoint was cleared or unavailable, recover the
      // learner's latest unfinished server attempt before generating another.
      let unfinishedAttemptFound = false;
      try {
        const unfinishedResponse = await fetch(`/api/learn/quiz/attempt?lessonId=${encodeURIComponent(lessonId)}`, {
          headers: { Authorization: `Bearer ${session.access_token}` },
        });
        const unfinishedData = await unfinishedResponse.json();
        if (!unfinishedResponse.ok) {
          throw new Error(unfinishedData?.error || "Could not check for an unfinished quiz.");
        }
        const unfinished = unfinishedData?.attempt;
        if (unfinished && unfinished.lessonId === lessonId && typeof unfinished.attemptId === "string" &&
            Array.isArray(unfinished.questions) && unfinished.questions.length > 0) {
          unfinishedAttemptFound = true;
          const recoveredQuestions = unfinished.questions as QuizQuestion[];
          quizAttemptIdRef.current = unfinished.attemptId;
          if (unfinished.status === "processing" && Array.isArray(unfinished.answers) &&
              unfinished.answers.length === recoveredQuestions.length &&
              unfinished.answers.every((answer: unknown) => typeof answer === "number" && Number.isInteger(answer) && (answer as number) >= 0 && (answer as number) <= 3)) {
            const lockedAnswers = unfinished.answers as number[];
            const retryReceiptId = getVerifyInterventionReceipt({ userId: session.user.id, subject: resolvedSubject, topic: resolvedTopic });
            const retryResponse = await fetch("/api/learn/quiz/submit", {
              method: "POST",
              headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
              body: JSON.stringify({ attemptId: unfinished.attemptId, answers: lockedAnswers, ...(retryReceiptId ? { verifyInterventionReceiptId: retryReceiptId } : {}) }),
            });
            const retryResult = await retryResponse.json();
            if (retryResponse.ok) {
              if (retryReceiptId && retryResult.verifyInterventionLinked === true) clearVerifyInterventionReceipt(session.user.id, retryReceiptId);
              await applyVerifiedResult(retryResult, recoveredQuestions, lockedAnswers, session.user.id, resolvedSubject, resolvedTopic);
              return;
            }
            await saveQuizAttemptCheckpoint(session.user.id, {
              attemptId: unfinished.attemptId, lessonId, questions: recoveredQuestions,
              answers: lockedAnswers.slice(0, -1), current: lockedAnswers.length - 1,
              selected: lockedAnswers[lockedAnswers.length - 1], confirmed: true,
              updatedAt: new Date().toISOString(),
            });
            setQuestions(recoveredQuestions);
            setAnswers(lockedAnswers.slice(0, -1));
            setCurrent(lockedAnswers.length - 1);
            setSelected(lockedAnswers[lockedAnswers.length - 1]);
            setConfirmed(true);
            setSubmissionError(retryResult?.error || "Your submitted answers are safe. Retry verification when online.");
            setPhase("quiz");
            return;
          }
          if (unfinished.status === "issued") {
            await saveQuizAttemptCheckpoint(session.user.id, {
              attemptId: unfinished.attemptId, lessonId, questions: recoveredQuestions,
              answers: [], current: 0, selected: null, confirmed: false,
              updatedAt: new Date().toISOString(),
            });
            setQuestions(recoveredQuestions);
            setAnswers([]);
            setCurrent(0);
            setSelected(null);
            setConfirmed(false);
            setPhase("quiz");
            return;
          }
        }
      } catch (unfinishedError) {
        if (unfinishedAttemptFound) {
          setErrMsg(unfinishedError instanceof Error ? unfinishedError.message : "Your unfinished quiz could not be recovered safely. Retry while online.");
          setPhase("error");
          return;
        }
        // A failed lookup must not hide the option to use a downloaded quiz.
        setSubmissionError(unfinishedError instanceof Error ? unfinishedError.message : "Could not check for an unfinished quiz.");
      }

      // A previously downloaded quiz is a complete local practice resource.
      // Try it both when the browser reports offline and when a request fails:
      // navigator.onLine can remain true on captive or broken connections.
      const startCachedOfflineQuiz = async (): Promise<boolean> => {
        const cachedQuiz = await offlineStorage.getQuiz(lessonId, session.user.id).catch(() => null);
        if (!cachedQuiz?.questions?.length) return false;
        const localQuestions = cachedQuiz.questions.map(question => ({
          id: question.id,
          question: question.question,
          options: question.options,
          correctIndex: question.correctIndex,
          explanation: question.explanation,
        }));
        const attemptId = createQuizAttemptId();
        try {
          await saveQuizAttemptCheckpoint(session.user.id, {
            attemptId,
            lessonId,
            questions: localQuestions,
            answers: [],
            current: 0,
            selected: null,
            confirmed: false,
            offlinePractice: true,
            updatedAt: new Date().toISOString(),
          });
        } catch {
          setSubmissionError("This downloaded quiz could not be saved for recovery on this device.");
          return false;
        }
        quizAttemptIdRef.current = attemptId;
        setQuestions(localQuestions);
        setAnswers([]);
        setCurrent(0);
        setSelected(null);
        setConfirmed(false);
        setOfflinePractice(true);
        setPhase("quiz");
        return true;
      };
      if (!navigator.onLine && await startCachedOfflineQuiz()) return;

      // generate quiz
      setPhase("generating");
      try {
        const qr = await fetch("/api/learn/quiz", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
          body: JSON.stringify({ lessonId }),
        });
        const qd = await qr.json();
        if (qd?.questions?.length && typeof qd.attemptId === "string") {
          quizAttemptIdRef.current = qd.attemptId;
          setQuestions(qd.questions);
          try {
            await saveQuizAttemptCheckpoint(session.user.id, {
              attemptId: qd.attemptId, lessonId, questions: qd.questions, answers: [],
              current: 0, selected: null, confirmed: false, updatedAt: new Date().toISOString(),
            });
          } catch {
            setErrMsg("Your quiz was created, but this device could not save its recovery checkpoint. Please retry before answering so your work can be recovered safely.");
            setPhase("error");
            return;
          }
          setPhase("quiz");
          void trackEvent("quiz_started", { source: "lesson_quiz", question_count: qd.questions.length });
        }
        else {
          if (await startCachedOfflineQuiz()) return;
          setErrMsg(qd?.error || "Couldn't generate quiz questions. Please try again.");
          setPhase("error");
        }
      } catch {
        if (await startCachedOfflineQuiz()) return;
        setErrMsg("Something went wrong. No downloaded quiz is available on this device.");
        setPhase("error");
      }
    })();
  }, [lessonId]);

  async function selectAnswer(index: number) {
    if (confirmed || checkpointSavingRef.current || index < 0 || index > 3) return;
    checkpointSavingRef.current = true;
    setCheckpointSaving(true);
    try {
      // Persist the selection immediately, not only after the learner presses
      // Confirm. A refresh or tab close between those actions must recover it.
      const saved = await saveCheckpoint(answers, current, index, false);
      if (saved) setSelected(index);
    } finally {
      checkpointSavingRef.current = false;
      setCheckpointSaving(false);
    }
  }

  async function confirm() {
    if (selected === null || checkpointSavingRef.current || confirmed) return;
    checkpointSavingRef.current = true;
    setCheckpointSaving(true);
    try {
      // Only confirm after IndexedDB has committed the checkpoint. This avoids
      // a force-close racing the write while the UI claims the answer is saved.
      const saved = await saveCheckpoint(answers, current, selected, true);
      if (saved) setConfirmed(true);
    } finally {
      checkpointSavingRef.current = false;
      setCheckpointSaving(false);
    }
  }

  async function next() {
    // Lock progression synchronously before the first asynchronous checkpoint
    // write. This prevents rapid or repeated clicks from advancing the same
    // confirmed answer more than once or racing a later checkpoint write.
    if (selected === null || !confirmed || checkpointSaving || checkpointSavingRef.current || submitting) return;
    checkpointSavingRef.current = true;
    setCheckpointSaving(true);
    try {
      const newAnswers = [...answers, selected];
      if (current < questions.length - 1) {
        const stepSaved = await saveCheckpoint(newAnswers, current + 1, null, false);
        if (!stepSaved) {
          setSubmissionError("This answer could not be saved yet. Try again before moving on.");
          return;
        }
        setSubmissionError("");
        setAnswers(newAnswers);
        setCurrent(c => c + 1);
        setSelected(null);
        setConfirmed(false);
        return;
      }
  
      if (offlinePractice) {
        // Persist the completed answer set before showing results. A force-close
        // after this point must reopen the same results, not restart the quiz.
        const completedSaved = await saveCheckpoint(
          answers,
          current,
          selected,
          true,
          questions,
          true,
        );
        if (!completedSaved) {
          setSubmissionError("Your final answer could not be saved. Keep this screen open and try again.");
          return;
        }
        // The checkpoint stores prior answers plus the final selection separately
        // so its cursor remains valid and can be restored after a restart.
        const currentCheckpoint = await getQuizAttemptCheckpoint(quizUserId, lessonId).catch(() => null);
        if (!currentCheckpoint) {
          setSubmissionError("Your completed quiz could not be confirmed on this device. Please keep this screen open.");
          return;
        }
        const completedAnswers = [...currentCheckpoint.answers, selected];
        const completedCorrect = currentCheckpoint.questions.reduce(
          (count, question, index) => count + (completedAnswers[index] === question.correctIndex ? 1 : 0),
          0,
        );
        try {
          await saveQuizAttemptResult(quizUserId, {
            attemptId: quizAttemptIdRef.current,
            lessonId,
            questions: currentCheckpoint.questions,
            answers: completedAnswers,
            correct: completedCorrect,
            total: currentCheckpoint.questions.length,
            percentage: Math.round((completedCorrect / currentCheckpoint.questions.length) * 100),
            offlinePractice: true,
            completedAt: new Date().toISOString(),
          });
        } catch {
          setSubmissionError("Your completed quiz is saved on this device. The result archive could not be written yet, so keep this result open before starting a retake.");
          return;
        }
        setAnswers(completedAnswers);
        setPhase("results");
        return;
      }
  
      const checkpointSaved = await saveCheckpoint(answers, current, selected, true);
      setSubmissionError(checkpointSaved ? "" : "Local recovery could not be saved. The server will still verify your answers if the connection is available.");
      setSubmitting(true);
      try {
        const verifyReceiptId = getVerifyInterventionReceipt({ userId: quizUserId, subject: lessonSubject, topic: lessonTopic });
        const submitBody = JSON.stringify({ attemptId: quizAttemptIdRef.current, answers: newAnswers, ...(verifyReceiptId ? { verifyInterventionReceiptId: verifyReceiptId } : {}) });
        const sb = createClient();
        const sessionResult = await sb.auth.getSession();
        if (sessionResult.error || !sessionResult.data.session || sessionResult.data.session.user.id !== quizUserId) {
          throw new Error("Your answers are saved on this device. Verified marking could not complete just now. Retry when ready.");
        }
        let submitSession = sessionResult.data.session;
        if (submitSession.expires_at && submitSession.expires_at * 1000 <= Date.now() + 60_000) {
          const refreshed = await sb.auth.refreshSession();
          if (refreshed.error || !refreshed.data.session || refreshed.data.session.user.id !== quizUserId) {
            throw new Error("Your answers are saved on this device. Verified marking is temporarily unavailable. Retry when ready.");
          }
          submitSession = refreshed.data.session;
        }
        setToken(submitSession.access_token);
        const sendSubmission = (accessToken: string) => fetch("/api/learn/quiz/submit", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
          body: submitBody,
        });
        let response = await sendSubmission(submitSession.access_token);
        if (response.status === 401) {
          const refreshed = await sb.auth.refreshSession();
          if (refreshed.error || !refreshed.data.session || refreshed.data.session.user.id !== quizUserId) {
            throw new Error("Your answers are saved on this device. Verified marking could not complete just now. Retry when ready.");
          }
          submitSession = refreshed.data.session;
          setToken(submitSession.access_token);
          response = await sendSubmission(submitSession.access_token);
        }
        const result = await response.json();
        if (!response.ok) throw new Error(result?.error || "Could not verify this quiz. Please retry.");
        if (verifyReceiptId && result.verifyInterventionLinked === true) clearVerifyInterventionReceipt(quizUserId, verifyReceiptId);
        await applyVerifiedResult(result, questions, newAnswers, quizUserId, lessonSubject, lessonTopic);
        if (reviewSessionIdRef.current) {
          try { sessionStorage.removeItem("shadecode:cortex:active-review:v1"); } catch {}
        }
      } catch (error) {
        setSubmissionError(error instanceof Error ? error.message : "Could not verify this quiz. Please retry.");
      } finally {
        setSubmitting(false);
      }
    }
    } finally {
      checkpointSavingRef.current = false;
      setCheckpointSaving(false);
    }
  }

  async function restart() {
    if (submitting) return;
    setSubmissionError("");
    setSubmitting(true);
    try {
      // Keep the completed attempt checkpoint until a replacement attempt has been
      // durably saved. Archive the visible result before the active checkpoint is
      // replaced by a fresh retake. Repeating this write is idempotent.
      const resultCorrect = questions.reduce(
        (count, question, index) => count + (answers[index] === question.correctIndex ? 1 : 0),
        0,
      );
      await saveQuizAttemptResult(quizUserId, {
        attemptId: quizAttemptIdRef.current,
        lessonId,
        questions,
        answers,
        correct: resultCorrect,
        total: questions.length,
        percentage: questions.length ? Math.round((resultCorrect / questions.length) * 100) : 0,
        offlinePractice,
        completedAt: new Date().toISOString(),
      });
      // A device-local attempt can be retaken without restoring a Supabase
      // session. Reuse the downloaded question set and persist the new attempt
      // before replacing the result currently on screen.
      let verifiedSessionAvailable = false;
      try {
        const supabase = createClient();
        const sessionCheck = await supabase.auth.getSession();
        let candidate = sessionCheck.data.session;
        if (candidate?.expires_at && candidate.expires_at * 1000 <= Date.now() + 60_000) {
          const refreshed = await supabase.auth.refreshSession();
          candidate = refreshed.error ? null : refreshed.data.session;
        }
        verifiedSessionAvailable = Boolean(
          !sessionCheck.error && candidate && candidate.user.id === quizUserId
        );
      } catch {
        verifiedSessionAvailable = false;
      }
      if (offlinePractice || !verifiedSessionAvailable) {
        const cachedQuiz = await offlineStorage.getQuiz(lessonId, quizUserId).catch(() => null);
        const retakeQuestions = cachedQuiz?.questions?.length
          ? cachedQuiz.questions.map((question) => ({
              id: question.id,
              question: question.question,
              options: question.options,
              correctIndex: question.correctIndex,
              explanation: question.explanation,
            }))
          : questions;
        if (!retakeQuestions.length || !retakeQuestions.every((question) => Number.isInteger(question.correctIndex))) {
          throw new Error("A downloaded quiz with its answer key is required for a local retake. Your previous result is still saved.");
        }
        const attemptId = createQuizAttemptId();
        await saveQuizAttemptCheckpoint(quizUserId, {
          attemptId, lessonId, questions: retakeQuestions, answers: [],
          current: 0, selected: null, confirmed: false,
          offlinePractice: true, updatedAt: new Date().toISOString(),
        });
        quizAttemptIdRef.current = attemptId;
        setQuestions(retakeQuestions);
        setCurrent(0);
        setSelected(null);
        setAnswers([]);
        setConfirmed(false);
        setOfflinePractice(true);
        setPhase("quiz");
        return;
      }

      // Cloud verification and cloud-generated retakes require a verified
      // session. Local practice and its recovery path do not.
      const sb = createClient();
      const sessionResult = await sb.auth.getSession();
      if (sessionResult.error || !sessionResult.data.session) {
        throw new Error("Your previous result is saved. A fresh verified attempt could not start just now. Retry when ready.");
      }
      let freshSession = sessionResult.data.session;
      if (freshSession.expires_at && freshSession.expires_at * 1000 <= Date.now() + 60_000) {
        const refreshed = await sb.auth.refreshSession();
        if (refreshed.error || !refreshed.data.session) {
          throw new Error("Your previous result is saved. A fresh verified attempt is temporarily unavailable. Retry when ready.");
        }
        freshSession = refreshed.data.session;
      }
      setToken(freshSession.access_token);

      const response = await fetch("/api/learn/quiz", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${freshSession.access_token}` },
        body: JSON.stringify({ lessonId }),
      });
      const data = await response.json();
      if (!response.ok || !data?.questions?.length || typeof data.attemptId !== "string") {
        throw new Error(data?.error || "Could not start a fresh quiz attempt.");
      }

      // Write the new attempt before changing the visible result or replacing
      // the previous local checkpoint. Never clear a good checkpoint first.
      await saveQuizAttemptCheckpoint(quizUserId, {
        attemptId: data.attemptId, lessonId, questions: data.questions, answers: [],
        current: 0, selected: null, confirmed: false, updatedAt: new Date().toISOString(),
      });
      quizAttemptIdRef.current = data.attemptId;
      setQuestions(data.questions);
      setCurrent(0);
      setSelected(null);
      setAnswers([]);
      setConfirmed(false);
      setOfflinePractice(false);
      setPhase("quiz");
      void trackEvent("quiz_started", { source: "lesson_quiz_retry", question_count: data.questions.length });
    } catch (error) {
      setSubmissionError(error instanceof Error ? error.message : "Could not restart this quiz. Your previous result is still available.");
      setPhase("results");
    } finally {
      setSubmitting(false);
    }
  }

  const q             = questions[current];
  const correctCount  = answers.filter((a, i) => a === questions[i]?.correctIndex).length;
  const pct           = questions.length > 0 ? Math.round((correctCount / questions.length) * 100) : 0;
  const grade         = gradeInfo(pct);
  const earnedXP      = xpForScore(correctCount, questions.length);

  // ── Shared presentation ───────────────────────────────────────────────────
  // Tokens only (no hard-coded palette) so the quiz matches the rest of the app in both themes.
  const backLink = "inline-flex min-h-11 items-center gap-1.5 text-[13px] text-[var(--muted-foreground)] transition-colors hover:text-[var(--foreground)]";
  const eyebrow = "text-[11px] font-bold uppercase tracking-[0.1em] text-[var(--muted-foreground)]";
  const good = "border-[color-mix(in_srgb,var(--success)_30%,transparent)] bg-[var(--success-soft)]";
  const bad = "border-[color-mix(in_srgb,var(--danger)_30%,transparent)] bg-[var(--danger-soft)]";

  // ── Loading / Generating ─────────────────────────────────────────────────

  if (phase === "loading" || phase === "generating") return (
    <div role="status" aria-live="polite" className="flex min-h-screen flex-col items-center justify-center gap-4 bg-[var(--background)]">
      <div className="relative h-14 w-14">
        <div className="absolute inset-0 rounded-full border-[3px] border-[var(--primary-glow)]" />
        <div className="absolute inset-0 animate-spin rounded-full border-[3px] border-transparent border-t-[color:var(--primary)]" />
        <div className="absolute inset-2.5 flex items-center justify-center rounded-full bg-[var(--primary-glow)]">
          <Brain size={18} className="text-[var(--primary)]" aria-hidden="true" />
        </div>
      </div>
      <div className="text-center">
        <p className="text-[15px] font-semibold text-[var(--foreground)]">{phase === "generating" ? "Building your quiz…" : "Loading…"}</p>
        <p className="mt-1 animate-pulse text-xs text-[var(--muted-foreground)]">Analysing lesson content</p>
      </div>
    </div>
  );

  // ── Error ────────────────────────────────────────────────────────────────

  if (phase === "error") return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-[var(--background)] p-6">
      <p role="alert" className="text-center text-sm text-[var(--danger)]">{errMsg}</p>
      <Link href={`/learn/${lessonId}`} className="ssc-button ssc-button-secondary">← Back to lesson</Link>
    </div>
  );

  // ── Results ──────────────────────────────────────────────────────────────

  if (phase === "results") return (
    <div className="min-h-screen bg-[var(--background)] text-[var(--foreground)]">
      <div className="mx-auto max-w-[680px] px-4 pb-16 pt-6 sm:pt-8">

        <Link href={`/learn/${lessonId}`} className={`${backLink} mb-5`}>
          <ArrowLeft size={14} aria-hidden="true" /> Back to lesson
        </Link>

        {submissionError && (
          <div role="alert" className="mb-5 rounded-xl border border-[var(--danger)]/30 bg-[var(--danger-soft)] px-4 py-3">
            <p className="text-sm font-semibold text-[var(--danger)]">Retake could not start</p>
            <p className="mt-1 text-sm text-[var(--muted-foreground)]">{submissionError}</p>
            <p className="mt-2 text-xs text-[var(--muted-foreground)]">Your previous result is still saved. You can retry without losing it.</p>
          </div>
        )}

        {/* Score hero */}
        <div className="relative mb-6 animate-[ssc-page-in_400ms_ease_both] overflow-hidden rounded-[22px] border border-[var(--card-border)] bg-[var(--card)] px-6 py-9 text-center">
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_60%_0%,var(--primary-glow),transparent_60%)]" />
          <div className="relative">
            <div className={`mx-auto mb-4 flex h-[68px] w-[68px] items-center justify-center rounded-full border-2 ${pct >= 80 ? "border-[color-mix(in_srgb,var(--warning)_40%,transparent)] bg-[color-mix(in_srgb,var(--warning)_15%,transparent)] text-[var(--warning)]" : "border-[color-mix(in_srgb,var(--primary)_40%,transparent)] bg-[var(--primary-glow)] text-[var(--primary)]"}`}>
              <Trophy size={30} aria-hidden="true" />
            </div>
            <p className={`${eyebrow} mb-1`}>Quiz Complete</p>
            <h1 className="mb-1 text-5xl font-black leading-none sm:text-[52px]" style={{ color: grade.color }}>{pct}%</h1>
            <p className="mb-6 text-lg font-bold">{grade.label}</p>

            <div className="flex justify-center gap-6">
              {[
                { val: `${correctCount}/${questions.length}`, label: "Correct",   color: "var(--success)" },
                { val: `+${earnedXP}`,                        label: "XP Earned", color: "var(--warning)" },
                { val: `${questions.length - correctCount}`,  label: "Missed",    color: "var(--danger)" },
              ].map((stat) => (
                <div key={stat.label} className="text-center">
                  <p className="text-2xl font-extrabold leading-none" style={{ color: stat.color }}>{stat.val}</p>
                  <p className="mt-1 text-xs text-[var(--muted-foreground)]">{stat.label}</p>
                </div>
              ))}
            </div>
          </div>
        </div>

        {offlinePractice && (
          <p className="mb-5 rounded-xl border border-[var(--card-border)] bg-[var(--card)] px-4 py-3 text-sm text-[var(--muted-foreground)]">
            Offline practice result. Marked on this device and not submitted for server verification.
          </p>
        )}
        {!offlinePractice && <ShareQuizResult
          attemptId={quizAttemptIdRef.current}
          subject={lessonSubject}
          correct={correctCount}
          total={questions.length}
          percentage={pct}
          grade={gradeForPercentage(pct)}
        />}

        {/* Per-question breakdown */}
        <h2 className={`${eyebrow} mb-3`}>Question Breakdown</h2>
        <div className="mb-7 flex flex-col gap-3">
          {questions.map((question, i) => {
            const userAns   = answers[i];
            const isCorrect = userAns === question.correctIndex;
            return (
              <div key={question.id} className={`animate-[ssc-page-in_300ms_ease_both] rounded-2xl border p-4 ${isCorrect ? good : bad}`} style={{ animationDelay: `${i * 0.07}s` }}>
                <div className="mb-3 flex items-start gap-2.5">
                  {isCorrect
                    ? <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-[var(--success)]" aria-label="Correct" />
                    : <XCircle size={16} className="mt-0.5 shrink-0 text-[var(--danger)]" aria-label="Incorrect" />}
                  <p className="text-sm font-semibold leading-normal">Q{i + 1}. {question.question}</p>
                </div>

                <div className="mb-3 flex flex-col gap-1.5 pl-[26px]">
                  <div className="flex items-baseline gap-2">
                    <span className="min-w-16 text-[11px] font-bold uppercase tracking-[0.06em] text-[var(--muted-foreground)]">Your ans:</span>
                    <span className={`text-[13px] font-semibold ${isCorrect ? "text-[var(--success)]" : "text-[var(--danger)]"}`}>{userAns === undefined ? "No answer" : question.options[userAns] ?? "No answer"}</span>
                  </div>
                  {!isCorrect && (
                    <div className="flex items-baseline gap-2">
                      <span className="min-w-16 text-[11px] font-bold uppercase tracking-[0.06em] text-[var(--muted-foreground)]">Correct:</span>
                      <span className="text-[13px] font-semibold text-[var(--success)]">{question.correctIndex === undefined ? "Not available" : question.options[question.correctIndex] ?? "Not available"}</span>
                    </div>
                  )}
                </div>

                <div className="ml-[26px] rounded-[10px] bg-[var(--surface-2)] px-3.5 py-2.5">
                  <p className="mb-1 text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--muted-foreground)]">Explanation</p>
                  <p className="text-[13px] leading-relaxed text-[var(--muted-foreground)]">{question.explanation}</p>
                </div>
              </div>
            );
          })}
        </div>

        {/* Saved attempts */}
        <section aria-labelledby="quiz-attempt-history" className="mb-7 rounded-2xl border border-[var(--card-border)] bg-[var(--card)] p-4">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 id="quiz-attempt-history" className="text-sm font-bold">Your attempts</h2>
            <span className="text-xs text-[var(--muted-foreground)]">{attemptHistory.length} saved</span>
          </div>
          {attemptHistory.length === 0 ? (
            <p className="text-sm text-[var(--muted-foreground)]">Completed attempts stay on this device. Verified attempts also sync to your account.</p>
          ) : (
            <ol className="flex flex-col divide-y divide-[var(--card-border)]">
              {attemptHistory.map((attempt, index) => (
                <li key={attempt.attemptId} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold">{index === 0 ? "Most recent attempt" : `Attempt ${attemptHistory.length - index}`}</p>
                    <p className="mt-0.5 text-xs text-[var(--muted-foreground)]">
                      {new Date(attempt.completedAt).toLocaleString()} · {attempt.correct}/{attempt.total} correct
                      {attempt.verified ? " · Verified" : attempt.offlinePractice ? " · Device practice" : " · Saved on this device"}
                    </p>
                  </div>
                  <span className="shrink-0 text-lg font-extrabold tabular-nums" style={{ color: gradeInfo(attempt.percentage).color }}>{attempt.percentage}%</span>
                </li>
              ))}
            </ol>
          )}
        </section>

        {/* Actions */}
        <div className="flex gap-2.5">
          <button type="button" onClick={restart} disabled={submitting} className="ssc-button ssc-button-secondary min-h-12 flex-1 font-semibold disabled:opacity-60">
            <RotateCcw size={16} aria-hidden="true" /> Retake
          </button>
          <Link href={`/learn/${lessonId}`} className="ssc-button min-h-12 flex-1 font-semibold">
            Back to Lesson <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </div>
      </div>
    </div>
  );

  // ── Quiz ─────────────────────────────────────────────────────────────────

  if (!q) return null;
  const isCorrectAnswer = confirmed && q.correctIndex !== undefined && selected === q.correctIndex;
  const progressPct     = (current / questions.length) * 100;

  return (
    <div className="min-h-screen bg-[var(--background)] text-[var(--foreground)]">

      {/* Sticky progress header */}
      <div className="sticky top-0 z-10 border-b border-[var(--card-border)] bg-[var(--background)] px-4 py-3.5">
        <div className="mx-auto max-w-[680px]">
          <div className="mb-2 flex items-center justify-between">
            <Link href={`/learn/${lessonId}`} className={backLink}>
              <ArrowLeft size={14} aria-hidden="true" /> Lesson
            </Link>
            <div className="flex items-center gap-1.5 text-[var(--muted-foreground)]">
              <Sparkles size={14} className="text-[var(--primary)]" aria-hidden="true" />
              <span className="text-[13px] font-semibold">{current + 1} / {questions.length}</span>
            </div>
          </div>
          <div role="progressbar" aria-label="Quiz progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progressPct)} className="h-1 overflow-hidden rounded-full bg-[var(--surface-2)]">
            <div className="h-full rounded-full bg-[var(--primary)] transition-[width] duration-[400ms]" style={{ width: `${progressPct}%` }} />
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-[680px] px-4 pb-12 pt-7">
        <div key={current} className="animate-[ssc-page-in_250ms_ease_both]">

          {/* Question */}
          <div className="mb-6">
            <p className={`${eyebrow} mb-2.5`}>Question {current + 1}</p>
            <h1 className="text-lg font-bold leading-relaxed">{q.question}</h1>
          </div>

          {/* Options */}
          <div role="radiogroup" aria-label="Answer options" className="mb-5 flex flex-col gap-2.5">
            {q.options.map((opt, i) => {
              const isRight = confirmed && i === q.correctIndex;
              const isWrong = confirmed && q.correctIndex !== undefined && i === selected && selected !== q.correctIndex;
              const tone = isRight
                ? "border-[color-mix(in_srgb,var(--success)_45%,transparent)] bg-[var(--success-soft)] text-[var(--success)]"
                : isWrong
                  ? "border-[color-mix(in_srgb,var(--danger)_45%,transparent)] bg-[var(--danger-soft)] text-[var(--danger)]"
                  : selected === i
                    ? "border-[color-mix(in_srgb,var(--primary)_55%,transparent)] bg-[var(--primary-glow)] text-[var(--primary)]"
                    : "border-[var(--card-border)] bg-[var(--surface-2)] text-[var(--muted-foreground)] enabled:hover:border-[color-mix(in_srgb,var(--primary)_40%,transparent)] enabled:hover:bg-[var(--primary-glow)]";
              return (
                <button
                  key={i}
                  type="button"
                  role="radio"
                  aria-checked={selected === i}
                  disabled={confirmed || checkpointSaving}
                  onClick={() => void selectAnswer(i)}
                  className={`flex min-h-[52px] w-full animate-[ssc-page-in_200ms_ease_both] items-center gap-3.5 rounded-[14px] border px-4 py-3.5 text-left transition-colors enabled:cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--primary)] ${tone}`}
                  style={{ animationDelay: `${i * 0.05}s` }}
                >
                  <span aria-hidden="true" className="grid h-[30px] w-[30px] shrink-0 place-items-center rounded-full border border-current text-xs font-bold">{["A", "B", "C", "D"][i]}</span>
                  <span className={`text-sm leading-normal ${selected === i || isRight ? "font-semibold" : "font-normal"}`}>{opt}</span>
                  {isRight && <CheckCircle2 size={16} className="ml-auto shrink-0" aria-label="Correct answer" />}
                  {isWrong && <XCircle size={16} className="ml-auto shrink-0" aria-label="Your answer, incorrect" />}
                </button>
              );
            })}
          </div>

          {/* Explanation after confirm */}
          {confirmed && (
            <div role="status" aria-live="polite" className={`mb-5 animate-[ssc-page-in_200ms_ease_both] rounded-[14px] border px-4 py-3.5 ${q.correctIndex === undefined ? "border-[var(--card-border)] bg-[var(--surface-2)]" : isCorrectAnswer ? good : bad}`}>
              <p className={`mb-1.5 text-[11px] font-bold uppercase tracking-[0.08em] ${q.correctIndex === undefined ? "text-[var(--muted-foreground)]" : isCorrectAnswer ? "text-[var(--success)]" : "text-[var(--danger)]"}`}>
                {q.correctIndex === undefined ? "Answer saved" : isCorrectAnswer ? "✓ Correct!" : "✗ Incorrect"}
              </p>
              <p className="text-sm leading-relaxed text-[var(--muted-foreground)]">{q.correctIndex === undefined ? "Your selection is saved. Correctness will be checked securely when you submit the quiz." : q.explanation}</p>
            </div>
          )}

          {/* Action button */}
          {submissionError && <p role="alert" className="mb-3 text-sm text-[var(--danger)]">{submissionError}</p>}
          {!confirmed ? (
            <button type="button" onClick={() => void confirm()} disabled={selected === null || checkpointSaving} className="ssc-button min-h-12 w-full font-bold">
              {checkpointSaving ? "Saving locally…" : "Confirm Answer"}
            </button>
          ) : (
            <button type="button" onClick={next} disabled={!confirmed || checkpointSaving || submitting} aria-busy={checkpointSaving || submitting} className="ssc-button min-h-12 w-full font-bold disabled:opacity-70">
              {submitting ? "Verifying your answers…" : current < questions.length - 1 ? "Next Question" : "Verify & See Results"} {!submitting && <ArrowRight size={16} aria-hidden="true" />}
            </button>
          )}

          {/* Progress dots (decorative: the progressbar above carries the semantics) */}
          <div aria-hidden="true" className="mt-6 flex justify-center gap-1.5">
            {questions.map((_, i) => {
              const dot = i < answers.length
                ? "bg-[var(--primary)]"
                : i === current ? "bg-[var(--primary)]" : "bg-[var(--card-border)]";
              return <div key={i} className={`h-2 rounded-full transition-all duration-300 ${i === current ? "w-[22px]" : "w-2"} ${dot}`} />;
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
