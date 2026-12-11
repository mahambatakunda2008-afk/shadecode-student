"use client";

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import type { ExamPaperPageAnnotations, ExamPaperStroke, ExamPaperInkPoint, ExamPaperSource } from "@/lib/local-first/exam-attempt";
import { getExamPaperBlob, saveExamPaperBlob } from "@/lib/local-first/exam-paper-blob";
import { FileUp, ChevronLeft, ChevronRight, ZoomIn, ZoomOut, RotateCcw, Loader2, FileText } from "lucide-react";

type PdfPage = { getViewport: (options: { scale: number }) => { width: number; height: number }; render: (options: { canvasContext: CanvasRenderingContext2D; viewport: unknown }) => { promise: Promise<void>; cancel: () => void } };
type PdfDocument = { numPages: number; getPage: (page: number) => Promise<PdfPage>; destroy: () => Promise<void> };
type PdfJs = { GlobalWorkerOptions: { workerSrc: string }; getDocument: (options: { data: Uint8Array }) => { promise: Promise<PdfDocument>; destroy: () => void } };

type Props = {
  userId?: string;
  attemptId?: string;
  initialSource?: ExamPaperSource;
  initialFile?: File | null;
  onDocumentLoaded?: (metadata: { name: string; pageCount: number; size: number; contentHash: string; pageWidth: number; pageHeight: number }) => void;
  annotations?: ExamPaperPageAnnotations[];
  onAnnotationsChange?: (pageIndex: number, strokes: ExamPaperStroke[]) => void;
};

export default function ExamPaperViewer({ userId, attemptId, initialSource, initialFile, onDocumentLoaded, annotations = [], onAnnotationsChange }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const inkCanvasRef = useRef<HTMLCanvasElement>(null);
  const activeStrokeRef = useRef<ExamPaperStroke | null>(null);
  const activeStrokePageRef = useRef<number | null>(null);
  const documentRef = useRef<PdfDocument | null>(null);
  const loadingRef = useRef<{ destroy: () => void } | null>(null);
  const renderRef = useRef<{ cancel: () => void } | null>(null);
  const [fileName, setFileName] = useState("");
  const [pageCount, setPageCount] = useState(0);
  const [pageNumber, setPageNumber] = useState(1);
  const [scale, setScale] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tool, setTool] = useState<"pen" | "highlighter" | "eraser">("pen");
  const [activeStrokes, setActiveStrokes] = useState<ExamPaperStroke[]>([]);
  const [renderedPage, setRenderedPage] = useState(0);
  const [restoreNotice, setRestoreNotice] = useState<string | null>(null);
  const restoredKeyRef = useRef("");
  const restoreIdentityRef = useRef("");
  const loadGenerationRef = useRef(0);
  const loadedContentHashRef = useRef("");
  const openFileRef = useRef<(file?: File, expectedContentHash?: string) => Promise<void>>(async () => undefined);

  useEffect(() => () => {
    // Invalidate imports, PDF.js loads and IndexedDB saves that outlive this
    // viewer (for example, when the student switches away from the paper tab).
    loadGenerationRef.current += 1;
    renderRef.current?.cancel();
    renderRef.current = null;
    loadingRef.current?.destroy();
    loadingRef.current = null;
    const document = documentRef.current;
    documentRef.current = null;
    void document?.destroy();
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
        const renderViewport = page.getViewport({ scale: scale * outputScale });
        const context = canvas.getContext("2d", { alpha: false });
        if (!context) throw new Error("This browser could not create a PDF drawing surface.");
        canvas.width = Math.floor(renderViewport.width);
        canvas.height = Math.floor(renderViewport.height);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;
        const task = page.render({ canvasContext: context, viewport: renderViewport });
        renderRef.current = task;
        await task.promise;
        if (!cancelled) setRenderedPage(pageNumber);
      } catch (cause) {
        if (!cancelled && !(cause instanceof Error && cause.name === "RenderingCancelledException")) {
          setError(cause instanceof Error ? cause.message : "This page could not be rendered.");
        }
      }
    };
    void render();
    return () => { cancelled = true; renderRef.current?.cancel(); };
  }, [pageCount, pageNumber, scale]);

  useEffect(() => {
    setActiveStrokes(annotations.find((entry) => entry.pageIndex === pageNumber - 1)?.strokes ?? []);
  }, [annotations, pageNumber]);

  useEffect(() => {
    const ink = inkCanvasRef.current;
    const paper = canvasRef.current;
    if (!ink || !paper || renderedPage !== pageNumber || !pageCount) return;
    ink.width = paper.width;
    ink.height = paper.height;
    ink.style.width = paper.style.width;
    ink.style.height = paper.style.height;
    const context = ink.getContext("2d");
    if (!context) return;
    context.clearRect(0, 0, ink.width, ink.height);
    for (const stroke of activeStrokes) {
      if (!stroke.points.length) continue;
      context.save();
      context.globalCompositeOperation = stroke.tool === "eraser" ? "destination-out" : "source-over";
      context.globalAlpha = stroke.tool === "highlighter" ? 0.28 : 1;
      context.strokeStyle = stroke.color;
      context.lineWidth = Math.max(2, stroke.width * ink.width);
      context.lineCap = "round";
      context.lineJoin = "round";
      context.beginPath();
      context.moveTo(stroke.points[0].x * ink.width, stroke.points[0].y * ink.height);
      for (const point of stroke.points.slice(1)) context.lineTo(point.x * ink.width, point.y * ink.height);
      context.stroke();
      context.restore();
    }
  }, [activeStrokes, pageCount, pageNumber, renderedPage, scale]);

  const pointFromEvent = (event: ReactPointerEvent<HTMLCanvasElement>): ExamPaperInkPoint => {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)), y: Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height)), pressure: event.pressure || 0.5 };
  };
  const beginInk = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!event.isPrimary || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const stroke: ExamPaperStroke = { id: crypto.randomUUID(), tool, color: tool === "eraser" ? "#000000" : tool === "highlighter" ? "#facc15" : "#172554", width: tool === "highlighter" ? 0.018 : tool === "eraser" ? 0.035 : 0.0035, points: [pointFromEvent(event)] };
    activeStrokeRef.current = stroke;
    activeStrokePageRef.current = pageNumber - 1;
    setActiveStrokes((current) => [...current, stroke]);
  };
  const moveInk = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const active = activeStrokeRef.current;
    if (!active) return;
    const next = { ...active, points: [...active.points, pointFromEvent(event)] };
    activeStrokeRef.current = next;
    setActiveStrokes((current) => current.map((stroke) => stroke.id === next.id ? next : stroke));
  };
  const finishInk = () => {
    const finished = activeStrokeRef.current;
    if (!finished) return;
    activeStrokeRef.current = null;
    const strokePage = activeStrokePageRef.current;
    activeStrokePageRef.current = null;
    if (strokePage === null) return;
    // A student can change pages before releasing the pointer. Commit the
    // stroke to the page where it began, not whichever page is now visible.
    const existing = annotations.find((entry) => entry.pageIndex === strokePage)?.strokes ?? [];
    const next = [...existing.filter((stroke) => stroke.id !== finished.id), finished];
    if (strokePage === pageNumber - 1) setActiveStrokes(next);
    onAnnotationsChange?.(strokePage, next);
  };
  const changePage = (nextPage: number) => {
    // Finish any active stroke before switching the visible page. Pointer
    // capture can otherwise keep delivering movement over the next page.
    finishInk();
    setPageNumber(nextPage);
  };

  const undoInk = () => {
    const next = activeStrokes.slice(0, -1);
    setActiveStrokes(next);
    onAnnotationsChange?.(pageNumber - 1, next);
  };

  const openFile = async (file?: File, expectedContentHash?: string) => {
    if (!file) return;
    if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
      setError("Choose a PDF examination paper.");
      return;
    }
    if (file.size > 40 * 1024 * 1024) {
      setError("This paper is larger than 40 MB. Choose a smaller PDF to keep the exam room responsive.");
      return;
    }
    const generation = ++loadGenerationRef.current;
    setLoading(true);
    setError(null);
    setPageCount(0);
    setRenderedPage(0);
    renderRef.current?.cancel();
    loadingRef.current?.destroy();
    loadingRef.current = null;
    try {
      await documentRef.current?.destroy();
      documentRef.current = null;
      if (generation !== loadGenerationRef.current) return;
      const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs") as unknown as PdfJs;
      if (generation !== loadGenerationRef.current) return;
      pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/legacy/build/pdf.worker.mjs", import.meta.url).toString();
      const buffer = await file.arrayBuffer();
      if (generation !== loadGenerationRef.current) return;
      const bytes = new Uint8Array(buffer);
      const digest = await crypto.subtle.digest("SHA-256", buffer);
      if (generation !== loadGenerationRef.current) return;
      const contentHash = Array.from(new Uint8Array(digest), (value) => value.toString(16).padStart(2, "0")).join("");
      if (expectedContentHash && contentHash !== expectedContentHash) {
        throw new Error("The saved PDF does not match this exam attempt. Re-open the original paper to protect your annotations.");
      }
      const task = pdfjs.getDocument({ data: bytes });
      loadingRef.current = task;
      const doc = await task.promise;
      if (generation !== loadGenerationRef.current) { await doc.destroy(); return; }
      documentRef.current = doc;
      setFileName(file.name);
      setPageCount(doc.numPages);
      setPageNumber(1);
      setScale(1);
      const firstPage = await doc.getPage(1);
      if (generation !== loadGenerationRef.current) {
        // A newer attempt may already own documentRef. Never clear its PDF
        // while disposing this stale load.
        if (documentRef.current === doc) documentRef.current = null;
        await doc.destroy();
        return;
      }
      const dimensions = firstPage.getViewport({ scale: 1 });
      // Annotations are page-relative. Never carry them onto a different PDF
      // merely because it was opened inside the same exam attempt.
      if (loadedContentHashRef.current && loadedContentHashRef.current !== contentHash) {
        activeStrokeRef.current = null;
        activeStrokePageRef.current = null;
        for (const annotation of annotations) onAnnotationsChange?.(annotation.pageIndex, []);
        setActiveStrokes([]);
      }
      loadedContentHashRef.current = contentHash;
      if (userId && attemptId) {
        try {
          await saveExamPaperBlob({ userId, attemptId, contentHash, fileName: file.name, blob: file });
          if (generation !== loadGenerationRef.current) return;
          setRestoreNotice(null);
        } catch {
          if (generation === loadGenerationRef.current) {
            setRestoreNotice("Paper opened, but this browser could not save its PDF for recovery after closing. Keep the original file available.");
          }
        }
      }
      if (generation !== loadGenerationRef.current) return;
      onDocumentLoaded?.({ name: file.name, pageCount: doc.numPages, size: file.size, contentHash, pageWidth: dimensions.width, pageHeight: dimensions.height });
    } catch (cause) {
      if (generation === loadGenerationRef.current) setError(cause instanceof Error ? cause.message : "The PDF could not be opened. The original file has not been changed.");
    } finally {
      if (generation === loadGenerationRef.current) setLoading(false);
    }
  };

  openFileRef.current = openFile;

  useEffect(() => {
    loadGenerationRef.current += 1;
    renderRef.current?.cancel();
    loadingRef.current?.destroy();
    loadingRef.current = null;
    const previousDocument = documentRef.current;
    documentRef.current = null;
    void previousDocument?.destroy();
    activeStrokeRef.current = null;
    activeStrokePageRef.current = null;
    loadedContentHashRef.current = initialSource?.contentHash ?? "";
    setActiveStrokes([]);
    setPageCount(0);
    setPageNumber(1);
    setFileName("");
    setRenderedPage(0);
    setLoading(false);
    setError(null);
    setRestoreNotice(null);
  }, [userId, attemptId]);

  const initialFileKeyRef = useRef<string | null>(null);
  useEffect(() => {
    if (!initialFile) return;
    const key = `${userId ?? "anonymous"}:${attemptId ?? "unassigned"}:${initialFile.name}:${initialFile.size}:${initialFile.lastModified}`;
    if (initialFileKeyRef.current === key) return;
    initialFileKeyRef.current = key;
    void openFileRef.current(initialFile);
  }, [initialFile, userId, attemptId]);

  useEffect(() => {
    const contentHash = initialSource?.contentHash;
    const restoreKey = userId && attemptId && contentHash ? `${userId}:${attemptId}:${contentHash}` : "";
    if (restoreIdentityRef.current !== restoreKey) {
      restoreIdentityRef.current = restoreKey;
      restoredKeyRef.current = "";
    }
    if (!restoreKey || restoredKeyRef.current === restoreKey || pageCount > 0 || loading || !userId || !attemptId || !contentHash) return;
    const restoreUserId = userId;
    const restoreAttemptId = attemptId;
    const restoreContentHash = contentHash;
    restoredKeyRef.current = restoreKey;
    let cancelled = false;
    void getExamPaperBlob(restoreUserId, restoreAttemptId, restoreContentHash).then((saved) => {
      if (cancelled) return;
      if (!saved) { setRestoreNotice("The original PDF is not stored on this device. Re-open the same PDF to continue with your saved writing."); return; }
      void openFileRef.current(new File([saved.blob], saved.fileName, { type: "application/pdf" }), restoreContentHash);
    }).catch(() => { if (!cancelled) setRestoreNotice("The saved paper could not be opened. Re-select the original PDF to continue."); });
    return () => { cancelled = true; };
  }, [userId, attemptId, initialSource?.contentHash, pageCount, loading]);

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
      {restoreNotice && <p role="status" className="m-3 rounded-xl bg-amber-500/10 p-3 text-xs text-amber-700">{restoreNotice}</p>}
      {loading && <div className="flex min-h-48 items-center justify-center gap-2 text-sm text-[var(--muted-foreground)]"><Loader2 size={18} className="animate-spin" /> Opening paper…</div>}
      {!loading && !pageCount && !error && <div className="flex min-h-64 flex-col items-center justify-center px-6 text-center"><FileText size={34} className="text-[var(--muted-foreground)]" /><p className="mt-3 text-sm font-bold">Bring your examination paper</p><p className="mt-1 max-w-sm text-xs leading-5 text-[var(--muted-foreground)]">Open a Cambridge or ZIMSEC PDF. The original page layout and diagrams are preserved. Your annotations will be a separate layer.</p></div>}
      {pageCount > 0 && !loading && <><div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--card-border)] px-3 py-2"><div className="flex items-center gap-1"><button type="button" aria-label="Previous paper page" disabled={pageNumber <= 1} onClick={() => changePage(Math.max(1, pageNumber - 1))} className="min-h-10 min-w-10 rounded-lg hover:bg-[var(--muted)] disabled:opacity-30"><ChevronLeft size={18} /></button><span className="min-w-20 text-center text-xs font-bold tabular-nums">Page {pageNumber} / {pageCount}</span><button type="button" aria-label="Next paper page" disabled={pageNumber >= pageCount} onClick={() => changePage(Math.min(pageCount, pageNumber + 1))} className="min-h-10 min-w-10 rounded-lg hover:bg-[var(--muted)] disabled:opacity-30"><ChevronRight size={18} /></button></div><div className="flex items-center gap-1"><button type="button" aria-label="Zoom out" disabled={scale <= 0.65} onClick={() => setScale((value) => Math.max(0.65, Math.round((value - 0.15) * 100) / 100))} className="min-h-10 min-w-10 rounded-lg hover:bg-[var(--muted)] disabled:opacity-30"><ZoomOut size={17} /></button><span className="w-12 text-center text-xs font-bold tabular-nums">{Math.round(scale * 100)}%</span><button type="button" aria-label="Zoom in" disabled={scale >= 1.8} onClick={() => setScale((value) => Math.min(1.8, Math.round((value + 0.15) * 100) / 100))} className="min-h-10 min-w-10 rounded-lg hover:bg-[var(--muted)] disabled:opacity-30"><ZoomIn size={17} /></button><button type="button" aria-label="Reset zoom" onClick={() => setScale(1)} className="min-h-10 min-w-10 rounded-lg hover:bg-[var(--muted)]"><RotateCcw size={15} /></button></div></div><div className="flex flex-wrap items-center gap-1 border-b border-[var(--card-border)] px-3 py-2"><span className="mr-1 text-[10px] font-bold uppercase tracking-wide text-[var(--muted-foreground)]">Write on paper</span><button type="button" onClick={() => setTool("pen")} aria-pressed={tool === "pen"} className={`rounded-lg px-3 py-2 text-xs font-bold ${tool === "pen" ? "bg-[var(--primary)] text-[var(--primary-foreground)]" : "hover:bg-[var(--muted)]"}`}>Pen</button><button type="button" onClick={() => setTool("highlighter")} aria-pressed={tool === "highlighter"} className={`rounded-lg px-3 py-2 text-xs font-bold ${tool === "highlighter" ? "bg-[var(--primary)] text-[var(--primary-foreground)]" : "hover:bg-[var(--muted)]"}`}>Highlight</button><button type="button" onClick={() => setTool("eraser")} aria-pressed={tool === "eraser"} className={`rounded-lg px-3 py-2 text-xs font-bold ${tool === "eraser" ? "bg-[var(--primary)] text-[var(--primary-foreground)]" : "hover:bg-[var(--muted)]"}`}>Eraser</button><button type="button" onClick={undoInk} disabled={!activeStrokes.length} className="ml-auto rounded-lg px-3 py-2 text-xs font-bold hover:bg-[var(--muted)] disabled:opacity-30">Undo</button></div><div className="max-h-[72vh] overflow-auto bg-slate-200 p-3 sm:p-5"><div className="mx-auto w-fit max-w-full overflow-hidden rounded-sm bg-white shadow-xl"><div className="relative"><canvas ref={canvasRef} aria-label={`Page ${pageNumber} of ${fileName}`} className="block max-w-none" /><canvas ref={inkCanvasRef} aria-label="Handwriting and annotations layer" className="absolute inset-0 block max-w-none touch-none" style={{ cursor: tool === "eraser" ? "cell" : "crosshair" }} onPointerDown={beginInk} onPointerMove={moveInk} onPointerUp={finishInk} onPointerCancel={finishInk} onLostPointerCapture={finishInk} /></div></div></div></>}
      <p className="border-t border-[var(--card-border)] px-3 py-2 text-[10px] text-[var(--muted-foreground)]">Original PDF is read-only. Student writing and annotations are stored separately.</p>
    </section>
  );
}
