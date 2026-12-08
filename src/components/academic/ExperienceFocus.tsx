"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { BriefcaseBusiness, Brain, Hammer, Pause, Play, RotateCcw, Sparkles } from "lucide-react";
import { ShadecodeFeatureIcon } from "@/components/brand/ShadecodeFeatureIcon";
import { createClient } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";
import { useUser } from "@/contexts/UserContext";
import { getAcademicExperience, normalizeStudyLevel } from "@/lib/academic/experience";
import { trackEvent } from "@/lib/traction/client";
import { resolveUser } from "@/lib/offline/resolveUser";
import { readFocusDailyStats, readFocusSession, saveFocusDailyStats, saveFocusSession, type FocusSessionSnapshot } from "@/lib/local-first/focus";

type Preset = { label: string; minutes: number; };

const PRESETS: Preset[] = [
  { label: "25 min", minutes: 25 },
  { label: "5 min", minutes: 5 },
  { label: "15 min", minutes: 15 },
  { label: "45 min", minutes: 45 },
  { label: "Custom", minutes: 0 },
];

async function syncCompletedFocusSession(userId: string, snapshot: FocusSessionSnapshot): Promise<void> {
  if (!snapshot.sessionId || !snapshot.isFinished || !snapshot.syncPending) return;
  const focusMinutes = snapshot.presetIndex === 4
    ? snapshot.customMinutes
    : PRESETS[snapshot.presetIndex]?.minutes ?? Math.max(1, Math.round(snapshot.durationSeconds / 60));
  const mode = PRESETS[snapshot.presetIndex]?.label ?? "Focus";
  const xpEarned = snapshot.presetIndex !== 1 && snapshot.presetIndex !== 2 ? Math.round(focusMinutes * 0.5) : 0;
  const response = await fetch("/api/focus/complete", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      sessionId: snapshot.sessionId,
      durationMinutes: focusMinutes,
      durationSeconds: snapshot.durationSeconds,
      startedAt: snapshot.sessionStartedAt ? new Date(snapshot.sessionStartedAt).toISOString() : null,
      mode,
      xpEarned,
    }),
  });
  if (!response.ok) throw new Error(await response.text().catch(() => "Focus session sync failed."));
  await saveFocusSession(userId, { ...snapshot, syncPending: false, updatedAt: new Date().toISOString() });
}

function getCopy(family: "foundation" | "school" | "beyond-school", stage: string) {
  if (family === "beyond-school") {
    return {
      eyebrow: stage === "tvet" ? "Practical session" : "Work session",
      title: "Make space for the work.",
      body: "Set a focused block for a course, assignment, project or practical skill. When the block ends, your progress is recorded.",
      start: "Start work",
      running: "Working",
      complete: "Work block complete",
      stat: "Work today",
      icon: BriefcaseBusiness,
    };
  }
  if (family === "school") {
    return {
      eyebrow: "Study session",
      title: "Turn study time into progress.",
      body: "Choose a block for revision, practice or focused learning. Put the distractions away and work the next problem.",
      start: "Start studying",
      running: "Studying",
      complete: "Study session complete",
      stat: "Study today",
      icon: Brain,
    };
  }
  return {
    eyebrow: "Focus time",
    title: "A little focus goes a long way.",
    body: "Pick a short block, explore one thing and give it your full attention. You can pause or start again whenever you need.",
    start: "Start focus",
    running: "Focusing",
    complete: "Focus complete",
    stat: "Focus today",
    icon: Sparkles,
  };
}

export default function ExperienceFocus() {
  const { profile } = useUser();
  const experience = useMemo(() => getAcademicExperience(normalizeStudyLevel(profile?.study_level)), [profile?.study_level]);
  const copy = getCopy(experience.family, experience.stage);
  const [selectedPreset, setSelectedPreset] = useState(0);
  const [customMinutes, setCustomMinutes] = useState(30);
  const [timeLeft, setTimeLeft] = useState(PRESETS[0].minutes * 60);
  const [isRunning, setIsRunning] = useState(false);
  const [isFinished, setIsFinished] = useState(false);
  const [sessionsToday, setSessionsToday] = useState(0);
  const [totalFocusToday, setTotalFocusToday] = useState(0);
  const [userId, setUserId] = useState("");
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const completeRef = useRef<() => void>(() => {});
  const sessionStartedRef = useRef(false);
  const completionHandledRef = useRef(false);
  const restoredDurationRef = useRef<number | null>(null);
  const endAtRef = useRef<number | null>(null);
  const sessionIdRef = useRef<string | null>(null);
  const sessionStartedAtRef = useRef<number | null>(null);
  const router = useRouter();
  const [supabase] = useState(() => createClient());

  const preset = PRESETS[selectedPreset];
  const totalSeconds = selectedPreset === 4 ? customMinutes * 60 : preset.minutes * 60;
  const progress = totalSeconds > 0 ? ((totalSeconds - timeLeft) / totalSeconds) * 100 : 0;
  const minutes = Math.floor(timeLeft / 60);
  const seconds = timeLeft % 60;
  const circumference = 2 * Math.PI * 110;
  const strokeDashoffset = circumference - (progress / 100) * circumference;
  const accent = experience.family === "beyond-school" ? "var(--secondary)" : "var(--primary)";

  useEffect(() => {
    let mounted = true;
    void (async () => {
      const user = await resolveUser(supabase);
      if (!mounted) return;
      if (!user) { router.push("/auth/login"); return; }
      setUserId(user.id);
      const now = new Date();
      const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
      const [stats, saved] = await Promise.all([readFocusDailyStats(user.id, today), readFocusSession(user.id)]);
      if (!mounted) return;
      setSessionsToday(stats.sessions);
      setTotalFocusToday(stats.minutes);
      if (saved) {
        restoredDurationRef.current = saved.durationSeconds;
        sessionIdRef.current = saved.sessionId ?? (saved.isRunning ? crypto.randomUUID() : null);
        sessionStartedAtRef.current = saved.sessionStartedAt ?? saved.startedAt ?? null;
        const presetIndex = Math.max(0, Math.min(PRESETS.length - 1, saved.presetIndex));
        const custom = Math.max(1, Math.min(120, saved.customMinutes || 30));
        const elapsed = saved.isRunning && saved.startedAt ? Math.max(0, Math.floor((Date.now() - saved.startedAt) / 1000)) : 0;
        const remaining = Math.max(0, saved.remainingSeconds - elapsed);
        setSelectedPreset(presetIndex);
        setCustomMinutes(custom);
        setTimeLeft(saved.isFinished ? 0 : remaining);
        setIsFinished(saved.isFinished);
        setIsRunning(saved.isRunning);
        sessionStartedRef.current = saved.isRunning;
        completionHandledRef.current = saved.isFinished;
        endAtRef.current = saved.isRunning ? Date.now() + remaining * 1000 : null;
        if (saved.isRunning && remaining === 0) completionHandledRef.current = false;
        if (saved.isFinished && saved.syncPending) {
          void syncCompletedFocusSession(user.id, saved).catch(error => console.error("[Focus] completion retry pending:", error));
        }
      }
    })();
    return () => { mounted = false; };
  }, [router, supabase]);

  useEffect(() => {
    if (restoredDurationRef.current === totalSeconds) {
      restoredDurationRef.current = null;
      return;
    }
    setTimeLeft(totalSeconds);
    setIsRunning(false);
    setIsFinished(false);
    endAtRef.current = null;
    sessionStartedRef.current = false;
    completionHandledRef.current = false;
    if (intervalRef.current) clearInterval(intervalRef.current);
  }, [totalSeconds]);

  useEffect(() => {
    if (!isRunning) {
      if (intervalRef.current) clearInterval(intervalRef.current);
      return;
    }
    intervalRef.current = setInterval(() => {
      const remaining = Math.max(0, Math.ceil(((endAtRef.current ?? Date.now()) - Date.now()) / 1000));
      setTimeLeft(remaining);
    }, 250);
    return () => { if (intervalRef.current) clearInterval(intervalRef.current); };
  }, [isRunning]);

  useEffect(() => {
    if (timeLeft !== 0 || !isRunning || completionHandledRef.current) return;
    completionHandledRef.current = true;
    setIsRunning(false);
    setIsFinished(true);
    void completeRef.current();
  }, [timeLeft, isRunning]);

  async function handleSessionComplete() {
    const focusMinutes = selectedPreset === 4 ? customMinutes : preset.minutes;
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    let newStats = { sessions: sessionsToday + 1, minutes: totalFocusToday + focusMinutes };
    const completionSnapshot: FocusSessionSnapshot = {
      sessionId: sessionIdRef.current ?? undefined,
      sessionStartedAt: sessionStartedAtRef.current,
      presetIndex: selectedPreset, customMinutes, remainingSeconds: 0, durationSeconds: totalSeconds,
      isRunning: false, startedAt: null, isFinished: true, syncPending: true,
      updatedAt: new Date().toISOString(),
    };
    let completionSaved = false;
    if (userId) {
      try {
        const stats = await readFocusDailyStats(userId, today);
        newStats = { sessions: stats.sessions + 1, minutes: stats.minutes + focusMinutes };
        await saveFocusDailyStats(userId, today, newStats);
      } catch (error) {
        console.error("[Focus] daily stats save failed:", error);
      }
      try {
        await saveFocusSession(userId, completionSnapshot);
        completionSaved = true;
      } catch (error) {
        console.error("[Focus] durable completion save failed:", error);
      }
    }
    endAtRef.current = null;
    setSessionsToday(newStats.sessions);
    setTotalFocusToday(newStats.minutes);

    void trackEvent("learning_session_completed", {
      mode: preset.label,
      durationMinutes: focusMinutes,
      completed: true,
      experience: experience.family,
      studyLevel: experience.stage,
    });

    if (userId && completionSaved) {
      try {
        await syncCompletedFocusSession(userId, completionSnapshot);
      } catch (error) {
        // The completed snapshot stays queued locally and is retried on the next visit.
        console.error("[Focus] completion sync pending:", error);
      }
    }

    if ("Notification" in window && Notification.permission === "granted") {
      new Notification(copy.complete, { body: `${focusMinutes} minute session finished.`, icon: "/icon-192.png" });
    }
  }

  useEffect(() => { completeRef.current = handleSessionComplete; });

  const toggleTimer = () => {
    if (isFinished) {
      setTimeLeft(totalSeconds);
      setIsFinished(false);
      sessionStartedRef.current = false;
      completionHandledRef.current = false;
      sessionIdRef.current = null;
      sessionStartedAtRef.current = null;
    }
    const nextRunning = !isRunning;
    if (nextRunning) {
      const startingSeconds = isFinished ? totalSeconds : timeLeft;
      const now = Date.now();
      if (!sessionIdRef.current) sessionIdRef.current = crypto.randomUUID();
      if (!sessionStartedAtRef.current) sessionStartedAtRef.current = now;
      setTimeLeft(startingSeconds);
      setIsFinished(false);
      endAtRef.current = now + startingSeconds * 1000;
      if (userId) void saveFocusSession(userId, {
        sessionId: sessionIdRef.current,
        sessionStartedAt: sessionStartedAtRef.current,
        presetIndex: selectedPreset, customMinutes, remainingSeconds: startingSeconds,
        durationSeconds: totalSeconds, isRunning: true, startedAt: now, isFinished: false,
        updatedAt: new Date().toISOString(),
      }).catch(error => console.error("[Focus] start persistence failed:", error));
    } else {
      const remaining = endAtRef.current === null ? timeLeft : Math.max(0, Math.ceil((endAtRef.current - Date.now()) / 1000));
      setTimeLeft(remaining);
      endAtRef.current = null;
      if (userId) void saveFocusSession(userId, {
        sessionId: sessionIdRef.current ?? undefined,
        sessionStartedAt: sessionStartedAtRef.current,
        presetIndex: selectedPreset, customMinutes, remainingSeconds: remaining,
        durationSeconds: totalSeconds, isRunning: false, startedAt: null, isFinished: false,
        updatedAt: new Date().toISOString(),
      }).catch(error => console.error("[Focus] pause persistence failed:", error));
    }
    setIsRunning(nextRunning);
    if (nextRunning && !sessionStartedRef.current) {
      sessionStartedRef.current = true;
      void trackEvent("learning_session_started", {
        mode: preset.label,
        durationMinutes: selectedPreset === 4 ? customMinutes : preset.minutes,
        experience: experience.family,
        studyLevel: experience.stage,
      });
    }
  };

  const resetTimer = () => {
    setIsRunning(false);
    setIsFinished(false);
    setTimeLeft(totalSeconds);
    endAtRef.current = null;
    sessionStartedRef.current = false;
    completionHandledRef.current = false;
    sessionIdRef.current = null;
    sessionStartedAtRef.current = null;
    if (userId) void saveFocusSession(userId, {
      sessionId: undefined,
      sessionStartedAt: null,
      presetIndex: selectedPreset, customMinutes, remainingSeconds: totalSeconds,
      durationSeconds: totalSeconds, isRunning: false, startedAt: null, isFinished: false,
      updatedAt: new Date().toISOString(),
    }).catch(error => console.error("[Focus] reset persistence failed:", error));
  };

  const requestNotificationPermission = () => {
    if ("Notification" in window) void Notification.requestPermission();
  };

  const Icon = copy.icon;
  const PrimaryButtonIcon = isFinished ? RotateCcw : isRunning ? Pause : Play;

  return (
    <div className="min-h-screen bg-[var(--background)] px-4 py-7 text-[var(--foreground)] sm:px-6 lg:px-8" data-experience={experience.family} data-study-level={experience.stage}>
      <div className="mx-auto max-w-4xl space-y-6">
        <header className="rounded-2xl border border-[var(--card-border)] bg-[var(--card)] p-5 sm:p-7">
          <div className="flex items-start gap-3">
            <ShadecodeFeatureIcon feature="focus" size="sm" />
            <div>
              <div className="ssc-kicker ssc-brand-gradient">{copy.eyebrow}</div>
              <h1 className="mt-1 text-2xl font-black tracking-tight sm:text-3xl">{copy.title}</h1>
              <p className="mt-2 max-w-2xl text-[15px] leading-6 text-[var(--muted-foreground)]">{copy.body}</p>
            </div>
          </div>
        </header>

        <section className="rounded-2xl border border-[var(--card-border)] bg-[var(--card)] p-5 sm:p-8">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Focus duration">
            {PRESETS.map((item, index) => {
              const selected = selectedPreset === index;
              return <button key={item.label} type="button" onClick={() => setSelectedPreset(index)} aria-pressed={selected} className="inline-flex min-h-11 items-center gap-2 rounded-full border px-3 py-2 text-sm font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]" style={{ borderColor: selected ? accent : "var(--card-border)", background: selected ? "var(--primary-glow)" : "var(--card)", color: selected ? accent : "var(--muted-foreground)" }}>{item.label}</button>;
            })}
          </div>

          {selectedPreset === 4 && <label className="mt-4 block max-w-xs text-sm font-semibold">Minutes<input aria-label="Custom focus minutes" type="number" value={customMinutes} onChange={(event) => setCustomMinutes(Math.max(1, Math.min(120, Number.parseInt(event.target.value, 10) || 1)))} min={1} max={120} className="mt-2 w-full rounded-xl border border-[var(--card-border)] bg-[var(--muted)] px-3 py-2.5 text-[var(--foreground)] outline-none" /></label>}

          <div className="mt-7 flex flex-col items-center">
            <div className="relative h-[260px] w-[260px]">
              <svg width="260" height="260" viewBox="0 0 260 260" className="-rotate-90" aria-hidden="true">
                <circle cx="130" cy="130" r="110" fill="none" stroke="var(--muted)" strokeWidth="8" />
                <circle cx="130" cy="130" r="110" fill="none" stroke={isFinished ? "var(--success, #22c55e)" : accent} strokeWidth="8" strokeLinecap="round" strokeDasharray={circumference} strokeDashoffset={strokeDashoffset} />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <div role="timer" aria-label={`${minutes} minutes and ${seconds} seconds remaining`} className="text-5xl font-black tabular-nums">{String(minutes).padStart(2, "0")}:{String(seconds).padStart(2, "0")}</div>
                <div className="mt-1 text-sm text-[var(--muted-foreground)]">{isFinished ? copy.complete : isRunning ? copy.running : "Ready"}</div>
              </div>
            </div>

            <div className="mt-4 flex gap-2">
              <button type="button" onClick={toggleTimer} className="inline-flex min-h-11 items-center gap-2 rounded-xl px-5 py-3 font-extrabold text-white transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]" style={{ background: accent }}><PrimaryButtonIcon className="h-4 w-4" />{isFinished ? "Start again" : isRunning ? "Pause" : copy.start}</button>
              <button type="button" onClick={resetTimer} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[var(--card-border)] bg-[var(--card)] px-5 py-3 font-bold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]"><RotateCcw className="h-4 w-4" />Reset</button>
            </div>
          </div>
        </section>

        <section className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-2xl border border-[var(--card-border)] bg-[var(--card)] p-5"><div className="text-3xl font-black">{sessionsToday}</div><div className="mt-1 text-sm text-[var(--muted-foreground)]">Sessions today</div></div>
          <div className="rounded-2xl border border-[var(--card-border)] bg-[var(--card)] p-5"><div className="text-3xl font-black">{totalFocusToday}m</div><div className="mt-1 text-sm text-[var(--muted-foreground)]">{copy.stat}</div></div>
        </section>

        <button type="button" onClick={requestNotificationPermission} className="mx-auto flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm text-[var(--muted-foreground)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]"><Hammer className="h-4 w-4" />Enable completion notifications</button>
      </div>
    </div>
  );
}
