"use client";

import "katex/dist/katex.min.css";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AlertTriangle, ArrowLeft, ArrowRight, BookOpen, Calculator, Check, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, Clock3, CloudOff, Flag, FlagOff, FileText, Grid2X2, Lightbulb, Loader2, Menu, MoreHorizontal, Paperclip, Pencil, RotateCcw, Save, Wifi, X, Zap } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { ShadecodeFeatureIcon } from "@/components/brand/ShadecodeFeatureIcon";
import { fetchWithTimeout, FetchTimeoutError } from "@/lib/async/fetchWithTimeout";
import { withTimeout } from "@/lib/async/withTimeout";
import { useCortexVerify } from "@/hooks/useCortexVerify";
import StudyCanvas from "@/components/studyspace/StudyCanvas";
import { createStudySession, deleteStudySession, getStudySession, saveStudySession } from "@/lib/studyspace/session";
import { saveWorkObject } from "@/lib/studyspace/store";
import type { StudySpaceMode } from "@/lib/studyspace/types";
import { buildGuaranteedExam } from "@/lib/exam/guaranteedExam";
import ExamSourceNotice from "./ExamSourceNotice";
import TeacherVerifiedBadge from "@/components/learn/TeacherVerifiedBadge";
import { submitExamOffline } from "@/lib/local-first/exam-submission";
import { saveServerMarkedExamResult } from "@/lib/local-first/exam-submission-queue";
import { deleteExamPaperBlob } from "@/lib/local-first/exam-paper-blob";
import { deleteExamAttempt, getExamAttempt, getLatestActiveExamAttempt, saveExamAttempt, type LocalExamAttempt } from "@/lib/local-first/exam-attempt";
import { getLatestLocalExamResult } from "@/lib/local-first/exam-result";
import { sanitizeQuestions } from "@/lib/challenge/questions";
import ChallengeFriend from "./ChallengeFriend";
import { renderMath as math } from "@/lib/exam/mathText";
import { expectedPaperLength, isValidGeneratedPaper } from "@/lib/exam/paperValidation";
import { builtInCapacity } from "@/lib/exam/guaranteedExam";
import { trackEvent } from "@/lib/traction/client";
import { buildOfflineVerifyRubric } from "@/lib/cortex/verify/offline-question-adapter";
import { restoreExamSeconds } from "@/lib/exam/remainingTime";
import ExamCalculator from "./ExamCalculator";
import ExamPaperViewer from "./ExamPaperViewer";
import ExamAnswerBooklet from "./ExamAnswerBooklet";
import ExamReconstructedPaper from "./ExamReconstructedPaper";

export type ExamQuestion = { id: number; type: "multiple_choice" | "short_answer" | "structured" | "essay"; question: string; options?: string[]; correctOptionIndex?: number; marks: number; topic: string; modelAnswer?: string; markingCriteria?: string; numeric?: import("@/lib/exam/engine/numeric").NumericSpec; syllabusIdentity?: import("@/lib/cortex/verify/marking-resource").MarkingResourceEvidence["syllabusIdentity"]; offlineMarking?: { version: 1; criteria: Array<{ id: string; description: string; marks: number; acceptedAnswers: string[] }>; source: import("@/lib/cortex/verify/marking-resource").MarkingResourceEvidence; reviewerId: string; reviewedAt: string; limitations: string[] } };
export type ExamResult = { questionId: number; score: number; maxScore: number; correct: boolean; feedback: string; modelAnswer: string; topic: string };
export type ExamResults = { subject?: string; topic?: string; totalScore: number; maxScore: number; percentage: number; grade: string; weakAreas: string[]; strongAreas: string[]; cortexInsight: string; results: ExamResult[]; timeTaken: number; evidenceRecorded?: boolean; paperProvenanceVerified?: boolean; evidenceReason?: string };
type Answer = { questionId: number; answer: string; timeSpent: number };
type Props = { initialSubject?: string; initialTopic?: string; initialDifficulty?: number; initialQuestionCount?: number; initialPaperId?: string; onExit?: () => void; onFinished?: (result: ExamResults) => void; frozenQuestions?: ExamQuestion[]; serverMarkChallengeId?: string };

const LEVELS = [{ label: "O-Level", api: "easy" as const, curriculum: "O-Level standard", accent: "var(--brand-cyan)" }, { label: "A-Level", api: "medium" as const, curriculum: "A-Level standard", accent: "var(--brand-blue)" }, { label: "University", api: "hard" as const, curriculum: "university entrance standard", accent: "var(--brand-violet)" }];
const SUBJECTS = ["Mathematics", "Physics", "Chemistry", "Biology", "Computer Science", "English", "Geography", "History", "Economics", "Accounting", "Business Studies", "Other"];
const COUNTS = [5, 10, 15, 20];
const KEY = "shadecode-exam-workspace";

function removeLocalExamSnapshot(userId: string) {
  if (!userId) return;
  try {
    localStorage.removeItem(`${KEY}:${userId}`);
  } catch {
    // The submitted result must remain successful even if browser storage is blocked.
  }
}

function grade(p: number) { return p >= 90 ? "A*" : p >= 80 ? "A" : p >= 70 ? "B" : p >= 60 ? "C" : p >= 50 ? "D" : p >= 40 ? "E" : "U"; }
function time(s: number) { const n = Math.max(0, Math.floor(s)); const h = Math.floor(n / 3600); const m = Math.floor((n % 3600) / 60); const sec = n % 60; return h ? `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}` : `${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`; }
function id() { return `${Date.now()}-${crypto.randomUUID?.() ?? Math.random().toString(36).slice(2)}`; }
function challengeSubmissionId(challengeId: string): string {
  const key = `shadecode:challenge-submission:v1:${challengeId}`;
  try {
    const existing = sessionStorage.getItem(key);
    if (existing && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(existing)) return existing;
    const next = crypto.randomUUID();
    sessionStorage.setItem(key, next);
    return next;
  } catch {
    return crypto.randomUUID();
  }
}
function formulas(subject: string) { const s = subject.toLowerCase(); if (s.includes("math")) return ["a² + b² = c²", "ax² + bx + c = 0", "sin²θ + cos²θ = 1", "gradient = Δy / Δx"]; if (s.includes("physics")) return ["v = u + at", "s = ut + ½at²", "F = ma", "p = mv", "V = IR"]; if (s.includes("chem")) return ["n = m/M", "c = n/V", "PV = nRT", "pH = −log₁₀[H⁺]"]; if (s.includes("computer")) return ["T(n) = O(n)", "binary search: O(log n)", "1 byte = 8 bits"]; return ["State definitions precisely.", "Show method where marks depend on it.", "Check units, assumptions and final statements."]; }

export default function ExamWorkspace({ initialSubject = "", initialTopic = "", initialDifficulty = 1, initialQuestionCount = 10, initialPaperId, onExit, onFinished, frozenQuestions, serverMarkChallengeId }: Props) {
  const [subject, setSubject] = useState(initialSubject), [topic, setTopic] = useState(initialTopic), [level, setLevel] = useState(Math.max(0, Math.min(2, initialDifficulty))), [count, setCount] = useState(initialQuestionCount);
  // Offer only sizes the built-in content can fill for this subject and topic, so the student never meets an
  // "incomplete paper" error for a choice the screen allowed. AI-backed topics keep every size.
  const capacity = useMemo(() => builtInCapacity(subject, topic, LEVELS[level].api), [subject, topic, level]);
  const countOptions = useMemo(() => {
    if (capacity === null) return COUNTS;
    const fits = COUNTS.filter((n) => n <= capacity);
    const withAll = capacity >= 5 && capacity < 20 && !COUNTS.includes(capacity) ? [...fits, capacity] : fits;
    return withAll.length ? withAll : [Math.max(1, capacity)];
  }, [capacity]);
  useEffect(() => { if (!countOptions.includes(count)) setCount(countOptions[countOptions.length - 1]); }, [countOptions, count]);
  const levelChosen = useRef(false);
  // The profile can finish loading after this screen mounts. Follow it until the learner picks a level.
  useEffect(() => { if (!levelChosen.current) setLevel(Math.max(0, Math.min(2, initialDifficulty))); }, [initialDifficulty]);
  const [questions, setQuestions] = useState<ExamQuestion[]>([]), [answers, setAnswers] = useState<Answer[]>([]), [current, setCurrent] = useState(0), [seconds, setSeconds] = useState(0), [totalSeconds, setTotalSeconds] = useState(0), [startedAt, setStartedAt] = useState(0);
  const [mode, setMode] = useState<"setup" | "exam" | "marking" | "results">("setup"), [generating, setGenerating] = useState(false), [error, setError] = useState<string | null>(null), [userId, setUserId] = useState(""), [online, setOnline] = useState(true), [savedAt, setSavedAt] = useState<number | null>(null), [saveError, setSaveError] = useState<string | null>(null);
  const [flags, setFlags] = useState<number[]>([]), [panel, setPanel] = useState<"canvas" | "paper" | "answer-booklet" | "calculator" | "formulae" | "hint" | "upload">("canvas"), [canvasOpen, setCanvasOpen] = useState(true), [mobileNav, setMobileNav] = useState(false), [more, setMore] = useState(false), [confirmSubmit, setConfirmSubmit] = useState(false);
  const [hint, setHint] = useState<string | null>(null), [hintLoading, setHintLoading] = useState(false), [attachment, setAttachment] = useState<string | null>(null), [resumeId, setResumeId] = useState<string | null>(null), [results, setResults] = useState<ExamResults | null>(null);
  const [recentResult, setRecentResult] = useState<Awaited<ReturnType<typeof getLatestLocalExamResult>>>(null);
  const [paperProof, setPaperProof] = useState<string | null>(null);
  const [cataloguePaperFile, setCataloguePaperFile] = useState<File | null>(null);
  const [cataloguePaperLoading, setCataloguePaperLoading] = useState(false);
  const cataloguePaperLoadedRef = useRef<string | null>(null);
  const [paperSourceRecord, setPaperSourceRecord] = useState<LocalExamAttempt["paperSource"]>();
  const [paperFormat, setPaperFormat] = useState<"digital" | "original">("digital");
  const [paperAnnotations, setPaperAnnotations] = useState<NonNullable<LocalExamAttempt["paperAnnotations"]>>([]);
  useEffect(() => { if (paperSourceRecord) setPaperFormat("original"); }, [paperSourceRecord]);
  const [answerBooklet, setAnswerBooklet] = useState<NonNullable<LocalExamAttempt["answerBooklet"]>>([]);
  const [fallbackReason, setFallbackReason] = useState<string | null>(null);
  const [paperSubjectId, setPaperSubjectId] = useState<string | null>(null);
  const workId = useRef<string | null>(null), challengeSubmissionIdRef = useRef<string | null>(null), answersRef = useRef(answers), questionsRef = useRef(questions), currentRef = useRef(current), secondsRef = useRef(seconds), totalRef = useRef(totalSeconds), canvasRef = useRef(""), fileRef = useRef<HTMLInputElement>(null), submitRef = useRef(false);
  const { help, check } = useCortexVerify();
  useEffect(() => { answersRef.current = answers; }, [answers]); useEffect(() => { questionsRef.current = questions; }, [questions]); useEffect(() => { currentRef.current = current; }, [current]); useEffect(() => { secondsRef.current = seconds; }, [seconds]); useEffect(() => { totalRef.current = totalSeconds; }, [totalSeconds]);
  useEffect(() => { const f = () => setOnline(navigator.onLine); f(); addEventListener("online", f); addEventListener("offline", f); return () => { removeEventListener("online", f); removeEventListener("offline", f); }; }, []);
  useEffect(() => { (async () => { const { data } = await createClient().auth.getSession(); if (data.session?.user) setUserId(data.session.user.id); })(); }, []);
  useEffect(() => {
    if (!initialPaperId || mode !== "exam" || cataloguePaperLoadedRef.current === initialPaperId) return;
    let cancelled = false;
    cataloguePaperLoadedRef.current = initialPaperId;
    setCataloguePaperLoading(true);
    void (async () => {
      try {
        const response = await fetch(`/api/exam-hub/papers/${encodeURIComponent(initialPaperId)}`);
        if (!response.ok) throw new Error("This catalogue paper is unavailable. You can still open a PDF from your device.");
        const payload = await response.json() as { paper?: { file_path?: string; kind?: string; paper_number?: number; year?: number }; signedUrl?: string };
        if (!payload.paper || payload.paper.kind !== "qp" || !payload.signedUrl) throw new Error("Choose a question paper (QP), not a mark scheme or insert.");
        const pdfResponse = await fetch(payload.signedUrl);
        if (!pdfResponse.ok) throw new Error("The paper PDF could not be downloaded. Try again or open a PDF from your device.");
        const blob = await pdfResponse.blob();
        if (blob.size > 40 * 1024 * 1024) throw new Error("This paper exceeds the 40 MB exam-room limit.");
        const file = new File([blob], `Exam-paper-${payload.paper.paper_number ?? "QP"}-${payload.paper.year ?? ""}.pdf`, { type: "application/pdf" });
        if (!cancelled) { setCataloguePaperFile(file); setPanel("paper"); setPaperFormat("original"); }
      } catch (cause) {
        if (!cancelled) { setError(cause instanceof Error ? cause.message : "The catalogue paper could not be opened."); cataloguePaperLoadedRef.current = null; }
      } finally { if (!cancelled) setCataloguePaperLoading(false); }
    })();
    return () => { cancelled = true; };
  }, [initialPaperId, mode]);

  useEffect(() => { if (!userId || mode !== "setup") return; let alive = true; const findActiveAttempt = async () => { let saved: { workId: string; questions: ExamQuestion[] } | null = null; try { const raw = localStorage.getItem(`${KEY}:${userId}`); if (raw) saved = JSON.parse(raw) as { workId: string; questions: ExamQuestion[] }; } catch { /* IndexedDB is the fallback when localStorage is unavailable or malformed. */ } if (!saved?.questions?.length) { try { const attempt = await getLatestActiveExamAttempt(userId); if (attempt) saved = { workId: attempt.attemptId, questions: attempt.questions as unknown as ExamQuestion[] }; } catch {} } if (!alive || !saved?.questions?.length) return; const session = await getStudySession(saved.workId).catch(() => undefined); if (alive && (!session || session.status === "active" || session.status === "paused")) setResumeId(saved.workId); }; void findActiveAttempt(); return () => { alive = false; }; }, [mode, userId]);
  useEffect(() => { if (!userId || mode !== "setup") return; let alive = true; void getLatestLocalExamResult(userId).then((record) => { if (alive) setRecentResult(record); }).catch(() => undefined); return () => { alive = false; }; }, [mode, userId]);
  const persist = useCallback(async () => { if (!workId.current || !questionsRef.current.length || !userId) return; setSavedAt(null); setSaveError(null); const payload = { questions: questionsRef.current, answers: answersRef.current, current: currentRef.current, seconds: secondsRef.current, totalSeconds: totalRef.current, startedAt, flags, canvas: canvasRef.current, paperProof, paperSubjectId, paperMode: paperSourceRecord ? "original-paper" as const : "reconstructed-paper" as const, paperSource: paperSourceRecord, paperAnnotations, answerBooklet }; try { try { localStorage.setItem(`${KEY}:${userId}`, JSON.stringify({ ...payload, workId: workId.current, subject, topic, level, count, updatedAt: new Date().toISOString() })); } catch { /* IndexedDB remains the durable recovery path when localStorage is unavailable. */ } await saveExamAttempt(userId, { attemptId: workId.current, userId, subject, topic, level, count, questions: questionsRef.current as LocalExamAttempt["questions"], answers: answersRef.current, current: currentRef.current, seconds: secondsRef.current, totalSeconds: totalRef.current, startedAt, flags, canvas: canvasRef.current, paperMode: paperSourceRecord ? "original-paper" : "reconstructed-paper", paperSource: paperSourceRecord, paperAnnotations, answerBooklet, paperProof, paperSubjectId, status: "active", updatedAt: new Date().toISOString() }); await saveWorkObject({ id: workId.current, mode: "exam" as StudySpaceMode, status: "draft", subject, topic: topic || undefined, prompt: `${subject} exam`, response: JSON.stringify(payload), working: canvasRef.current || undefined, createdAt: new Date(startedAt || Date.now()).toISOString(), updatedAt: new Date().toISOString() }); const session = await getStudySession(workId.current); await saveStudySession(session ? { ...session, updatedAt: new Date().toISOString(), remainingMs: secondsRef.current * 1000 } : createStudySession(workId.current, "exam", secondsRef.current * 1000)); setSavedAt(Date.now()); } catch { setSavedAt(null); setSaveError("Your latest changes could not be confirmed as saved. Keep this exam open and try again."); } }, [answerBooklet, count, flags, level, paperAnnotations, paperProof, paperSourceRecord, paperSubjectId, setSaveError, startedAt, subject, topic, userId]);
  useEffect(() => { if (mode !== "exam") return; const t = setTimeout(() => void persist(), 180); return () => clearTimeout(t); }, [answers, current, flags, mode, persist, seconds]);
  useEffect(() => { if (mode !== "exam") return; const timer = setInterval(() => { const next = Math.max(0, secondsRef.current - 1); if (next !== secondsRef.current) { secondsRef.current = next; setSavedAt(null); setSaveError(null); setSeconds(next); } }, 1000); return () => clearInterval(timer); }, [mode]);
  useEffect(() => { if (mode === "exam" && seconds === 0 && totalSeconds > 0) setConfirmSubmit(true); }, [mode, seconds, totalSeconds]);

  // Built-in multiple-choice questions that teachers have verified; AI-generated questions never match, so they never get the badge.
  const [teacherVerified, setTeacherVerified] = useState<Record<number, boolean>>({});
  useEffect(() => {
    const mcqs = questions.filter((item) => item.type === "multiple_choice" && item.options && item.modelAnswer);
    if (!mcqs.length) { setTeacherVerified({}); return; }
    const controller = new AbortController();
    fetch("/api/learn/verified", { method: "POST", headers: { "Content-Type": "application/json" }, signal: controller.signal, body: JSON.stringify({ questions: mcqs.map((item) => ({ question: item.question, options: item.options, answer: item.modelAnswer })) }) })
      .then((response) => (response.ok ? response.json() : null))
      .then((body: { results?: { verified: boolean }[] } | null) => {
        if (!body?.results) return;
        setTeacherVerified(Object.fromEntries(mcqs.map((item, i) => [item.id, body.results![i]?.verified === true])));
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [questions]);
  const q = questions[current], answer = answers.find((a) => a.questionId === q?.id)?.answer ?? "", answered = useMemo(() => new Set(answers.filter((a) => a.answer.trim()).map((a) => a.questionId)), [answers]), progress = questions.length ? Math.round(answered.size / questions.length * 100) : 0, danger = seconds <= Math.max(60, totalSeconds * 0.2), formulasForSubject = useMemo(() => formulas(subject), [subject]), flaggedCount = flags.length;
  const markUnsaved = () => { setSavedAt(null); setSaveError(null); };
  const setAnswer = (value: string) => { if (!q) return; const next = [...answers], index = next.findIndex((a) => a.questionId === q.id), payload = { questionId: q.id, answer: value, timeSpent: 0 }; if (index >= 0) next[index] = payload; else next.push(payload); markUnsaved(); answersRef.current = next; setAnswers(next); };
  const go = (index: number) => { if (questions[index]) { markUnsaved(); currentRef.current = index; setCurrent(index); setHint(null); } };
  const flag = () => { if (!q) return; const next = flags.includes(q.id) ? flags.filter((x) => x !== q.id) : [...flags, q.id]; markUnsaved(); setFlags(next); };

  // Battle mode: both players sit the identical frozen question set instead of generating a new exam.
  const frozenStarted = useRef(false);
  const [savedResultId, setSavedResultId] = useState<string | null>(null);
  // "fallback" = a built-in curated practice set was used because live generation was unavailable.
  const [paperSource, setPaperSource] = useState<"live" | "curated-bank" | "deterministic-engine" | "offline">("live");
  useEffect(() => {
    if (!frozenQuestions?.length || frozenStarted.current || mode !== "setup") return;
    frozenStarted.current = true;
    const total = frozenQuestions.length * 120;
    workId.current = `exam:battle:${id()}`;
    setQuestions(frozenQuestions);
    setAnswers([]);
    setFlags([]);
    setCurrent(0);
    setTotalSeconds(total);
    setSeconds(total);
    setStartedAt(Date.now());
    setMode("exam");
    setPanel("canvas");
  }, [frozenQuestions, mode]);

  const generate = async () => {
    if (!subject || generating) return;
    setGenerating(true);
    setError(null);
    // Funnel telemetry: exam_started only means the setup screen opened, so record the real steps.
    setPaperProof(null);
    setPaperSubjectId(null);
    setPaperSourceRecord(undefined); setPaperFormat("digital");
    setPaperAnnotations([]);
    setAnswerBooklet([]);
    setFallbackReason(null);
    const requestedAt = Date.now();
    const telemetry = { subject, topic: topic || null, level: LEVELS[level].api, questionCount: count };
    void trackEvent("exam_generation_requested", { ...telemetry, online });
    try {
      if (!online) {
        const difficulty = LEVELS[level].api;
        const cleanTopic = topic ? topic.replace(/\s*\([^)]*\)\s*$/i, "").trim() : "";
        const generated = buildGuaranteedExam(subject, cleanTopic, difficulty, count);
        if (!generated) { void trackEvent("exam_generation_failed", { ...telemetry, reason: "offline_no_set" }); setError("You're offline and there's no saved practice set for this topic yet. Reconnect to generate a fresh paper."); return; }
        const fallbackQuestions = generated.questions.map((q, idx) => ({
          id: idx + 1,
          type: q.type,
          question: q.question,
          options: q.options,
          correctOptionIndex: q.correctOptionIndex,
          marks: q.marks,
          topic: q.topic,
          modelAnswer: q.modelAnswer,
          markingCriteria: q.markingCriteria,
          numeric: q.numeric,
          syllabusIdentity: q.syllabusIdentity,
          offlineMarking: q.offlineMarking,
        }));
        if (!isValidGeneratedPaper(fallbackQuestions, expectedPaperLength("offline", fallbackQuestions, count))) {
          setError("The offline practice set failed question validation. Reconnect and try generating a fresh paper.");
          return;
        }
        setPaperSource("offline");
        setPaperProof(null);
        setPaperSubjectId(null);
        const total = fallbackQuestions.length * 120;
        workId.current = `exam:offline:${id()}`;
        void trackEvent("exam_paper_ready", { ...telemetry, source: "offline", ms: Date.now() - requestedAt });
        setQuestions(fallbackQuestions);
        setAnswers([]);
        setFlags([]);
        setCurrent(0);
        setTotalSeconds(total);
        setSeconds(total);
        setStartedAt(Date.now());
        setMode("exam");
        setResumeId(null);
        setPanel("canvas");
        return;
      }

      // Session refresh/storage can stall independently of the API request. Bound it too,
      // otherwise the generation spinner can remain active before fetchWithTimeout starts.
      const { data: { session } } = await withTimeout(
        createClient().auth.getSession(),
        8000,
        "Checking your sign-in session took too long. Refresh the page and try again."
      );
      const res = await fetchWithTimeout("/api/exam/generate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {})
        },
        body: JSON.stringify({
          subject,
          topic: topic ? `${topic} (${LEVELS[level].curriculum})` : `${subject} (${LEVELS[level].curriculum})`,
          difficulty: LEVELS[level].api,
          questionCount: count
        })
      }, 45000);
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(typeof data?.error === "string" ? data.error : "Question generation is temporarily unavailable.");
      const source = data?.metadata?.source;
      const builtInPaper = source === "deterministic-engine" || source === "curated-bank";
      if (!isValidGeneratedPaper(data?.questions, expectedPaperLength(builtInPaper ? "fallback" : "live", data?.questions, count))) {
        throw new Error("The generated paper did not pass question validation. Trying a verified local practice fallback.");
      }
      const total = data.questions.length * 120;
      workId.current = `exam:${id()}`;
      void trackEvent("exam_paper_ready", { ...telemetry, source: source ?? "live", ms: Date.now() - requestedAt });
      setPaperSource(source === "curated-bank" || source === "deterministic-engine" ? source : "live");
      setPaperProof(typeof data?.metadata?.paperProof === "string" ? data.metadata.paperProof : null);
      setPaperSubjectId(typeof data?.metadata?.subjectId === "string" ? data.metadata.subjectId : null);
      if (typeof data?.metadata?.subject === "string") setSubject(data.metadata.subject);
      setQuestions(data.questions);
      setAnswers([]);
      setFlags([]);
      setCurrent(0);
      setTotalSeconds(total);
      setSeconds(total);
      setStartedAt(Date.now());
      setMode("exam");
      setResumeId(null);
      setPanel("canvas");
    } catch (e) {
      // Keep the reason visible: a local paper is useful, but must never masquerade as live Cortex output.
      setFallbackReason(e instanceof Error ? e.message : "The live generation request failed.");
      // Graceful fallback to offline questions if online generation fails
      const difficulty = LEVELS[level].api;
      const cleanTopic = topic ? topic.replace(/\s*\([^)]*\)\s*$/i, "").trim() : "";
      const generated = buildGuaranteedExam(subject, cleanTopic, difficulty, count);
      const fallbackQuestions = generated?.questions?.map((q, idx) => ({
        id: idx + 1,
        type: q.type,
        question: q.question,
        options: q.options,
        correctOptionIndex: q.correctOptionIndex,
        marks: q.marks,
        topic: q.topic,
        modelAnswer: q.modelAnswer,
        markingCriteria: q.markingCriteria,
        numeric: q.numeric,
          syllabusIdentity: q.syllabusIdentity,
          offlineMarking: q.offlineMarking,
      }));
      if (fallbackQuestions && isValidGeneratedPaper(fallbackQuestions, expectedPaperLength("fallback", fallbackQuestions, count))) {
        setPaperSource("offline");
        const total = fallbackQuestions.length * 120;
        workId.current = `exam:offline:${id()}`;
        void trackEvent("exam_paper_ready", { ...telemetry, source: "offline", serverFailed: true, ms: Date.now() - requestedAt });
        setQuestions(fallbackQuestions);
        setAnswers([]);
        setFlags([]);
        setCurrent(0);
        setTotalSeconds(total);
        setSeconds(total);
        setStartedAt(Date.now());
        setMode("exam");
        setResumeId(null);
        setPanel("canvas");
      } else {
        void trackEvent("exam_generation_failed", { ...telemetry, reason: e instanceof FetchTimeoutError ? "timeout" : "error", ms: Date.now() - requestedAt });
        setError(e instanceof FetchTimeoutError ? "Question generation is taking too long right now. Nothing was lost. Please try again in a minute." : e instanceof Error ? e.message : "Could not generate the exam. Please try again.");
      }
    } finally {
      setGenerating(false);
    }
  };
  const resume = async () => { if (!resumeId || !userId) return; try { type SavedExamSnapshot = { workId: string; subject: string; topic: string; questions: ExamQuestion[]; answers: Answer[]; current: number; seconds: number; totalSeconds: number; startedAt: number; flags: number[]; canvas?: string; level: number; count: number; paperProof?: string | null; paperSubjectId?: string | null; paperMode?: LocalExamAttempt["paperMode"]; paperSource?: LocalExamAttempt["paperSource"]; paperAnnotations?: LocalExamAttempt["paperAnnotations"]; answerBooklet?: LocalExamAttempt["answerBooklet"] }; let snapshot: SavedExamSnapshot | null = null; try { const raw = localStorage.getItem(`${KEY}:${userId}`); if (raw) { const candidate = JSON.parse(raw) as SavedExamSnapshot; if (candidate.workId === resumeId && candidate.questions?.length) snapshot = candidate; } } catch { /* IndexedDB remains the durable recovery source. */ } const attempt = await getExamAttempt(userId, resumeId); const snapshotTime = Date.parse((snapshot as SavedExamSnapshot & { updatedAt?: string } | null)?.updatedAt ?? ""); const attemptTime = Date.parse(attempt?.updatedAt ?? ""); const useSnapshot = !!snapshot && (!attempt || (Number.isFinite(snapshotTime) && snapshotTime > attemptTime)); let saved: SavedExamSnapshot | null = useSnapshot ? snapshot : attempt ? { ...attempt, workId: attempt.attemptId, questions: attempt.questions as unknown as ExamQuestion[], answers: attempt.answers as Answer[] } : snapshot; if (!saved?.questions?.length) return; workId.current = saved.workId; setSubject(saved.subject); setTopic(saved.topic); setLevel(saved.level); setCount(saved.count); setQuestions(saved.questions); setPaperProof(saved.paperProof ?? null); setPaperSubjectId(saved.paperSubjectId ?? null); setPaperSourceRecord(saved.paperSource); setPaperAnnotations(saved.paperAnnotations ?? []); setAnswerBooklet(saved.answerBooklet ?? []); setAnswers(saved.answers); setCurrent(saved.current); setTotalSeconds(saved.totalSeconds); setSeconds(restoreExamSeconds(saved.seconds, saved.totalSeconds, saved.startedAt)); setStartedAt(saved.startedAt); setFlags(saved.flags || []); canvasRef.current = saved.canvas || ""; setMode("exam"); setResumeId(null); } catch { setError("That saved exam could not be restored."); } };
  const askHint = async () => { if (!q || hintLoading) return; setHintLoading(true); setPanel("hint"); try { const response = await help({ mode: "help", subject, question: q.question, level: "hint" }); setHint(response?.hint || response?.content || (online ? "Cortex could not produce a hint right now." : "You're offline. Keep working on the Canvas and ask Cortex when you reconnect.")); } finally { setHintLoading(false); } };
  const submit = async () => {
    if (submitRef.current || !questions.length) return;
    submitRef.current = true;
    setConfirmSubmit(false);
    setMode("marking");
    try {
      let markingData: ExamResults | null = null;
      let localFallback: ExamResults | null = null;
      if (!serverMarkChallengeId) {
        if (!userId || !workId.current) throw new Error("Your exam could not be safely submitted. Sign in and try again; your answers are still saved.");
        const localAttempt: LocalExamAttempt = {
          attemptId: workId.current, userId, subject, topic, level, count,
          questions: questions as LocalExamAttempt["questions"],
          answers: answersRef.current, current: currentRef.current,
          seconds: secondsRef.current, totalSeconds: totalRef.current, startedAt, flags,
          canvas: canvasRef.current,
          paperMode: paperSourceRecord ? "original-paper" : "reconstructed-paper",
          paperSource: paperSourceRecord, paperAnnotations, answerBooklet, paperProof, paperSubjectId,
          status: "active", updatedAt: new Date().toISOString(),
        };
        // Create the durable local result and retry queue before cloud marking starts.
        localFallback = await submitExamOffline(localAttempt, questions);
        markingData = localFallback;
      }
      if (serverMarkChallengeId) {
        // Verified battle: the browser holds no answer key, so the server marks and records the attempt.
        try {
          const res = await fetchWithTimeout("/api/challenge/mark", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ challenge_id: serverMarkChallengeId, submission_id: challengeSubmissionIdRef.current ?? (challengeSubmissionIdRef.current = challengeSubmissionId(serverMarkChallengeId)), answers: answersRef.current, timeTaken: totalRef.current - secondsRef.current })
          }, 25000);
          if (res.ok) markingData = await res.json();
        } catch {
          // handled below
        }
        if (!markingData) throw new Error(online ? "We couldn't submit your battle just now. Your answers are saved, so please try again." : "You're offline. Reconnect to submit your battle. Your answers are saved.");
      } else if (online) {
        try {
          const { data: { session } } = await createClient().auth.getSession();
          const res = await fetchWithTimeout("/api/exam/mark", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {})
            },
            body: JSON.stringify({
              subject,
              subjectId: paperSubjectId,
              paperProof,
              difficulty: LEVELS[level].curriculum,
              questions,
              answers: answersRef.current,
              timeTaken: totalRef.current - secondsRef.current,
              attemptId: workId.current ?? undefined,
              paperSource: paperSourceRecord,
              answerBooklet: answerBooklet.map(({ id, pageNumber, questionId, text }) => ({ id, pageNumber, questionId, text }))
            })
          }, 35000);
          if (res.ok) {
            markingData = await res.json();
          }
        } catch {
          // Cloud mark failed, proceed to local deterministic marking
        }
      }

      if (!markingData) throw new Error("Your exam result is not available yet. Your saved work remains available for recovery.");

      if (!serverMarkChallengeId && localFallback && markingData !== localFallback) {
        try {
          await saveServerMarkedExamResult(userId!, workId.current!, markingData);
        } catch {
          // Keep the local result and durable queue if server-result persistence is interrupted.
          markingData = localFallback;
        }
      }

      const completedResult: ExamResults = { ...markingData, subject: subject.trim(), topic: topic.trim() };
      setResults(completedResult);
      // The server records only results backed by its signed paper proof. This local snapshot is for recovery and review, not trusted academic evidence.
      if (workId.current && userId && !serverMarkChallengeId) {
        try {
          const savedAttempt = await getExamAttempt(userId, workId.current);
          if (savedAttempt) {
            await saveExamAttempt(userId, {
              ...savedAttempt,
              status: "submitted",
              submittedAt: savedAttempt.submittedAt ?? new Date().toISOString(),
              answers: answersRef.current,
              current: currentRef.current,
              seconds: secondsRef.current,
              totalSeconds: totalRef.current,
              flags,
              paperMode: paperSourceRecord ? "original-paper" : "reconstructed-paper",
              paperSource: paperSourceRecord,
              paperAnnotations,
              answerBooklet,
              paperProof,
              paperSubjectId,
              canvas: canvasRef.current,
            });
          }
        } catch {
          // The completed result remains visible even if the local attempt ledger is unavailable.
        }
      }
      if (workId.current) {
        try {
          const sessionState = await getStudySession(workId.current);
          if (sessionState) await saveStudySession({ ...sessionState, status: "submitted", updatedAt: new Date().toISOString(), remainingMs: 0 });
        } catch {}
      }
      removeLocalExamSnapshot(userId);
      setMode("results");
      onFinished?.(completedResult);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Marking failed. Your work is still saved.");
      setMode("exam");
    } finally {
      submitRef.current = false;
    }
  };
  const reset = async () => { if (workId.current) { await deleteStudySession(workId.current).catch(() => undefined); if (userId) { await deleteExamAttempt(userId, workId.current).catch(() => undefined); if (paperSourceRecord?.contentHash) await deleteExamPaperBlob(userId, workId.current, paperSourceRecord.contentHash).catch(() => undefined); } } removeLocalExamSnapshot(userId); workId.current = null; setMode("setup"); setQuestions([]); setAnswers([]); setFlags([]); setResults(null); setSeconds(0); setTotalSeconds(0); setResumeId(null); setPaperSourceRecord(undefined); setPaperFormat("digital"); setPaperAnnotations([]); setAnswerBooklet([]); };
  const attach = (file?: File) => { if (!file || !file.type.startsWith("image/") || file.size > 5 * 1024 * 1024) return; const reader = new FileReader(); reader.onload = () => setAttachment(String(reader.result || "")); reader.readAsDataURL(file); };

  if (mode === "setup") return <div className="min-h-[calc(100dvh-4rem)] px-4 py-6 sm:px-6 lg:px-8"><div className="mx-auto max-w-6xl"><div className="mb-6 flex justify-between gap-4"><div><div className="mb-2 inline-flex items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-raised)] px-3 py-1.5 text-xs font-bold uppercase tracking-wider text-[var(--primary)]"><ShadecodeFeatureIcon feature="exam-sim" size="sm" /> <span>Exam Simulation</span></div><h1 className="text-3xl font-black tracking-tight sm:text-4xl">Build your exam room.</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-[var(--muted-foreground)]">A realistic exam workstation with a paper view, Canvas, timer, marking, Cortex help and offline-safe autosave.</p></div><button onClick={onExit} className="hidden h-fit rounded-xl border border-[var(--card-border)] px-4 py-2.5 text-sm font-bold sm:block">Exit</button></div>{resumeId && <div className="mb-5 flex items-center justify-between gap-3 rounded-2xl border border-[color-mix(in_srgb,var(--brand-blue)_24%,transparent)] bg-[var(--primary-glow)] p-4"><div className="flex gap-3"><Save className="text-[var(--primary)]" size={20} /><div><p className="text-sm font-bold">Unfinished exam saved</p><p className="mt-1 text-xs text-[var(--muted-foreground)]">Resume it even without a connection.</p></div></div><button onClick={() => void resume()} className="rounded-xl bg-[var(--primary)] px-4 py-2.5 text-sm font-black text-[var(--primary-foreground)]">Resume</button></div>}{recentResult && <div className="mb-5 flex items-center justify-between gap-3 rounded-2xl border border-[var(--card-border)] bg-[var(--card)] p-4"><div><p className="text-sm font-bold">Saved result available</p><p className="mt-1 text-xs text-[var(--muted-foreground)]">{recentResult.payload.subject} · {Math.round(recentResult.payload.percentage)}% · {new Date(recentResult.payload.submittedAt).toLocaleString()}</p><p className="mt-1 text-xs text-[var(--muted-foreground)]">{recentResult.payload.source === "local-deterministic" ? "Local result saved · cloud marking may still be pending" : "Cloud-marked result saved on this device"}</p></div><button onClick={() => { const saved = recentResult.payload; workId.current = saved.attemptId; setSubject(saved.subject); setTopic(saved.topic || ""); setQuestions(saved.questions); setAnswers(saved.answers); setResults(saved); setMode("results"); }} className="shrink-0 rounded-xl bg-[var(--primary)] px-4 py-2.5 text-xs font-black text-[var(--primary-foreground)]">Reopen result</button></div>}<div className="grid gap-5 lg:grid-cols-[1.3fr_.7fr]"><section className="ssc-surface-raised rounded-2xl p-5 sm:p-7"><p className="text-xs font-bold uppercase tracking-wider text-[var(--muted-foreground)]">Exam blueprint</p><h2 className="mt-1 text-xl font-black">Choose your paper</h2><Link href="/exam-hub/papers" className="mt-3 inline-flex min-h-10 items-center rounded-xl border border-[var(--card-border)] px-3 py-2 text-xs font-bold text-[var(--primary)] hover:bg-[var(--muted)]">Browse past-paper catalogue</Link><label className="mt-6 block text-sm font-bold">Subject<select value={subject} onChange={(e) => setSubject(e.target.value)} className="ssc-focus-ring mt-2 min-h-12 w-full rounded-xl border border-[var(--card-border)] bg-[var(--surface-raised)] px-3.5 py-3 text-sm text-[var(--foreground)]"><option value="">Choose a subject…</option>{SUBJECTS.map((s) => <option key={s}>{s}</option>)}</select></label><label className="mt-4 block text-sm font-bold">Topic <span className="font-normal text-[var(--muted-foreground)]">optional</span><input value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="e.g. mechanics, calculus, organic chemistry" className="ssc-focus-ring mt-2 min-h-12 w-full rounded-xl border border-[var(--card-border)] bg-[var(--surface-raised)] px-3.5 py-3 text-sm text-[var(--foreground)]" /></label><p className="mt-5 text-sm font-bold">Level</p><div className="mt-2 grid gap-2 sm:grid-cols-3">{LEVELS.map((item, i) => <button key={item.label} onClick={() => { levelChosen.current = true; setLevel(i); }} aria-pressed={level === i} className={`ssc-focus-ring min-h-24 rounded-2xl border p-4 text-left transition-colors ${level === i ? "border-[color-mix(in_srgb,var(--primary)_55%,transparent)] bg-[var(--primary-glow)]" : "border-[var(--card-border)] bg-[var(--muted)]"}`}><div className="flex justify-between text-sm font-black">{item.label}<span className="h-2.5 w-2.5 rounded-full" style={{ background: item.accent }} /></div><p className="mt-1 text-xs text-[var(--muted-foreground)]">{item.curriculum}</p></button>)}</div><p className="mt-5 text-sm font-bold">Questions</p><div className="mt-2 grid grid-cols-4 gap-2">{countOptions.map((n) => <button key={n} onClick={() => setCount(n)} aria-pressed={count === n} className={`ssc-focus-ring min-h-11 rounded-xl border py-3 text-sm font-black transition-colors ${count === n ? "border-[color-mix(in_srgb,var(--primary)_50%,transparent)] bg-[var(--primary-glow)] text-[var(--primary)]" : "border-[var(--card-border)] bg-[var(--muted)]"}`}>{capacity !== null && n === capacity && !COUNTS.includes(n) ? `All ${n}` : n}</button>)}</div>{capacity !== null && capacity < 20 && <p className="mt-2 text-xs text-[var(--muted-foreground)]">This topic has {capacity} built-in questions, so larger papers are not offered.</p>}{error && <div role="alert" className="mt-4 rounded-2xl border border-[var(--danger)]/20 bg-[var(--danger-soft)] p-4 text-sm text-[var(--danger)]">{error}</div>}{!online && <div className="mt-4 flex gap-3 rounded-2xl bg-[var(--muted)] p-4 text-xs"><CloudOff size={18} /><span>Offline mode active: standard syllabus papers and local marking ready on device.</span></div>}<button disabled={!subject || generating} onClick={() => void generate()} className="ssc-focus-ring mt-6 flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[var(--primary)] px-5 py-4 text-sm font-black text-[var(--primary-foreground)] transition hover:bg-[var(--primary-hover)] disabled:cursor-not-allowed disabled:opacity-50">{generating ? <><Loader2 size={18} className="animate-spin" /> Cortex is building your paper…</> : <>Enter exam room <ArrowRight size={18} /></>}</button></section><div className="space-y-3">{[[Clock3, "Real exam pacing", "Visible timer, question timing and review controls."], [Pencil, "Working matters", "Use Canvas for calculations, diagrams and rough work."], [Lightbulb, "Cortex after the paper", "Weak areas, strong areas and next revision moves."], [CloudOff, "Offline-safe", "Answers and session state stay on this device when the network drops."]].map(([Icon, title, text]) => <div key={String(title)} className="rounded-2xl border border-[var(--card-border)] bg-[var(--card)] p-4"><Icon size={18} className="text-[var(--primary)]" /><p className="mt-3 text-sm font-black">{String(title)}</p><p className="mt-1 text-xs leading-5 text-[var(--muted-foreground)]">{String(text)}</p></div>)}</div></div></div></div>;
  if (mode === "marking") return <div className="flex min-h-[70vh] items-center justify-center px-4 text-center" role="status" aria-live="polite"><div className="max-w-md"><div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-[var(--primary-glow)] text-[var(--primary)]"><Loader2 className="animate-spin" size={30} /></div><h2 className="mt-5 text-2xl font-black">Marking your paper</h2><p className="mt-2 text-sm leading-6 text-[var(--muted-foreground)]">We’re checking your answers and preparing feedback. If cloud marking is unavailable, Shadecode can fall back to local marking.</p><div className="mt-5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-raised)] p-4 text-left text-xs text-[var(--muted-foreground)]"><p className="font-bold text-[var(--text-primary)]">Your work is already saved</p><p className="mt-1">You can safely wait here. Do not close the page while the result is being prepared.</p></div></div></div>;
  if (mode === "results" && results) return <><Results results={results} questions={questions} answers={answers} subject={subject} topic={topic} onVerifyAnswer={(question, answer) => check({ mode: "check", subject, question: question.question, studentAnswer: answer, offlineQuestion: question })} onNew={() => void reset()} onExit={onExit} />{savedResultId && !frozenQuestions?.length && <ChallengeFriend resultId={savedResultId} subject={subject} percentage={Math.round(results.percentage)} />}</>;
  if (!q) return null;
  const qNo = current + 1, flagged = flags.includes(q.id), timerPercent = totalSeconds ? seconds / totalSeconds * 100 : 100;

  return <div className="min-h-screen">{paperSource !== "live" && <ExamSourceNotice source={paperSource} reason={fallbackReason} />}<header className="sticky top-0 z-40 border-b border-[var(--border-subtle)] bg-[var(--background)]/95 backdrop-blur"><div className="mx-auto flex max-w-[1800px] items-center gap-3 px-3 py-3 sm:px-5"><button onClick={() => setMobileNav(true)} aria-label="Open question navigator" className="rounded-xl border border-[var(--card-border)] p-2 lg:hidden"><Menu size={18} aria-hidden="true" /></button><button onClick={onExit} aria-label="Exit exam simulation" className="hidden items-center gap-1 rounded-xl px-2 py-2 text-sm font-bold text-[var(--muted-foreground)] lg:flex"><ArrowLeft size={16} aria-hidden="true" /> Exam Simulation</button><div className="hidden h-5 w-px bg-[var(--card-border)] lg:block" /><div className="min-w-0 flex-1"><div className="flex items-center gap-2 text-sm font-bold"><span className="truncate">{subject}</span><ChevronRight size={14} /><span className="truncate text-[var(--muted-foreground)]">{topic || "Mixed topics"}</span></div><p className="text-[11px] text-[var(--muted-foreground)]">{LEVELS[level].label} · Paper 1 · {questions.length} questions</p></div><span className={`hidden items-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold sm:flex ${online ? "border-emerald-500/20 text-emerald-500" : "border-amber-500/20 text-amber-500"}`}>{online ? <Wifi size={14} /> : <CloudOff size={14} />}{online ? "Online" : "Offline"}</span><span className={`flex items-center gap-2 rounded-xl border px-3 py-2 font-mono text-sm font-black ${danger ? "border-red-500/30 text-red-500" : "border-[var(--card-border)]"}`} aria-label={`${time(seconds)} remaining${danger ? ", time is running low" : ""}`}><Clock3 size={16} aria-hidden="true" />{time(seconds)}</span><button onClick={() => setConfirmSubmit(true)} className="hidden rounded-xl bg-[var(--primary)] px-4 py-2.5 text-xs font-black text-[var(--primary-foreground)] sm:block">Submit</button></div></header>
  <div className="sr-only" aria-live="polite" aria-atomic="true">Question {qNo} of {questions.length}. {answered.has(q.id) ? "Answered." : "Not answered."} {flagged ? "Flagged for review." : ""} {time(seconds)} remaining.</div>
  <div className="mx-auto grid max-w-[1800px] gap-3 p-3 sm:p-5 lg:grid-cols-[220px_minmax(480px,1fr)_300px]"><aside className="hidden rounded-2xl border border-[var(--card-border)] bg-[var(--card)] p-3 lg:block"><div className="flex items-center justify-between"><div><p className="text-[10px] font-bold uppercase tracking-wider text-[var(--muted-foreground)]">Question paper</p><p className="mt-1 text-sm font-black">Paper 1</p></div><Grid2X2 size={16} className="text-[var(--primary)]" /></div><div className="mt-3 max-h-[calc(100vh-180px)] overflow-auto rounded-xl bg-[var(--muted)] p-2">{questions.map((question, i) => <button key={question.id} onClick={() => go(i)} aria-current={i === current ? "step" : undefined} aria-label={`Question ${i + 1}: ${question.topic}${answered.has(question.id) ? ", answered" : ", not answered"}${flags.includes(question.id) ? ", flagged" : ""}`} className={`flex min-h-11 w-full items-center gap-2 rounded-xl p-2.5 text-left ${i === current ? "bg-[var(--primary)] text-[var(--primary-foreground)]" : "hover:bg-[var(--card)]"}`}><span className={`flex h-7 w-7 items-center justify-center rounded-lg text-xs font-black ${i === current ? "bg-white/30" : answered.has(question.id) ? "bg-emerald-500/15 text-emerald-500" : "bg-[var(--card)]"}`}>{i + 1}</span><span className="min-w-0 flex-1 truncate text-xs font-semibold">{question.topic}</span>{flags.includes(question.id) && <Flag size={12} fill="currentColor" />}</button>)}</div></aside>
  <div className="min-w-0"><div className="mb-3 flex flex-wrap items-center gap-1 rounded-2xl border border-[var(--card-border)] bg-[var(--card)] p-2"><ToolButton active={panel === "paper"} onClick={() => { setPanel("paper"); setCanvasOpen(true); }} icon={<BookOpen size={14} />} label="Paper" /><ToolButton active={panel === "answer-booklet"} onClick={() => { setPanel("answer-booklet"); setCanvasOpen(false); }} icon={<FileText size={14} />} label="Answer Booklet" /><ToolButton active={panel === "canvas"} onClick={() => { setPanel("canvas"); setCanvasOpen(true); }} icon={<Pencil size={14} />} label="Canvas" /><ToolButton active={panel === "calculator"} onClick={() => setPanel("calculator")} icon={<Calculator size={14} />} label="Calculator" /><ToolButton active={panel === "formulae"} onClick={() => setPanel("formulae")} icon={<BookOpen size={14} />} label="Formulae" /><ToolButton active={panel === "hint"} onClick={() => void askHint()} icon={<Lightbulb size={14} />} label="AI Hint" /><ToolButton active={panel === "upload"} onClick={() => { setPanel("upload"); fileRef.current?.click(); }} icon={<Paperclip size={14} />} label="Upload" /><div className="ml-auto flex gap-1"><button onClick={flag} aria-label={flagged ? "Remove flag from question" : "Flag question for review"} aria-pressed={flagged} className={`min-h-11 min-w-11 rounded-xl p-2.5 ${flagged ? "bg-amber-500/10 text-amber-500" : "hover:bg-[var(--muted)]"}`}>{flagged ? <Flag size={16} fill="currentColor" aria-hidden="true" /> : <FlagOff size={16} aria-hidden="true" />}</button><button onClick={() => setMore((v) => !v)} aria-label={more ? "Close more exam tools" : "Open more exam tools"} aria-expanded={more} className="min-h-11 min-w-11 rounded-xl p-2.5 hover:bg-[var(--muted)]"><MoreHorizontal size={18} aria-hidden="true" /></button></div></div>{more && <div className="mb-3 flex flex-wrap gap-2 rounded-2xl border border-[var(--card-border)] bg-[var(--card)] p-3"><button onClick={() => setCanvasOpen((v) => !v)} className="rounded-xl px-3 py-2 text-xs font-bold hover:bg-[var(--muted)]">Toggle Canvas</button><button onClick={() => document.documentElement.requestFullscreen?.()} className="rounded-xl px-3 py-2 text-xs font-bold hover:bg-[var(--muted)]">Fullscreen</button><button onClick={() => setConfirmSubmit(true)} className="rounded-xl px-3 py-2 text-xs font-bold text-red-500">End exam</button></div>}
  <div className={`grid gap-3 ${canvasOpen ? "xl:grid-cols-2" : "grid-cols-1"}`}>{panel === "answer-booklet" ? <ExamAnswerBooklet attemptId={workId.current ?? "exam"} questions={questions} pages={answerBooklet} onChange={setAnswerBooklet} /> : panel === "paper" ? <div className="min-w-0">{cataloguePaperLoading && <p role="status" className="mb-2 rounded-xl bg-[var(--muted)] px-3 py-2 text-xs text-[var(--muted-foreground)]">Loading your selected past paper…</p>}<div className="mb-2 flex flex-wrap items-center gap-2 rounded-xl border border-[var(--card-border)] bg-[var(--card)] p-2"><button type="button" onClick={() => setPaperFormat("digital")} aria-pressed={paperFormat === "digital"} className={`min-h-10 rounded-lg px-3 text-xs font-bold ${paperFormat === "digital" ? "bg-[var(--primary)] text-[var(--primary-foreground)]" : "hover:bg-[var(--muted)]"}`}>Digital paper</button><button type="button" onClick={() => setPaperFormat("original")} aria-pressed={paperFormat === "original"} className={`min-h-10 rounded-lg px-3 text-xs font-bold ${paperFormat === "original" ? "bg-[var(--primary)] text-[var(--primary-foreground)]" : "hover:bg-[var(--muted)]"}`}>Original PDF</button></div>{paperFormat === "digital" ? <ExamReconstructedPaper subject={subject} topic={topic} level={LEVELS[level].label} questions={questions} currentIndex={current} attemptId={workId.current ?? "exam"} pageAnnotations={paperAnnotations} onSelectQuestion={go} onPageCanvasChange={(pageIndex, canvasSnapshot) => { setPaperAnnotations((current) => { const existing = current.find((entry) => entry.pageIndex === pageIndex); const next = current.filter((entry) => entry.pageIndex !== pageIndex); next.push({ pageIndex, strokes: existing?.strokes ?? [], textObjects: existing?.textObjects ?? [], writtenWorking: existing?.writtenWorking, canvasSnapshot }); return next; }); }} onPageWorkingChange={(pageIndex, writtenWorking) => { setPaperAnnotations((current) => { const existing = current.find((entry) => entry.pageIndex === pageIndex); const next = current.filter((entry) => entry.pageIndex !== pageIndex); next.push({ pageIndex, strokes: existing?.strokes ?? [], textObjects: existing?.textObjects ?? [], canvasSnapshot: existing?.canvasSnapshot, writtenWorking }); return next; }); }} /> : <ExamPaperViewer userId={userId} attemptId={workId.current ?? undefined} initialSource={paperSourceRecord} initialFile={cataloguePaperFile} annotations={paperAnnotations} onAnnotationsChange={(pageIndex, strokes) => { setPaperAnnotations((current) => { const next = current.filter((entry) => entry.pageIndex !== pageIndex); next.push({ pageIndex, strokes, textObjects: current.find((entry) => entry.pageIndex === pageIndex)?.textObjects ?? [], canvasSnapshot: current.find((entry) => entry.pageIndex === pageIndex)?.canvasSnapshot }); return next; }); }} onDocumentLoaded={(metadata) => { const source = { sourceId: `${workId.current ?? "exam"}:${metadata.contentHash}`, kind: "pdf" as const, contentHash: metadata.contentHash, pageCount: metadata.pageCount, pages: [{ width: metadata.pageWidth, height: metadata.pageHeight }], title: metadata.name }; setPaperSourceRecord(source); if (userId && workId.current && questionsRef.current.length) { const snapshot = { questions: questionsRef.current, answers: answersRef.current, current: currentRef.current, seconds: secondsRef.current, totalSeconds: totalRef.current, startedAt, flags, canvas: canvasRef.current, paperProof, paperSubjectId, paperMode: "original-paper" as const, paperSource: source, paperAnnotations, answerBooklet }; try { localStorage.setItem(`${KEY}:${userId}`, JSON.stringify({ ...snapshot, workId: workId.current, subject, topic, level, count })); } catch { /* The local-first attempt record remains the recovery source. */ } void saveExamAttempt(userId, { attemptId: workId.current, userId, subject, topic, level, count, questions: questionsRef.current as LocalExamAttempt["questions"], answers: answersRef.current, current: currentRef.current, seconds: secondsRef.current, totalSeconds: totalRef.current, startedAt, flags, canvas: canvasRef.current, paperMode: "original-paper", paperSource: source, paperAnnotations, answerBooklet, paperProof, paperSubjectId, status: "active", updatedAt: new Date().toISOString() }).catch(() => setSaveError("The paper opened, but its recovery record could not be confirmed yet.")); } }} />}</div> : <section aria-labelledby={`question-heading-${q.id}`} className="min-h-[570px] overflow-hidden rounded-2xl border border-slate-200 bg-[#f8fafc] text-slate-900"><div className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3"><div><p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">{subject}</p><p id={`question-heading-${q.id}`} className="text-sm font-black">Question {qNo} <span className="font-normal text-slate-500">of {questions.length}</span></p></div><div className="flex items-center gap-2">{teacherVerified[q.id] && <TeacherVerifiedBadge compact />}<span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-bold">{q.marks} mark{q.marks === 1 ? "" : "s"}</span></div></div><div className="max-h-[calc(100vh-300px)] overflow-auto p-5 sm:p-7"><div className="mb-4 text-[10px] font-bold uppercase tracking-wider text-slate-500">{q.type.replace("_", " ")} · {q.topic}</div><div className="text-sm leading-7" dangerouslySetInnerHTML={{ __html: math(q.question) }} />{q.options && <div className="mt-7 space-y-2">{q.options.map((option, i) => <button key={option} onClick={() => setAnswer(option)} aria-pressed={answer === option} className={`flex min-h-12 w-full items-center gap-3 rounded-xl border p-3.5 text-left text-sm ${answer === option ? "border-[var(--primary)] bg-[var(--primary-glow)]" : "border-slate-200 bg-white"}`}><span className={`flex h-7 w-7 items-center justify-center rounded-full border text-xs font-black ${answer === option ? "border-[var(--primary)] bg-[var(--primary)] text-white" : "border-slate-300"}`}>{String.fromCharCode(65 + i)}</span><span dangerouslySetInnerHTML={{ __html: math(option) }} /></button>)}</div>}</div></section>}{canvasOpen && <section className="overflow-hidden rounded-2xl border border-[var(--card-border)] bg-[var(--card)]"><div className="flex items-center justify-between border-b border-[var(--card-border)] px-4 py-3"><div><p className="text-[10px] font-bold uppercase tracking-wider text-[var(--muted-foreground)]">Your workspace</p><p className="text-sm font-black">Working & answer</p></div><span role="status" aria-live="polite" className={`rounded-lg px-2 py-1 text-[10px] font-bold ${saveError ? "text-red-500" : "bg-[var(--primary-glow)] text-[var(--primary)]"}`}>{saveError ? "Save failed" : savedAt ? "Saved locally" : "Saving…"}</span></div><div className="p-3"><StudyCanvas storageKey={`${KEY}:${userId}:${workId.current ?? "new"}:${q.id}`} height={470} onChange={(data) => { canvasRef.current = data; void persist(); }} /><label className="mt-4 block text-xs font-bold uppercase tracking-wider text-[var(--muted-foreground)]">Final answer<textarea aria-label={`Answer for question ${qNo}`} value={answer} onChange={(e) => setAnswer(e.target.value)} rows={4} placeholder="Enter the answer you want Cortex to mark…" className="mt-2 w-full resize-y rounded-xl border border-[var(--card-border)] bg-[var(--muted)] p-3 text-sm leading-6" /></label>{attachment && <div className="mt-3 flex items-center gap-3 rounded-xl border border-[var(--card-border)] p-3"><img src={attachment} alt="Attached working" className="h-14 w-14 rounded-lg object-cover" /><span className="text-xs font-bold">Working image attached</span><button type="button" onClick={() => setAttachment(null)} aria-label="Remove attachment" title="Remove attachment" className="ml-auto"><X size={16} aria-hidden="true" /></button></div>}</div></section>}</div>
  {panel === "calculator" && <ExamCalculator onClose={() => setPanel("canvas")} />}
  {panel === "formulae" && <Panel title={`${subject} formulae`} onClose={() => setPanel("canvas")}><div className="grid gap-2 sm:grid-cols-2">{formulasForSubject.map((f) => <div key={f} className="rounded-xl border border-[var(--card-border)] bg-[var(--muted)] p-3 text-sm font-semibold">{f}</div>)}</div></Panel>}
  {panel === "hint" && <Panel title="Cortex Hint" onClose={() => setPanel("canvas")}>{hintLoading ? <div className="flex gap-2 text-sm"><Loader2 size={16} className="animate-spin text-[var(--primary)]" /> Cortex is thinking…</div> : <div className="rounded-xl border border-[color-mix(in_srgb,var(--brand-blue)_24%,transparent)] bg-[var(--primary)]/5 p-4 text-sm leading-6">{hint || "Ask Cortex for the next useful step without revealing the full answer."}</div>}</Panel>}
  {panel === "upload" && <Panel title="Attach working" onClose={() => setPanel("canvas")}><div className="text-center"><Paperclip className="mx-auto text-[var(--primary)]" size={22} /><p className="mt-2 text-sm font-bold">Add a photo of your working</p><button onClick={() => fileRef.current?.click()} className="mt-3 rounded-xl bg-[var(--muted)] px-4 py-2.5 text-xs font-black">Choose image</button></div></Panel>}<input ref={fileRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => attach(e.target.files?.[0])} />
  {error && <div className="mt-3 rounded-2xl border border-amber-500/20 bg-amber-500/5 p-4 text-sm">{error}</div>}<div className="mt-3 flex items-center justify-between rounded-2xl border border-[var(--card-border)] bg-[var(--card)] p-2.5"><button disabled={current === 0} onClick={() => go(current - 1)} className="inline-flex items-center gap-2 rounded-xl px-3 py-2.5 text-xs font-black disabled:opacity-30"><ArrowLeft size={16} /> Previous</button><span className="hidden text-[11px] text-[var(--muted-foreground)] sm:block">Q{qNo}/{questions.length} · {answered.has(q.id) ? "Answered" : "Not answered"}</span><button onClick={() => current === questions.length - 1 ? setConfirmSubmit(true) : go(current + 1)} className="inline-flex items-center gap-2 rounded-xl bg-[var(--primary)] px-4 py-2.5 text-xs font-black text-[var(--primary-foreground)]">{current === questions.length - 1 ? "Review & submit" : "Next"}<ArrowRight size={16} /></button></div><div className="mt-2 flex justify-between px-1 text-[11px] text-[var(--muted-foreground)]"><span>{saveError ? "Latest changes not saved · keep this exam open" : savedAt ? (online ? "Online · changes saved on this device" : "Offline · changes saved on this device") : "Saving changes to this device…"}</span><span>{saveError ? "Save needs attention" : savedAt ? `Saved ${new Date(savedAt).toLocaleTimeString()}` : "Autosaving…"}</span></div></div>
  <aside className="hidden space-y-3 lg:block"><div className="rounded-2xl border border-[var(--card-border)] bg-[var(--card)] p-4"><div className="flex justify-between text-xs font-bold uppercase tracking-wider text-[var(--muted-foreground)]"><span>Time remaining</span><Clock3 size={16} className={danger ? "text-red-500" : "text-[var(--primary)]"} /></div><div className={`mt-3 text-center font-mono text-4xl font-black ${danger ? "text-red-500" : ""}`}>{time(seconds)}</div><div className="mt-3 h-2 overflow-hidden rounded-full bg-[var(--muted)]"><div className={`h-full rounded-full ${danger ? "bg-red-500" : "bg-[var(--primary)]"}`} style={{ width: `${timerPercent}%` }} /></div><p className="mt-2 text-center text-[11px] text-[var(--muted-foreground)]">of {time(totalSeconds)}</p></div><div className="rounded-2xl border border-[var(--card-border)] bg-[var(--card)] p-4"><div className="flex justify-between"><div><p className="text-xs font-bold uppercase tracking-wider text-[var(--muted-foreground)]">Question navigator</p><p className="mt-1 text-sm font-black">{answered.size}/{questions.length} answered</p></div><Grid2X2 size={16} className="text-[var(--primary)]" /></div><div className="mt-4 grid grid-cols-5 gap-2">{questions.map((question, i) => <button key={question.id} onClick={() => go(i)} aria-current={i === current ? "step" : undefined} aria-label={`Go to question ${i + 1}${answered.has(question.id) ? ", answered" : ", not answered"}${flags.includes(question.id) ? ", flagged for review" : ""}`} className={`relative min-h-11 min-w-11 rounded-lg text-xs font-black ${i === current ? "bg-[var(--primary)] text-[var(--primary-foreground)]" : answered.has(question.id) ? "bg-emerald-500/15 text-emerald-500" : "bg-[var(--muted)]"}`}>{i + 1}{flags.includes(question.id) && <span className="absolute -right-1 -top-1 h-2 w-2 rounded-full bg-amber-500" />}</button>)}</div><button onClick={() => setConfirmSubmit(true)} className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl border border-[color-mix(in_srgb,var(--brand-blue)_34%,transparent)] bg-[var(--primary)]/5 px-3 py-2.5 text-xs font-black text-[var(--primary)]"><Check size={16} /> Review & submit</button></div><div className="rounded-2xl border border-[var(--card-border)] bg-[var(--card)] p-4"><div className="flex justify-between text-xs font-bold"><span>Progress</span><span className="text-[var(--primary)]">{progress}%</span></div><div className="mt-3 h-2 rounded-full bg-[var(--muted)]"><div className="h-full rounded-full bg-[var(--primary)]" style={{ width: `${progress}%` }} /></div><div className="mt-3 grid grid-cols-2 gap-2 text-center"><Stat label="Answered" value={String(answered.size)} /><Stat label="Flagged" value={String(flaggedCount)} /></div></div></aside></div>
  {confirmSubmit && <Modal title="Submit exam?" onClose={() => setConfirmSubmit(false)}><div className="space-y-4"><div className="grid grid-cols-3 gap-2"><Stat label="Answered" value={`${answered.size}/${questions.length}`} /><Stat label="Flagged" value={String(flags.length)} /><Stat label="Time" value={time(totalSeconds - seconds)} /></div>{!online && <p className="rounded-xl bg-amber-500/5 p-3 text-xs">You're offline. Your paper will be marked on this device. This attempt stays on this device and is not synced to your account yet.</p>}<div className="flex gap-2"><button onClick={() => setConfirmSubmit(false)} className="flex-1 rounded-xl border border-[var(--card-border)] px-4 py-3 text-sm font-bold">Keep working</button><button onClick={() => void submit()} className="flex-1 rounded-xl bg-[var(--primary)] px-4 py-3 text-sm font-black text-[var(--primary-foreground)]">{online ? "Submit for marking" : "Mark offline"}</button></div></div></Modal>}
  {mobileNav && <div className="fixed inset-0 z-50 lg:hidden"><button type="button" onClick={() => setMobileNav(false)} aria-label="Close question navigator" tabIndex={-1} className="absolute inset-0 bg-black/50" /><div className="absolute inset-y-0 left-0 w-[88%] max-w-sm overflow-auto bg-[var(--card)] p-4"><div className="flex justify-between"><div><p className="text-xs font-bold uppercase tracking-wider text-[var(--muted-foreground)]">Question paper</p><p className="mt-1 text-lg font-black">{subject}</p></div><button type="button" onClick={() => setMobileNav(false)} aria-label="Close question navigator" title="Close"><X size={18} aria-hidden="true" /></button></div><div className="mt-4 space-y-1">{questions.map((question, i) => <button key={question.id} onClick={() => { go(i); setMobileNav(false); }} aria-current={i === current ? "step" : undefined} aria-label={`Question ${i + 1}: ${question.topic}${answered.has(question.id) ? ", answered" : ", not answered"}${flags.includes(question.id) ? ", flagged" : ""}`} className={`flex min-h-11 w-full items-center gap-3 rounded-xl p-3 text-left ${i === current ? "bg-[var(--primary)] text-[var(--primary-foreground)]" : "hover:bg-[var(--muted)]"}`}><span className="flex h-8 w-8 items-center justify-center rounded-lg text-xs font-black">{i + 1}</span><span className="flex-1 text-sm font-semibold">{question.topic}</span>{flags.includes(question.id) && <Flag size={14} fill="currentColor" />}</button>)}</div></div></div>}
  </div>;
}

function ToolButton({ active, onClick, icon, label }: { active: boolean; onClick: () => void; icon: ReactNode; label: string }) { return <button onClick={onClick} className={`inline-flex min-h-11 items-center gap-2 rounded-xl px-3 py-2 text-xs font-black ${active ? "bg-[var(--primary)] text-[var(--primary-foreground)]" : "hover:bg-[var(--muted)]"}`}>{icon}{label}</button>; }
function Panel({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) { return <div className="mt-3 rounded-2xl border border-[var(--card-border)] bg-[var(--card)] p-4"><div className="mb-3 flex justify-between"><p className="text-sm font-black">{title}</p><button type="button" onClick={onClose} aria-label="Close" title="Close"><X size={16} aria-hidden="true" /></button></div>{children}</div>; }
function Modal({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) { return <div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/50 p-3 sm:items-center"><div className="w-full max-w-md rounded-2xl border border-[var(--card-border)] bg-[var(--card)] p-5 shadow-2xl"><div className="flex justify-between gap-3"><h2 className="text-lg font-black">{title}</h2><button aria-label={`Close ${title}`} className="min-h-11 min-w-11 rounded-lg" onClick={onClose}><X size={18} /></button></div><div className="mt-4">{children}</div></div></div>; }
function Stat({ label, value }: { label: string; value: string }) { return <div className="rounded-xl bg-[var(--muted)] p-3 text-center"><p className="text-lg font-black">{value}</p><p className="text-[10px] text-[var(--muted-foreground)]">{label}</p></div>; }
function Results({ results, questions, answers, subject, topic, onVerifyAnswer, onNew, onExit }: { results: ExamResults; questions: ExamQuestion[]; answers: Answer[]; subject: string; topic: string; onVerifyAnswer: (question: ExamQuestion, answer: string) => Promise<import("@/hooks/useCortexVerify").VerifyResult | null>; onNew: () => void; onExit?: () => void }) { const [tab, setTab] = useState<"overview" | "review">("overview"), [open, setOpen] = useState<number | null>(null), [verifyResult, setVerifyResult] = useState<import("@/hooks/useCortexVerify").VerifyResult | null>(null), [verifyError, setVerifyError] = useState<string | null>(null), [verifyLoading, setVerifyLoading] = useState(false); const pct = Math.round(results.percentage), g = results.grade || grade(pct); const verifyAnswer = async (question: ExamQuestion, answer: string) => { setVerifyResult(null); setVerifyError(null); setVerifyLoading(true); try { const result = await onVerifyAnswer(question, answer); if (result) setVerifyResult(result); } catch (err) { setVerifyError(err instanceof Error ? err.message : "Cortex Verify could not check this answer."); } finally { setVerifyLoading(false); } }; return <div className="min-h-[calc(100dvh-4rem)] px-4 py-6 sm:px-6 lg:px-8"><div className="mx-auto max-w-5xl"><div className="flex justify-between"><div><div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[var(--primary)]"><ShadecodeFeatureIcon feature="exam-sim" size="sm" /> <span>Exam complete</span></div><h1 className="mt-1 text-3xl font-black">Your paper has been marked.</h1><p className="mt-2 text-sm text-[var(--muted-foreground)]">{subject}{topic ? ` · ${topic}` : ""}</p><p className="mt-2 text-xs font-semibold text-[var(--muted-foreground)]" role="status">{results.evidenceRecorded === true ? "Verified result recorded in your learning history." : results.paperProvenanceVerified === true ? "Paper source verified. This result has not yet been added to verified learning history." : "Feedback only. This result does not update verified mastery."}</p></div><button onClick={onExit} aria-label="Exit exam results" className="hidden rounded-xl border border-[var(--border-subtle)] px-4 py-2.5 text-sm font-bold sm:block">Exit</button></div><div className="mt-6 grid gap-4 lg:grid-cols-2"><div className="rounded-2xl border border-[var(--card-border)] bg-[var(--card)] p-7 text-center"><div className="mx-auto flex h-28 w-28 items-center justify-center rounded-full border-8 border-[var(--primary)]/15"><div><p className="text-4xl font-black text-[var(--primary)]">{pct}%</p><p className="text-xs font-bold text-[var(--muted-foreground)]">Grade {g}</p></div></div><div className="mt-6 grid grid-cols-3 divide-x divide-[var(--card-border)]"><div><p className="text-xl font-black">{results.totalScore}/{results.maxScore}</p><p className="text-xs text-[var(--muted-foreground)]">Score</p></div><div><p className="text-xl font-black">{Math.round(results.timeTaken / 60)}m</p><p className="text-xs text-[var(--muted-foreground)]">Time</p></div><div><p className="text-xl font-black">{results.results.length}</p><p className="text-xs text-[var(--muted-foreground)]">Questions</p></div></div></div><div className="space-y-3"><Insight title="Strong areas" items={results.strongAreas} good /><Insight title="Needs work" items={results.weakAreas} /><div className="rounded-2xl border border-[color-mix(in_srgb,var(--brand-blue)_24%,transparent)] bg-[var(--primary)]/5 p-4"><div className="flex items-center gap-2 text-sm font-black"><ShadecodeFeatureIcon feature="insights" size="sm" /> Cortex insight</div><p className="mt-2 text-sm leading-6 text-[var(--muted-foreground)]">{results.cortexInsight || "This practice result is feedback only. It will not affect verified mastery until the paper source can be confirmed."}</p></div></div></div><div className="mt-5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-raised)] p-2" role="tablist" aria-label="Exam results"><div className="grid grid-cols-2 gap-2"><button role="tab" aria-selected={tab === "overview"} onClick={() => setTab("overview")} className={`rounded-xl px-4 py-3 text-sm font-black ${tab === "overview" ? "bg-[var(--muted)]" : "text-[var(--muted-foreground)]"}`}>Topic overview</button><button role="tab" aria-selected={tab === "review"} onClick={() => setTab("review")} className={`rounded-xl px-4 py-3 text-sm font-black ${tab === "review" ? "bg-[var(--muted)]" : "text-[var(--muted-foreground)]"}`}>Review questions</button></div></div>{tab === "overview" ? <div role="tabpanel" aria-label="Topic overview" className="mt-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-raised)] p-4">{Object.entries(results.results.reduce<Record<string, { score: number; max: number }>>((acc, item) => { const key = item.topic || "General"; acc[key] ??= { score: 0, max: 0 }; acc[key].score += item.score; acc[key].max += item.maxScore; return acc; }, {})).map(([key, v]) => { const p = v.max ? Math.round(v.score / v.max * 100) : 0; return <div key={key} className="border-b border-[var(--card-border)] py-3 last:border-0"><div className="flex justify-between text-sm"><span className="font-bold">{key}</span><span className="font-black text-[var(--primary)]">{p}%</span></div><div className="mt-2 h-2 rounded-full bg-[var(--muted)]"><div className="h-full rounded-full bg-[var(--primary)]" style={{ width: `${p}%` }} /></div></div>; })}</div> : <div role="tabpanel" aria-label="Review questions" className="mt-3 space-y-2">{results.results.map((item, i) => <div key={`${item.questionId}-${i}`} className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-raised)]"><button aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)} className="flex min-h-14 w-full items-center gap-3 p-4 text-left"><span className={item.correct ? "text-emerald-500" : "text-red-500"}>{item.correct ? <CheckCircle2 size={18} /> : <AlertTriangle size={18} />}</span><span className="flex-1"><span className="block text-sm font-black">Question {i + 1} · {item.topic}</span><span className="text-xs text-[var(--muted-foreground)]">{item.score}/{item.maxScore} marks</span></span><ChevronDown size={16} /></button>{open === i && <div className="border-t border-[var(--card-border)] p-4 text-sm leading-6"><p className="font-bold">Feedback</p><p className="mt-1 text-[var(--muted-foreground)]">{item.feedback}</p>{item.modelAnswer && <><p className="mt-4 font-bold">Model answer</p><p className="mt-1 text-[var(--muted-foreground)]">{item.modelAnswer}</p></>}{(() => { const question = questions.find((candidate) => candidate.id === item.questionId); const answer = answers.find((candidate) => candidate.questionId === item.questionId)?.answer ?? ""; return question && answer.trim() && buildOfflineVerifyRubric(question) ? <div className="mt-4 border-t border-[var(--card-border)] pt-4"><p className="text-xs text-[var(--muted-foreground)]">This question has a supported answer key. You can run a separate check after the exam without changing your submitted score.</p><button type="button" disabled={verifyLoading} onClick={() => void verifyAnswer(question, answer)} className="mt-2 rounded-xl border border-[var(--primary)]/30 px-3 py-2 text-xs font-bold text-[var(--primary)] disabled:opacity-50">{verifyLoading ? "Checking…" : "Check this answer with Cortex Verify"}</button>{verifyError && <p role="alert" className="mt-2 text-xs text-red-500">{verifyError}</p>}{verifyResult && <div className="mt-3 rounded-xl bg-[var(--muted)] p-3"><p className="font-bold">{verifyResult.execution === "browser-local-deterministic" ? "On-device answer-key check" : "Cortex check"} · {verifyResult.correct ? "Correct" : "Needs review"}</p><p className="mt-1 text-xs leading-5 text-[var(--muted-foreground)]">{verifyResult.feedback}</p></div>}</div> : null; })()}</div>}</div>)}</div>}<div className="mt-6 flex gap-2"><button onClick={onNew} className="flex-1 rounded-2xl border border-[var(--border-subtle)] px-4 py-3.5 text-sm font-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"><RotateCcw size={16} className="mr-2 inline" />New exam</button><button onClick={onNew} className="flex-1 rounded-2xl bg-[var(--primary)] px-4 py-3.5 text-sm font-black text-[var(--primary-foreground)]"><Zap size={16} className="mr-2 inline" />Retake & improve</button></div></div></div>; }
function Insight({ title, items, good = false }: { title: string; items: string[]; good?: boolean }) { return <div className={`rounded-2xl border p-4 ${good ? "border-emerald-500/20 bg-emerald-500/5" : "border-amber-500/20 bg-amber-500/5"}`}><p className={`text-xs font-black uppercase tracking-wider ${good ? "text-emerald-500" : "text-amber-500"}`}>{title}</p><div className="mt-2 flex flex-wrap gap-2">{items?.length ? items.map((x) => <span key={x} className="rounded-full bg-[var(--card)] px-3 py-1.5 text-xs font-semibold">{x}</span>) : <span className="text-xs text-[var(--muted-foreground)]">None flagged.</span>}</div></div>; }
