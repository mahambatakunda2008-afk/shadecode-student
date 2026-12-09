"use client";

import { useEffect, useRef } from "react";
import { createClient } from "@/lib/supabase/client";
import { getLocalLearnerId } from "@/lib/local-first/identity";
import { lessonReadingTimeEvent, lessonSectionViewedEvent } from "@/lib/intelligence/emitLearningEvent";

type ActivityEvent =
  | { clientEventId: string; type: "section_view"; sectionId: string; occurredAt: string }
  | { clientEventId: string; type: "reading_time"; durationSeconds: number; occurredAt: string };

const queueKey = (userId: string, lessonId: string) => `shadecode:lesson-activity:v1:${userId}:${lessonId}`;
function readQueue(key: string): ActivityEvent[] {
  try {
    const value = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(value) ? value.filter(item => item && typeof item.clientEventId === "string") : [];
  } catch { return []; }
}
function enqueue(key: string, event: ActivityEvent) {
  const queue = readQueue(key);
  if (!queue.some(item => item.clientEventId === event.clientEventId)) {
    queue.push(event);
    try { localStorage.setItem(key, JSON.stringify(queue.slice(-500))); } catch {}
  }
}

export default function LessonActivityTracker({ lessonId, userId, subject, topic, onViewedSections, onTimeSpentSeconds }: {
  lessonId: string;
  userId: string;
  subject: string;
  topic: string;
  onViewedSections: (sections: string[]) => void;
  onTimeSpentSeconds?: (seconds: number) => void;
}) {
  const callbackRef = useRef(onViewedSections);
  const timeCallbackRef = useRef(onTimeSpentSeconds);
  callbackRef.current = onViewedSections;
  timeCallbackRef.current = onTimeSpentSeconds;

  useEffect(() => {
    if (!lessonId || !userId) return;
    let disposed = false;
    let activeSection = "";
    let startedAt = 0;
    let displayedSeconds = 0;
    let flushTimer: ReturnType<typeof setInterval> | null = null;
    const key = queueKey(userId, lessonId);
    const supabase = createClient();

    const token = async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (!session) return null;
        if (session.expires_at && session.expires_at * 1000 < Date.now() + 60_000) {
          const refreshed = await supabase.auth.refreshSession();
          return refreshed.data.session?.access_token ?? null;
        }
        return session.access_token;
      } catch {
        // Activity remains queued locally until a valid cloud session returns.
        return null;
      }
    };

    const flush = async (allowDisposed = false) => {
      if (!navigator.onLine) return;
      const queue = readQueue(key);
      if (!queue.length) return;
      const accessToken = await token();
      if (!accessToken || (disposed && !allowDisposed)) return;
      try {
        const response = await fetch("/api/learn/activity", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
          body: JSON.stringify({ lessonId, events: queue.slice(0, 40) }),
        });
        if (!response.ok) return;
        const sent = new Set(queue.slice(0, 40).map(event => event.clientEventId));
        try { localStorage.setItem(key, JSON.stringify(readQueue(key).filter(event => !sent.has(event.clientEventId)))); } catch {}
      } catch {}
    };

    const recordTime = () => {
      if (!activeSection || !startedAt) return;
      const seconds = Math.min(60, Math.floor((Date.now() - startedAt) / 1000));
      if (seconds < 5) return;
      enqueue(key, { clientEventId: crypto.randomUUID(), type: "reading_time", durationSeconds: seconds, occurredAt: new Date(startedAt).toISOString() });
      displayedSeconds += seconds;
      timeCallbackRef.current?.(displayedSeconds);
      if (getLocalLearnerId() === userId && !userId.startsWith("device:")) {
        void lessonReadingTimeEvent(lessonId, subject, topic, seconds);
      }
      startedAt = Date.now();
      void flush();
    };
    const setActive = (sectionId: string) => {
      if (sectionId === activeSection) return;
      recordTime();
      activeSection = sectionId;
      startedAt = sectionId && document.visibilityState === "visible" ? Date.now() : 0;
      if (sectionId) {
        enqueue(key, { clientEventId: crypto.randomUUID(), type: "section_view", sectionId, occurredAt: new Date().toISOString() });
        if (getLocalLearnerId() === userId && !userId.startsWith("device:")) {
          void lessonSectionViewedEvent(lessonId, subject, topic, sectionId);
        }
        void flush();
      }
    };
    const observer = new IntersectionObserver(entries => {
      const visible = entries
        .filter(entry => entry.isIntersecting && entry.intersectionRatio >= 0.2)
        .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
      if (visible) setActive((visible.target as HTMLElement).id);
    }, { threshold: [0.2, 0.5, 0.75], rootMargin: "-12% 0px -35% 0px" });
    document.querySelectorAll<HTMLElement>(".lesson-unit[id]").forEach(section => observer.observe(section));

    const reportLocalTime = () => {
      const queuedSeconds = readQueue(key).reduce((sum, event) =>
        sum + (event.type === "reading_time" ? event.durationSeconds : 0), 0);
      displayedSeconds = Math.max(displayedSeconds, queuedSeconds);
      timeCallbackRef.current?.(displayedSeconds);
    };
    reportLocalTime();

    const loadRemote = async () => {
      if (!navigator.onLine) return;
      const accessToken = await token();
      if (!accessToken) return;
      try {
        const response = await fetch(`/api/learn/activity?lessonId=${encodeURIComponent(lessonId)}`, { headers: { Authorization: `Bearer ${accessToken}` } });
        if (!response.ok) return;
        const result = await response.json();
        if (!disposed && Array.isArray(result.viewedSections)) callbackRef.current(result.viewedSections.filter((id: unknown): id is string => typeof id === "string"));
        if (!disposed) {
          const queuedSeconds = readQueue(key).reduce((sum, event) =>
            sum + (event.type === "reading_time" ? event.durationSeconds : 0), 0);
          const remoteSeconds = Number.isFinite(result.timeSpentSeconds) ? Math.max(0, Number(result.timeSpentSeconds)) : 0;
          // Never let a late/stale remote snapshot erase time already counted locally.
          displayedSeconds = Math.max(displayedSeconds, remoteSeconds + queuedSeconds);
          timeCallbackRef.current?.(displayedSeconds);
        }
      } catch {}
    };
    const visibility = () => {
      if (document.visibilityState === "hidden") { recordTime(); activeSection = ""; startedAt = 0; void flush(); }
      else if (activeSection) startedAt = Date.now();
    };
    const online = () => { void flush(); void loadRemote(); };
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("online", online);
    window.addEventListener("pagehide", recordTime);
    flushTimer = setInterval(recordTime, 30_000);
    void loadRemote();
    void flush();

    return () => {
      recordTime();
      disposed = true;
      observer.disconnect();
      if (flushTimer) clearInterval(flushTimer);
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("online", online);
      window.removeEventListener("pagehide", recordTime);
      // The queue is durable locally; make one final authenticated attempt even
      // after cleanup so navigation does not unnecessarily defer the last batch.
      void flush(true);
    };
  }, [lessonId, userId, subject, topic]);

  return null;
}
