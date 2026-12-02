"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";
import ExportMenu from "@/components/exports/ExportMenu";
import PageSkeleton from "@/components/ui/PageSkeleton";
import { localFirstStore } from "@/lib/local-first/store";
import { localTasks } from "@/lib/local-first/tasks";
import { localSubjects } from "@/lib/local-first/subjects";
import { awardXp, getXp, recordStudyDay } from "@/lib/local-first/gamification";
import { offlineSync } from "@/lib/offline/sync";
import { taskCompletedEvent } from "@/lib/intelligence/emitLearningEvent";
import { trackEvent } from "@/lib/traction/client";
import { useUser } from "@/contexts/UserContext";

type Subject = { id: string; name: string };
type Task = { id: string; subject_id: string; title: string; completed: boolean };

const toSubjects = (items: Awaited<ReturnType<typeof localSubjects.list>>): Subject[] => items.map(({ id, name }) => ({ id, name }));
const toTasks = (items: Awaited<ReturnType<typeof localTasks.list>>): Task[] => items.map(({ id, subject_id, title, completed }) => ({ id, subject_id, title, completed }));

export default function TasksLocalFirstV2() {
  const router = useRouter();
  const { user: activeUser, loading: userLoading } = useUser();
  const supabase = useMemo(() => createClient(), []);
  const [userId, setUserId] = useState<string | null>(null);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [xp, setXp] = useState(0);
  const [level, setLevel] = useState(1);
  const [newSubject, setNewSubject] = useState("");
  const [newTasks, setNewTasks] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [toast, setToast] = useState("");
  const toastTimerRef = useRef<number | null>(null);
  const activeUserRef = useRef<string | null | undefined>(undefined);

  const notify = useCallback((message: string) => {
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    setToast(message);
    toastTimerRef.current = window.setTimeout(() => {
      setToast("");
      toastTimerRef.current = null;
    }, 2500);
  }, []);

  useEffect(() => () => {
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
  }, []);

  const loadLocal = useCallback(async (id: string) => {
    const [localSubjectRows, localTaskRows, localXp] = await Promise.all([localSubjects.list(id), localTasks.list(id), getXp(id)]);
    if (activeUserRef.current !== id) return;
    setSubjects(toSubjects(localSubjectRows));
    setTasks(toTasks(localTaskRows));
    setXp(localXp?.totalXp ?? 0);
    setLevel(localXp?.level ?? 1);
  }, []);

  const refreshFromServer = useCallback(async (id: string) => {
    if (typeof navigator !== "undefined" && !navigator.onLine) return;
    setRefreshing(true);
    try {
      const [{ data: subjectRows, error: subjectError }, { data: taskRows, error: taskError }, { data: profile }] = await Promise.all([
        supabase.from("subjects").select("id,name").eq("user_id", id),
        supabase.from("tasks").select("id,subject_id,title,completed").eq("user_id", id),
        supabase.from("profiles").select("xp,level").eq("id", id).single(),
      ]);
      if (subjectError || taskError) throw subjectError ?? taskError;
      const pending = await localFirstStore.listPendingOperations(id);
      const hasPending = (entity: "subject" | "task", entityId: string) => pending.some(operation => operation.entity === entity && operation.entityId === entityId);
      for (const subject of subjectRows ?? []) {
        if (hasPending("subject", subject.id)) continue;
        await localFirstStore.hydrate({ id: subject.id, entity: "subject", userId: id, payload: { id: subject.id, userId: id, name: subject.name, lastUpdated: new Date().toISOString(), synced: true }, updatedAt: Date.now(), deviceId: "server", version: 0 });
      }
      for (const task of taskRows ?? []) {
        if (hasPending("task", task.id)) continue;
        await localFirstStore.hydrate({ id: task.id, entity: "task", userId: id, payload: { id: task.id, userId: id, subject_id: task.subject_id, title: task.title, completed: task.completed, lastUpdated: new Date().toISOString(), synced: true }, updatedAt: Date.now(), deviceId: "server", version: 0 });
      }
      await loadLocal(id);
      if (profile && activeUserRef.current === id) { setXp(profile.xp ?? 0); setLevel(profile.level ?? 1); }
    } catch (error) {
      console.error("[TasksLocalFirst] background refresh failed", error);
      if (activeUserRef.current === id && subjects.length === 0 && tasks.length === 0) notify("Your saved local workspace is available while offline.");
    } finally { if (activeUserRef.current === id) setRefreshing(false); }
  }, [loadLocal, notify, subjects.length, supabase, tasks.length]);

  useEffect(() => {
    let active = true;
    if (userLoading) return () => { active = false; };
    const nextUserId = activeUser?.id ?? null;
    if (activeUserRef.current === nextUserId) return () => { active = false; };
    activeUserRef.current = nextUserId;
    setUserId(nextUserId);
    setSubjects([]);
    setTasks([]);
    setXp(0);
    setLevel(1);
    setNewSubject("");
    setNewTasks({});
    setRefreshing(false);
    setLoading(Boolean(nextUserId));
    if (!nextUserId) {
      setLoading(false);
      router.push("/auth/login");
      return () => { active = false; };
    }
    // UserContext restores a remembered device identity while offline. It is
    // sufficient for opening this account's local records, never for server writes.
    void loadLocal(nextUserId).then(() => {
      if (!active || activeUserRef.current !== nextUserId) return;
      setLoading(false);
      void Promise.resolve().then(() => refreshFromServer(nextUserId));
    }).catch(error => {
      console.error("[TasksLocalFirst] load failed", error);
      if (active && activeUserRef.current === nextUserId) {
        setLoading(false);
        notify("Your local workspace could not be opened.");
      }
    });
    return () => { active = false; };
  }, [activeUser?.id, loadLocal, notify, refreshFromServer, router, userLoading]);

  useEffect(() => {
    if (!userId) return;
    const onOnline = () => { void offlineSync.syncAll(); void refreshFromServer(userId); };
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [refreshFromServer, userId]);

  const addSubject = async () => {
    const name = newSubject.trim(); if (!name || !userId) return;
    const id = crypto.randomUUID();
    try {
      const subject = await localSubjects.save({ id, userId, name });
      if (activeUserRef.current !== userId) return;
      setSubjects(prev => [...prev, { id: subject.id, name: subject.name }]); setNewSubject(""); notify("Subject saved on this device.");
      if (navigator.onLine) void offlineSync.syncAll();
    } catch (error) { console.error(error); notify("Couldn't save that subject."); }
  };

  const addTask = async (subjectId: string) => {
    const title = newTasks[subjectId]?.trim(); if (!title || !userId) return;
    const id = crypto.randomUUID();
    try {
      const task = await localTasks.create({ id, userId, subject_id: subjectId, title, completed: false });
      if (activeUserRef.current !== userId) return;
      setTasks(prev => [...prev, { id: task.id, subject_id: task.subject_id, title: task.title, completed: false }]); setNewTasks(prev => ({ ...prev, [subjectId]: "" })); notify("Task saved on this device.");
      if (navigator.onLine) void offlineSync.syncAll();
    } catch (error) { console.error(error); notify("Couldn't save that task."); }
  };

  const completeTask = async (task: Task) => {
    if (task.completed || !userId) return;
    try {
      const updated = await localTasks.complete(task.id, userId); if (!updated || activeUserRef.current !== userId) return;
      setTasks(prev => prev.map(item => item.id === task.id ? { ...item, completed: true } : item));
      const [xpState] = await Promise.all([awardXp(userId, 10, `task-complete:${task.id}`), recordStudyDay(userId)]);
      if (activeUserRef.current !== userId) return;
      setXp(xpState.payload.totalXp); setLevel(xpState.payload.level);
      void taskCompletedEvent(task.id, task.subject_id, {
        xpEarned: 10,
        offline: !navigator.onLine,
      });
      void trackEvent("task_completed", { taskId: task.id, subjectId: task.subject_id, titleLength: task.title.length, xpEarned: 10, offline: !navigator.onLine });
      notify(navigator.onLine ? "+10 XP • saved locally" : "+10 XP • saved offline");
      if (navigator.onLine) void offlineSync.syncAll();
    } catch (error) { console.error("[TasksLocalFirst] completion failed", error); notify("Couldn't complete that task."); }
  };

  const deleteTask = async (taskId: string) => {
    if (!userId) return;
    try { await localTasks.remove(taskId, userId); if (activeUserRef.current !== userId) return; setTasks(prev => prev.filter(task => task.id !== taskId)); notify("Task deleted locally."); if (navigator.onLine) void offlineSync.syncAll(); }
    catch (error) { console.error(error); notify("Couldn't delete that task."); }
  };

  const deleteSubject = async (subjectId: string) => {
    if (!userId) return;
    try {
      for (const task of tasks.filter(item => item.subject_id === subjectId)) await localTasks.remove(task.id, userId);
      await localSubjects.remove(subjectId, userId);
      if (activeUserRef.current !== userId) return;
      setTasks(prev => prev.filter(task => task.subject_id !== subjectId)); setSubjects(prev => prev.filter(subject => subject.id !== subjectId));
      notify("Subject deleted locally."); if (navigator.onLine) void offlineSync.syncAll();
    } catch (error) { console.error(error); notify("Couldn't delete that subject."); }
  };

  if (loading) return <PageSkeleton variant="list" />;
  const exportData = tasks.map(task => ({ id: task.id, subject: subjects.find(s => s.id === task.subject_id)?.name ?? "Unknown", task: task.title, completed: task.completed }));
  const xpToNext = Math.max(level * 100, 1);
  const card = { background: "var(--card)", border: "1px solid var(--card-border)", borderRadius: 12, padding: 16 } as const;
  const input = { flex: 1, background: "var(--muted)", border: "1px solid var(--card-border)", borderRadius: 8, padding: "10px 14px", color: "var(--foreground)" } as const;

  return <div className="min-w-0 px-4 py-6 sm:px-6 lg:px-8" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
    {toast && <div role="status" style={{ position: "fixed", top: 24, left: "50%", transform: "translateX(-50%)", background: "var(--primary)", color: "white", padding: "10px 20px", borderRadius: 99, fontWeight: 700, fontSize: 14, zIndex: 100 }}>{toast}</div>}
    <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 style={{ fontSize: 28, fontWeight: 800 }}>Tasks</h2><p aria-live="polite" style={{ color: "var(--muted-foreground)", fontSize: 14, marginTop: 4 }}>Level {level} • {xp} XP {refreshing ? "• refreshing" : "• device-first"}</p></div><ExportMenu filename="shadecode-study-plan" data={exportData} label="Export plan" exportType="study_plan" sourceType="tasks" /></div>
    <div style={card}><div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}><b>XP Progress</b><span>{xp} / {xpToNext}</span></div><div role="progressbar" aria-label="XP progress to next level" aria-valuemin={0} aria-valuemax={xpToNext} aria-valuenow={Math.min(xp, xpToNext)} style={{ background: "var(--muted)", borderRadius: 99, height: 8 }}><div style={{ background: "var(--primary)", borderRadius: 99, height: 8, width: `${Math.min((xp / xpToNext) * 100, 100)}%` }} /></div></div>
    <div style={card}><b>Add Subject</b><div style={{ display: "flex", gap: 8, marginTop: 12 }}><input aria-label="Subject name" placeholder="e.g. Mathematics" value={newSubject} onChange={e => setNewSubject(e.target.value)} onKeyDown={e => e.key === "Enter" && void addSubject()} style={input} /><button type="button" onClick={() => void addSubject()} className="min-h-11 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]" style={{ background: "var(--primary)", color: "white", border: 0, borderRadius: 8, padding: "10px 16px", fontWeight: 700 }}>Add</button></div></div>
    {subjects.length === 0 ? <div style={{ ...card, textAlign: "center", color: "var(--muted-foreground)" }}>No subjects yet. Add one above. Your changes work without internet.</div> : subjects.map(subject => { const subjectTasks = tasks.filter(task => task.subject_id === subject.id); const completed = subjectTasks.filter(task => task.completed).length; const progress = subjectTasks.length ? Math.round(completed / subjectTasks.length * 100) : 0; return <section key={subject.id} style={card}><div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}><b>{subject.name}</b><button type="button" aria-label={`Delete ${subject.name}`} onClick={() => void deleteSubject(subject.id)} className="min-h-11 min-w-11 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]" style={{ background: "none", border: 0, cursor: "pointer" }}>🗑️</button></div><div style={{ marginTop: 10, background: "var(--muted)", borderRadius: 99, height: 4 }}><div style={{ background: "var(--primary)", width: `${progress}%`, height: 4, borderRadius: 99 }} /></div><div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 12 }}>{subjectTasks.map(task => <div key={task.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 0" }}><button type="button" disabled={task.completed} onClick={() => void completeTask(task)} aria-label={task.completed ? `${task.title} completed` : `Complete ${task.title}`} className="shrink-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]" style={{ width: 22, height: 22, borderRadius: 7, border: "1px solid var(--card-border)", background: task.completed ? "var(--primary)" : "transparent", cursor: task.completed ? "default" : "pointer" }}>✓</button><span style={{ flex: 1, textDecoration: task.completed ? "line-through" : "none", opacity: task.completed ? .6 : 1 }}>{task.title}</span><button type="button" onClick={() => void deleteTask(task.id)} aria-label={`Delete ${task.title}`} className="min-h-11 min-w-11 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]" style={{ background: "none", border: 0, cursor: "pointer", opacity: .7 }}>×</button></div>)}</div><div style={{ display: "flex", gap: 8, marginTop: 10 }}><input aria-label={`New task for ${subject.name}`} placeholder="Add a task…" value={newTasks[subject.id] ?? ""} onChange={e => setNewTasks(prev => ({ ...prev, [subject.id]: e.target.value }))} onKeyDown={e => e.key === "Enter" && void addTask(subject.id)} style={input} /><button type="button" onClick={() => void addTask(subject.id)} className="min-h-11 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]" style={{ border: "1px solid var(--card-border)", background: "var(--surface-2)", borderRadius: 8, padding: "9px 12px", fontWeight: 700 }}>Add</button></div></section>; })}
  </div>;
}
