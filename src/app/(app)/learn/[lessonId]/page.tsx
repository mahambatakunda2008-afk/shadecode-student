"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter, useParams } from "next/navigation";
import Link from "next/link";
import CortexResponse from "@/components/cortex/CortexResponse";
import { createClient } from "@/lib/supabase/client";
import {
  ArrowLeft, ArrowRight, BookOpen, Calculator, CheckCircle2, Clock,
  Code2, Download, FlaskConical, Globe, Headphones, HelpCircle,
  MessageSquare, Mic, Pause, Zap, Dna, Brain, TrendingUp, Languages,
  Music, Palette,
} from "lucide-react";
import SocraticTutor from "@/components/SocraticTutor";
import LessonDiagram from "@/components/learn/LessonDiagram";
import LessonActivityTracker from "@/components/learn/LessonActivityTracker";
import { autoWrapMathTokens } from "@/lib/learn/autoWrapMathTokens";
import TeacherTutorials from "@/components/learn/TeacherTutorials";
import { downloadManager } from "@/lib/offline/downloadManager";
import { offlineStorage } from "@/lib/offline/storage";
import { localFirstStore } from "@/lib/local-first/store";
import { readWorkspaceLessonNote, saveWorkspaceLessonNote } from "@/lib/local-first/workspaceLessonNotes";
import { readWorkspaceLessonProgress, saveWorkspaceLessonProgress } from "@/lib/local-first/workspaceLessonProgress";
import { useAchievementsContext } from "@/contexts/AchievementsContext";
import { useLessonNarration } from "@/hooks/useLessonNarration";
import { trackEvent } from "@/lib/traction/client";
import { getLocalLearnerId } from "@/lib/local-first/identity";
import { lessonCompletedEvent, lessonUnderstandingEvent } from "@/lib/intelligence/emitLearningEvent";

type LessonBlock = { type: string; title?: string; content: string };
function isLessonBlock(value: unknown): value is LessonBlock {
  if (!value || typeof value !== "object") return false;
  const block = value as Record<string, unknown>;
  return typeof block.type === "string" && typeof block.content === "string";
}
type Lesson = {
  id: string; title: string; subject: string; topic?: string; description: string;
  difficulty: string; progress: number; completed: boolean;
  blocks?: LessonBlock[]; updated_at?: string;
  syncStatus?: "pending" | "retry-needed" | "synced" | "local-only";
  syncError?: string;
};
type Theme = { hex: string; bg: string; border: string; text: string; icon: React.ComponentType<{ size?: number; color?: string }> };

const THEMES: Record<string, Theme> = {
  Mathematics: { hex: "var(--primary)", bg: "var(--primary-glow)", border: "color-mix(in srgb, var(--primary) 28%, transparent)", text: "var(--primary)", icon: Calculator },
  Physics: { hex: "var(--primary)", bg: "var(--primary-glow)", border: "color-mix(in srgb, var(--primary) 28%, transparent)", text: "var(--primary)", icon: Zap },
  Biology: { hex: "var(--primary)", bg: "var(--primary-glow)", border: "color-mix(in srgb, var(--primary) 28%, transparent)", text: "var(--primary)", icon: Dna },
  History: { hex: "var(--primary)", bg: "var(--primary-glow)", border: "color-mix(in srgb, var(--primary) 28%, transparent)", text: "var(--primary)", icon: Globe },
  Chemistry: { hex: "var(--primary)", bg: "var(--primary-glow)", border: "color-mix(in srgb, var(--primary) 28%, transparent)", text: "var(--primary)", icon: FlaskConical },
  Geography: { hex: "var(--primary)", bg: "var(--primary-glow)", border: "color-mix(in srgb, var(--primary) 28%, transparent)", text: "var(--primary)", icon: Globe },
  "Computer Science": { hex: "var(--primary)", bg: "var(--primary-glow)", border: "color-mix(in srgb, var(--primary) 28%, transparent)", text: "var(--primary)", icon: Code2 },
  Psychology: { hex: "var(--primary)", bg: "var(--primary-glow)", border: "color-mix(in srgb, var(--primary) 28%, transparent)", text: "var(--primary)", icon: Brain },
  Economics: { hex: "var(--primary)", bg: "var(--primary-glow)", border: "color-mix(in srgb, var(--primary) 28%, transparent)", text: "var(--primary)", icon: TrendingUp },
  Languages: { hex: "var(--primary)", bg: "var(--primary-glow)", border: "color-mix(in srgb, var(--primary) 28%, transparent)", text: "var(--primary)", icon: Languages },
  Music: { hex: "var(--primary)", bg: "var(--primary-glow)", border: "color-mix(in srgb, var(--primary) 28%, transparent)", text: "var(--primary)", icon: Music },
  Art: { hex: "var(--primary)", bg: "var(--primary-glow)", border: "color-mix(in srgb, var(--primary) 28%, transparent)", text: "var(--primary)", icon: Palette },
  default: { hex: "var(--primary)", bg: "var(--primary-glow)", border: "color-mix(in srgb, var(--primary) 28%, transparent)", text: "var(--primary)", icon: BookOpen },
};
const DIFF: Record<string, { label: string; text: string }> = {
  easy: { label: "Guided", text: "var(--primary)" }, medium: { label: "Standard", text: "var(--text-secondary)" }, hard: { label: "Challenge", text: "var(--accent)" },
};
const FLOW = new Set(["diagram", "objective", "map", "prior", "concept", "definition", "structure", "mechanism", "formula", "math", "example", "exam", "summary", "application", "comparison", "synthesis", "curiosity", "practice", "next"]);
const LABELS: Record<string, string> = {
  diagram: "Visual explanation", objective: "Learning objectives", map: "The big picture", prior: "Before you begin", concept: "Core idea", definition: "Key definitions",
  structure: "Structure and patterns", mechanism: "How it works",
  synthesis: "Put it together", curiosity: "Go deeper", next: "Where to go next",
  formula: "Formula / method", math: "Formula / method", example: "Worked example", application: "Apply it",
  comparison: "Compare", exam: "Exam transfer", practice: "Practice", summary: "Key takeaways",
};
const ASIDES: Record<string, { label: string; icon: string; accent: string }> = {
  checkpoint: { label: "Quick check", icon: "✓", accent: "#14b8a6" },
  misconception: { label: "Easy to get wrong", icon: "!", accent: "#f43f5e" },
  mistake: { label: "Watch out", icon: "!", accent: "#f97316" },
  tip: { label: "Study tip", icon: "i", accent: "#f59e0b" },
};

function theme(subject: string) { return THEMES[subject] ?? THEMES.default; }
function xpForDiff(d: string) { return d === "hard" ? 50 : d === "medium" ? 35 : 20; }

type LessonNotesSnapshot = { userId: string; lessonId: string; content: string; savedAt: string };
function lessonNotesStorageKey(userId: string, lessonId: string) {
  return `shadecode:lesson-notes:v1:${encodeURIComponent(userId)}:${encodeURIComponent(lessonId)}`;
}
function readLessonNotesSnapshot(userId: string, lessonId: string): LessonNotesSnapshot | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(lessonNotesStorageKey(userId, lessonId));
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<LessonNotesSnapshot>;
    if (value.userId !== userId || value.lessonId !== lessonId || typeof value.content !== "string" ||
        typeof value.savedAt !== "string" || !Number.isFinite(Date.parse(value.savedAt))) return null;
    return { userId, lessonId, content: value.content, savedAt: value.savedAt };
  } catch {
    return null;
  }
}
function writeLessonNotesSnapshot(userId: string, lessonId: string, content: string, savedAt: string) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(lessonNotesStorageKey(userId, lessonId), JSON.stringify({ userId, lessonId, content, savedAt }));
  } catch (error) {
    console.error("[LessonNotes] Synchronous device backup failed:", error);
  }
}

async function getFreshLessonNotesToken(fallbackToken: string): Promise<string> {
  const supabase = createClient();
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return fallbackToken;
  if (session.expires_at && session.expires_at * 1000 <= Date.now() + 60_000) {
    const refreshed = await supabase.auth.refreshSession();
    if (refreshed.error || !refreshed.data.session) {
      throw new Error("Your sign-in needs refreshing. Notes remain saved on this device.");
    }
    return refreshed.data.session.access_token;
  }
  return session.access_token;
}

async function saveLessonNotesToCloud(accessToken: string, lessonId: string, content: string, savedAt: string): Promise<{ content: string; savedAt: string }> {
  const freshToken = await getFreshLessonNotesToken(accessToken);
  const response = await fetch("/api/learn/notes", {
    method: "PUT",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${freshToken}` },
    body: JSON.stringify({ lessonId, content, savedAt }),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result?.note || typeof result.note.content !== "string" || typeof result.note.savedAt !== "string") {
    throw new Error(result?.error || "Lesson notes are saved on this device and will sync when online.");
  }
  return result.note;
}

// Keep model paragraph and equation boundaries intact. Splitting at every
// sentence-ending period breaks decimals, abbreviations and equations.

function renderStructured(content: string, type: string): ReactNode {
  const normalized = autoWrapMathTokens(content.replace(/\r\n?/g, "\n").trim());
  if (!normalized) return null;
  const isFormula = type === "formula" || type === "math";
  const isExample = type === "example";
  const isPractice = type === "practice";
  const wrapperClass = [
    "lesson-rich-content",
    isFormula ? "lesson-rich-formula" : "",
    isExample ? "lesson-rich-example" : "",
    isPractice ? "lesson-rich-practice" : "",
  ].filter(Boolean).join(" ");
  return (
    <div className={wrapperClass}>
      <CortexResponse
        text={normalized}
        className="!space-y-3 !text-[15px] !leading-7"
      />
    </div>
  );
}

function LessonUnit({ block, number, id }: { block: LessonBlock; number: number; id: string }) {
  const heading = block.title?.trim() || LABELS[block.type] || "Lesson section";
  // Titled blocks still show their learning stage ("The big picture", "How it works"...) so the lesson's structure is visible.
  const stage = block.title?.trim() && LABELS[block.type] && LABELS[block.type].toLowerCase() !== heading.toLowerCase() ? LABELS[block.type] : null;
  return (
    <section className="lesson-unit" id={id} tabIndex={-1} aria-labelledby={`${id}-title`}>
      <div className="unit-kicker"><span>{String(number).padStart(2, "0")}</span>{stage ? <span className="unit-stage">{stage}</span> : null}<span id={`${id}-title`}>{heading}</span></div>
      <div className="unit-body">{block.type === "diagram" ? <LessonDiagram kind={block.content} title={block.title} /> : renderStructured(block.content, block.type)}</div>
    </section>
  );
}

function AsideUnit({ block }: { block: LessonBlock }) {
  const s = ASIDES[block.type] ?? { label: "Note", icon: "•", accent: "#64748b" };
  return (
    <aside className="lesson-aside" style={{ borderColor: `${s.accent}66` }}>
      <div className="aside-title" style={{ color: s.accent }}><span>{s.icon}</span>{block.title?.trim() || s.label}</div>
      <div className="aside-body">{renderStructured(block.content, block.type)}</div>
    </aside>
  );
}

export default function LessonDetailPage() {
  const router = useRouter();
  const params = useParams();
  const lessonId = params?.lessonId as string;
  const { checkNewAchievements } = useAchievementsContext();
  const [lesson, setLesson] = useState<Lesson | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState("");
  const [completing, setCompleting] = useState(false);
  const [showTutor, setShowTutor] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState(0);
  const [showToast, setShowToast] = useState(false);
  const [completionSynced, setCompletionSynced] = useState(false);
  const [understanding, setUnderstanding] = useState<"explain" | "apply" | "review" | null>(null);
  const [personalNotes, setPersonalNotes] = useState("");
  const [notesReady, setNotesReady] = useState(false);
  const [notesOwner, setNotesOwner] = useState("");
  const [notesSavedAt, setNotesSavedAt] = useState<string | null>(null);
  const [notesSyncStatus, setNotesSyncStatus] = useState<"idle" | "syncing" | "synced" | "pending">("idle");
  const [notesCloudRetry, setNotesCloudRetry] = useState(0);
  // The note text that is known to be on the device. Autosave and the status label compare against it so the UI
  // never claims "Saved" for text that has not been written yet, and never writes an unchanged/empty note.
  const [savedNotes, setSavedNotes] = useState("");
  const [activeSection, setActiveSection] = useState(0);
  const [viewedSections, setViewedSections] = useState<string[]>([]);
  const [timeSpentSeconds, setTimeSpentSeconds] = useState(0);
  const [syncingGeneratedLesson, setSyncingGeneratedLesson] = useState(false);
  const [generatedLessonSyncMessage, setGeneratedLessonSyncMessage] = useState("");
  const restoredScrollRef = useRef(false);
  const notesCloudLoadedRef = useRef(false);
  const narration = useLessonNarration(lesson?.blocks ?? []);

  const notesRecordId = (userId: string) => `lesson-notes:${userId}:${lessonId}`;

  useEffect(() => {
    notesCloudLoadedRef.current = false;
    setNotesSyncStatus("idle");
  }, [currentUser, lessonId]);

  useEffect(() => {
    let cancelled = false;
    setNotesReady(false);
    setNotesOwner("");
    setPersonalNotes("");
    setSavedNotes("");
    setNotesSavedAt(null);
    if (!currentUser || !lessonId) return;
    const deviceSnapshot = readLessonNotesSnapshot(currentUser, lessonId);
    if (deviceSnapshot) {
      setPersonalNotes(deviceSnapshot.content);
      setSavedNotes(deviceSnapshot.content);
      setNotesSavedAt(deviceSnapshot.savedAt);
    }
    void Promise.all([
      localFirstStore.get<{ content: string; savedAt: string }>(notesRecordId(currentUser)),
      readWorkspaceLessonNote(lessonId),
    ])
      .then(([record, workspaceNote]) => {
        if (cancelled) return;
        const indexedDbSnapshot = record?.userId === currentUser && !record.deletedAt &&
          typeof record.payload?.content === "string" && typeof record.payload?.savedAt === "string"
          ? { userId: currentUser, lessonId, content: record.payload.content, savedAt: record.payload.savedAt }
          : null;
        const workspaceSnapshot = workspaceNote
          ? { userId: currentUser, lessonId, content: workspaceNote.content, savedAt: workspaceNote.savedAt }
          : null;
        const candidates = [deviceSnapshot, indexedDbSnapshot, workspaceSnapshot].filter((value): value is LessonNotesSnapshot => Boolean(value));
        const restored = candidates.sort((a, b) => Date.parse(b.savedAt) - Date.parse(a.savedAt))[0];
        if (restored) {
          setPersonalNotes(restored.content);
          setSavedNotes(restored.content);
          setNotesSavedAt(restored.savedAt);
          writeLessonNotesSnapshot(currentUser, lessonId, restored.content, restored.savedAt);
          void saveWorkspaceLessonNote({ lessonId, content: restored.content, savedAt: restored.savedAt });
        }
      })
      .catch(error => console.error("[LessonNotes] Could not restore local notes:", error))
      .finally(() => { if (!cancelled) { setNotesOwner(currentUser); setNotesReady(true); } });
    return () => { cancelled = true; };
  }, [currentUser, lessonId]);

  // Merge account-backed notes with the newest device snapshot. Local edits are
  // never discarded: a newer device copy is uploaded; a newer cloud copy is
  // restored to both local stores.
  useEffect(() => {
    if (!currentUser || !lesson || !notesReady || notesOwner !== currentUser || !accessToken || notesCloudLoadedRef.current) return;
    notesCloudLoadedRef.current = true;
    let cancelled = false;
    void (async () => {
      if (!navigator.onLine) {
        setNotesSyncStatus("pending");
        return;
      }
      setNotesSyncStatus("syncing");
      const freshToken = await getFreshLessonNotesToken(accessToken);
      const response = await fetch(`/api/learn/notes?lessonId=${encodeURIComponent(lessonId)}`, {
        headers: { Authorization: `Bearer ${freshToken}` },
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) throw new Error(result?.error || "Could not load cloud notes.");
      const remote = result?.note;
      // Typing writes to the synchronous device snapshot before the debounce
      // completes. Re-read it after the network request so an in-flight cloud
      // response cannot overwrite a newer edit made during that request.
      if (pendingNotesRef.current.dirty) {
        setNotesSyncStatus("pending");
        return;
      }
      const deviceSnapshot = readLessonNotesSnapshot(currentUser, lessonId);
      const localContent = deviceSnapshot?.content ?? personalNotes;
      const localSavedAt = deviceSnapshot?.savedAt ?? notesSavedAt;
      if (remote && typeof remote.content === "string" && typeof remote.savedAt === "string") {
        const localTime = localSavedAt ? Date.parse(localSavedAt) : 0;
        const remoteTime = Date.parse(remote.savedAt);
        if (!localTime || remoteTime > localTime) {
          setPersonalNotes(remote.content);
          setSavedNotes(remote.content);
          setNotesSavedAt(remote.savedAt);
          writeLessonNotesSnapshot(currentUser, lessonId, remote.content, remote.savedAt);
          void saveWorkspaceLessonNote({ lessonId, content: remote.content, savedAt: remote.savedAt });
          await localFirstStore.upsert({
            id: notesRecordId(currentUser), entity: "study_state", entityId: lessonId,
            userId: currentUser, payload: { content: remote.content, savedAt: remote.savedAt },
          });
        } else if (localSavedAt) {
          const synced = await saveLessonNotesToCloud(accessToken, lessonId, localContent, localSavedAt);
          if (synced.content !== localContent) setPersonalNotes(synced.content);
          setSavedNotes(synced.content);
          setNotesSavedAt(synced.savedAt);
          writeLessonNotesSnapshot(currentUser, lessonId, synced.content, synced.savedAt);
        }
      } else if (localSavedAt) {
        const synced = await saveLessonNotesToCloud(accessToken, lessonId, localContent, localSavedAt);
        if (synced.content !== localContent) setPersonalNotes(synced.content);
        setSavedNotes(synced.content);
        setNotesSavedAt(synced.savedAt);
        writeLessonNotesSnapshot(currentUser, lessonId, synced.content, synced.savedAt);
        void saveWorkspaceLessonNote({ lessonId, content: synced.content, savedAt: synced.savedAt });
      }
      if (!cancelled) setNotesSyncStatus("synced");
    })().catch(error => {
      console.error("[LessonNotes] Cloud sync pending:", error);
      if (!cancelled) setNotesSyncStatus("pending");
    });
    return () => { cancelled = true; };
  }, [currentUser, lesson, lessonId, notesReady, notesOwner, accessToken, notesCloudRetry]);

  useEffect(() => {
    if (!currentUser || !lesson || !notesReady || notesOwner !== currentUser) return;
    if (personalNotes === savedNotes) return;
    const content = personalNotes;
    const timeout = window.setTimeout(() => {
      const savedAt = new Date().toISOString();
      void saveWorkspaceLessonNote({ lessonId, content, savedAt });
      void localFirstStore.upsert({
        id: notesRecordId(currentUser),
        entity: "study_state",
        entityId: lessonId,
        userId: currentUser,
        payload: { content, savedAt },
      }).then(async () => {
        setSavedNotes(content);
        setNotesSavedAt(savedAt);
        if (!accessToken || !navigator.onLine) {
          setNotesSyncStatus("pending");
          return;
        }
        setNotesSyncStatus("syncing");
        try {
          const synced = await saveLessonNotesToCloud(accessToken, lessonId, content, savedAt);
          if (synced.content !== content) setPersonalNotes(synced.content);
          setSavedNotes(synced.content);
          setNotesSavedAt(synced.savedAt);
          writeLessonNotesSnapshot(currentUser, lessonId, synced.content, synced.savedAt);
          setNotesSyncStatus("synced");
        } catch (error) {
          console.error("[LessonNotes] Cloud save pending:", error);
          setNotesSyncStatus("pending");
        }
      }).catch(error => console.error("[LessonNotes] Local save failed:", error));
    }, 450);
    return () => window.clearTimeout(timeout);
  }, [currentUser, lesson, lessonId, notesReady, notesOwner, personalNotes, savedNotes, accessToken]);

  // Flush a pending note immediately when the page is hidden or closed, so typing then leaving within the
  // debounce window cannot lose the student's text.
  const pendingNotesRef = useRef<{ userId: string; lessonId: string; content: string; dirty: boolean }>({ userId: "", lessonId: "", content: "", dirty: false });
  pendingNotesRef.current = {
    userId: currentUser ?? "",
    lessonId,
    content: personalNotes,
    dirty: Boolean(currentUser && lesson && notesReady && notesOwner === currentUser && personalNotes !== savedNotes),
  };
  useEffect(() => {
    const retryCloudNotes = () => {
      notesCloudLoadedRef.current = false;
      setNotesSyncStatus("idle");
      setNotesCloudRetry(value => value + 1);
    };
    window.addEventListener("online", retryCloudNotes);
    return () => window.removeEventListener("online", retryCloudNotes);
  }, []);

  useEffect(() => {
    const flush = () => {
      const pending = pendingNotesRef.current;
      if (!pending.dirty) return;
      pending.dirty = false;
      const savedAt = new Date().toISOString();
      void saveWorkspaceLessonNote({ lessonId: pending.lessonId, content: pending.content, savedAt });
      void localFirstStore.upsert({
        id: `lesson-notes:${pending.userId}:${pending.lessonId}`,
        entity: "study_state",
        entityId: pending.lessonId,
        userId: pending.userId,
        payload: { content: pending.content, savedAt },
      }).catch(error => console.error("[LessonNotes] Flush on hide failed:", error));
    };
    const onVisibility = () => { if (document.visibilityState === "hidden") flush(); };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onVisibility);
    return () => { window.removeEventListener("pagehide", flush); document.removeEventListener("visibilitychange", onVisibility); };
  }, []);

  const applyPendingLocalProgress = async (base: Lesson, userId: string): Promise<Lesson> => {
    const workspaceProgress = await readWorkspaceLessonProgress(base.id);
    let pendingAccountProgress = null;
    if (userId) {
      const [accountProgress, operations] = await Promise.all([
        offlineStorage.getProgress(base.id, userId),
        localFirstStore.listPendingOperations(userId),
      ]);
      const hasPending = operations.some(operation => operation.entity === "progress" && operation.entityId === base.id);
      if (hasPending && accountProgress) pendingAccountProgress = accountProgress;
    }
    const candidates = [workspaceProgress, pendingAccountProgress].filter(Boolean) as Array<{
      progress: number; completed: boolean;
    }>;
    if (!candidates.length) return base;
    return {
      ...base,
      // Progress is monotonic: a stale copy must never roll back stronger work.
      progress: Math.max(base.progress ?? 0, ...candidates.map(candidate => candidate.progress)),
      completed: Boolean(base.completed || candidates.some(candidate => candidate.completed)),
    };
  };

  const loadLesson = async (token: string, userId: string) => {
    setLoading(true); setError(null);
    try {
      const r = await fetch(`/api/learn?lessonId=${lessonId}`, { headers: { Authorization: `Bearer ${token}` } });
      if (!r.ok) { let msg = "Lesson unavailable."; try { const b = await r.json(); msg = b?.error || msg; } catch {} const failure = new Error(msg) as Error & { status?: number }; failure.status = r.status; throw failure; }
      const d = await r.json();
      if (!d.lesson) throw new Error("Lesson content not found.");
      const lessonWithLocalProgress = await applyPendingLocalProgress(d.lesson, userId);
      setLesson(lessonWithLocalProgress); setAccessToken(token);
      void offlineStorage.saveLesson({ ...lessonWithLocalProgress, ownerUserId: userId, downloadedAt: new Date().toISOString(), lastSyncedAt: new Date().toISOString(), size: JSON.stringify(lessonWithLocalProgress).length }).catch(() => undefined);
    } catch (err) {
      const status = (err as Error & { status?: number })?.status;
      if (userId && (status === undefined || status >= 500 || status === 404)) {
      try {
        const cached = await offlineStorage.getLesson(lessonId, userId);
        const isUnsentLocalLesson = cached?.syncStatus === "local-only" || cached?.syncStatus === "pending" || cached?.syncStatus === "retry-needed";
        // A 404 may be served from the device only when the cached record is
        // explicitly marked as not yet synced. Never resurrect a cloud-deleted lesson.
        if (cached && (status !== 404 || isUnsentLocalLesson)) {
          const cachedLesson: Lesson = { ...cached, description: cached.description ?? "", difficulty: cached.difficulty ?? "medium", progress: cached.progress ?? 0, completed: cached.completed ?? false, blocks: (cached.blocks as unknown as LessonBlock[]) ?? [], updated_at: cached.lastSyncedAt };
          setLesson(await applyPendingLocalProgress(cachedLesson, userId));
          return;
        }
      } catch {}
      }
      setError(err instanceof Error ? err.message : "Lesson unavailable.");
    } finally { setLoading(false); }
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      // Restore the downloaded lesson before attempting any account/session work.
      const rememberedUserId = getLocalLearnerId();
      let hasDeviceCopy = false;
      if (rememberedUserId) {
        setCurrentUser(rememberedUserId);
        try {
          const cached = await offlineStorage.getLesson(lessonId, rememberedUserId);
          if (cached && !cancelled) {
            const cachedLesson: Lesson = {
              ...cached, description: cached.description ?? "",
              difficulty: cached.difficulty ?? "medium", progress: cached.progress ?? 0,
              completed: cached.completed ?? false,
              blocks: (cached.blocks as unknown as LessonBlock[]) ?? [],
              updated_at: cached.lastSyncedAt,
            };
            setLesson(await applyPendingLocalProgress(cachedLesson, rememberedUserId));
            setLoading(false);
            hasDeviceCopy = true;
          }
        } catch { /* Continue to the cloud fallback if the device cache is unavailable. */ }
      }
      // Session restoration only supplies a cloud token. It never gates a cached lesson.
      try {
        const { data } = await createClient().auth.getSession();
        if (cancelled || !data?.session) {
          if (!hasDeviceCopy && !cancelled) setError("This lesson has not been saved on this device yet. Open it while online to make it available offline.");
          if (!cancelled) setLoading(false);
          return;
        }
        const session = data.session;
        setCurrentUser(session.user.id);
        if (hasDeviceCopy) {
          setAccessToken(session.access_token);
          return;
        }
        await loadLesson(session.access_token, session.user.id);
      } catch {
        if (!hasDeviceCopy && !cancelled) setError("This lesson has not been saved on this device yet. Open it while online to make it available offline.");
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [lessonId]);

  useEffect(() => {
    const online = () => { if (currentUser) void downloadManager.syncProgress(currentUser).catch(() => undefined); };
    window.addEventListener("online", online); return () => window.removeEventListener("online", online);
  }, [currentUser]);

  useEffect(() => {
    if (!lesson) return;
    if (!restoredScrollRef.current) {
      restoredScrollRef.current = true;
      try {
        const savedPosition = Number(localStorage.getItem(`lesson_scroll_${lessonId}`) ?? 0);
        if (Number.isFinite(savedPosition) && savedPosition > 0) {
          requestAnimationFrame(() => window.scrollTo({ top: savedPosition, behavior: "instant" }));
        }
      } catch {}
    }
    try {
      const saved = localStorage.getItem(`lesson_understanding_${lessonId}`);
      if (saved === "explain" || saved === "apply" || saved === "review") setUnderstanding(saved);
    } catch {}
    const onScroll = () => {
      localStorage.setItem(`lesson_scroll_${lessonId}`, String(window.scrollY));
      const sections = Array.from(document.querySelectorAll<HTMLElement>(".lesson-unit[id]"));
      let nearest = 0;
      for (let index = 0; index < sections.length; index += 1) {
        if (sections[index].getBoundingClientRect().top <= 180) nearest = index;
        else break;
      }
      setActiveSection(nearest);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [lesson, lessonId]);


  const sectionProgressKey = currentUser && lessonId ? `lesson_sections:${currentUser}:${lessonId}` : "";
  useEffect(() => {
    if (!sectionProgressKey) return;
    try {
      const stored = JSON.parse(localStorage.getItem(sectionProgressKey) ?? "[]");
      if (Array.isArray(stored)) setViewedSections(stored.filter((id): id is string => typeof id === "string"));
    } catch { setViewedSections([]); }
  }, [sectionProgressKey]);

  useEffect(() => {
    if (!lesson || !currentUser || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(entries => {
      const newlyViewed = entries
        .filter(entry => entry.isIntersecting && entry.intersectionRatio >= 0.2)
        .map(entry => (entry.target as HTMLElement).id)
        .filter(Boolean);
      if (!newlyViewed.length) return;
      setViewedSections(previous => {
        const next = Array.from(new Set([...previous, ...newlyViewed]));
        try { localStorage.setItem(`lesson_sections:${currentUser}:${lessonId}`, JSON.stringify(next)); } catch {}
        return next;
      });
    }, { threshold: [0.2], rootMargin: "0px 0px -12% 0px" });
    document.querySelectorAll<HTMLElement>(".lesson-unit[id]").forEach(section => observer.observe(section));
    return () => observer.disconnect();
  }, [lesson, currentUser, lessonId]);

  function setLearningCheck(value: "explain" | "apply" | "review") {
    const changed = understanding !== value;
    setUnderstanding(value);
    try { localStorage.setItem(`lesson_understanding_${lessonId}`, value); } catch {}
    // This is a self-reported check-in, not verified mastery. Never send lesson text.
    if (changed) {
      void trackEvent("lesson_understanding_self_reported", { lessonId, response: value });
      // A weak self-report for Cortex adaptation, never evidence of mastery.
      if (lesson && currentUser && getLocalLearnerId() === currentUser && !currentUser.startsWith("device:")) {
        void lessonUnderstandingEvent(lessonId, lesson.subject, lesson.topic || lesson.title, value);
      }
    }
    if (value === "review") setShowTutor(true);
  }

  async function markComplete() {
    if (!lesson || completing || lesson.completed) return;
    setCompleting(true);
    const completedAt = new Date().toISOString();
    try {
      const completedLesson = { ...lesson, progress: 100, completed: true, updated_at: completedAt };
      const workspaceSaved = await saveWorkspaceLessonProgress({
        lessonId: lesson.id,
        progress: 100,
        completed: true,
        lastUpdated: completedAt,
      });
      if (!workspaceSaved && !currentUser) {
        console.error("[Lesson] Could not persist completion in the local workspace.");
        return;
      }
      // Keep the account-owned recovery and sync queue as an additive second copy.
      if (currentUser) {
        await offlineStorage.saveProgress({
          lessonId: lesson.id,
          userId: currentUser,
          completed: true,
          progress: 100,
          lastUpdated: completedAt,
          synced: false,
        });
      }
      setLesson(completedLesson);
      void trackEvent("lesson_completed", { lessonId: lesson.id, source: "lesson" });
      if (currentUser && getLocalLearnerId() === currentUser && !currentUser.startsWith("device:")) {
        void lessonCompletedEvent(lesson.id, lesson.subject, lesson.title);
      }
      if (currentUser) {
        await offlineStorage.saveLesson({
          ...completedLesson,
          ownerUserId: currentUser,
          downloadedAt: new Date().toISOString(),
          lastSyncedAt: lesson.updated_at ?? completedAt,
          size: JSON.stringify(completedLesson).length,
        });
      }

      setCompletionSynced(false);
      if (currentUser && navigator.onLine && accessToken) {
        const response = await fetch("/api/learn", {
          method: "PATCH",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
          body: JSON.stringify({ lessonId: lesson.id, progress: 100 }),
        });
        if (!response.ok) throw new Error("Cloud acknowledgement is pending");
        await localFirstStore.acknowledgeProgress(currentUser, lesson.id);
        setCompletionSynced(true);
        setShowToast(true);
        checkNewAchievements();
      } else {
        setShowToast(true);
      }
      setTimeout(() => setShowToast(false), 3500);
    } catch (error) {
      console.error("[Lesson] completion saved locally; remote acknowledgement pending:", error);
      setShowToast(true);
      setTimeout(() => setShowToast(false), 3500);
    } finally {
      setCompleting(false);
    }
  }

  async function retryGeneratedLessonCloudSync() {
    if (!lesson || !currentUser || syncingGeneratedLesson) return;
    if (!navigator.onLine) {
      setGeneratedLessonSyncMessage("Reconnect to the internet to save this lesson to your cloud library. It remains available on this device.");
      return;
    }
    setSyncingGeneratedLesson(true);
    setGeneratedLessonSyncMessage("");
    try {
      const { retryPendingGeneratedLessonSync } = await import("@/lib/cortex/lessonGenerationClient");
      const result = await retryPendingGeneratedLessonSync({ manual: true });
      const refreshed = await offlineStorage.getLesson(lesson.id, currentUser);
      if (refreshed) {
        const { blocks: cachedBlocks, ...cachedLesson } = refreshed;
        setLesson((current) => current ? {
          ...current,
          ...cachedLesson,
          blocks: Array.isArray(cachedBlocks) && cachedBlocks.every(isLessonBlock) ? cachedBlocks : current.blocks,
        } : current);
      }
      setGeneratedLessonSyncMessage(result.pending === 0
        ? "Cloud save confirmed. Your lesson is available across your signed-in devices."
        : result.synced > 0
          ? "Some lessons synced. This lesson is still waiting for cloud confirmation."
          : "The lesson is safe on this device, but cloud sync is still unavailable. You can retry later.");
    } catch (error) {
      setGeneratedLessonSyncMessage(error instanceof Error ? error.message : "Cloud sync could not complete. Your device copy is safe.");
    } finally {
      setSyncingGeneratedLesson(false);
    }
  }

  async function handleDownload() {
    if (!lesson || !currentUser || downloading) return;
    setDownloading(true); setDownloadProgress(0);
    try {
      // Include the learner\u2019s device-local notes in the offline package. The notes
      // are already restored from IndexedDB and must belong to this signed-in
      // owner before they are copied into the dedicated offline-content store.
      const notesForDownload = notesReady && notesOwner === currentUser ? personalNotes : undefined;
      // Generate a quiz while online and store its answer key locally for
      // self-marked practice when the learner has no connection.
      let quizPackage: unknown;
      const existingQuiz = await offlineStorage.getQuiz(lesson.id, currentUser).catch(() => null);
      if (!existingQuiz && accessToken && navigator.onLine) {
        try {
          const response = await fetch("/api/learn/quiz", {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
            body: JSON.stringify({ lessonId: lesson.id, offlinePackage: true }),
          });
          if (response.ok) quizPackage = await response.json();
          else console.warn("[OfflineDownload] Quiz package was not generated:", response.status);
        } catch (quizError) {
          console.warn("[OfflineDownload] Quiz package could not be generated:", quizError);
        }
      }
      await downloadManager.downloadAll(lesson.id, lesson, currentUser, notesForDownload, quizPackage, p => setDownloadProgress(p));
      setShowToast(true);
      setTimeout(() => setShowToast(false), 2500);
    }
    catch (e) { console.error("Download failed:", e); }
    finally { setDownloading(false); setDownloadProgress(0); }
  }

  if (loading) return <div className="lesson-loading"><div className="spinner" /></div>;
  if (error || !lesson) return <div className="lesson-error"><p>{error ?? "Lesson not found."}</p><div><Link href="/learn">← Back to Learn</Link>{error && accessToken && <button onClick={() => void loadLesson(accessToken, currentUser)}>Retry</button>}</div></div>;

  const t = theme(lesson.subject); const Icon = t.icon; const d = DIFF[lesson.difficulty] ?? DIFF.medium;
  const blocks = Array.isArray(lesson.blocks) ? lesson.blocks : [];
  const coreBlocks = blocks.filter(block => FLOW.has(block.type));
  const readingMinutes = Math.max(1, Math.ceil(blocks.reduce((total, block) => total + block.content.split(/\s+/).filter(Boolean).length, 0) / 220));
  // Reading exposure is tracked separately from the student's explicit completion action.
  const viewedCount = Math.min(coreBlocks.length, viewedSections.length);
  const sectionPercent = coreBlocks.length ? Math.round((viewedCount / coreBlocks.length) * 100) : 0;
  const progressLabel = lesson.completed ? "Lesson complete" : `${viewedCount} of ${coreBlocks.length} sections viewed`;
  let unitNumber = 0;

  return (
    <div className="lesson-page" style={{ "--lesson-accent": t.hex, "--lesson-soft": t.bg, "--lesson-border": t.border } as React.CSSProperties}>
      {lesson && currentUser && <LessonActivityTracker
        lessonId={lesson.id}
        userId={currentUser}
        subject={lesson.subject}
        topic={lesson.topic || lesson.title}
        onViewedSections={(sections) => setViewedSections(previous => {
          const merged = Array.from(new Set([...previous, ...sections]));
          try { localStorage.setItem(`lesson_sections:${currentUser}:${lessonId}`, JSON.stringify(merged)); } catch {}
          return merged;
        })}
        onTimeSpentSeconds={setTimeSpentSeconds}
      />}
      <style>{`
        .lesson-page{min-height:100vh;background:var(--background);color:var(--foreground)}
        .lesson-diagram{margin:8px 0 4px}.lesson-diagram-frame{border:1px solid var(--lesson-border);border-radius:16px;padding:clamp(8px,2vw,18px);background:color-mix(in srgb,var(--lesson-soft) 35%,var(--background));overflow:hidden}.lesson-diagram-svg{display:block;width:100%;height:auto;max-height:360px;color:var(--foreground)}.lesson-diagram figcaption{font-size:12px;color:var(--text-secondary);margin-top:8px;text-align:center}.lesson-diagram-fallback{padding:16px;border:1px dashed var(--lesson-border);border-radius:12px;color:var(--text-secondary)}
        .lesson-shell{width:min(860px,100%);margin:auto;padding:24px 18px 72px}
        .lesson-back{display:inline-flex;align-items:center;gap:7px;color:var(--muted-foreground);font-size:13px;text-decoration:none;margin-bottom:22px}
        .lesson-hero{border:1px solid var(--border-subtle);border-radius:20px;background:var(--surface-raised);overflow:hidden;margin-bottom:28px;box-shadow:0 1px 2px rgba(0,0,0,.04)}
        .lesson-hero-bar{height:3px;background:var(--lesson-accent)}
        .lesson-hero-inner{padding:24px 26px}
        .lesson-meta{display:flex;align-items:center;gap:9px;flex-wrap:wrap;margin-bottom:14px;font-size:13px}
        .lesson-subject{display:inline-flex;align-items:center;gap:7px;color:var(--lesson-accent);font-weight:700}
        .lesson-badge{border:1px solid var(--lesson-border);background:var(--lesson-soft);color:${d.text};padding:3px 9px;border-radius:999px;font-size:12px;font-weight:700}
        .lesson-title{font-size:clamp(25px,4vw,34px);line-height:1.13;letter-spacing:-.025em;margin:0 0 10px;font-weight:850}
        .lesson-desc{font-size:14px;line-height:1.65;color:var(--muted-foreground);margin:0 0 18px;max-width:680px}
        .progress-label{display:flex;justify-content:space-between;color:var(--muted-foreground);font-size:11px;margin-bottom:6px}.progress-track{height:5px;background:var(--surface-2);border-radius:99px;overflow:hidden}.progress-fill{height:100%;background:var(--lesson-accent);border-radius:99px}
        .lesson-layout{display:grid;grid-template-columns:190px minmax(0,1fr);gap:34px;align-items:start}
        .lesson-toc{position:sticky;top:22px;border:1px solid var(--border-subtle);background:var(--surface-raised);border-radius:16px;padding:14px 10px}
        .lesson-toc-label{font-size:10px;font-weight:850;letter-spacing:.13em;text-transform:uppercase;color:var(--muted-foreground);padding:0 8px 10px}
        .lesson-toc-list{display:flex;flex-direction:column;gap:3px}
        .lesson-toc-item{width:100%;display:grid;grid-template-columns:22px minmax(0,1fr);gap:7px;align-items:start;text-align:left;padding:8px;border:0;border-radius:9px;background:transparent;color:var(--muted-foreground);font-size:11px;line-height:1.4;cursor:pointer}
        .lesson-toc-item:hover{background:var(--interactive-hover);color:var(--foreground)}
        .lesson-toc-item[aria-current="location"]{background:var(--lesson-soft);color:var(--foreground);font-weight:800}
        .lesson-toc-num{font-variant-numeric:tabular-nums;color:var(--lesson-accent);font-weight:850}
        .lesson-content{display:flex;flex-direction:column;min-width:0}
        .lesson-reading-meta{display:flex;align-items:center;gap:8px;margin:-12px 0 20px;color:var(--muted-foreground);font-size:11px}
        .lesson-reading-dot{width:3px;height:3px;border-radius:50%;background:var(--muted-foreground)}
        .lesson-unit{padding:0 0 30px;margin:0 0 30px;border-bottom:1px solid var(--card-border)}
        .unit-stage{color:var(--primary);opacity:.9}.unit-kicker{display:flex;flex-wrap:wrap;align-items:center;gap:11px;color:var(--muted-foreground);font-size:12px;font-weight:800;letter-spacing:.035em;text-transform:uppercase;margin-bottom:13px}.unit-kicker span:first-child{color:var(--lesson-accent);font-variant-numeric:tabular-nums}.unit-kicker span:last-child{color:var(--foreground)}
        .unit-body{font-size:15px;line-height:1.65;max-width:740px}.lesson-rich-content{min-width:0;overflow-wrap:anywhere}.lesson-rich-content .cortex-response>p{margin:0}.lesson-rich-formula{padding:14px 16px;border:1px solid var(--card-border);border-radius:14px;background:var(--surface-2)}.lesson-rich-formula .katex-display{max-width:100%;overflow-x:auto;overflow-y:hidden;padding:5px 0}.lesson-rich-example{padding:15px 17px;border:1px solid var(--card-border);border-left:3px solid var(--lesson-accent);border-radius:13px;background:var(--surface-raised)}.lesson-rich-example .cortex-response{color:var(--foreground)}.lesson-rich-practice{padding:14px 16px;border:1px solid var(--card-border);border-radius:13px;background:var(--surface)}.lesson-rich-content .katex{font-size:1.02em}.lesson-rich-content .katex-display>.katex{white-space:normal}.lesson-rich-content table{font-variant-numeric:tabular-nums}
        .lesson-points{display:flex;flex-direction:column;gap:9px;margin:0;padding-left:20px;color:var(--muted-foreground)}.lesson-points li{padding-left:4px}.plain-points{padding-left:0;gap:11px}.plain-points>div{position:relative;padding-left:16px}.plain-points>div:before{content:"";position:absolute;left:0;top:.68em;width:5px;height:5px;border-radius:50%;background:var(--lesson-accent)}
        .lesson-steps{display:flex;flex-direction:column;gap:10px;margin:0;padding:0;list-style:none;counter-reset:step}.lesson-steps li{counter-increment:step;position:relative;padding:11px 14px 11px 46px;background:var(--surface-2);border:1px solid var(--card-border);border-radius:12px;color:var(--muted-foreground)}.lesson-steps li:before{content:counter(step);position:absolute;left:13px;top:11px;width:23px;height:23px;border-radius:7px;background:var(--lesson-soft);color:var(--lesson-accent);font-size:12px;font-weight:800;display:flex;align-items:center;justify-content:center}
        .lesson-line{color:var(--muted-foreground);margin-bottom:7px}.lesson-step{color:var(--muted-foreground);padding:9px 12px;border-left:2px solid var(--lesson-border);margin-bottom:7px}.lesson-label{font-weight:800;color:var(--foreground);margin-right:4px}.formula-line{color:var(--foreground);background:var(--surface-2);border:1px solid var(--card-border);border-radius:10px;padding:12px 14px;font-size:15px;overflow:auto}.formula-line .katex{font-size:1.05em}
        .lesson-aside{margin:0 0 25px 14px;padding:13px 0 13px 16px;border-left:2px solid}.aside-title{font-size:12px;font-weight:850;display:flex;gap:8px;align-items:center;margin-bottom:7px}.aside-body{color:var(--muted-foreground);font-size:14px;line-height:1.65}
        .lesson-loop{margin:6px 0 18px;padding:18px;border:1px solid var(--border-subtle);border-radius:16px;background:var(--surface-raised)}.lesson-loop-head{display:flex;align-items:flex-start;gap:11px}.lesson-loop-icon{width:34px;height:34px;border-radius:10px;background:var(--lesson-soft);color:var(--lesson-accent);display:grid;place-items:center;flex:0 0 auto}.lesson-loop-title{font-size:14px;font-weight:800;margin:0}.lesson-loop-copy{font-size:12px;line-height:1.5;color:var(--muted-foreground);margin:3px 0 0}.lesson-loop-options{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin-top:14px}.lesson-loop-option{min-height:64px;text-align:left;border:1px solid var(--card-border);border-radius:12px;background:var(--surface);padding:10px 11px;color:var(--foreground);cursor:pointer;transition:background .15s ease,border-color .15s ease,transform .15s ease}.lesson-loop-option:hover{background:var(--interactive-hover);border-color:var(--border-strong)}.lesson-loop-option:focus-visible{outline:2px solid var(--focus-ring);outline-offset:2px}.lesson-loop-option.selected{border-color:var(--lesson-accent);background:var(--lesson-soft)}.lesson-loop-option strong{display:block;font-size:12px}.lesson-loop-option span{display:block;margin-top:3px;font-size:11px;line-height:1.4;color:var(--muted-foreground)}.lesson-loop-next{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:12px;padding-top:12px;border-top:1px solid var(--border-subtle);font-size:12px;color:var(--muted-foreground)}.lesson-loop-next a{color:var(--lesson-accent);font-weight:800;text-decoration:none}.lesson-actions{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:9px;margin-top:4px}.lesson-action{min-height:48px;border-radius:12px;border:1px solid var(--border-subtle);background:var(--surface);color:var(--foreground);display:flex;align-items:center;justify-content:center;gap:7px;font-size:12px;font-weight:750;text-decoration:none;cursor:pointer;padding:8px;transition:background .15s ease,border-color .15s ease,transform .15s ease}.lesson-action:hover{background:var(--interactive-hover);border-color:var(--border-strong)}.lesson-action:focus-visible{outline:2px solid var(--focus-ring);outline-offset:2px}.lesson-action.primary{background:var(--primary);border-color:var(--primary);color:var(--primary-foreground)}.lesson-action.quiz{background:var(--surface-raised);border-color:var(--primary);color:var(--primary)}.lesson-action:disabled{opacity:.55;cursor:not-allowed}
        .lesson-note{text-align:center;color:var(--muted-foreground);font-size:11px;margin-top:8px}.lesson-toast{position:fixed;top:20px;left:50%;transform:translateX(-50%);z-index:100;background:var(--card);border:1px solid rgba(52,211,153,.3);border-radius:14px;padding:12px 16px;color:#34d399;font-size:13px;font-weight:750;box-shadow:0 12px 40px rgba(0,0,0,.35)}
        .lesson-loading,.lesson-error{min-height:70vh;background:var(--background);display:flex;align-items:center;justify-content:center;flex-direction:column;gap:14px;color:var(--muted-foreground);padding:24px}.lesson-error a,.lesson-error button{margin:0 6px;color:var(--primary);background:none;border:0;cursor:pointer;text-decoration:none;font-size:13px}.spinner{width:34px;height:34px;border-radius:50%;border:2px solid var(--card-border);border-top-color:var(--primary);animation:spin .8s linear infinite}@keyframes spin{to{transform:rotate(360deg)}}
        @media(max-width:820px){.lesson-layout{grid-template-columns:1fr;gap:8px}.lesson-toc{position:static;padding:10px 12px;margin-bottom:18px}.lesson-toc-label{padding-bottom:7px}.lesson-toc-list{flex-direction:row;overflow-x:auto;padding-bottom:2px}.lesson-toc-item{min-width:140px;max-width:210px;border:1px solid var(--border-subtle);background:var(--surface);grid-template-columns:20px minmax(0,1fr)}}\n        @media(max-width:640px){.lesson-shell{padding:20px 13px 55px}.lesson-hero-inner{padding:20px 18px}.lesson-title{font-size:25px}.lesson-loop-options{grid-template-columns:1fr}.lesson-actions{grid-template-columns:repeat(2,1fr)}.lesson-action:last-child{grid-column:auto}.lesson-aside{margin-left:4px}.unit-body{font-size:14px}.lesson-steps li{padding-left:43px}}
      `}</style>

      {showToast && <div className="lesson-toast" role="status"><CheckCircle2 size={16} style={{ verticalAlign: "-3px", marginRight: 6 }} />{lesson.completed ? (completionSynced ? "Lesson complete. Progress synced." : "Lesson complete. Saved on this device; sync pending.") : "Lesson saved for offline use."}</div>}
      <div className="lesson-shell">
        <Link href="/learn" className="lesson-back"><ArrowLeft size={16} />Back to Learn</Link>

        <header className="lesson-hero">
          <div className="lesson-hero-bar" />
          <div className="lesson-hero-inner">
            <div className="lesson-meta">
              <span className="lesson-subject"><Icon size={15} color={t.text} />{lesson.subject}</span>
              <span>·</span><span className="lesson-badge">{d.label}</span>
              {lesson.completed && <span className="lesson-badge" style={{ color: "#34d399", borderColor: "rgba(52,211,153,.25)" }}><CheckCircle2 size={12} style={{ verticalAlign: "-1px" }} /> Completed</span>}
              {lesson.description?.startsWith("Curated curriculum recovery lesson") && <span className="lesson-badge" title="Authored curriculum material used as a recovery path"><BookOpen size={12} style={{ verticalAlign: "-1px" }} /> Curated recovery</span>}
            </div>
            <h1 className="lesson-title">{lesson.title}</h1>
            {lesson.description && <p className="lesson-desc">{lesson.description}</p>}
            <div className="progress-label"><span>{progressLabel}</span><strong style={{ color: "var(--lesson-accent)" }}>{lesson.completed ? 100 : sectionPercent}%</strong></div>
            <div className="progress-track"><div className="progress-fill" style={{ width: `${lesson.completed ? 100 : sectionPercent}%` }} /></div>
          </div>
        </header>

        {lesson.syncStatus && ["pending", "retry-needed", "local-only"].includes(lesson.syncStatus) && <section role="status" aria-label="Lesson cloud sync status" style={{ margin: "0 0 20px", padding: 16, border: "1px solid var(--lesson-border)", borderRadius: 14, background: "var(--lesson-soft)" }}>
          <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
            <div style={{ minWidth: 0, flex: "1 1 260px" }}>
              <strong style={{ display: "block", fontSize: 13 }}>{lesson.syncStatus === "retry-needed" ? "Cloud save needs another try" : lesson.syncStatus === "local-only" ? "Saved on this device only" : "Cloud save is pending"}</strong>
              <p style={{ margin: "5px 0 0", color: "var(--muted-foreground)", fontSize: 12, lineHeight: 1.55 }}>{lesson.syncError || "Your generated lesson is safe on this device. It will remain available offline until cloud storage confirms the save."}</p>
            </div>
            {lesson.syncStatus !== "local-only" ? <button type="button" className="lesson-action" onClick={() => void retryGeneratedLessonCloudSync()} disabled={syncingGeneratedLesson} style={{ minHeight: 40, padding: "8px 12px" }}>{syncingGeneratedLesson ? "Retrying…" : "Retry cloud save"}</button> : <span style={{ color: "var(--muted-foreground)", fontSize: 11 }}>Device-only copy</span>}
          </div>
          {generatedLessonSyncMessage && <p style={{ margin: "9px 0 0", color: "var(--muted-foreground)", fontSize: 12 }} aria-live="polite">{generatedLessonSyncMessage}</p>}
        </section>}

        {blocks.length ? <div className="lesson-layout">
          <nav className="lesson-toc" aria-label="In this lesson">
            <p className="lesson-toc-label">In this lesson</p>
            <div className="lesson-toc-list">
              {coreBlocks.map((block, index) => {
                const title = block.title?.trim() || LABELS[block.type] || "Lesson section";
                return <button key={index} type="button" className="lesson-toc-item" aria-current={activeSection === index ? "location" : undefined} onClick={() => { setActiveSection(index); document.getElementById(`lesson-section-${blocks.indexOf(block)}`)?.scrollIntoView({ behavior: "smooth", block: "start" }); }}>
                  <span className="lesson-toc-num">{viewedSections.includes(`lesson-section-${blocks.indexOf(block)}`) ? "✓" : String(index + 1).padStart(2, "0")}</span><span>{title}</span>
                </button>;
              })}
            </div>
          </nav>
          <div className="lesson-content">
            <div className="lesson-reading-meta"><Clock size={12} />{readingMinutes} min read<span className="lesson-reading-dot" />{viewedCount}/{coreBlocks.length} viewed{timeSpentSeconds > 0 ? <><span className="lesson-reading-dot" />{Math.floor(timeSpentSeconds / 60)} min active</> : null}<span className="lesson-reading-dot" />{progressLabel}</div>
            {blocks.map((block, i) => FLOW.has(block.type) ? <LessonUnit key={i} id={`lesson-section-${i}`} block={block} number={++unitNumber} /> : <AsideUnit key={i} block={block} />)}

          <section aria-labelledby="personal-notes-title" style={{ margin: "24px 0", padding: 18, border: "1px solid var(--border-subtle)", borderRadius: 16, background: "var(--surface)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, marginBottom: 10 }}>
              <div>
                <h2 id="personal-notes-title" style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>My lesson notes</h2>
                <p style={{ margin: "4px 0 0", color: "var(--muted-foreground)", fontSize: 12 }}>Private to your account. Saves on this device first, then syncs when online.</p>
              </div>
              <span role="status" style={{ color: "var(--muted-foreground)", fontSize: 11, whiteSpace: "nowrap" }}>{!notesReady ? "Loading…" : personalNotes !== savedNotes ? "Saving…" : notesSyncStatus === "syncing" ? "Syncing…" : notesSyncStatus === "pending" ? "Saved locally · sync pending" : notesSyncStatus === "synced" ? "Synced to account" : notesSavedAt ? "Saved on device" : "Ready"}</span>
            </div>
            <textarea
              aria-label="Personal notes for this lesson"
              value={personalNotes}
              onChange={event => {
                const content = event.target.value;
                setPersonalNotes(content);
                if (currentUser && lessonId) writeLessonNotesSnapshot(currentUser, lessonId, content, new Date().toISOString());
              }}
              disabled={!notesReady}
              placeholder="Write your own explanation, examples, questions, or reminders…"
              rows={5}
              style={{ display: "block", width: "100%", resize: "vertical", boxSizing: "border-box", padding: 12, borderRadius: 10, border: "1px solid var(--border-subtle)", background: "var(--background)", color: "var(--foreground)", font: "inherit", fontSize: 13, lineHeight: 1.6 }}
            />
          </section>

          <section className="lesson-loop" aria-labelledby="learning-check-title">
            <div className="lesson-loop-head">
              <div className="lesson-loop-icon"><Brain size={18} /></div>
              <div>
                <h2 id="learning-check-title" className="lesson-loop-title">Make the learning stick</h2>
                <p className="lesson-loop-copy">Before you leave, check what you can actually do. This is more useful than simply reaching the bottom of the page.</p>
              </div>
            </div>
            <div className="lesson-loop-options">
              <button type="button" className={`lesson-loop-option ${understanding === "explain" ? "selected" : ""}`} aria-pressed={understanding === "explain"} onClick={() => setLearningCheck("explain")}>
                <strong>I can explain it</strong><span>Teach the idea back in your own words.</span>
              </button>
              <button type="button" className={`lesson-loop-option ${understanding === "apply" ? "selected" : ""}`} aria-pressed={understanding === "apply"} onClick={() => setLearningCheck("apply")}>
                <strong>I can apply it</strong><span>Use the idea on a new problem or example.</span>
              </button>
              <button type="button" className={`lesson-loop-option ${understanding === "review" ? "selected" : ""}`} aria-pressed={understanding === "review"} onClick={() => setLearningCheck("review")}>
                <strong>Not yet</strong><span>Open the tutor and work through the gap.</span>
              </button>
            </div>
            {understanding && <div className="lesson-loop-next">
              <span>{understanding === "review" ? "Let’s close the gap before moving on." : "Good. Now prove it with a short check."}</span>
              {understanding === "review" ? <button type="button" onClick={() => setShowTutor(true)} style={{background:"none",border:0,padding:0,color:"var(--lesson-accent)",fontWeight:800,cursor:"pointer",fontSize:"12px"}}>Ask Tutor <ArrowRight size={12} style={{verticalAlign:"-2px"}} /></button> : <Link href={`/learn/${lessonId}/quiz`}>Test Yourself <ArrowRight size={12} style={{verticalAlign:"-2px"}} /></Link>}
            </div>}
          </section>

          <div className="lesson-actions" aria-label="Lesson actions">
            {lesson.completed ? <div className="lesson-action primary"><CheckCircle2 size={16} />Completed · +{xpForDiff(lesson.difficulty)} XP</div> : <button className="lesson-action primary" onClick={() => void markComplete()} disabled={completing}>{completing ? "Saving…" : <><CheckCircle2 size={16} />Mark Complete</>}</button>}
            <Link className="lesson-action quiz" href={`/learn/${lessonId}/quiz`}><HelpCircle size={16} />Test Yourself<ArrowRight size={14} /></Link>
            <button className="lesson-action" onClick={() => setShowTutor(true)}><MessageSquare size={16} />Ask Tutor</button>
            <button className="lesson-action" onClick={() => void handleDownload()} disabled={downloading}><Download size={16} />{downloading ? `${downloadProgress}%` : "Download"}</button>
            {narration.speechSupported && <button className="lesson-action" onClick={narration.status === "idle" ? narration.start : narration.stop}>{narration.status === "speaking" ? <><Pause size={16} />Reading {narration.currentIndex + 1}/{narration.totalSegments}</> : narration.status === "listening" ? <><Mic size={16} />Listening…</> : <><Headphones size={16} />Listen</>}</button>}
          </div>
          {narration.status !== "idle" && narration.voiceCommandsSupported && <p className="lesson-note">Say “next”, “repeat”, or “pause” between sections.</p>}
          </div>
        </div> : <div style={{ textAlign: "center", padding: 32, color: "var(--muted-foreground)", border: "1px solid var(--lesson-border)", borderRadius: 16, background: "var(--lesson-soft)" }}>
          <BookOpen size={28} />
          <h2 style={{ margin: "12px 0 6px", color: "var(--lesson-text)", fontSize: 17, fontWeight: 800 }}>This lesson has no saved sections yet</h2>
          <p style={{ maxWidth: 440, margin: "0 auto 16px", fontSize: 13, lineHeight: 1.6 }}>Your original topic is still here. Start another generation from that topic. This will create a fresh lesson without deleting this saved draft.</p>
          <Link href={`/learn?subject=${encodeURIComponent(lesson.subject)}&topic=${encodeURIComponent((lesson.topic || lesson.title).replace(/^Cortex is building\s+/i, ""))}`} style={{ display: "inline-flex", minHeight: 42, alignItems: "center", justifyContent: "center", padding: "0 16px", borderRadius: 10, background: "var(--lesson-accent)", color: "#08131d", fontWeight: 800, textDecoration: "none" }}>Retry this topic</Link>
        </div>}

        <TeacherTutorials subject={lesson.subject} />

        {lesson.updated_at && <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 28, color: "var(--muted-foreground)", fontSize: 11 }}><Clock size={12} />Last updated {new Date(lesson.updated_at).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}</div>}
      </div>

      {showTutor && <div role="dialog" aria-modal="true" aria-label="Socratic Tutor" style={{ position: "fixed", inset: 0, zIndex: 1000, background: "rgba(0,0,0,.72)", display: "flex", alignItems: "center", justifyContent: "center", padding: 18 }}>
        <div style={{ width: "100%", maxWidth: 700, height: "82vh", background: "var(--surface)", border: "1px solid var(--card-border)", borderRadius: 16, overflow: "hidden" }}>
          <SocraticTutor userId={currentUser} subject={lesson.subject} topic={lesson.title} lessonContext={{ lessonId: lesson.id, title: lesson.title, subject: lesson.subject, description: lesson.description, blocks: lesson.blocks, difficulty: lesson.difficulty, completed: lesson.completed, progress: lesson.progress }} onClose={() => setShowTutor(false)} />
        </div>
      </div>}
    </div>
  );
}
