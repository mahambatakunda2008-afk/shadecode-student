"use client";

import Link from "next/link";
import React, { useEffect, useRef, useState } from "react";
import { AlertTriangle, ArrowRight, Camera, CheckCircle2, ImagePlus, Lightbulb, Loader2, RotateCcw, ShieldCheck, Sparkles, WifiOff, XCircle } from "lucide-react";
import { useCortexVerify, type VerifyMode, type VerifyResult } from "@/hooks/useCortexVerify";
import { createClient } from "@/lib/supabase/client";
import { getAll } from "@/lib/offline/cortex-queue";
import { trackEvent } from "@/lib/traction/client";
import { deleteVerifyArtifact, listVerifyArtifacts, saveVerifyArtifact, type VerifyArtifact } from "@/lib/cortex/verify/artifact-store";
import { extractImageLocally, isBrowserLocalOcrAvailable } from "@/lib/cortex/verify/web-local-extraction";
import { listImportedMarkingResources } from "@/lib/cortex/verify/marking-resource-import-store";
import { getMarkingResourceReviewDraft } from "@/lib/cortex/verify/marking-resource-review-store";
import type { ImportedMarkingResource } from "@/lib/cortex/verify/marking-resource-import";
import CortexResponse from "@/components/cortex/CortexResponse";
import { readVerifyLearnerModel } from "@/lib/cortex/verify/learner-model-store";
import { recommendVerifyPractice, type VerifyLearnerModel } from "@/lib/cortex/verify/learner-model";

function StatusIcon({ status }: { status: string }) {
  const value = status.toLowerCase();
  if (value === "correct") return <CheckCircle2 size={18} aria-hidden />;
  if (value === "partial") return <AlertTriangle size={18} aria-hidden />;
  return <XCircle size={18} aria-hidden />;
}

function ResultCard({ result, mode, submittedWork, onRetry, onHelp }: { result: VerifyResult; mode: VerifyMode; submittedWork?: string; onRetry: () => void; onHelp: () => void }) {
  if (result.needsRetake) return <div className="rounded-2xl border border-[var(--card-border)] bg-[var(--card)] p-5 shadow-sm"><div className="flex items-start gap-3"><AlertTriangle className="mt-0.5 text-amber-500" /><div><h3 className="font-bold">I need a clearer look</h3><p className="mt-1 text-sm text-[var(--muted-foreground)]">{result.retakeReason || "The image was not clear enough to verify fairly."}</p></div></div><button onClick={onRetry} className="mt-4 inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[var(--primary)] to-[var(--accent)] px-4 py-2.5 text-sm font-bold text-white"><RotateCcw size={16} /> Retake photo</button></div>;
  const isHelp = mode === "help";
  const correct = !isHelp && result.correct === true;
  const partial = !isHelp && !correct && typeof result.score === "number" && result.score > 0;
  const label = isHelp ? "Ready" : correct ? "Correct" : partial ? "Almost there" : "Needs another look";
  const confidence = typeof result.confidence === "number" ? Math.round(Math.max(0, Math.min(1, result.confidence)) * 100) : null;
  return <div className="overflow-hidden rounded-2xl border border-[var(--card-border)] bg-[var(--card)] shadow-sm"><div className="border-b border-[var(--card-border)] bg-gradient-to-br from-[var(--primary-glow)] via-[var(--accent-soft)] to-[var(--primary-glow)] p-5 sm:p-6"><div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between"><div className="flex items-start gap-3"><div className="rounded-2xl bg-gradient-to-br from-[var(--primary-glow)] to-[var(--accent-soft)] p-2.5">{isHelp ? <Lightbulb size={18} aria-hidden /> : <StatusIcon status={correct ? "correct" : partial ? "partial" : "incorrect"} />}</div><div><div className="flex flex-wrap items-center gap-2"><p className="text-xs font-bold uppercase tracking-wider text-[var(--muted-foreground)]">{isHelp ? "Learning guidance" : "Cortex verdict"}</p>{isHelp && result.adaptiveSelection && <span className="rounded-full border border-[var(--primary)]/30 bg-[var(--primary-glow)] px-2 py-1 text-[10px] font-bold text-[var(--primary)]">Adapted from your learning evidence</span>}{result.execution === "browser-local" && <span className="rounded-full border border-[var(--primary)]/30 bg-[var(--primary-glow)] px-2 py-1 text-[10px] font-bold text-[var(--primary)]">On-device · AI-assisted</span>}{result.execution === "browser-local-deterministic" && <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 text-[10px] font-bold text-emerald-600">On-device · Answer-key check</span>}{result.execution === "cached" && <span className="rounded-full border border-sky-500/30 bg-sky-500/10 px-2 py-1 text-[10px] font-bold text-sky-700">Saved result · reused</span>}</div><h3 className="mt-1 text-2xl font-black tracking-tight">{label}</h3></div></div><div className="flex gap-2">{!isHelp && typeof result.score === "number" && <div className="text-right"><div className="text-3xl font-black">{Math.round(result.score)}%</div><p className="text-xs text-[var(--muted-foreground)]">{result.execution === "browser-local-deterministic" ? "answer-key match" : "estimated score"}</p></div>}{confidence !== null && result.execution !== "browser-local" && result.cachedFromExecution !== "browser-local" && <div className="border-l border-[var(--card-border)] pl-3 text-right"><div className="text-3xl font-black">{confidence}%</div><p className="text-xs text-[var(--muted-foreground)]">confidence</p></div>}</div></div>{result.cortexInsight && <div className="mt-5 rounded-2xl bg-[var(--muted)] p-4"><p className="mb-2 text-xs font-bold uppercase tracking-wider text-[var(--muted-foreground)]">{isHelp ? "Starting point" : "Overall assessment"}</p><CortexResponse text={result.cortexInsight} /></div>}</div>{!isHelp && submittedWork?.trim() && <section className="border-b border-[var(--card-border)] bg-[var(--muted)]/35 p-5 sm:p-6"><h4 className="text-sm font-bold">Your submitted work</h4><pre className="mt-3 max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-xl border border-[var(--card-border)] bg-[var(--card)] p-4 font-sans text-sm leading-6 text-[var(--foreground)]">{submittedWork.trim()}</pre></section>}{result.steps?.length ? <div className="p-5 sm:p-6"><h4 className="font-bold">What happened in each step</h4><div className="mt-4 space-y-3">{result.steps.map((step, index) => <div key={`${index}-${step.description}`} className="flex gap-3 rounded-2xl border border-[var(--card-border)] p-3.5"><div className="mt-0.5"><StatusIcon status={step.status} /></div><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><p className="text-sm font-semibold">Step {index + 1}</p><span className="rounded-full bg-[var(--muted)] px-2 py-0.5 text-[10px] font-bold uppercase">{step.status}</span></div><CortexResponse text={step.description} className="mt-2 text-sm text-[var(--muted-foreground)]" />{step.note && <CortexResponse text={step.note} className="mt-2 text-xs text-[var(--muted-foreground)]" />}</div></div>)}</div></div> : null}{!isHelp && result.marksBreakdown?.length ? <div className="border-t border-[var(--card-border)] p-5 sm:p-6"><h4 className="font-bold">Where the marks went</h4><div className="mt-4 space-y-2">{result.marksBreakdown.map((mark, index) => <div key={`${index}-${mark.criterion}`} className="flex items-start justify-between gap-3 rounded-2xl bg-[var(--muted)] p-3"><div><CortexResponse text={mark.criterion} className="text-sm font-semibold" />{mark.note && <CortexResponse text={mark.note} className="mt-2 text-xs text-[var(--muted-foreground)]" />}</div><span className="shrink-0 rounded-full bg-[var(--card)] px-2 py-1 text-xs font-bold">{mark.marksLost === 0 ? "No marks lost" : `${mark.marksLost} ${mark.marksLost === 1 ? "mark" : "marks"} lost`}</span></div>)}</div></div> : null}{!isHelp && result.feedback && <div className="border-t border-[var(--card-border)] p-5 sm:p-6"><h4 className="font-bold">What to improve</h4><CortexResponse text={result.feedback} className="mt-2" /></div>}{(result.hint || result.method || result.solution || result.content) && <div className="border-t border-[var(--card-border)] p-5 sm:p-6"><div className="flex items-center gap-2 text-sm font-bold text-[var(--muted-foreground)]"><Lightbulb size={16} /> {isHelp ? result.level === "solution" ? "Worked solution" : result.level === "method" ? "Method" : "Hint" : "Explanation"}</div><CortexResponse text={result.hint || result.method || result.solution || result.content || ""} className="mt-3" />{result.finalAnswer && <div className="mt-4 rounded-2xl bg-[var(--muted)] p-4"><p className="text-xs font-bold uppercase tracking-wider text-[var(--muted-foreground)]">Final answer</p><CortexResponse text={result.finalAnswer} className="mt-2 text-sm font-bold" /></div>}</div>}<div className="flex flex-wrap gap-2 border-t border-[var(--card-border)] p-5 sm:p-6"><button onClick={onRetry} className="inline-flex items-center gap-2 rounded-xl border border-[var(--card-border)] px-4 py-2.5 text-sm font-bold"><RotateCcw size={16} /> Try again</button><button onClick={onHelp} className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[var(--primary)] to-[var(--accent)] px-4 py-2.5 text-sm font-bold text-white">{isHelp ? "Learn another question" : "Continue learning"} <ArrowRight size={16} /></button></div></div>;
}

export default function CortexVerifyPanel() {
  const [mode, setMode] = useState<"check" | "help">("check");
  const [helpLevel, setHelpLevel] = useState<"hint" | "method" | "solution">("hint");
  const [helpLevelExplicit, setHelpLevelExplicit] = useState(false);
  const [subject, setSubject] = useState("Mathematics");
  const [curriculumSubjects, setCurriculumSubjects] = useState<Array<{ subjectId: string; subjectName?: string; boardId: string; qualificationId: string; level: string }>>([]);
  const [topicId, setTopicId] = useState("");
  const [syllabusTopics, setSyllabusTopics] = useState<Array<{ id: string; title: string; code: string }>>([]);
  const [topicCatalogStatus, setTopicCatalogStatus] = useState<"loading" | "ready" | "unavailable">("loading");
  const [topicCatalogMessage, setTopicCatalogMessage] = useState("");
  const [question, setQuestion] = useState("");
  const [studentAnswer, setStudentAnswer] = useState("");
  const [image, setImage] = useState<File>();
  const [cloudConsent, setCloudConsent] = useState(false);
  const [visualEvidenceConsent, setVisualEvidenceConsent] = useState(false);
  const [rawExtractedText, setRawExtractedText] = useState("");
  const [extractedText, setExtractedText] = useState("");
  const [extractionNote, setExtractionNote] = useState("");
  const [artifactId, setArtifactId] = useState<string | null>(null);
  const [artifactSaved, setArtifactSaved] = useState(false);
  const [artifactOwner, setArtifactOwner] = useState<string | null>(null);
  const [savedArtifacts, setSavedArtifacts] = useState<VerifyArtifact[]>([]);
  const [learnerModel, setLearnerModel] = useState<VerifyLearnerModel | null>(null);
  const [practiceQuestion, setPracticeQuestion] = useState("");
  const [practiceSkill, setPracticeSkill] = useState("");
  const [practiceAnswer, setPracticeAnswer] = useState("");
  const [practiceLoading, setPracticeLoading] = useState(false);
  const [practiceError, setPracticeError] = useState<string | null>(null);
  const [practiceResult, setPracticeResult] = useState<VerifyResult | null>(null);
  const [helpResult, setHelpResult] = useState<VerifyResult | null>(null);
  const pendingArtifactId = useRef<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [online, setOnline] = useState(true);
  const [localOcrSupported, setLocalOcrSupported] = useState(false);
  const [localExtracting, setLocalExtracting] = useState(false);
  const [queueCount, setQueueCount] = useState(0);
  const [userId, setUserId] = useState<string | null>(null);
  const [reviewResources, setReviewResources] = useState<ImportedMarkingResource[]>([]);
  const [selectedReviewResourceId, setSelectedReviewResourceId] = useState("");
  const [visualEvidenceOptions, setVisualEvidenceOptions] = useState<Array<{ id: string; file: File; label: string; annotation?: string; previewUrl: string }>>([]);
  const [selectedVisualEvidence, setSelectedVisualEvidence] = useState<Array<{ id: string; file: File; label: string; annotation?: string }>>([]);
  const [visualEvidenceLoading, setVisualEvidenceLoading] = useState(false);
  const [visualEvidenceError, setVisualEvidenceError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const { result, loading, error, extracting, extractImage, check, help, clearResult } = useCortexVerify();
  useEffect(() => { if (mode === "help" && result && result.level) setHelpResult(result); }, [mode, result]);
  useEffect(() => { setLocalOcrSupported(isBrowserLocalOcrAvailable()); }, []);
  useEffect(() => {
    if (!userId) { setCurriculumSubjects([]); return; }
    let cancelled = false;
    void fetch("/api/curriculum/profile", { credentials: "same-origin", cache: "no-store" })
      .then(async response => {
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.error || "Could not load configured subjects.");
        return Array.isArray(payload.curriculumSubjects) ? payload.curriculumSubjects : [];
      })
      .then((items: Array<{ subjectId?: unknown; subjectName?: unknown; boardId?: unknown; qualificationId?: unknown; level?: unknown }>) => {
        if (cancelled) return;
        const valid = items.filter(item => typeof item.subjectId === "string" && typeof item.boardId === "string" && typeof item.qualificationId === "string" && typeof item.level === "string")
          .map(item => ({ subjectId: item.subjectId as string, subjectName: typeof item.subjectName === "string" ? item.subjectName : undefined, boardId: item.boardId as string, qualificationId: item.qualificationId as string, level: item.level as string }));
        setCurriculumSubjects(valid);
        // Keep the exact configured subject ID as the value. Display names can
        // collide when multiple boards or qualifications are configured.
        const subjectIds = valid.map(item => item.subjectId);
        if (subjectIds.length) setSubject(current => subjectIds.includes(current) ? current : subjectIds[0]);
      })
      .catch(() => { if (!cancelled) setCurriculumSubjects([]); });
    return () => { cancelled = true; };
  }, [userId]);
  useEffect(() => {
    if (!userId || !subject || subject === "Other") {
      setSyllabusTopics([]);
      setTopicCatalogStatus("unavailable");
      setTopicCatalogMessage("Choose one of your configured subjects to load its verified syllabus topics.");
      return;
    }
    let cancelled = false;
    setTopicCatalogStatus("loading");
    setTopicCatalogMessage("");
    setTopicId("");
    void fetch(`/api/cortex/verify/topics?subject=${encodeURIComponent(subject)}`, { credentials: "same-origin", cache: "no-store" })
      .then(async response => {
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.error || "Syllabus topics could not be loaded.");
        return payload as { topics?: Array<{ id: string; title: string; code: string }>; reason?: string };
      })
      .then(payload => {
        if (cancelled) return;
        const topics = Array.isArray(payload.topics) ? payload.topics.filter(item => item && typeof item.id === "string" && typeof item.title === "string" && typeof item.code === "string") : [];
        setSyllabusTopics(topics);
        setTopicCatalogStatus(topics.length ? "ready" : "unavailable");
        setTopicCatalogMessage(topics.length ? "Choose a verified topic, or enter a topic manually if it is not listed." : (payload.reason || "No verified topic catalogue is available for this subject yet. You can still enter the topic manually."));
      })
      .catch(error => {
        if (cancelled) return;
        setSyllabusTopics([]);
        setTopicCatalogStatus("unavailable");
        setTopicCatalogMessage(error instanceof Error ? error.message : "Syllabus topics could not be loaded. You can still enter a topic manually.");
      });
    return () => { cancelled = true; };
  }, [userId, subject]);
  useEffect(() => {
    if (!userId) { setReviewResources([]); setSelectedReviewResourceId(""); setSelectedVisualEvidence([]); return; }
    let cancelled = false;
    void listImportedMarkingResources(userId).then(items => { if (!cancelled) setReviewResources(items); }).catch(() => { if (!cancelled) setReviewResources([]); });
    return () => { cancelled = true; };
  }, [userId]);
  useEffect(() => {
    if (!userId || !selectedReviewResourceId) {
      setVisualEvidenceConsent(false);
      setVisualEvidenceOptions([]);
      setSelectedVisualEvidence([]);
      return;
    }
    let cancelled = false;
    const objectUrls: string[] = [];
    setVisualEvidenceLoading(true);
    setVisualEvidenceError(null);
    setSelectedVisualEvidence([]);
    setVisualEvidenceConsent(false);
    void getMarkingResourceReviewDraft(userId, selectedReviewResourceId).then(draft => {
      if (cancelled) return;
      const regions = draft?.manualVisualRegions || [];
      const options = regions.filter(region => region.crop instanceof Blob && region.crop.size > 0).map((region, index) => {
        const mime = region.crop!.type || "image/webp";
        const extension = mime === "image/png" ? "png" : mime === "image/jpeg" ? "jpg" : "webp";
        const linkedOcrText = (draft?.localOcr?.regions || []).filter(ocrRegion => region.linkedOcrRegionIds?.includes(ocrRegion.id)).map(ocrRegion => ocrRegion.text).filter(Boolean).join(" | ");
        const notes = [region.annotation || "", linkedOcrText ? `Linked OCR labels: ${linkedOcrText}` : ""].filter(Boolean).join("\\n");
        const file = new File([region.crop!], `visual-region-${index + 1}.${extension}`, { type: mime });
        const previewUrl = URL.createObjectURL(region.crop!);
        objectUrls.push(previewUrl);
        return { id: region.id, file, label: region.label || "Visual region", annotation: notes, previewUrl };
      });
      setVisualEvidenceOptions(options);
      if (!options.length) setVisualEvidenceError("No saved visual crops found. Select and save regions in Resource review first.");
    }).catch(err => { if (!cancelled) setVisualEvidenceError(err instanceof Error ? err.message : "Could not load saved visual regions."); })
      .finally(() => { if (!cancelled) setVisualEvidenceLoading(false); });
    return () => {
      cancelled = true;
      objectUrls.forEach(url => URL.revokeObjectURL(url));
    };
  }, [userId, selectedReviewResourceId]);

  useEffect(() => { const update = () => setOnline(navigator.onLine); const refresh = async () => { try { const { data } = await createClient().auth.getUser(); const id = data.user?.id || null; setUserId(id); if (id) setQueueCount((await getAll(id)).length); } catch {} }; update(); void refresh(); window.addEventListener("online", update); window.addEventListener("offline", update); return () => { window.removeEventListener("online", update); window.removeEventListener("offline", update); }; }, []);
  useEffect(() => { if (!userId) { setLearnerModel(null); return; } setLearnerModel(readVerifyLearnerModel(userId)); }, [userId, result]);
  useEffect(() => {
    if (!userId) { setSavedArtifacts([]); return; }
    let cancelled = false;
    void listVerifyArtifacts(userId).then((items) => { if (!cancelled) setSavedArtifacts(items); }).catch(() => { if (!cancelled) setSavedArtifacts([]); });
    return () => { cancelled = true; };
  }, [userId]);
  useEffect(() => {
    if (!image || !userId || pendingArtifactId.current) return;
    const id = pendingArtifactId.current || crypto.randomUUID();
    pendingArtifactId.current = id;
    setArtifactId(id);
    let cancelled = false;
    void saveVerifyArtifact(userId, { title: image.name, sourceImage: image, mimeType: image.type, sourceName: image.name }, id)
      .then(async () => { if (!cancelled) { setArtifactSaved(true); setArtifactOwner(userId); setSavedArtifacts(await listVerifyArtifacts(userId)); } })
      .catch((err) => { if (!cancelled) setFileError(err instanceof Error ? err.message : "Could not save this capture locally."); });
    return () => { cancelled = true; };
  }, [image, userId]);
  const onFile = (file?: File) => {
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setFileError("Choose a JPG, PNG, or WEBP image.");
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setFileError("That image is larger than 4 MB. Choose a smaller image.");
      return;
    }
    setFileError(null);
    setCloudConsent(false);
    setArtifactId(null);
    pendingArtifactId.current = null;
    setArtifactSaved(false);
    setRawExtractedText("");
    setExtractedText("");
    setExtractionNote("");
    setImage(file);
    const reader = new FileReader();
    reader.onerror = () => setFileError("This image could not be opened. Try another image.");
    reader.onload = (e) => setPreview(String(e.target?.result || ""));
    reader.readAsDataURL(file);
  };
  const clearImage = () => { setImage(undefined); setPreview(null); setFileError(null); setCloudConsent(false); setArtifactId(null); pendingArtifactId.current = null; setArtifactSaved(false); if (fileRef.current) fileRef.current.value = ""; };
  const reset = () => { setQuestion(""); setStudentAnswer(""); setRawExtractedText(""); setExtractedText(""); setExtractionNote(""); clearImage(); };
  useEffect(() => {
    if (!userId || !artifactOwner || artifactOwner === userId) return;
    setImage(undefined);
    setPreview(null);
    setArtifactId(null);
    pendingArtifactId.current = null;
    setArtifactSaved(false);
    setArtifactOwner(null);
    setRawExtractedText("");
    setExtractedText("");
    setExtractionNote("");
    setCloudConsent(false);
  }, [userId, artifactOwner]);
  const persistCurrentArtifact = async (updates: Parameters<typeof saveVerifyArtifact>[1] = {}) => {
    if (!userId || !image || !artifactId) return;
    try {
      await saveVerifyArtifact(userId, {
        title: image.name,
        sourceImage: image,
        mimeType: image.type,
        sourceName: image.name,
        rawExtractedText,
        editedText: extractedText,
        extractionExecution: rawExtractedText ? "online-cloud" : "none",
        ...updates,
      }, artifactId);
      setArtifactSaved(true);
      setArtifactOwner(userId);
      setSavedArtifacts(await listVerifyArtifacts(userId));
    } catch (err) {
      setFileError(err instanceof Error ? err.message : "Could not save this capture locally.");
    }
  };
  const restoreOriginalExtraction = () => {
    setExtractedText(rawExtractedText);
    void persistCurrentArtifact({ editedText: rawExtractedText });
  };
  const clearExtraction = () => {
    setRawExtractedText("");
    setExtractedText("");
    setExtractionNote("");
    void persistCurrentArtifact({
      rawExtractedText: "",
      editedText: "",
      extractionConfidence: undefined,
      extractionWarnings: [],
      extractionExecution: "none",
    });
  };
  const extractCurrentImage = async () => {
    if (!image || !cloudConsent || !online) return;
    try {
      const extracted = await extractImage(image, cloudConsent);
      setRawExtractedText(extracted.rawText);
      setExtractedText(extracted.rawText);
      void persistCurrentArtifact({
        rawExtractedText: extracted.rawText,
        editedText: extracted.rawText,
        extractionConfidence: extracted.confidence,
        extractionWarnings: extracted.warnings,
        extractionExecution: "online-cloud",
      });
      const confidence = Math.round(extracted.confidence * 100);
      setExtractionNote(`Cloud extraction complete · ${confidence}% confidence · source image not stored by the extraction service${extracted.warnings.length ? ` · ${extracted.warnings.join(" ")}` : ""}`);
    } catch { /* the hook exposes the actionable error */ }
  };
  const extractCurrentImageLocally = async () => {
    if (!image || !localOcrSupported || !artifactSaved) return;
    setLocalExtracting(true);
    setFileError(null);
    try {
      const extracted = await extractImageLocally(image);
      setRawExtractedText(extracted.rawText);
      setExtractedText(extracted.rawText);
      await persistCurrentArtifact({
        rawExtractedText: extracted.rawText,
        editedText: extracted.rawText,
        extractionConfidence: extracted.confidence,
        extractionWarnings: extracted.warnings,
        extractionEngine: extracted.engine,
        extractionPlatform: extracted.platform,
        extractionRegions: extracted.regions,
        extractionExecution: "local",
      });
      setExtractionNote(`Local extraction complete · ${extracted.regions.length} text regions · confidence not provided by this browser${extracted.warnings.length ? ` · ${extracted.warnings.join(" ")}` : ""}`);
    } catch (err) {
      setFileError(err instanceof Error ? err.message : "Local OCR could not process this image.");
    } finally {
      setLocalExtracting(false);
    }
  };
  const generatePractice = async () => {
    if ((!question.trim() && !extractedText.trim()) || !online || !userId) return;
    setPracticeLoading(true);
    setPracticeError(null);
    setPracticeResult(null);
    setPracticeQuestion("");
    setPracticeAnswer("");
    try {
      const form = new FormData();
      form.append("mode", "practice");
      form.append("subject", subject);
      form.append("subjectId", subject);
      form.append("topicId", syllabusTopics.find(topic => topic.title === topicId || topic.id === topicId)?.id || topicId.trim());
      form.append("question", [question.trim(), extractedText.trim() ? `Extracted source text:\n${extractedText.trim()}` : ""].filter(Boolean).join("\n\n"));
      form.append("studentAnswer", studentAnswer.trim());
      const response = await fetch("/api/cortex/verify", { method: "POST", body: form, credentials: "same-origin" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || typeof data.practiceQuestion !== "string") throw new Error(data.error || "Fresh practice could not be generated.");
      setPracticeQuestion(data.practiceQuestion);
      setPracticeSkill(typeof data.skill === "string" ? data.skill : "");
    } catch (err) {
      setPracticeError(err instanceof Error ? err.message : "Fresh practice could not be generated.");
    } finally {
      setPracticeLoading(false);
    }
  };
  const evaluatePractice = async () => {
    if (!practiceQuestion.trim() || !practiceAnswer.trim()) return;
    const evaluated = await check({
      mode: "check", subject,
      topicId: syllabusTopics.find(topic => topic.title === topicId || topic.id === topicId)?.id || topicId.trim() || undefined,
      question: practiceQuestion,
      studentAnswer: practiceAnswer,
    });
    if (evaluated) setPracticeResult(evaluated);
  };
  const submit = async () => {
    const totalImageBytes = (image && cloudConsent ? image.size : 0) + (visualEvidenceConsent ? selectedVisualEvidence.reduce((sum, item) => sum + item.file.size, 0) : 0);
    if (totalImageBytes > 8 * 1024 * 1024) {
      setVisualEvidenceError("The combined original image and selected visual crops exceed the 8 MB request limit. Remove a crop or use smaller images.");
      return;
    }
    const combinedAnswer = [studentAnswer.trim(), extractedText.trim() ? `Reviewed extracted source text:\n${extractedText.trim()}` : ""].filter(Boolean).join("\n\n");
    void trackEvent("cortex_verify_used", { mode, subject, helpLevel: mode === "help" ? helpLevel : null, hasImage: Boolean(image && cloudConsent), hasQuestion: Boolean(question.trim()), hasStudentAnswer: Boolean(combinedAnswer) });
    const canonicalTopicId = syllabusTopics.find(topic => topic.title === topicId || topic.id === topicId)?.id || topicId.trim();
    const options = { subject, topicId: canonicalTopicId || undefined, question, studentAnswer: combinedAnswer, image: image && cloudConsent ? image : undefined, visualEvidence: visualEvidenceConsent ? selectedVisualEvidence : [], visualEvidenceConsent };
    return mode === "check" ? await check({ mode: "check", ...options }) : await help({ mode: "help", ...options, level: helpLevel, levelExplicit: helpLevelExplicit });
  };
  return <section className="space-y-5"><div className="relative overflow-hidden rounded-2xl border border-[var(--card-border)] bg-[var(--card)] p-5 shadow-sm sm:p-7"><div className="pointer-events-none absolute -right-20 -top-24 h-56 w-56 rounded-full bg-[var(--primary-glow)] blur-3xl" /><div className="pointer-events-none absolute -bottom-24 left-1/3 h-48 w-48 rounded-full bg-[var(--accent-soft)] blur-3xl" /><div className="relative flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between"><div><div className="mb-3 inline-flex items-center gap-2 rounded-full border border-[var(--primary)]/25 bg-[var(--primary-glow)] px-3 py-1.5 text-xs font-bold text-[var(--primary)]"><Sparkles size={14} /> CORTEX VERIFY</div><h2 className="text-2xl font-black tracking-tight sm:text-3xl">Mark your work. Understand more.</h2><p className="mt-2 max-w-xl text-sm leading-6 text-[var(--muted-foreground)]">Show Cortex your question and working. It checks the reasoning, points out where things went off track, and helps you fix it.</p></div><div className="flex flex-wrap items-center gap-3"><Link href="/cortex-verify/resources" className="rounded-lg border border-[var(--card-border)] px-3 py-2 text-xs font-bold text-[var(--primary)] transition hover:bg-[var(--primary-glow)]">Resource review</Link><div className="flex items-center gap-2 text-xs text-[var(--muted-foreground)]"><span className={`h-2 w-2 rounded-full ${online ? "bg-emerald-500" : "bg-amber-500"}`} />{online ? "Online" : "Offline"}{queueCount > 0 && <span>· {queueCount} queued</span>}</div></div></div><div className="relative mt-6 grid grid-cols-2 gap-2 rounded-2xl bg-[var(--muted)] p-1.5"><button type="button" onClick={() => { setCloudConsent(false); setVisualEvidenceConsent(false); setMode("check"); }} aria-pressed={mode === "check"} className={`min-h-11 rounded-xl px-3 py-3 text-sm font-bold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)] ${mode === "check" ? "bg-[var(--card)] shadow-sm ring-1 ring-[var(--primary)]/15" : "text-[var(--muted-foreground)]"}`}>Mark my work</button><button type="button" onClick={() => { setCloudConsent(false); setVisualEvidenceConsent(false); setMode("help"); }} aria-pressed={mode === "help"} className={`min-h-11 rounded-xl px-3 py-3 text-sm font-bold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)] ${mode === "help" ? "bg-[var(--card)] shadow-sm ring-1 ring-violet-500/15" : "text-[var(--muted-foreground)]"}`}>Learn this concept</button></div></div>{mode === "help" && <div className="rounded-2xl border border-violet-500/20 bg-[var(--card)] p-4"><p className="text-xs font-bold uppercase tracking-wider text-[var(--muted-foreground)]">Your learning path</p><div className="mt-3 grid grid-cols-3 gap-2">{[{ id: "hint", title: "1. Diagnose", detail: "Find the gap" }, { id: "method", title: "2. Understand", detail: "Rebuild the method" }, { id: "solution", title: "3. Repair", detail: "Study the full reasoning" }].map((step) => <button key={step.id} type="button" onClick={() => { setHelpLevel(step.id as typeof helpLevel); setHelpLevelExplicit(true); setCloudConsent(false); setVisualEvidenceConsent(false); }} aria-pressed={helpLevel === step.id} className={`rounded-xl border p-3 text-left transition ${helpLevel === step.id ? "border-violet-500 bg-violet-500/10" : "border-[var(--card-border)] bg-[var(--muted)]"}`}><span className="block text-xs font-bold">{step.title}</span><span className="mt-1 block text-[11px] text-[var(--muted-foreground)]">{step.detail}</span></button>)}</div><p className="mt-3 text-xs leading-5 text-[var(--muted-foreground)]">Start with a hint, move to the method when needed, and reveal a complete worked solution only when you choose it. Add your attempt so Cortex can diagnose the reasoning, not just the final answer.</p></div>}{mode === "help" && <section className="rounded-2xl border border-[var(--card-border)] bg-[var(--card)] p-5 shadow-sm"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-wider text-[var(--primary)]">Cortex learning record</p><h3 className="mt-1 text-lg font-black">Progress built from your work</h3><p className="mt-1 text-xs text-[var(--muted-foreground)]">Private on this device. Only marked attempts update these estimates.</p></div><span className="rounded-full bg-[var(--muted)] px-3 py-1 text-xs font-bold">{learnerModel?.topics.length || 0} topics tracked</span></div>{!learnerModel?.topics.length ? <p className="mt-4 rounded-xl bg-[var(--muted)] p-4 text-sm text-[var(--muted-foreground)]">Your learning record will appear after your first marked attempt. Help sessions alone are not treated as proof of mastery.</p> : <><div className="mt-4 grid gap-3 sm:grid-cols-2">{learnerModel.topics.slice(0,4).map(topic => { const recurring = Object.entries(topic.misconceptionCounts).sort((a,b)=>b[1]-a[1])[0]; return <div key={topic.key} className="rounded-xl border border-[var(--card-border)] p-3"><div className="flex items-start justify-between gap-2"><div className="min-w-0"><p className="truncate text-sm font-bold">{topic.topic}</p><p className="text-[11px] text-[var(--muted-foreground)]">{topic.subject} · {topic.attempts} marked {topic.attempts===1?"attempt":"attempts"}</p></div><span className="shrink-0 text-lg font-black">{Math.round(topic.masteryEstimate)}%</span></div><div className="mt-2 h-2 overflow-hidden rounded-full bg-[var(--muted)]"><div className="h-full rounded-full bg-gradient-to-r from-[var(--primary)] to-[var(--accent)]" style={{width:`${Math.max(0,Math.min(100,topic.masteryEstimate))}%`}} /></div><p className="mt-2 text-[11px] text-[var(--muted-foreground)]">Recent scores: {topic.recentScores.slice(-4).join(" · ")}%{recurring ? ` · Repeated error signal: ${recurring[0]}` : ""}</p></div>; })}</div><div className="mt-4 rounded-xl bg-[var(--muted)] p-4"><p className="text-xs font-bold uppercase tracking-wider text-[var(--muted-foreground)]">Suggested next work</p>{recommendVerifyPractice(learnerModel,{limit:3}).map((item,index)=><div key={`${item.subject}-${item.topic}`} className="mt-3 flex items-start gap-3"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--card)] text-xs font-black">{index+1}</span><div className="min-w-0"><p className="text-sm font-bold">{item.subject} · {item.topic}</p><p className="text-xs text-[var(--muted-foreground)]">{item.action.replaceAll("-"," ")} · {item.reason}</p></div></div>)}</div><p className="mt-3 text-[10px] leading-4 text-[var(--muted-foreground)]">Mastery is a heuristic estimate from recent marking, not a formal grade or proof of understanding. Unverified Help responses and self-assessments do not raise it.</p></>}</section>}<div className="rounded-2xl border border-[var(--card-border)] bg-[var(--card)] p-5 shadow-sm sm:p-7"><div className="grid gap-4 sm:grid-cols-2"><label className="text-sm font-bold">Subject<select value={subject} onChange={(e) => setSubject(e.target.value)} className="mt-2 w-full rounded-xl border border-[var(--card-border)] bg-[var(--muted)] px-3 py-3 text-sm">{(curriculumSubjects.length ? curriculumSubjects.map(item => ({ value: item.subjectId, label: `${item.subjectName || item.subjectId} · ${item.boardId} · ${item.level}` })) : ["Mathematics", "Physics", "Chemistry", "Computer Science", "Biology", "English", "Other"].map(value => ({ value, label: value }))).map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label><label className="text-sm font-bold">Topic / syllabus area<input list="cortex-verify-syllabus-topics" value={topicId} onChange={e => setTopicId(e.target.value)} placeholder={topicCatalogStatus === "loading" ? "Loading syllabus topics…" : "Choose or enter a topic"} className="mt-2 w-full rounded-xl border border-[var(--card-border)] bg-[var(--muted)] px-3 py-3 text-sm" /><datalist id="cortex-verify-syllabus-topics">{syllabusTopics.map(topic => <option key={topic.id} value={topic.code} label={`${topic.title} · ${topic.code}`} />)}</datalist><span className="mt-1 block text-[11px] font-normal text-[var(--muted-foreground)]">{topicCatalogMessage || (topicCatalogStatus === "loading" ? "Loading your verified syllabus…" : "Optional. A topic helps Cortex track progress in the right area.")}</span></label>{mode === "help" && <label className="text-sm font-bold">Learning step<select value={helpLevel} onChange={(e) => { setHelpLevel(e.target.value as typeof helpLevel); setHelpLevelExplicit(true); }} className="mt-2 w-full rounded-xl border border-[var(--card-border)] bg-[var(--muted)] px-3 py-3 text-sm"><option value="hint">Diagnose with a hint</option><option value="method">Rebuild the method</option><option value="solution">Worked solution</option></select><span className="mt-1 block text-[11px] font-normal text-[var(--muted-foreground)]">{helpLevelExplicit ? "You chose this level. Cortex will respect your choice." : "Cortex may adapt the level using your verified learning history when enough evidence exists."}</span>{helpLevelExplicit && <button type="button" onClick={() => setHelpLevelExplicit(false)} className="mt-2 text-xs font-bold text-[var(--primary)] underline underline-offset-2">Use adaptive guidance instead</button>}</label>}</div><label className="mt-5 block text-sm font-bold">Question<textarea value={question} onChange={(e) => setQuestion(e.target.value)} rows={3} placeholder="Paste or type the question here…" className="mt-2 w-full resize-y rounded-2xl border border-[var(--card-border)] bg-[var(--muted)] p-4 text-sm leading-6" /></label><label className="mt-4 block text-sm font-bold">{mode === "check" ? "Your answer / working" : "Your attempt (optional)"}<textarea value={studentAnswer} onChange={(e) => setStudentAnswer(e.target.value)} rows={5} placeholder={mode === "check" ? "Show your working or type your answer…" : "Share any steps you have tried. You can leave this blank if you are stuck at the start."} className="mt-2 w-full resize-y rounded-2xl border border-[var(--card-border)] bg-[var(--muted)] p-4 text-sm leading-6" /></label><div className="mt-5 rounded-2xl border border-dashed border-[var(--card-border)] bg-[var(--muted)]/50 p-4">{preview ? <div><img src={preview} alt="Preview of submitted schoolwork" className="max-h-80 w-full rounded-xl object-contain bg-[var(--card)]" /><div className="mt-3 flex gap-2"><button onClick={() => fileRef.current?.click()} className="rounded-xl border border-[var(--card-border)] px-3 py-2 text-xs font-bold">Replace image</button><button onClick={clearImage} className="rounded-xl px-3 py-2 text-xs font-bold text-[var(--danger)]">Remove</button></div></div> : <div className="flex flex-col items-center py-6 text-center"><ImagePlus size={22} /><p className="mt-3 text-sm font-bold">Add a photo of your work</p><p className="mt-1 text-xs text-[var(--muted-foreground)]">Good lighting and all working visible gives Cortex the best chance of grading fairly.</p><button onClick={() => fileRef.current?.click()} className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[var(--card)] px-3.5 py-2.5 text-xs font-bold"><Camera size={16} /> Camera / photo</button></div>}<input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" capture="environment" aria-label="Choose a photo of your work" onChange={(e) => onFile(e.target.files?.[0])} className="hidden" /><div className="mt-4 rounded-xl border border-[var(--card-border)] bg-[var(--card)] p-4">
  <p className="text-sm font-bold">Attach reviewed diagrams and graphs</p>
  <select aria-label="Choose a reviewed resource" value={selectedReviewResourceId} onChange={e => { setSelectedReviewResourceId(e.target.value); setCloudConsent(false); setVisualEvidenceConsent(false); }} className="mt-3 w-full rounded-xl border border-[var(--card-border)] bg-[var(--muted)] px-3 py-2.5 text-sm">
    <option value="">Choose a resource from Resource review…</option>
    {reviewResources.map(resource => <option key={resource.id} value={resource.id}>{resource.title}</option>)}
  </select>
  {visualEvidenceLoading && <p className="mt-2 text-xs text-[var(--muted-foreground)]">Loading locally saved crops…</p>}
  {visualEvidenceError && <p className="mt-2 text-xs text-amber-600">{visualEvidenceError}</p>}
  {visualEvidenceOptions.length > 0 && <div className="mt-3 space-y-2"><p className="text-xs font-semibold">Choose up to five crops to attach</p>{visualEvidenceOptions.map(option => {
    const selected = selectedVisualEvidence.some(item => item.id === option.id);
    return <label key={option.id} className="flex cursor-pointer items-start gap-3 rounded-lg bg-[var(--muted)] p-3">
      <input type="checkbox" checked={selected} disabled={!selected && selectedVisualEvidence.length >= 5} onChange={event => {
        setVisualEvidenceConsent(false);
        setSelectedVisualEvidence(current => {
          if (event.target.checked) {
            if (current.length >= 5) return current;
            const totalBytes = [...current, option].reduce((sum, item) => sum + item.file.size, 0) + (image && cloudConsent ? image.size : 0);
            if (totalBytes > 8 * 1024 * 1024) {
              setVisualEvidenceError("Selected image evidence exceeds the 8 MB request limit. Remove a crop or use a smaller image.");
              return current;
            }
            setVisualEvidenceError(null);
            return [...current, { id: option.id, file: option.file, label: option.label, annotation: option.annotation }];
          }
          setVisualEvidenceError(null);
          return current.filter(item => item.id !== option.id);
        });
      }} className="mt-1" />
      <img src={option.previewUrl} alt={`Preview: ${option.label}`} className="h-20 w-24 shrink-0 rounded-lg bg-[var(--card)] object-contain" />
      <span className="min-w-0"><span className="block text-xs font-semibold">{option.label}</span><span className="mt-1 block text-[11px] text-[var(--muted-foreground)]">{option.annotation || "No interpretation notes"}</span><span className="mt-1 block text-[10px] text-[var(--muted-foreground)]">{(option.file.size / 1024).toFixed(0)} KB</span></span>
    </label>;
  })}</div>}
  <p className="mt-2 text-xs text-[var(--muted-foreground)]">{selectedVisualEvidence.length} of 5 crops selected. Only selected crops are attached. They stay on this device unless you explicitly consent to cloud processing.</p>
  {selectedVisualEvidence.length > 0 && <label className="mt-3 flex items-start gap-2 text-xs leading-5"><input type="checkbox" checked={visualEvidenceConsent} onChange={e => setVisualEvidenceConsent(e.target.checked)} className="mt-0.5" /><span>I agree to send only the selected visual crops, labels and notes, together with my question and working, to Shadecode cloud AI for this request. This is separate from consent to send the original photo. Visual evidence is never queued for later upload.</span></label>}
</div>{fileError && <p role="alert" className="mt-3 text-sm text-[var(--danger)]">{fileError}</p>}{image && <div className="mt-4 space-y-3 border-t border-[var(--card-border)] pt-4"><div className="space-y-2"><button type="button" onClick={() => void extractCurrentImageLocally()} disabled={!localOcrSupported || !artifactSaved || localExtracting} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-[var(--primary)]/30 bg-[var(--card)] px-4 py-2 text-xs font-bold disabled:opacity-50">{localExtracting ? <><Loader2 size={16} className="animate-spin" /> Extracting on this device…</> : "Extract locally (no upload)"}</button>{!localOcrSupported && <p className="text-xs leading-5 text-[var(--muted-foreground)]">This browser does not expose a supported local OCR engine. Your image stays on this device. Use the Android app for bundled on-device OCR, or choose cloud extraction below only if you consent.</p>}</div><label className="flex items-start gap-2 text-xs leading-5"><input type="checkbox" checked={cloudConsent} onChange={(e) => setCloudConsent(e.target.checked)} className="mt-0.5" /><span>I agree to send this image and my submitted work to Shadecode cloud AI for extraction, marking or help when connected. Offline, supported text-only answer-key checks can run locally, and Help can use a compatible model already loaded on this device. Unsupported requests may be saved for reconnect. Images are not processed by cloud AI until I am online.</span></label><button type="button" onClick={() => void extractCurrentImage()} disabled={!cloudConsent || !online || !artifactSaved || extracting} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-[var(--card-border)] bg-[var(--card)] px-4 py-2 text-xs font-bold disabled:opacity-50">{extracting ? <><Loader2 size={16} className="animate-spin" /> Extracting online…</> : "Extract text for review"}</button></div>}{(rawExtractedText || extractedText) && <div className="mt-4 border-t border-[var(--card-border)] pt-4"><label className="block text-sm font-bold">SNAP & EXTRACT · Review extracted text<textarea value={extractedText} onChange={(e) => setExtractedText(e.target.value)} onBlur={() => void persistCurrentArtifact({ editedText: extractedText })} rows={7} className="mt-2 w-full resize-y rounded-2xl border border-[var(--card-border)] bg-[var(--muted)] p-4 text-sm leading-6" /></label><div className="mt-2 flex flex-wrap gap-2"><button type="button" onClick={restoreOriginalExtraction} className="rounded-lg border border-[var(--card-border)] px-3 py-2 text-xs font-bold">Restore original extraction</button><button type="button" onClick={clearExtraction} className="rounded-lg px-3 py-2 text-xs font-bold text-[var(--danger)]">Clear extraction</button></div>{extractionNote && <p className="mt-2 text-xs leading-5 text-[var(--muted-foreground)]">{extractionNote}</p>}<p className="mt-2 text-xs text-[var(--muted-foreground)]">Review and correct this transcription before using it in Mark Mode or Help Mode. It is an AI-assisted cloud transcription, not verified OCR.</p><p className="mt-2 text-xs text-[var(--muted-foreground)]">{artifactSaved ? "Source image and extraction saved privately on this device." : "Saving this capture locally…"}</p></div>}</div>{savedArtifacts.length > 0 && <div className="mt-4 rounded-2xl border border-[var(--card-border)] bg-[var(--muted)]/40 p-4"><p className="text-sm font-bold">Saved captures on this device</p><div className="mt-3 space-y-2">{savedArtifacts.map((artifact) => <div key={artifact.id} className="flex items-center gap-2 rounded-xl bg-[var(--card)] p-3"><div className="min-w-0 flex-1"><p className="truncate text-xs font-semibold">{artifact.title}</p><p className="text-[11px] text-[var(--muted-foreground)]">{new Date(artifact.updatedAt).toLocaleString()}</p></div><button type="button" onClick={() => { const restored = new File([artifact.sourceImage], artifact.sourceName, { type: artifact.mimeType }); setImage(restored); const reader = new FileReader(); reader.onload = (event) => setPreview(String(event.target?.result || "")); reader.readAsDataURL(restored); setArtifactId(artifact.id); pendingArtifactId.current = artifact.id; setArtifactOwner(userId); setArtifactSaved(true); setCloudConsent(false); setRawExtractedText(artifact.rawExtractedText); setExtractedText(artifact.editedText); setExtractionNote(artifact.extractionExecution === "online-cloud" ? "Restored a cloud-extracted capture. Review its transcription before use." : "Restored a saved capture."); }} className="rounded-lg border border-[var(--card-border)] px-2.5 py-1.5 text-xs font-bold">Open</button><button type="button" onClick={() => { void deleteVerifyArtifact(userId!, artifact.id).then(async () => { setSavedArtifacts(await listVerifyArtifacts(userId!)); if (artifactId === artifact.id) { setImage(undefined); setPreview(null); setArtifactId(null); pendingArtifactId.current = null; setArtifactSaved(false); setRawExtractedText(""); setExtractedText(""); setExtractionNote(""); } }); }} className="rounded-lg px-2 py-1.5 text-xs font-bold text-[var(--danger)]">Delete</button></div>)}</div></div>}{!online && <div className="mt-4 flex items-start gap-3 rounded-2xl bg-[var(--muted)] p-4"><WifiOff size={18} /><div><p className="text-sm font-bold">Offline mode</p><p className="mt-1 text-xs text-[var(--muted-foreground)]">You can capture work, edit extracted text and reopen saved captures offline. Text-only Help can run on this device when a compatible local model is already loaded. Mark Mode can check supported numeric and multiple-choice answers locally when a trusted answer key is available. This is a narrow answer-key check, not full working/partial-credit marking. Other response types are saved for reconnect. Image-based cloud processing waits until you are online.</p></div></div>}{error && <div role="alert" className="mt-4 flex items-start gap-3 rounded-2xl border border-[var(--card-border)] p-4 text-sm"><AlertTriangle size={18} /><span>{error}</span></div>}<div className="mt-5 flex justify-end gap-2"><button type="button" onClick={reset} disabled={loading} className="min-h-11 rounded-xl px-4 py-3 text-sm font-bold text-[var(--muted-foreground)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]">Clear</button><button type="button" onClick={() => void submit()} disabled={loading || extracting || localExtracting || !userId || (selectedVisualEvidence.length > 0 && !visualEvidenceConsent) || (mode === "check" ? (!question.trim() && !studentAnswer.trim() && !extractedText.trim() && !(image && cloudConsent) && selectedVisualEvidence.length === 0) : (!question.trim() && !extractedText.trim() && !(image && cloudConsent) && selectedVisualEvidence.length === 0))} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-gradient-to-r from-[var(--primary)] to-[var(--accent)] px-5 py-3 text-sm font-black text-white shadow-sm transition hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)] disabled:opacity-50">{loading ? <><Loader2 size={18} className="animate-spin" /> {mode === "check" ? "Cortex is marking…" : "Cortex is teaching…"}</> : mode === "check" ? <>Mark my work <ArrowRight size={18} /></> : <>Continue learning <Lightbulb size={18} /></>}</button></div>{!userId && <p className="mt-3 text-center text-xs text-[var(--muted-foreground)]">Sign in to use Cortex Verify and keep your offline work private.</p>}<div className="mt-5 flex items-center justify-center gap-2 text-[11px] text-[var(--muted-foreground)]"><ShieldCheck size={14} /> Your offline submissions stay scoped to your account.</div></div>{mode === "help" && helpResult ? <ResultCard result={helpResult} mode="help" submittedWork={[studentAnswer.trim(), extractedText.trim() ? `Reviewed extracted source text:\n${extractedText.trim()}` : ""].filter(Boolean).join("\n\n")} onRetry={() => { clearResult(); setHelpResult(null); setPracticeResult(null); }} onHelp={() => { clearResult(); setHelpResult(null); setMode("help"); }} /> : result && <ResultCard result={result} mode={mode} submittedWork={[studentAnswer.trim(), extractedText.trim() ? `Reviewed extracted source text:\n${extractedText.trim()}` : ""].filter(Boolean).join("\n\n")} onRetry={clearResult} onHelp={() => { clearResult(); setMode("help"); }} />}
    {mode === "help" && result && !result.needsRetake && <section className="rounded-2xl border border-[var(--card-border)] bg-[var(--card)] p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-wider text-[var(--primary)]">Continue the learning cycle</p><h3 className="mt-1 text-lg font-black">Practise the same skill, with a new question</h3><p className="mt-1 text-sm text-[var(--muted-foreground)]">Cortex changes the question so you must transfer the method, not repeat the example.</p></div><button type="button" onClick={() => void generatePractice()} disabled={practiceLoading || !online || !userId || (!question.trim() && !extractedText.trim())} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-gradient-to-r from-[var(--primary)] to-[var(--accent)] px-4 py-2 text-sm font-bold text-white disabled:opacity-50">{practiceLoading ? <><Loader2 size={15} className="animate-spin" /> Creating…</> : <>Generate fresh practice <ArrowRight size={15} /></>}</button></div>
      {!online && <p className="mt-3 text-xs text-[var(--muted-foreground)]">Fresh question generation needs a connection. Your existing notes and saved work remain available offline.</p>}
      {practiceError && <p role="alert" className="mt-3 text-sm text-rose-600">{practiceError}</p>}
      {practiceQuestion && <div className="mt-4 space-y-3"><div className="rounded-xl bg-[var(--muted)] p-4"><div className="flex flex-wrap items-center gap-2"><span className="text-[10px] font-bold uppercase tracking-wider text-[var(--muted-foreground)]">Fresh transfer question</span>{practiceSkill && <span className="rounded-full bg-[var(--card)] px-2 py-1 text-[10px] font-semibold">{practiceSkill}</span>}</div><CortexResponse text={practiceQuestion} className="mt-2" /></div><label className="block text-sm font-bold" htmlFor="cortex-practice-answer">Your working and answer<textarea id="cortex-practice-answer" value={practiceAnswer} onChange={event => setPracticeAnswer(event.target.value)} rows={5} placeholder="Show the steps you used, not only the final answer." className="mt-2 w-full rounded-xl border border-[var(--card-border)] bg-[var(--background)] p-3 text-sm leading-6 outline-none focus:border-[var(--primary)]" /></label><button type="button" onClick={() => void evaluatePractice()} disabled={loading || !practiceAnswer.trim()} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-[var(--primary)] px-4 py-2 text-sm font-bold text-[var(--primary)] disabled:opacity-50">{loading ? <><Loader2 size={15} className="animate-spin" /> Evaluating…</> : <>Evaluate my practice <ArrowRight size={15} /></>}</button></div>}
      {practiceResult && <div className="mt-4 rounded-xl border border-[var(--card-border)] p-4"><div className="flex items-center justify-between gap-3"><h4 className="font-bold">Practice evaluation</h4>{typeof practiceResult.score === "number" && <span className="text-xl font-black">{Math.round(practiceResult.score)}%</span>}</div>{practiceResult.cortexInsight && <CortexResponse text={practiceResult.cortexInsight} className="mt-2" />}{practiceResult.feedback && <CortexResponse text={practiceResult.feedback} className="mt-2 text-sm" />}<p className="mt-3 text-xs text-[var(--muted-foreground)]">This marked attempt updates your existing learning record. Use the feedback to decide whether to revisit the method or try another transfer question.</p></div>}
    </section>}</section>;
}
