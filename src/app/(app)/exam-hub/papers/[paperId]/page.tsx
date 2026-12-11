"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { createClient } from "@/lib/supabase/client";
import { deleteOfflinePaper, getOfflinePaper, MAX_OFFLINE_PAPER_BYTES, saveOfflinePaper } from "@/lib/offline/paperStorage";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, Bookmark, BookmarkCheck, Download, CheckCircle2, Maximize2 } from "lucide-react";
import type { PastPaperWithState } from "@/lib/exam-hub/types";
import { PAPER_KIND_LABELS } from "@/lib/exam-hub/types";

export default function PaperViewerPage() {
  const params = useParams<{ paperId: string }>();
  const router = useRouter();

  const [paper, setPaper] = useState<PastPaperWithState | null>(null);
  const [signedUrl, setSignedUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveMessageTone, setSaveMessageTone] = useState<"success" | "error" | null>(null);
  const [showScoreModal, setShowScoreModal] = useState(false);
  const [scoreInput, setScoreInput] = useState("");
  const [scoreError, setScoreError] = useState<string | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [downloadedOffline, setDownloadedOffline] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState<number | null>(null);
  const [isOnline, setIsOnline] = useState(true);
  const objectUrlRef = useRef<string | null>(null);
  const userIdRef = useRef<string | null>(null);
  const loadSequenceRef = useRef(0);

  const load = useCallback(async (requestedUserId?: string | null) => {
    const sequence = ++loadSequenceRef.current;
    setLoading(true);
    setError(null);
    let cached = null as Awaited<ReturnType<typeof getOfflinePaper>>;
    try {
      const currentUserId = requestedUserId === undefined
        ? (await createClient().auth.getSession()).data.session?.user?.id ?? null
        : requestedUserId;
      if (sequence !== loadSequenceRef.current) return;
      if (userIdRef.current !== currentUserId) {
        if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
        setPaper(null);
        setSignedUrl(null);
        setDownloadedOffline(false);
      }
      userIdRef.current = currentUserId;
      setUserId(currentUserId);
      if (currentUserId) {
        cached = await getOfflinePaper(currentUserId, params.paperId).catch(() => null);
        if (sequence !== loadSequenceRef.current) return;
        if (!cached) setDownloadedOffline(false);
        if (cached) {
          const localUrl = URL.createObjectURL(cached.file);
          if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
          objectUrlRef.current = localUrl;
          setPaper(cached.paper);
          setSignedUrl(localUrl);
          setDownloadedOffline(true);
          setLoading(false);
          if (!navigator.onLine) return;
        }
      }
      if (!navigator.onLine && !cached) {
        throw new Error("This paper is not saved on this device yet. Reconnect and download it first.");
      }
      const response = await fetch(`/api/exam-hub/papers/${params.paperId}`);
      if (!response.ok) throw new Error(response.status === 404 ? "This paper could not be found." : "The paper could not be loaded. Check your connection and try again.");
      const data = await response.json();
      if (sequence !== loadSequenceRef.current) return;
      setPaper(data.paper);
      if (!cached) setSignedUrl(data.signedUrl);
    } catch (err) {
      if (sequence !== loadSequenceRef.current) return;
      if (!cached) setError(err instanceof Error ? err.message : "Failed to load paper");
    } finally {
      if (sequence === loadSequenceRef.current) setLoading(false);
    }
  }, [params.paperId]);

  useEffect(() => {
    void load();
    const updateOnline = () => setIsOnline(navigator.onLine);
    updateOnline();
    window.addEventListener("online", updateOnline);
    window.addEventListener("offline", updateOnline);
    let initialAuthEvent = true;
    const { data: { subscription } } = createClient().auth.onAuthStateChange((_event, session) => {
      if (initialAuthEvent) { initialAuthEvent = false; return; }
      const nextUserId = session?.user?.id ?? null;
      if (nextUserId !== userIdRef.current) {
        if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
        userIdRef.current = nextUserId;
        setUserId(nextUserId);
        setPaper(null);
        setSignedUrl(null);
        setDownloadedOffline(false);
        setLoading(true);
        void load(nextUserId);
      }
    });
    return () => {
      loadSequenceRef.current += 1;
      subscription.unsubscribe();
      window.removeEventListener("online", updateOnline);
      window.removeEventListener("offline", updateOnline);
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
      userIdRef.current = null;
    };
  }, [load]);

  useEffect(() => {
    if (!showScoreModal) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setShowScoreModal(false);
        setScoreError(null);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [showScoreModal]);

  // Best-effort: mark in_progress the first time the paper is opened.
  useEffect(() => {
    if (isOnline && paper && (!paper.state || paper.state.status === "not_started")) {
      patchState({ status: "in_progress" });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paper?.id, isOnline]);

  async function patchState(patch: Record<string, unknown>) {
    setSaving(true);
    setSaveMessage(null);
    setSaveMessageTone(null);
    try {
      const res = await fetch(`/api/exam-hub/papers/${params.paperId}/state`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (!res.ok) throw new Error("Your progress could not be saved. Check your connection and try again.");
      const data = await res.json();
      setPaper((prev) => (prev ? { ...prev, state: data.state } : prev));
      setSaveMessage("Progress saved.");
      setSaveMessageTone("success");
    } catch (err) {
      setSaveMessage(err instanceof Error ? err.message : "Your progress could not be saved. Check your connection and try again.");
      setSaveMessageTone("error");
    } finally {
      setSaving(false);
    }
  }

  function toggleBookmark() {
    if (!paper) return;
    patchState({ bookmarked: !paper.state?.bookmarked });
  }

  function openScoreModal() {
    setScoreInput("");
    setScoreError(null);
    setShowScoreModal(true);
  }

  function skipScore() {
    setShowScoreModal(false);
    patchState({ status: "completed" });
  }

  function submitScore() {
    const trimmed = scoreInput.trim();
    if (trimmed === "") {
      skipScore();
      return;
    }
    const score = Number(trimmed);
    if (!Number.isFinite(score) || score < 0 || score > 100) {
      setScoreError("Enter a number between 0 and 100.");
      return;
    }
    setShowScoreModal(false);
    patchState({ status: "completed", score });
  }

  async function handleDownload() {
    if (!paper || !userId || downloading || !isOnline) return;
    setDownloading(true);
    setDownloadProgress(null);
    setSaveMessage(null);
    setSaveMessageTone(null);
    try {
      // Refresh the short-lived signed URL at click time; a paper may stay open
      // longer than the ten-minute viewing URL.
      const metadataResponse = await fetch(`/api/exam-hub/papers/${params.paperId}`);
      if (!metadataResponse.ok) throw new Error("Reconnect and try downloading this paper again.");
      const metadata = await metadataResponse.json();
      const fileResponse = await fetch(metadata.signedUrl);
      if (!fileResponse.ok) throw new Error("The paper file could not be downloaded. Please retry.");
      const declaredLength = Number(fileResponse.headers.get("content-length") ?? 0);
      const expectedLength = declaredLength || Number(metadata.paper?.file_size_bytes ?? 0);
      if (expectedLength > MAX_OFFLINE_PAPER_BYTES) throw new Error("This paper is larger than the 50 MB offline limit.");
      if (expectedLength > 0) setDownloadProgress(0);
      let file: Blob;
      if (fileResponse.body) {
        const reader = fileResponse.body.getReader();
        const chunks: Blob[] = [];
        let received = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (!value) continue;
          received += value.byteLength;
          if (received > MAX_OFFLINE_PAPER_BYTES) {
            await reader.cancel();
            throw new Error("This paper is larger than the 50 MB offline limit.");
          }
          chunks.push(new Blob([new Uint8Array(value).buffer], { type: "application/pdf" }));
          if (expectedLength > 0) setDownloadProgress(Math.min(99, Math.round((received / expectedLength) * 100)));
        }
        if (expectedLength > 0 && received !== expectedLength) throw new Error("The paper download was incomplete. Please retry.");
        file = new Blob(chunks, { type: "application/pdf" });
      } else {
        file = await fileResponse.blob();
        if (expectedLength > 0 && file.size !== expectedLength) throw new Error("The paper download was incomplete. Please retry.");
      }
      const saved = await saveOfflinePaper(userId, metadata.paper ?? paper, file);
      if (userIdRef.current !== userId) return;
      const localUrl = URL.createObjectURL(saved.file);
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = localUrl;
      setSignedUrl(localUrl);
      setPaper(metadata.paper ?? paper);
      setDownloadedOffline(true);
      setDownloadProgress(100);
      setSaveMessage("Saved on this device. You can now reopen this paper offline.");
      setSaveMessageTone("success");
      window.dispatchEvent(new Event("shadecode:offline-paper-updated"));
    } catch (err) {
      setSaveMessage(err instanceof Error ? err.message : "The paper could not be saved offline.");
      setSaveMessageTone("error");
    } finally {
      setDownloading(false);
    }
  }

  async function removeOfflineCopy() {
    if (!userId || !paper || !downloadedOffline) return;
    try {
      await deleteOfflinePaper(userId, paper.id);
    } catch {
      setSaveMessage("The saved paper could not be removed. Please try again.");
      setSaveMessageTone("error");
      return;
    }
    setDownloadedOffline(false);
    if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    objectUrlRef.current = null;
    setSignedUrl(null);
    setSaveMessage("Offline copy removed from this device.");
    setSaveMessageTone("success");
    window.dispatchEvent(new Event("shadecode:offline-paper-updated"));
    if (isOnline) void load();
    else setError("The offline copy was removed. Reconnect to view this paper again.");
  }

  if (loading) {
    return (
      <div style={{ minHeight: "100vh", padding: 24 }}>
        <div style={{ maxWidth: 1000, margin: "0 auto" }}>
          <div style={{ height: 28, width: "40%", borderRadius: 8, background: "var(--surface-2)", marginBottom: 20 }} />
          <div style={{ height: 600, borderRadius: 18, background: "var(--surface-2)" }} />
        </div>
      </div>
    );
  }

  if (error || !paper || !signedUrl) {
    return (
      <div style={{ minHeight: "100vh", padding: 24 }}>
        <div style={{ maxWidth: 1000, margin: "0 auto" }}>
          <button
            onClick={() => router.back()}
            style={{ display: "flex", alignItems: "center", gap: 6, background: "none", border: "none", color: "var(--muted-foreground)", cursor: "pointer", marginBottom: 20, fontSize: 13 }}
          >
            <ArrowLeft size={16} /> Back
          </button>
          <div style={{ padding: 20, borderRadius: 18, background: "var(--danger-soft)", border: "1px solid color-mix(in srgb, var(--danger) 24%, transparent)" }}>
            <p role="alert" style={{ color: "var(--danger)", margin: 0 }}>{error ?? "Paper not found"}</p>
            <button type="button" onClick={() => void load()} className="ssc-focus-ring mt-4 inline-flex min-h-11 items-center rounded-xl bg-[var(--primary)] px-4 text-sm font-semibold text-[var(--primary-foreground)]">Try again</button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div style={{ minHeight: "100vh", padding: 24 }}>
      <div style={{ maxWidth: 1000, margin: "0 auto" }}>
        <button
          onClick={() => router.back()}
          style={{ display: "flex", alignItems: "center", gap: 6, background: "none", border: "none", color: "var(--muted-foreground)", cursor: "pointer", marginBottom: 16, fontSize: 13 }}
        >
          <ArrowLeft size={16} /> Back to papers
        </button>

        {saveMessage && <p role="status" className={`mb-3 rounded-xl border p-3 text-sm ${saveMessageTone === "success" ? "border-[var(--border-subtle)] bg-[var(--surface)] text-[var(--muted-foreground)]" : "border-[var(--danger)]/20 bg-[var(--danger-soft)] text-[var(--danger)]"}`}>{saveMessage}</p>}

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12, marginBottom: 16 }}>
          <div>
            <h1 style={{ fontSize: 20, fontWeight: 700, color: "var(--foreground)", margin: 0 }}>
              Paper {paper.paper_number} / {paper.variant} — {PAPER_KIND_LABELS[paper.kind]}
            </h1>
            <p style={{ fontSize: 13, color: "var(--muted-foreground)", margin: "4px 0 0" }}>
              {paper.session} {paper.year} · {paper.level}
            </p>
          </div>

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {paper.kind === "qp" && <button type="button" onClick={() => router.push(`/exam-sim?paperId=${encodeURIComponent(params.paperId)}&subject=${encodeURIComponent((paper as PastPaperWithState & { subject?: string }).subject ?? "")}`)} className="ssc-focus-ring inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[var(--primary)] px-3.5 py-2 text-xs font-bold text-[var(--primary-foreground)]">Sit in Exam Sim</button>}
            <ActionButton
              icon={paper.state?.bookmarked ? BookmarkCheck : Bookmark}
              label={paper.state?.bookmarked ? "Bookmarked" : "Bookmark"}
              onClick={toggleBookmark}
              active={paper.state?.bookmarked}
              accent="var(--warning)"
              disabled={saving}
            />
            <button
              type="button"
              onClick={() => void handleDownload()}
              disabled={downloading || downloadedOffline || !userId || !isOnline}
              className="ssc-focus-ring inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-[var(--card-border)] bg-[var(--surface-2)] px-3.5 py-2 text-xs font-semibold text-[var(--foreground)] transition hover:border-[var(--primary)] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Download size={14} aria-hidden="true" />
              {downloadedOffline ? "Saved offline" : downloading ? (downloadProgress === null ? "Downloading…" : `Saving ${downloadProgress}%`) : isOnline ? "Save offline" : "Connect to save"}
            </button>
            {downloadedOffline && (
              <button type="button" onClick={() => void removeOfflineCopy()} className="ssc-focus-ring inline-flex min-h-11 items-center rounded-xl border border-[var(--card-border)] px-3 py-2 text-xs font-semibold text-[var(--muted-foreground)]">
                Remove saved copy
              </button>
            )}
            <ActionButton
              icon={CheckCircle2}
              label={paper.state?.status === "completed" ? "Completed" : "Mark complete"}
              onClick={paper.state?.status === "completed" ? () => {} : openScoreModal}
              active={paper.state?.status === "completed"}
              accent="var(--accent)"
              disabled={saving || paper.state?.status === "completed"}
            />
            <a href={signedUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-[var(--card-border)] bg-[var(--surface-2)] px-3.5 py-2 text-xs font-semibold text-[var(--foreground)] transition hover:border-[var(--primary)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]"><Maximize2 size={16} /> Full screen</a>
          </div>
        </div>

        <div
          style={{
            borderRadius: 18,
            overflow: "hidden",
            border: "1px solid var(--card-border)",
            background: "var(--surface-3)",
            height: "80vh",
          }}
        >
          {/* Native browser PDF rendering — gives zoom, search, and full-screen
              for free with zero extra dependencies. Signed URL expires in
              10 minutes; the page re-fetches on reload. */}
          <iframe src={signedUrl} title={`Past paper ${paper.paper_number} ${PAPER_KIND_LABELS[paper.kind]}`} style={{ width: "100%", height: "100%", border: "none" }} />
        </div>
      </div>

      {showScoreModal && (
        <div
          role="presentation"
          onClick={(e) => { if (e.target === e.currentTarget) setShowScoreModal(false); }}
          style={{
            position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)",
            display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000, padding: 20,
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="paper-score-title"
            style={{
              width: "100%", maxWidth: 380, borderRadius: 18, padding: 24,
              background: "var(--surface)", border: "1px solid var(--card-border)",
              boxShadow: "var(--shadow-lg, 0 20px 40px rgba(0,0,0,0.3))",
            }}
          >
            <h2 id="paper-score-title" style={{ fontSize: 16, fontWeight: 700, color: "var(--foreground)", margin: "0 0 6px" }}>
              How did it go?
            </h2>
            <p style={{ fontSize: 13, color: "var(--muted-foreground)", margin: "0 0 18px" }}>
              Add your score to track weak and strong topics — or skip it.
            </p>

            <label htmlFor="paper-score-input" className="sr-only">Score out of 100</label>
            <input
              id="paper-score-input"
              type="number"
              inputMode="numeric"
              min={0}
              max={100}
              autoFocus
              value={scoreInput}
              onChange={(e) => { setScoreInput(e.target.value); setScoreError(null); }}
              onKeyDown={(e) => { if (e.key === "Enter") submitScore(); }}
              placeholder="Score out of 100"
              style={{
                width: "100%", padding: "12px 14px", borderRadius: 12, marginBottom: scoreError ? 8 : 18,
                background: "var(--surface-2)", border: `1px solid ${scoreError ? "var(--danger)" : "var(--card-border)"}`,
                color: "var(--foreground)", fontSize: 15, boxSizing: "border-box",
              }}
            />
            {scoreError && (
              <p role="alert" style={{ fontSize: 12, color: "var(--danger)", margin: "0 0 14px" }}>{scoreError}</p>
            )}

            <div style={{ display: "flex", gap: 10 }}>
              <button
                type="button"
                onClick={skipScore}
                className="ssc-focus-ring"
                style={{
                  flex: 1, padding: "11px 0", borderRadius: 10, background: "var(--surface-2)",
                  border: "1px solid var(--card-border)", color: "var(--foreground)",
                  fontSize: 13, fontWeight: 600, cursor: "pointer",
                }}
              >
                Skip
              </button>
              <button
                type="button"
                onClick={submitScore}
                className="ssc-focus-ring"
                style={{
                  flex: 1, padding: "11px 0", borderRadius: 10, background: "var(--primary)",
                  border: "none", color: "var(--primary-foreground)",
                  fontSize: 13, fontWeight: 600, cursor: "pointer",
                }}
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ActionButton({
  icon: Icon,
  label,
  onClick,
  active,
  accent,
  disabled,
}: {
  icon: React.ElementType;
  label: string;
  onClick: () => void;
  active?: boolean;
  accent: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="ssc-focus-ring min-h-11 transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--interactive-hover)]"
      style={{
        display: "flex",
        alignItems: "center",
        gap: 6,
        padding: "8px 14px",
        borderRadius: 10,
        background: active ? `color-mix(in srgb, ${accent} 14%, transparent)` : "var(--surface-2)",
        border: `1px solid ${active ? `color-mix(in srgb, ${accent} 34%, transparent)` : "var(--card-border)"}`,
        color: active ? accent : "var(--foreground)",
        fontSize: 12,
        fontWeight: 600,
        cursor: disabled ? "default" : "pointer",
        opacity: disabled ? 0.6 : 1,
      }}
    >
      <Icon size={14} color={active ? accent : "var(--muted-foreground)"} />
      {label}
    </button>
  );
}
