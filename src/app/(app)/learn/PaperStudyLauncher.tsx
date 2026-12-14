"use client";

import { useEffect, useRef, useState } from "react";
import { Check, FileText, Loader2, Upload, X } from "lucide-react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { extractPaperInBrowser } from "@/lib/learn/browserPaperProcessor";

type Question = {
  questionNumber: string;
  sourcePageStart: number;
  sourcePageEnd: number;
  questionText: string;
  marks: number | null;
  extractionConfidence: number;
  extractionMethod: string;
  textQualityScore?: number;
  qualityFlags?: string[];
};

type PaperSessionSummary = {
  id: string;
  source_name: string;
  page_count: number;
  selected_page_start: number;
  selected_page_end: number;
  status: string;
  learning_plan?: { title?: string };
  progress?: { completedBlockIds?: string[] };
  updated_at: string;
};

type PaperStudyDraft = { file: File | null; pageStart: string; pageEnd: string; questions: Question[]; selectedQuestions: string[]; corrections: Record<string, string>; inspected: boolean; cloudConsent: boolean; };
const PAPER_STUDY_DB = "shadecode-paper-study";
const PAPER_STUDY_STORE = "drafts";
const PAPER_STUDY_DRAFT_KEY = "current";
function openPaperStudyDraftDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(PAPER_STUDY_DB, 1);
    request.onupgradeneeded = () => { if (!request.result.objectStoreNames.contains(PAPER_STUDY_STORE)) request.result.createObjectStore(PAPER_STUDY_STORE); };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
async function readPaperStudyDraft(): Promise<PaperStudyDraft | null> {
  const db = await openPaperStudyDraftDb();
  try { return await new Promise((resolve, reject) => { const request = db.transaction(PAPER_STUDY_STORE, 'readonly').objectStore(PAPER_STUDY_STORE).get(PAPER_STUDY_DRAFT_KEY); request.onsuccess = () => resolve((request.result as PaperStudyDraft | undefined) ?? null); request.onerror = () => reject(request.error); }); }
  finally { db.close(); }
}
async function writePaperStudyDraft(draft: PaperStudyDraft): Promise<void> {
  const db = await openPaperStudyDraftDb();
  try { await new Promise<void>((resolve, reject) => { const request = db.transaction(PAPER_STUDY_STORE, 'readwrite').objectStore(PAPER_STUDY_STORE).put(draft, PAPER_STUDY_DRAFT_KEY); request.onsuccess = () => resolve(); request.onerror = () => reject(request.error); }); }
  finally { db.close(); }
}
async function clearPaperStudyDraft(): Promise<void> {
  const db = await openPaperStudyDraftDb();
  try { await new Promise<void>((resolve, reject) => { const request = db.transaction(PAPER_STUDY_STORE, 'readwrite').objectStore(PAPER_STUDY_STORE).delete(PAPER_STUDY_DRAFT_KEY); request.onsuccess = () => resolve(); request.onerror = () => reject(request.error); }); }
  finally { db.close(); }
}

export default function PaperStudyLauncher({ standalone = false }: { standalone?: boolean } = {}) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(standalone);
  const [file, setFile] = useState<File | null>(null);
  const [pageStart, setPageStart] = useState("");
  const [pageEnd, setPageEnd] = useState("");
  const [questions, setQuestions] = useState<Question[]>([]);
  const [selectedQuestions, setSelectedQuestions] = useState<string[]>([]);
  const [corrections, setCorrections] = useState<Record<string, string>>({});
  const [inspected, setInspected] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recentSessions, setRecentSessions] = useState<PaperSessionSummary[]>([]);
  const [loadingSessions, setLoadingSessions] = useState(false);
  const [cloudConsent, setCloudConsent] = useState(false);
  const [draftRestored, setDraftRestored] = useState(false);
  const [draftStatus, setDraftStatus] = useState<"restored" | "saved" | "unavailable" | null>(null);

  useEffect(() => {
    let active = true;
    if (!standalone) { setDraftRestored(true); return; }
    readPaperStudyDraft().then(draft => {
      if (!active || !draft) return;
      setFile(draft.file); setPageStart(draft.pageStart ?? ''); setPageEnd(draft.pageEnd ?? '');
      setQuestions(Array.isArray(draft.questions) ? draft.questions : []);
      setSelectedQuestions(Array.isArray(draft.selectedQuestions) ? draft.selectedQuestions : []);
      setCorrections(draft.corrections ?? {}); setInspected(Boolean(draft.inspected)); setCloudConsent(Boolean(draft.cloudConsent));
      setDraftStatus('restored');
    }).catch(() => { if (active) setDraftStatus('unavailable'); }).finally(() => { if (active) setDraftRestored(true); });
    return () => { active = false; };
  }, [standalone]);

  useEffect(() => {
    if (!standalone || !draftRestored) return;
    const draft: PaperStudyDraft = { file, pageStart, pageEnd, questions, selectedQuestions, corrections, inspected, cloudConsent };
    writePaperStudyDraft(draft).then(() => setDraftStatus('saved')).catch(() => setDraftStatus('unavailable'));
  }, [standalone, draftRestored, file, pageStart, pageEnd, questions, selectedQuestions, corrections, inspected, cloudConsent]);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoadingSessions(true);
    fetch("/api/learn/paper", { cache: "no-store" })
      .then(async response => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || "Couldn't load recent paper sessions.");
        return data;
      })
      .then(data => { if (active) setRecentSessions(Array.isArray(data.sessions) ? data.sessions as PaperSessionSummary[] : []); })
      .catch(() => { if (active) setRecentSessions([]); })
      .finally(() => { if (active) setLoadingSessions(false); });
    return () => { active = false; };
  }, [open]);

  function resetSelection() {
    setQuestions([]);
    setSelectedQuestions([]);
    setCorrections({});
    setInspected(false);
    setCloudConsent(false);
    setError(null);
  }

  async function inspectPaper() {
    if (!file || busy) return;
    setBusy(true);
    setError(null);
    try {
      const ingestion = await extractPaperInBrowser(file, false);
      const response = await fetch("/api/learn/paper", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ingestion, pageStart, pageEnd, inspect: "1" }),
        cache: "no-store",
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Couldn't inspect the paper.");
      const nextQuestions = Array.isArray(data.questions) ? data.questions as Question[] : [];
      setQuestions(nextQuestions);
      setSelectedQuestions([]);
      setCorrections(Object.fromEntries(nextQuestions.map(question => [question.questionNumber, question.questionText])));
      setInspected(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't inspect the paper.");
    } finally {
      setBusy(false);
    }
  }

  async function processPaper() {
    if (!file || busy) return;
    setBusy(true);
    setError(null);
    try {
      const ingestion = await extractPaperInBrowser(file, cloudConsent, { start: pageStart, end: pageEnd });
      const questionCorrections = Object.entries(corrections)
        .filter(([number, text]) => {
          const original = questions.find(question => question.questionNumber === number)?.questionText ?? "";
          return text.trim() && text.trim() !== original.trim();
        })
        .map(([questionNumber, correctedText]) => ({ questionNumber, correctedText: correctedText.trim() }));
      const response = await fetch("/api/learn/paper", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ingestion,
          pageStart,
          pageEnd,
          cloudConsent: cloudConsent ? "1" : "0",
          questionNumbers: selectedQuestions.length ? JSON.stringify(selectedQuestions) : "",
          questionCorrections: questionCorrections.length ? JSON.stringify(questionCorrections) : "",
        }),
        cache: "no-store",
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.id) throw new Error(data.error || "Couldn't process the paper.");
      await clearPaperStudyDraft().catch(() => undefined);
      router.push(`/learn/paper/${data.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't process the paper.");
    } finally {
      setBusy(false);
    }
  }

  function toggleQuestion(number: string) {
    setSelectedQuestions(current => current.includes(number) ? current.filter(item => item !== number) : [...current, number]);
  }

  if (!open) {
    return (
      <Link href="/learn/paper/new" className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-[var(--card-border)] bg-[var(--card)] px-4 text-sm font-bold transition hover:border-[var(--primary)]">
        <FileText className="h-4 w-4 text-[var(--primary)]" /> Study from a paper
      </Link>
    );
  }

  return (
    <div className={standalone ? "min-h-screen bg-[var(--background)] px-4 py-6 text-[var(--foreground)] sm:px-6 sm:py-10" : ""}>
    <section className={`rounded-3xl border border-[var(--card-border)] bg-[var(--card)] p-5 shadow-sm sm:p-6 ${standalone ? "mx-auto w-full max-w-5xl" : ""}`} aria-label="Study from a paper">
      {standalone && draftStatus && <p className="mb-3 text-[11px] text-[var(--muted-foreground)]" role="status">{draftStatus === "restored" ? "Your previous paper and work were restored from this device." : draftStatus === "saved" ? "Draft saved on this device. It will be available after a refresh." : "Local draft storage is unavailable in this browser. Keep this tab open until your session is created."}</p>}
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-sm font-bold"><FileText className="h-4 w-4 text-[var(--primary)]" /> Study from a paper</div>
          <p className="mt-1 text-xs text-[var(--muted-foreground)]">Upload a paper. Cortex reads every page by default, then lets you narrow the lesson to specific questions if you want.</p>
        </div>
        {!standalone && <button type="button" onClick={() => { setOpen(false); setFile(null); resetSelection(); }} className="rounded-lg p-2 hover:bg-[var(--surface)]" aria-label="Close"><X className="h-4 w-4" /></button>}
      </div>

      {(loadingSessions || recentSessions.length > 0) && (
        <div className="mt-4 rounded-2xl border border-[var(--card-border)] bg-[var(--surface)] p-4">
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs font-black uppercase tracking-wide text-[var(--muted-foreground)]">Recent paper sessions</p>
            {loadingSessions && <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--muted-foreground)]" />}
          </div>
          <div className="mt-2 space-y-2">
            {recentSessions.filter(item => item.status === "processed").slice(0, 5).map(item => (
              <button key={item.id} type="button" onClick={() => router.push(`/learn/paper/${item.id}`)} className="flex w-full items-center justify-between gap-3 rounded-xl border border-[var(--card-border)] bg-[var(--card)] p-3 text-left transition hover:border-[var(--primary)]">
                <span className="min-w-0">
                  <span className="block truncate text-sm font-bold">{item.learning_plan?.title || item.source_name}</span>
                  <span className="mt-1 block text-[10px] text-[var(--muted-foreground)]">{item.source_name} · Pages {item.selected_page_start}–{item.selected_page_end} · {item.progress?.completedBlockIds?.length ?? 0} checkpoints completed</span>
                </span>
                <span className="shrink-0 text-xs font-bold text-[var(--primary)]">Resume</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto_auto]">
        <button type="button" onClick={() => inputRef.current?.click()} className="flex min-h-12 min-w-0 items-center gap-3 rounded-xl border border-dashed border-[var(--card-border)] bg-[var(--surface)] px-4 text-left hover:border-[var(--primary)]">
          <Upload className="h-5 w-5 shrink-0 text-[var(--primary)]" />
          <span className="min-w-0 truncate text-sm font-semibold">{file ? file.name : "Choose PDF question paper"}</span>
        </button>
        <input ref={inputRef} type="file" accept="application/pdf,.pdf" className="hidden" onChange={(e) => { setFile(e.target.files?.[0] ?? null); resetSelection(); }} />
        <label className="flex min-h-12 items-center gap-2 rounded-xl border border-[var(--card-border)] bg-[var(--surface)] px-3 text-xs font-semibold">From <input aria-label="First page (optional)" placeholder="All" inputMode="numeric" min="1" type="number" value={pageStart} onChange={(e) => { setPageStart(e.target.value); resetSelection(); }} className="w-12 bg-transparent text-center outline-none" /></label>
        <label className="flex min-h-12 items-center gap-2 rounded-xl border border-[var(--card-border)] bg-[var(--surface)] px-3 text-xs font-semibold">To <input aria-label="Last page (optional)" placeholder="All" inputMode="numeric" min="1" type="number" value={pageEnd} onChange={(e) => { setPageEnd(e.target.value); resetSelection(); }} className="w-12 bg-transparent text-center outline-none" /></label>
      </div>

      {!inspected ? (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <p className="text-[11px] text-[var(--muted-foreground)]">Default: all pages in the PDF. Up to 40 pages can be processed per session. For a longer PDF, enter the page range you want to study.</p>
          <button type="button" onClick={() => void inspectPaper()} disabled={!file || busy} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[var(--primary)] px-5 text-sm font-bold text-[var(--primary-foreground)] disabled:opacity-50">
            {busy ? <><Loader2 className="h-4 w-4 animate-spin" /> Reading paper…</> : "Read paper"}
          </button>
        </div>
      ) : (
        <>
          <div className="mt-4 rounded-2xl border border-[var(--card-border)] bg-[var(--surface)] p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-bold">{questions.length ? `${questions.length} question${questions.length === 1 ? "" : "s"} found` : "No reliable top-level questions found"}</p>
                <p className="mt-1 text-[11px] leading-5 text-[var(--muted-foreground)]">{questions.length ? "Select specific questions, or leave everything unselected to teach the full page range." : "Enable Cortex AI to build a guided lesson from these pages even when reliable question numbering cannot be extracted."}</p>
              </div>
              {questions.length > 0 && <button type="button" onClick={() => setSelectedQuestions(selectedQuestions.length === questions.length ? [] : questions.map(q => q.questionNumber))} className="rounded-lg px-3 py-2 text-xs font-bold hover:bg-[var(--card)]">{selectedQuestions.length === questions.length ? "Clear selection" : "Select all"}</button>}
            </div>
            {questions.length > 0 && (
              <div className="mt-3 max-h-72 space-y-2 overflow-y-auto">
                {questions.map(question => {
                  const selected = selectedQuestions.includes(question.questionNumber);
                  const uncertain = question.extractionConfidence < 0.95 || (question.textQualityScore ?? 1) < 0.95 || Boolean(question.qualityFlags?.length);
                  return (
                    <label key={question.questionNumber} className="flex cursor-pointer gap-3 rounded-xl border border-[var(--card-border)] bg-[var(--card)] p-3">
                      <input type="checkbox" checked={selected} onChange={() => toggleQuestion(question.questionNumber)} className="mt-1 h-4 w-4 accent-[var(--primary)]" />
                      <span className="min-w-0">
                        <span className="flex flex-wrap items-center gap-2 text-sm font-bold">
                          Q{question.questionNumber}
                          <span className="text-[10px] font-semibold text-[var(--muted-foreground)]">Pages {question.sourcePageStart}–{question.sourcePageEnd}{question.marks ? ` · ${question.marks} marks` : ""}</span>
                          {uncertain && <span className="rounded-full border border-[var(--card-border)] px-2 py-0.5 text-[9px] font-bold">Verify wording</span>}
                        </span>
                        <span className="mt-1 block text-xs leading-5 text-[var(--muted-foreground)]">{question.questionText}</span>
                        {uncertain && (
                          <span className="mt-2 block">
                            <span className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-[var(--primary)]">Verify extracted text</span>
                            <textarea
                              value={corrections[question.questionNumber] ?? question.questionText}
                              onChange={event => setCorrections(current => ({ ...current, [question.questionNumber]: event.target.value }))}
                              onClick={event => event.stopPropagation()}
                              onChangeCapture={event => event.stopPropagation()}
                              rows={4}
                              className="w-full rounded-xl border border-[var(--card-border)] bg-[var(--surface)] p-3 text-xs leading-5 outline-none focus:border-[var(--primary)]"
                              aria-label={`Corrected text for question ${question.questionNumber}`}
                            />
                            <span className="mt-1 block text-[10px] text-[var(--muted-foreground)]">Local extraction is a first pass. Check symbols, powers, units and any figure references against the PDF. Your correction is sent to Cortex as student-verified wording; the original remains in provenance.</span>
                          </span>
                        )}
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>

          <label className="mt-4 flex cursor-pointer items-start gap-3 rounded-xl border border-[var(--card-border)] bg-[var(--surface)] p-3">
            <input type="checkbox" checked={cloudConsent} onChange={event => setCloudConsent(event.target.checked)} className="mt-1 h-4 w-4 accent-[var(--primary)]" />
            <span className="text-xs leading-5"><span className="font-bold">Allow Cortex AI to work with the local extraction and inspect the PDF pages.</span> The original PDF stays on this device. Shadecode receives extracted text and page provenance; with consent, selected rendered page images are also sent to Cortex AI to verify notation, figures and context before the guided lesson is built.</span>
          </label>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <p className="text-[11px] text-[var(--muted-foreground)]">{cloudConsent ? (selectedQuestions.length ? `Cortex AI will teach ${selectedQuestions.length} selected question${selectedQuestions.length === 1 ? "" : "s"} with page context.` : "Cortex AI will build a guided lesson from the selected pages.") : "Local extraction only. No PDF is sent to an AI provider; visual and mathematical transcription may need manual verification."}</p>
            <button type="button" onClick={() => void processPaper()} disabled={!file || busy || (!cloudConsent && questions.length === 0)} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[var(--primary)] px-5 text-sm font-bold text-[var(--primary-foreground)] disabled:opacity-50">
              {busy ? <><Loader2 className="h-4 w-4 animate-spin" /> {cloudConsent ? "Building lesson…" : "Creating self-check…"}</> : <><Check className="h-4 w-4" /> {cloudConsent ? "Build guided lesson" : questions.length === 0 ? "Enable Cortex AI to continue" : "Create self-check session"}</>}
            </button>
          </div>
        </>
      )}

      {error && <p role="alert" className="mt-3 rounded-xl border border-[var(--card-border)] bg-[var(--surface)] p-3 text-xs font-medium text-[var(--destructive,#ef4444)]">{error}</p>}
    </section>
    </div>
  );
}
