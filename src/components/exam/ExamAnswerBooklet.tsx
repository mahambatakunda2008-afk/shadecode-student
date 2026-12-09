"use client";

import { useMemo, useState } from "react";
import { BookPlus, ChevronLeft, ChevronRight, FileText } from "lucide-react";
import StudyCanvas from "@/components/studyspace/StudyCanvas";
import type { ExamAnswerBookletPage } from "@/lib/local-first/exam-attempt";

type Question = { id: number; topic: string };
type Props = {
  attemptId: string;
  questions: Question[];
  pages: ExamAnswerBookletPage[];
  onChange: (pages: ExamAnswerBookletPage[]) => void;
};

export default function ExamAnswerBooklet({ attemptId, questions, pages, onChange }: Props) {
  const [activeId, setActiveId] = useState<string | null>(pages[0]?.id ?? null);
  const activePage = useMemo(() => pages.find((page) => page.id === activeId) ?? pages[0] ?? null, [activeId, pages]);

  const addPage = () => {
    const page: ExamAnswerBookletPage = {
      id: crypto.randomUUID(),
      pageNumber: pages.length + 1,
      questionId: activePage?.questionId,
      text: "",
      strokes: [],
    };
    onChange([...pages, page]);
    setActiveId(page.id);
  };

  const updatePage = (patch: Partial<ExamAnswerBookletPage>) => {
    if (!activePage) return;
    onChange(pages.map((page) => page.id === activePage.id ? { ...page, ...patch } : page));
  };

  const move = (direction: -1 | 1) => {
    if (!activePage) return;
    const index = pages.findIndex((page) => page.id === activePage.id);
    const next = pages[index + direction];
    if (next) setActiveId(next.id);
  };

  return (
    <section className="overflow-hidden rounded-2xl border border-[var(--card-border)] bg-[var(--card)]" aria-label="Examination answer booklet">
      <header className="flex flex-wrap items-center gap-3 border-b border-[var(--card-border)] p-4">
        <div className="flex min-w-0 flex-1 items-center gap-2"><FileText size={18} className="text-[var(--primary)]" /><div><h2 className="text-sm font-black">Answer booklet</h2><p className="text-[11px] text-[var(--muted-foreground)]">Typed answers and handwritten working</p></div></div>
        <button type="button" onClick={addPage} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-[var(--primary)] px-3 py-2 text-xs font-black text-[var(--primary-foreground)]"><BookPlus size={15} /> Add page</button>
      </header>
      {!activePage ? (
        <div className="flex min-h-64 flex-col items-center justify-center px-6 text-center"><FileText size={32} className="text-[var(--muted-foreground)]" /><p className="mt-3 text-sm font-bold">Start your answer booklet</p><p className="mt-1 text-xs text-[var(--muted-foreground)]">Add a page for long answers, calculations or continuation work.</p><button type="button" onClick={addPage} className="mt-4 rounded-xl bg-[var(--primary)] px-4 py-2.5 text-xs font-black text-[var(--primary-foreground)]">Create first page</button></div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--card-border)] px-4 py-3">
            <div className="flex items-center gap-1"><button type="button" aria-label="Previous answer page" onClick={() => move(-1)} disabled={pages.findIndex((page) => page.id === activePage.id) <= 0} className="min-h-10 min-w-10 rounded-lg hover:bg-[var(--muted)] disabled:opacity-30"><ChevronLeft size={17} /></button><span className="min-w-24 text-center text-xs font-bold tabular-nums">Page {pages.findIndex((page) => page.id === activePage.id) + 1} / {pages.length}</span><button type="button" aria-label="Next answer page" onClick={() => move(1)} disabled={pages.findIndex((page) => page.id === activePage.id) >= pages.length - 1} className="min-h-10 min-w-10 rounded-lg hover:bg-[var(--muted)] disabled:opacity-30"><ChevronRight size={17} /></button></div>
            <label className="flex items-center gap-2 text-xs font-bold">Question <select aria-label="Link answer page to question" value={activePage.questionId ?? ""} onChange={(event) => updatePage({ questionId: event.target.value ? Number(event.target.value) : undefined })} className="min-h-10 max-w-52 rounded-lg border border-[var(--card-border)] bg-[var(--surface-raised)] px-2"><option value="">Unlinked / general</option>{questions.map((question, index) => <option key={question.id} value={question.id}>Q{index + 1} · {question.topic}</option>)}</select></label>
          </div>
          <div className="space-y-4 bg-slate-100 p-3 text-slate-900 sm:p-5">
            <div className="mx-auto max-w-3xl rounded-sm bg-white p-5 shadow-sm sm:p-8">
              <div className="flex justify-between border-b border-slate-200 pb-3 text-[10px] font-bold uppercase tracking-wider text-slate-500"><span>{activePage.questionId ? `Question ${questions.findIndex((question) => question.id === activePage.questionId) + 1}` : "General working"}</span><span>Answer booklet · Page {activePage.pageNumber}</span></div>
              <textarea aria-label="Typed answer booklet response" value={activePage.text} onChange={(event) => updatePage({ text: event.target.value })} rows={9} placeholder="Write your answer here. You can include explanations, calculations and structured responses…" className="mt-4 min-h-64 w-full resize-y border-0 bg-transparent text-sm leading-8 outline-none placeholder:text-slate-400 focus:ring-0" />
            </div>
            <div className="mx-auto max-w-3xl rounded-sm bg-white p-3 shadow-sm sm:p-5">
              <p className="mb-3 text-xs font-bold text-slate-600">Handwritten working and diagrams</p>
              <StudyCanvas storageKey={`exam-booklet:${attemptId}:${activePage.id}`} height={340} onChange={(canvas) => updatePage({ canvas })} />
            </div>
          </div>
        </>
      )}
      <footer className="border-t border-[var(--card-border)] px-4 py-2 text-[10px] text-[var(--muted-foreground)]">Pages are saved with this examination attempt. Add continuation pages whenever you need more space.</footer>
    </section>
  );
}
