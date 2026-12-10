import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (rel: string) => readFileSync(path.join(process.cwd(), rel), "utf8");

describe("Exam Sim local autosave feedback", () => {
  it("does not report a save until the durable local persistence sequence completes", () => {
    const workspace = read("src/components/exam/ExamWorkspace.tsx");
    const start = workspace.indexOf("const persist = useCallback");
    const end = workspace.indexOf("}, [", start);
    expect(start).toBeGreaterThanOrEqual(0);
    expect(end).toBeGreaterThan(start);
    const persist = workspace.slice(start, end);
    expect(persist).toContain("await saveExamAttempt");
    expect(persist).toContain("await saveWorkObject");
    expect(persist).toContain("await saveStudySession");
    expect(persist).toContain("setSavedAt(Date.now())");
  });

  it("surfaces persistence failures instead of silently swallowing them", () => {
    const workspace = read("src/components/exam/ExamWorkspace.tsx");
    expect(workspace).toContain("setSaveError(\"Your latest changes could not be confirmed as saved.");
    expect(workspace).toContain('saveError ? "Save failed" : savedAt ? "Saved locally"');
    expect(workspace).toContain("Latest changes not saved · keep this exam open");
  });

  it("persists local marking and its pending submission before clearing the recovery snapshot", () => {
    const workspace = read("src/components/exam/ExamWorkspace.tsx");
    const submitStart = workspace.indexOf("const submit = async");
    const localSubmit = workspace.indexOf("await submitExamOffline(localAttempt, questions)", submitStart);
    const clearSnapshot = workspace.indexOf("removeLocalExamSnapshot(userId)", submitStart);
    expect(localSubmit).toBeGreaterThan(submitStart);
    expect(clearSnapshot).toBeGreaterThan(localSubmit);
    expect(workspace).toContain("Your exam could not be safely submitted");
    expect(workspace).toContain('import { submitExamOffline } from "@/lib/local-first/exam-submission"');
  });
  it("preserves the original submission timestamp after cloud marking", () => {
    const workspace = read("src/components/exam/ExamWorkspace.tsx");
    expect(workspace).toContain("submittedAt: savedAttempt.submittedAt ?? new Date().toISOString()");
  });

  it("keeps the final paper source, typed booklet, handwriting, and annotations in the submitted local attempt", () => {
    const workspace = read("src/components/exam/ExamWorkspace.tsx");
    const submitStart = workspace.indexOf("const submit = async");
    const saveStart = workspace.indexOf("await saveExamAttempt(userId, {", submitStart);
    const saveEnd = workspace.indexOf("});", saveStart);
    expect(saveStart).toBeGreaterThan(submitStart);
    const finalSave = workspace.slice(saveStart, saveEnd);
    expect(finalSave).toContain("paperSource: paperSourceRecord");
    expect(finalSave).toContain("paperAnnotations");
    expect(finalSave).toContain("answerBooklet");
    expect(finalSave).toContain("paperProof");
    expect(finalSave).toContain("paperSubjectId");
    expect(finalSave).toContain("canvas: canvasRef.current");
  });

  it("marks answers, navigation, and timer changes unsaved before persistence", () => {
    const workspace = read("src/components/exam/ExamWorkspace.tsx");
    expect(workspace).toContain("markUnsaved(); answersRef.current = next; setAnswers(next);");
    expect(workspace).toContain("markUnsaved(); currentRef.current = index; setCurrent(index);");
    expect(workspace).toContain("setSavedAt(null); setSaveError(null); setSeconds(next);");
  });


  it("does not resume a stale snapshot from another attempt and prefers the newest recovery copy", () => {
    const workspace = read("src/components/exam/ExamWorkspace.tsx");
    expect(workspace).toContain("candidate.workId === resumeId && candidate.questions?.length");
    expect(workspace).toContain("snapshotTime > attemptTime");
    expect(workspace).toContain("getExamAttempt(userId, resumeId)");
    expect(workspace).toContain("updatedAt: new Date().toISOString()");
  });

  it("restores exam time from the original deadline after a restart", () => {
    const workspace = read("src/components/exam/ExamWorkspace.tsx");
    expect(workspace).toContain("restoreExamSeconds(saved.seconds, saved.totalSeconds, saved.startedAt)");
  });


  it("restores reconstructed-paper written working from the attempt before consulting the browser cache", () => {
    const canvas = read("src/components/studyspace/StudyCanvas.tsx");
    const attempt = read("src/lib/local-first/exam-attempt.ts");
    const paper = read("src/components/exam/ExamReconstructedPaper.tsx");
    const workspace = read("src/components/exam/ExamWorkspace.tsx");
    expect(attempt).toContain("writtenWorking?: string");
    expect(paper).toContain("initialWorking={pageAnnotations.find((entry) => entry.pageIndex === pageIndex)?.writtenWorking}");
    expect(paper).toContain("onWorkingChange={(working) => onPageWorkingChange(pageIndex, working)}");
    expect(workspace).toContain("onPageWorkingChange={(pageIndex, writtenWorking)");
    expect(canvas).toContain("if(initialWorking === undefined)");
    expect(canvas).toContain("onWorkingChange?.(value)");
  });

  it("closes a late IndexedDB connection when a blocked paper-store open is retried", () => {
    const storage = read("src/lib/local-first/exam-paper-blob.ts");
    expect(storage).toContain("let settled = false");
    expect(storage).toContain("request.onblocked = () => {");
    expect(storage).toContain("if (settled) {");
    expect(storage).toContain("db.close();");
    expect(storage).toContain("Local paper storage is busy in another tab.");
  });

  it("does not let a previous attempt's asynchronous PDF save change the active attempt's recovery notice", () => {
    const viewer = read("src/components/exam/ExamPaperViewer.tsx");
    const saveStart = viewer.indexOf("await saveExamPaperBlob");
    const successGuard = viewer.indexOf("if (generation !== loadGenerationRef.current) return;", saveStart);
    const clearNotice = viewer.indexOf("setRestoreNotice(null)", successGuard);
    const catchStart = viewer.indexOf("} catch {", saveStart);
    const catchGuard = viewer.indexOf("if (generation === loadGenerationRef.current)", catchStart);
    const failureNotice = viewer.indexOf("setRestoreNotice(", catchGuard);
    expect(saveStart).toBeGreaterThanOrEqual(0);
    expect(successGuard).toBeGreaterThan(saveStart);
    expect(clearNotice).toBeGreaterThan(successGuard);
    expect(catchGuard).toBeGreaterThan(catchStart);
    expect(failureNotice).toBeGreaterThan(catchGuard);
    expect(viewer).toContain("loadingRef.current = null");
  });

  it("invalidates in-flight PDF loads when the active exam attempt changes", () => {
    const viewer = read("src/components/exam/ExamPaperViewer.tsx");
    expect(viewer).toContain("const loadGenerationRef = useRef(0)");
    expect(viewer).toContain("const generation = ++loadGenerationRef.current");
    expect(viewer).toContain("}, [userId, attemptId]);");
    expect(viewer).toContain("if (generation !== loadGenerationRef.current) return;");
    expect(viewer).toContain("if (generation === loadGenerationRef.current) setLoading(false)");
  });
  it("invalidates pending PDF work and releases viewer resources when the paper tab unmounts", () => {
    const viewer = read("src/components/exam/ExamPaperViewer.tsx");
    const cleanupStart = viewer.indexOf("useEffect(() => () => {");
    const cleanupEnd = viewer.indexOf("}, []);", cleanupStart);
    expect(cleanupStart).toBeGreaterThanOrEqual(0);
    expect(cleanupEnd).toBeGreaterThan(cleanupStart);
    const cleanup = viewer.slice(cleanupStart, cleanupEnd);
    expect(cleanup).toContain("loadGenerationRef.current += 1");
    expect(cleanup).toContain("renderRef.current?.cancel()");
    expect(cleanup).toContain("loadingRef.current = null");
    expect(cleanup).toContain("documentRef.current = null");
    expect(cleanup).toContain("void document?.destroy()");
  });

  it("clears in-progress handwriting when the active PDF attempt changes", () => {
    const viewer = read("src/components/exam/ExamPaperViewer.tsx");
    const resetStart = viewer.indexOf("}, [userId, attemptId]);");
    const effectStart = viewer.lastIndexOf("useEffect(() => {", resetStart);
    const reset = viewer.slice(effectStart, resetStart);
    expect(reset).toContain("activeStrokeRef.current = null");
    expect(reset).toContain("setActiveStrokes([])");
    expect(reset).toContain("loadGenerationRef.current += 1");
  });

  it("finalizes an active paper stroke if the browser releases pointer capture", () => {
    const viewer = read("src/components/exam/ExamPaperViewer.tsx");
    expect(viewer).toContain("onPointerUp={finishInk}");
    expect(viewer).toContain("onPointerCancel={finishInk}");
    expect(viewer).toContain("onLostPointerCapture={finishInk}");
  });

  it("does not carry page-relative annotations onto a different PDF in the same attempt", () => {
    const viewer = read("src/components/exam/ExamPaperViewer.tsx");
    expect(viewer).toContain('const loadedContentHashRef = useRef("")');
    expect(viewer).toContain("loadedContentHashRef.current !== contentHash");
    expect(viewer).toContain("for (const annotation of annotations) onAnnotationsChange?.(annotation.pageIndex, [])");
    expect(viewer).toContain('loadedContentHashRef.current = initialSource?.contentHash ?? ""');
  });

  it("commits an in-progress PDF stroke to the page where it began", () => {
    const viewer = read("src/components/exam/ExamPaperViewer.tsx");
    expect(viewer).toContain("const activeStrokePageRef = useRef<number | null>(null)");
    expect(viewer).toContain("activeStrokePageRef.current = pageNumber - 1");
    expect(viewer).toContain("const strokePage = activeStrokePageRef.current");
    expect(viewer).toContain("onAnnotationsChange?.(strokePage, next)");
    expect(viewer).toContain("if (strokePage === pageNumber - 1) setActiveStrokes(next)");
  });

  it("finishes active handwriting before navigating to another PDF page", () => {
    const viewer = read("src/components/exam/ExamPaperViewer.tsx");
    expect(viewer).toContain("const changePage = (nextPage: number) =>");
    expect(viewer).toContain("finishInk();");
    expect(viewer).toContain("onClick={() => changePage(Math.max(1, pageNumber - 1))}");
    expect(viewer).toContain("onClick={() => changePage(Math.min(pageCount, pageNumber + 1))}");
  });


  it("does not let a stale PDF load clear a newer attempt's document", () => {
    const viewer = read("src/components/exam/ExamPaperViewer.tsx");
    expect(viewer).toContain("if (documentRef.current === doc) documentRef.current = null;");
    expect(viewer).toContain("await doc.destroy();");
  });
});
