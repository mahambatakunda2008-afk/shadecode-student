"use client";

import { FileText, ChevronLeft, ChevronRight } from "lucide-react";
import { renderMath as math } from "@/lib/exam/mathText";
import { paginateExamQuestions } from "@/lib/exam/reconstructedPaper";
import StudyCanvas from "@/components/studyspace/StudyCanvas";
import type { ExamPaperPageAnnotations } from "@/lib/local-first/exam-attempt";

type PaperQuestion = {
  id: number;
  type: "multiple_choice" | "short_answer" | "structured" | "essay";
  question: string;
  options?: string[];
  marks: number;
  topic: string;
};

type Props = {
  subject: string;
  topic: string;
  level: string;
  questions: PaperQuestion[];
  currentIndex: number;
  attemptId: string;
  pageAnnotations: ExamPaperPageAnnotations[];
  onSelectQuestion: (index: number) => void;
  onPageCanvasChange: (pageIndex: number, snapshot: string) => void;
  onPageWorkingChange: (pageIndex: number, working: string) => void;
};

const QUESTIONS_PER_PAGE = 3;

export default function ExamReconstructedPaper({ subject, topic, level, questions, currentIndex, attemptId, pageAnnotations, onSelectQuestion, onPageCanvasChange, onPageWorkingChange }: Props) {
  const pages = paginateExamQuestions(questions, QUESTIONS_PER_PAGE);
  const pageCount = Math.max(1, pages.length);
  const activePage = Math.floor(currentIndex / QUESTIONS_PER_PAGE);

  return (
    <section aria-label="Reconstructed digital examination paper" className="overflow-hidden rounded-2xl border border-[var(--card-border)] bg-[var(--card)]">
      <header className="flex flex-wrap items-center gap-3 border-b border-[var(--card-border)] p-3">
        <div className="flex min-w-0 flex-1 items-center gap-2"><FileText size={18} className="text-[var(--primary)]" /><div className="min-w-0"><h2 className="text-sm font-black">Digital paper</h2><p className="text-[11px] text-[var(--muted-foreground)]">Built from this attempt's structured questions</p></div></div>
      </header>
      <div className="flex items-center justify-between gap-2 border-b border-[var(--card-border)] px-3 py-2">
        <button type="button" onClick={() => onSelectQuestion(Math.max(0, activePage * QUESTIONS_PER_PAGE - QUESTIONS_PER_PAGE))} disabled={activePage === 0} className="inline-flex min-h-10 items-center gap-1 rounded-lg px-2 text-xs font-bold disabled:opacity-30"><ChevronLeft size={15} /> Previous page</button>
        <span className="text-xs font-bold tabular-nums">Page {activePage + 1} of {pageCount}</span>
        <button type="button" onClick={() => onSelectQuestion(Math.min(questions.length - 1, (activePage + 1) * QUESTIONS_PER_PAGE))} disabled={activePage >= pageCount - 1} className="inline-flex min-h-10 items-center gap-1 rounded-lg px-2 text-xs font-bold disabled:opacity-30">Next page <ChevronRight size={15} /></button>
      </div>
      <div className="max-h-[min(78vh,1000px)] overflow-auto bg-slate-200 p-3 sm:p-5">
        {pages.map((pageQuestions, pageIndex) => pageIndex !== activePage ? null : (
          <article key={pageIndex} className={`mx-auto mb-4 min-h-[900px] w-full max-w-[794px] bg-white px-7 py-8 text-slate-900 shadow-md sm:px-12 sm:py-12 ${pageIndex === activePage ? "block" : "hidden"}`}>
            <div className="border-b-2 border-slate-900 pb-5 text-center">
              <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-500">Shadecode Student · Examination simulation</p>
              <h3 className="mt-3 text-xl font-black">{subject}</h3>
              <p className="mt-1 text-xs font-semibold">{topic || "Mixed topics"} · {level}</p>
              <div className="mt-5 flex justify-between text-[10px] font-bold uppercase tracking-wider"><span>Paper 1</span><span>Time managed by exam timer</span></div>
            </div>
            <div className="mt-7 space-y-8">
              {pageQuestions.map((question, localIndex) => {
                const index = pageIndex * QUESTIONS_PER_PAGE + localIndex;
                return (
                  <section key={question.id} id={`reconstructed-question-${question.id}`} className={`break-inside-avoid rounded-lg p-2 -mx-2 ${index === currentIndex ? "ring-2 ring-blue-500/30 bg-blue-50/30" : ""}`}>
                    <button type="button" onClick={() => onSelectQuestion(index)} className="flex w-full items-start justify-between gap-3 text-left">
                      <span className="text-sm font-black">Question {index + 1}</span>
                      <span className="shrink-0 text-xs font-bold">[{question.marks} mark{question.marks === 1 ? "" : "s"}]</span>
                    </button>
                    <div className="mt-3 text-[13px] leading-7" dangerouslySetInnerHTML={{ __html: math(question.question) }} />
                    {question.options?.length ? <ol className="mt-4 space-y-2 pl-7 text-[13px] leading-6" type="A">{question.options.map((option, optionIndex) => <li key={optionIndex} dangerouslySetInnerHTML={{ __html: math(option) }} />)}</ol> : null}
                    <p className="mt-3 text-right text-[9px] font-semibold uppercase tracking-wider text-slate-400">{question.topic} · {question.type.replace("_", " ")}</p>
                  </section>
                );
              })}
            </div>
            <div className="mt-8 border-t border-dashed border-slate-300 pt-5">
              <div className="mb-3"><p className="text-xs font-black uppercase tracking-wider">Your working on this page</p><p className="mt-1 text-[10px] leading-5 text-slate-500">Write calculations, draw diagrams and annotate this reconstructed paper page. Your strokes are saved with the attempt.</p></div>
              <StudyCanvas storageKey={"exam-reconstructed-paper:" + attemptId + ":page:" + pageIndex} height={360} initialSnapshot={pageAnnotations.find((entry) => entry.pageIndex === pageIndex)?.canvasSnapshot} initialWorking={pageAnnotations.find((entry) => entry.pageIndex === pageIndex)?.writtenWorking} onSnapshotChange={(snapshot) => onPageCanvasChange(pageIndex, snapshot)} onWorkingChange={(working) => onPageWorkingChange(pageIndex, working)} />
            </div>
            <footer className="mt-8 flex justify-between border-t border-slate-200 pt-3 text-[9px] font-semibold text-slate-400"><span>Shadecode Student · Paper writing page</span><span>{pageIndex + 1}</span></footer>
          </article>
        ))}
      </div>
      <p className="border-t border-[var(--card-border)] px-3 py-2 text-[10px] text-[var(--muted-foreground)]">This is a clean layout of the structured questions in this attempt, not an OCR reconstruction or a facsimile of an uploaded examination PDF.</p>
    </section>
  );
}
