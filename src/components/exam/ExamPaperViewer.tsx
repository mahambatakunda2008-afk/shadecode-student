"use client";

import { useEffect, useRef, useState } from "react";
import { FileUp, ChevronLeft, ChevronRight, ZoomIn, ZoomOut, RotateCcw, Loader2, FileText } from "lucide-react";

type PdfPage = { getViewport: (options: { scale: number }) => { width: number; height: number }; render: (options: { canvas: HTMLCanvasElement; canvasContext: CanvasRenderingContext2D; viewport: { width: number; height: number } }) => { promise: Promise<void>; cancel: () => void } };
type PdfDocument = { numPages: number; getPage: (page: number) => Promise<PdfPage>; destroy: () => Promise<void> };
type PdfJs = { GlobalWorkerOptions: { workerSrc: string }; getDocument: (options: { data: Uint8Array }) => { promise: Promise<PdfDocument>; destroy: () => void } };

type Props = {
  onDocumentLoaded?: (metadata: { name: string; pageCount: number; size: number; contentHash: string; pageWidth: number; pageHeight: number }) => void;
};

export default function ExamPaperViewer({ onDocumentLoaded }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const documentRef = useRef<PdfDocument | null>(null);
  const loadingRef = useRef<{ destroy: () => void } | null>(null);
  const renderRef = useRef<{ cancel: () => void } | null>(null);
  const [fileName, setFileName] = useState("");
  const [pageCount, setPageCount] = useState(0);
  const [pageNumber, setPageNumber] = useState(1);
  const [scale, setScale] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => () => {
    renderRef.current?.cancel();
    loadingRef.current?.destroy();
    void documentRef.current?.destroy();
  }, []);

  useEffect(() => {
    let cancelled = false;
    const render = async () => {
      const doc = documentRef.current;
      const canvas = canvasRef.current;
      if (!doc || !canvas || !pageCount) return;
      renderRef.current?.cancel();
      try {
        const page = await doc.getPage(pageNumber);
        if (cancelled) return;
        const viewport = page.getViewport({ scale });
        const outputScale = Math.min(typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1, 1.5);
        const context = canvas.getContext("2d", { alpha: false });
        if (!context) throw new Error("This browser could not create a PDF drawing surface.");
        canvas.width = Math.floor(viewport.width * outputScale);
        canvas.height = Math.floor(viewport.height * outputScale);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;
        const task = page.render({ canvas, canvasContext: context, viewport: { width: viewport.width * outputScale, height: viewport.height * outputScale } });
        renderRef.current = task;
        await task.promise;
      } catch (cause) {
        if (!cancelled && !(cause instanceof Error && cause.name === "RenderingCancelledException")) {
          setError(cause instanceof Error ? cause.message : "This page could not be rendered.");
        }
      }
    };
    void render();
    return () => { cancelled = true; renderRef.current?.cancel(); };
  }, [pageCount, pageNumber, scale]);

  const openFile = async (file?: File) => {
    if (!file) return;
    if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
      setError("Choose a PDF examination paper.");
      return;
    }
    if (file.size > 40 * 1024 * 1024) {
      setError("This paper is larger than 40 MB. Choose a smaller PDF to keep the exam room responsive.");
      return;
    }
    setLoading(true);
    setError(null);
    renderRef.current?.cancel();
    loadingRef.current?.destroy();
    await documentRef.current?.destroy();
    documentRef.current = null;
    try {
      const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs") as unknown as PdfJs;
      pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/legacy/build/pdf.worker.mjs", import.meta.url).toString();
      const buffer = await file.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      const digest = await crypto.subtle.digest("SHA-256", buffer);
      const contentHash = Array.from(new Uint8Array(digest), (value) => value.toString(16).padStart(2, "0")).join("");
      const task = pdfjs.getDocument({ data: bytes });
      loadingRef.current = task;
      const doc = await task.promise;
      documentRef.current = doc;
      setFileName(file.name);
      setPageCount(doc.numPages);
      setPageNumber(1);
      setScale(1);
      const firstPage = await doc.getPage(1);
      const dimensions = firstPage.getViewport({ scale: 1 });
      onDocumentLoaded?.({ name: file.name, pageCount: doc.numPages, size: file.size, contentHash, pageWidth: dimensions.width, pageHeight: dimensions.height });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The PDF could not be opened. The original file has not been changed.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="overflow-hidden rounded-2xl border border-[var(--card-border)] bg-[var(--card)]" aria-label="Examination paper viewer">
      <div className="flex flex-wrap items-center gap-2 border-b border-[var(--card-border)] p-3">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <FileText size={17} className="shrink-0 text-[var(--primary)]" />
          <div className="min-w-0"><p className="text-sm font-black">Original examination paper</p><p className="truncate text-[11px] text-[var(--muted-foreground)]">{fileName || "Open a PDF to begin"}</p></div>
        </div>
        <input ref={inputRef} type="file" accept="application/pdf,.pdf" className="hidden" onChange={(event) => { void openFile(event.target.files?.[0]); event.currentTarget.value = ""; }} />
        <button type="button" onClick={() => inputRef.current?.click()} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-[var(--primary)] px-3 py-2 text-xs font-black text-[var(--primary-foreground)]"><FileUp size={15} /> Open PDF</button>
      </div>
      {error && <p role="alert" className="m-3 rounded-xl bg-red-500/10 p-3 text-xs text-red-600">{error}</p>}
      {loading && <div className="flex min-h-48 items-center justify-center gap-2 text-sm text-[var(--muted-foreground)]"><Loader2 size={18} className="animate-spin" /> Opening paper…</div>}
      {!loading && !pageCount && !error && <div className="flex min-h-64 flex-col items-center justify-center px-6 text-center"><FileText size={34} className="text-[var(--muted-foreground)]" /><p className="mt-3 text-sm font-bold">Bring your examination paper</p><p className="mt-1 max-w-sm text-xs leading-5 text-[var(--muted-foreground)]">Open a Cambridge or ZIMSEC PDF. The original page layout and diagrams are preserved. Your annotations will be a separate layer.</p></div>}
      {pageCount > 0 && !loading && <><div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--card-border)] px-3 py-2"><div className="flex items-center gap-1"><button type="button" aria-label="Previous paper page" disabled={pageNumber <= 1} onClick={() => setPageNumber((value) => Math.max(1, value - 1))} className="min-h-10 min-w-10 rounded-lg hover:bg-[var(--muted)] disabled:opacity-30"><ChevronLeft size={18} /></button><span className="min-w-20 text-center text-xs font-bold tabular-nums">Page {pageNumber} / {pageCount}</span><button type="button" aria-label="Next paper page" disabled={pageNumber >= pageCount} onClick={() => setPageNumber((value) => Math.min(pageCount, value + 1))} className="min-h-10 min-w-10 rounded-lg hover:bg-[var(--muted)] disabled:opacity-30"><ChevronRight size={18} /></button></div><div className="flex items-center gap-1"><button type="button" aria-label="Zoom out" disabled={scale <= 0.65} onClick={() => setScale((value) => Math.max(0.65, Math.round((value - 0.15) * 100) / 100))} className="min-h-10 min-w-10 rounded-lg hover:bg-[var(--muted)] disabled:opacity-30"><ZoomOut size={17} /></button><span className="w-12 text-center text-xs font-bold tabular-nums">{Math.round(scale * 100)}%</span><button type="button" aria-label="Zoom in" disabled={scale >= 1.8} onClick={() => setScale((value) => Math.min(1.8, Math.round((value + 0.15) * 100) / 100))} className="min-h-10 min-w-10 rounded-lg hover:bg-[var(--muted)] disabled:opacity-30"><ZoomIn size={17} /></button><button type="button" aria-label="Reset zoom" onClick={() => setScale(1)} className="min-h-10 min-w-10 rounded-lg hover:bg-[var(--muted)]"><RotateCcw size={15} /></button></div></div><div className="max-h-[72vh] overflow-auto bg-slate-200 p-3 sm:p-5"><div className="mx-auto w-fit max-w-full overflow-hidden rounded-sm bg-white shadow-xl"><canvas ref={canvasRef} aria-label={`Page ${pageNumber} of ${fileName}`} className="block max-w-none" /></div></div></>}
      <p className="border-t border-[var(--card-border)] px-3 py-2 text-[10px] text-[var(--muted-foreground)]">Original PDF is read-only. Student writing and annotations are stored separately.</p>
    </section>
  );
}
