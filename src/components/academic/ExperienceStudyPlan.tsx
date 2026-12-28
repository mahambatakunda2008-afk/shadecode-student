"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Loader2, RefreshCw, Route } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { fetchWithTimeout, FetchTimeoutError } from "@/lib/async/fetchWithTimeout";
import StudyPlanDisplay from "@/components/StudyPlanDisplay";
import StudyGoalInput from "@/components/StudyGoalInput";
import type { StudyPlan, StudyGoals, StudySession } from "@/lib/studyPlan/types";
import { getAcademicExperience, normalizeStudyLevel } from "@/lib/academic/experience";
import { useUser } from "@/contexts/UserContext";
import { cacheStudyPlan, clearLocalStudyPlan, completeStudyPlanSession, completedStudyPlanSessions, mergeRemoteStudyPlanProgress, readLocalStudyPlan, readStudyPlanProgress, type StudyPlanProgressRecord } from "@/lib/local-first/study-plan";

const COPY = {
  foundation: { title: "Your learning routine", subtitle: "Choose a few things to practise and build into your day. Keep it realistic.", button: "Build my routine", loading: "Putting your routine together..." },
  school: { title: "Study plan", subtitle: "Turn your subjects, weak topics and goals into a focused revision routine.", button: "Build my study plan", loading: "Building your study plan..." },
  "beyond-school": { title: "Learning plan", subtitle: "Organise courses, skills, assignments and practical goals around the time you have.", button: "Build my learning plan", loading: "Building your learning plan..." },
} as const;

async function syncStudyPlanProgress(userId: string, planId: string): Promise<StudyPlanProgressRecord | null> {
  const local = await readStudyPlanProgress(userId, planId);
  const response = await fetchWithTimeout(
    local ? "/api/study-plan/progress" : `/api/study-plan/progress?planId=${encodeURIComponent(planId)}`,
    local ? {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(local),
    } : {},
    15000,
  );
  if (!response.ok) throw new Error("Study progress could not sync across devices");
  const body = await response.json();
  if (!body.progress) return local;
  return mergeRemoteStudyPlanProgress(userId, planId, body.progress as StudyPlanProgressRecord);
}

export default function ExperienceStudyPlan() {
  const router = useRouter();
  const { profile, loading: profileLoading } = useUser();
  const experience = getAcademicExperience(normalizeStudyLevel(profile?.study_level));
  const copy = COPY[experience.family];
  const [supabase] = useState(() => createClient());
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [plan, setPlan] = useState<StudyPlan | null>(null);
  const [completedSessions, setCompletedSessions] = useState<StudySession[]>([]);
  const [progressError, setProgressError] = useState<string | null>(null);
  const [prefillSubjects, setPrefillSubjects] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true); setLoadError(null);
    let cachedPlan: StudyPlan | null = null;
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const user = session?.user;
      if (!user) { router.push("/auth/login"); return; }

      // Show the device copy first. It is account-scoped and does not wait for the network.
      cachedPlan = await readLocalStudyPlan(user.id);
      if (cachedPlan) {
        setPlan(cachedPlan);
        setPrefillSubjects(cachedPlan.goals.subjects);
        const savedProgress = await readStudyPlanProgress(user.id, cachedPlan.id);
        setCompletedSessions(completedStudyPlanSessions(cachedPlan, savedProgress));
        setLoading(false);
      }

      if (!navigator.onLine) {
        if (!cachedPlan) setLoadError("No study plan has been saved on this device yet. Connect once to load or create your plan.");
        return;
      }

      const { data: profileRow } = await supabase.from("profiles").select("subjects").eq("id", user.id).maybeSingle();
      if (profileRow?.subjects) setPrefillSubjects(profileRow.subjects as string[]);
      const res = await fetchWithTimeout("/api/study-plan", {}, 20000);
      if (!res.ok) { const body = await res.json().catch(() => ({})); throw new Error(body.error ?? "Failed to load learning plan"); }
      const body = await res.json();
      if (body.stale) {
        await clearLocalStudyPlan(user.id);
        setPlan(null);
        setLoadError(typeof body.message === "string" ? body.message : "Your selected subjects changed. Generate a new study plan.");
        return;
      }
      if (body.plan) {
        await cacheStudyPlan(user.id, body.plan as StudyPlan);
        setPlan(body.plan as StudyPlan);
        let savedProgress = await readStudyPlanProgress(user.id, (body.plan as StudyPlan).id);
        setCompletedSessions(completedStudyPlanSessions(body.plan as StudyPlan, savedProgress));
        try {
          savedProgress = await syncStudyPlanProgress(user.id, (body.plan as StudyPlan).id);
          setCompletedSessions(completedStudyPlanSessions(body.plan as StudyPlan, savedProgress));
        } catch {
          // The device copy remains authoritative until a connection is available.
        }
      } else if (!cachedPlan) {
        setPlan(null);
      }
    } catch (err) {
      // Keep the saved plan usable if a refresh request fails.
      if (!cachedPlan) setLoadError(err instanceof FetchTimeoutError ? "This is taking longer than expected. Please try again." : err instanceof Error ? err.message : "Something went wrong");
    } finally { setLoading(false); }
  };

  useEffect(() => { if (!profileLoading) void load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [profileLoading]);

  // A failed progress POST leaves the completed-session snapshot in IndexedDB.
  // Retry that snapshot when connectivity returns, without requiring a page reload
  // or another manual session completion.
  useEffect(() => {
    if (!plan) return;
    let active = true;
    let syncing = false;

    const retryPendingProgress = async () => {
      if (!navigator.onLine || syncing) return;
      syncing = true;
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (!active || !session?.user || session.user.id !== plan.userId) return;
        const synced = await syncStudyPlanProgress(session.user.id, plan.id);
        if (active && synced) {
          setCompletedSessions(completedStudyPlanSessions(plan, synced));
          setProgressError(null);
        }
      } catch {
        if (active) {
          setProgressError("Saved on this device. Cross-device sync will retry when the connection is available.");
        }
      } finally {
        syncing = false;
      }
    };

    window.addEventListener("online", retryPendingProgress);
    return () => {
      active = false;
      window.removeEventListener("online", retryPendingProgress);
    };
  }, [plan, supabase]);

  const handleGenerate = async (goals: StudyGoals) => {
    setSubmitError(null);
    if (!navigator.onLine) {
      setSubmitError("Creating a new study plan needs a connection. Your previously saved plan remains available offline.");
      return;
    }
    setSubmitting(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.user) { router.push("/auth/login"); return; }
      const res = await fetchWithTimeout("/api/study-plan", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(goals) }, 30000);
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Failed to generate learning plan");
      await cacheStudyPlan(session.user.id, body.plan as StudyPlan);
      setPlan(body.plan as StudyPlan);
      setCompletedSessions([]);
    } catch (err) {
      setSubmitError(err instanceof FetchTimeoutError ? "This is taking longer than expected. Please try again." : err instanceof Error ? err.message : "Something went wrong");
    } finally { setSubmitting(false); }
  };

  const handleSessionComplete = async (sessionId: string) => {
    if (!plan) return;
    setProgressError(null);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.user) { router.push("/auth/login"); return; }
      const saved = await completeStudyPlanSession(session.user.id, plan, sessionId);
      setCompletedSessions(completedStudyPlanSessions(plan, saved));
      try {
        const synced = await syncStudyPlanProgress(session.user.id, plan.id);
        if (synced) setCompletedSessions(completedStudyPlanSessions(plan, synced));
      } catch {
        setProgressError("Saved on this device. Cross-device sync will retry when you reconnect.");
      }
    } catch (err) {
      setProgressError(err instanceof Error ? err.message : "Could not save this study session");
    }
  };

  if (profileLoading || loading) return <div className="ssc-page mx-auto max-w-4xl" aria-busy="true"><div className="flex items-center gap-3" role="status" aria-live="polite"><Loader2 size={20} className="animate-spin text-[var(--muted-foreground)]" aria-hidden="true" /><span className="text-sm text-[var(--muted-foreground)]">{copy.loading}</span></div></div>;

  return <div className="ssc-page mx-auto max-w-4xl">
    <header className="ssc-page-header mb-6 flex items-start gap-3"><div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[var(--primary-glow)] text-[var(--primary)]"><Route size={20} /></div><div><h1 className="text-2xl font-extrabold tracking-tight text-[var(--foreground)]">{copy.title}</h1><p className="mt-1 text-sm text-[var(--muted-foreground)]">{copy.subtitle}</p></div></header>
    {loadError && <div role="alert" className="mb-5 flex items-start gap-3 rounded-2xl border border-red-500/20 bg-red-500/10 p-4"><AlertCircle size={16} className="mt-0.5 shrink-0 text-red-700 dark:text-red-300" aria-hidden="true" /><div className="flex-1"><p className="text-sm font-semibold text-red-700 dark:text-red-300">Could not load your plan</p><p className="mt-1 text-xs text-red-700/80 dark:text-red-300/80">{loadError}</p></div><button type="button" onClick={() => void load()} className="inline-flex min-h-9 items-center gap-1 rounded-md px-2 text-xs font-semibold text-red-700 underline underline-offset-4 hover:no-underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)] dark:text-red-300"><RefreshCw size={14} aria-hidden="true" /> Retry</button></div>}
    {!loadError && plan && <><StudyPlanDisplay plan={plan} completedSessions={completedSessions} onSessionComplete={handleSessionComplete} />{progressError && <p role="alert" className="mt-3 text-sm text-red-700 dark:text-red-300">{progressError}</p>}<div className="mt-5 text-center"><button type="button" onClick={() => setPlan(null)} className="min-h-10 rounded-lg border border-[var(--card-border)] px-3 py-2 text-xs font-semibold text-[var(--muted-foreground)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]">Build a new plan</button></div></>}
    {!loadError && !plan && <><div className={submitting ? "pointer-events-none opacity-60" : ""}><StudyGoalInput onSubmit={handleGenerate} initialGoals={{ subjects: prefillSubjects }} /></div>{submitError && <p role="alert" className="mt-3 text-sm text-red-700 dark:text-red-300">{submitError}</p>}{submitting && <p role="status" aria-live="polite" className="mt-3 text-center text-xs text-[var(--muted-foreground)]">{copy.loading}</p>}</>}
  </div>;
}
