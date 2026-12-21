"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, ClipboardList, Lightbulb, Plus, ShieldCheck, Wand2 } from "lucide-react";
import { useParams } from "next/navigation";
import { useUser } from "@/contexts/UserContext";
import { buildInitialWorkPlan, loadProjectsLocalFirst, saveProjectsLocal } from "@/lib/projects/store";
import { ProjectEvidenceType, ProjectOutline, StudentProject } from "@/lib/projects/types";
import { inspectProjectIntegrity } from "@/lib/projects/projectIntegrity";
import { getProjectCoachAdvice } from "@/lib/projects/coach";
import { ProjectRecoveryPanel } from "@/components/projects/ProjectRecoveryPanel";
import ProjectDocumentPanel from "@/components/projects/ProjectDocumentPanel";
import { emitProjectEvidenceAdded, emitProjectStageCompleted } from "@/lib/projects/learningEvents";

const evidenceTypes: { value: ProjectEvidenceType; label: string }[] = [
  { value: "note", label: "Note" }, { value: "observation", label: "Observation" }, { value: "interview", label: "Interview" },
  { value: "questionnaire", label: "Questionnaire" }, { value: "measurement", label: "Measurement" }, { value: "calculation", label: "Calculation" },
  { value: "source", label: "Source" }, { value: "sketch", label: "Sketch" }, { value: "prototype", label: "Prototype" }, { value: "teacher_feedback", label: "Teacher feedback" },
];

function newUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(36).slice(2, 14)}`;
}

export default function ProjectWorkspacePage() {
  const params = useParams<{ id: string }>();
  const { user, profile } = useUser();
  const ownerId = user?.id ?? profile?.id ?? null;
  const [projects, setProjects] = useState<StudentProject[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [evidenceTitle, setEvidenceTitle] = useState("");
  const [evidenceContent, setEvidenceContent] = useState("");
  const [evidenceType, setEvidenceType] = useState<ProjectEvidenceType>("note");

  useEffect(() => {
    let active = true;
    setProjects([]);
    setLoaded(false);
    if (!ownerId) { setLoaded(true); return () => { active = false; }; }
    void loadProjectsLocalFirst(ownerId).then((items) => {
      if (active) { setProjects(items); setLoaded(true); }
    }).catch(() => { if (active) setLoaded(true); });
    return () => { active = false; };
  }, [ownerId]);

  const project = projects.find((item) => item.id === params.id);
  const stageIndex = useMemo(() => project ? Math.max(0, project.stages.findIndex((stage) => stage.id === project.currentStageId)) : 0, [project]);
  const stage = project?.stages[stageIndex];
  const stageEvidence = project?.evidence.filter((item) => item.stageId === stage?.id) ?? [];
  const integrityFlags = project ? inspectProjectIntegrity(project) : [];
  const coachAdvice = project && stage ? getProjectCoachAdvice(project, stage, stageEvidence) : null;
  const workPlan = project?.workPlan ?? (project ? buildInitialWorkPlan(project) : null);

  if (!loaded) return <div className="mx-auto max-w-3xl px-4 py-12"><p className="text-sm text-[var(--muted-foreground)]">Opening your project locally…</p></div>;
  if (!project || !stage) return <div className="mx-auto max-w-3xl px-4 py-12"><h1 className="text-2xl font-bold text-[var(--foreground)]">Project not found</h1><Link href="/projects" className="mt-4 inline-flex text-sm font-semibold text-[var(--primary)]">Back to Projects</Link></div>;

  const currentProject = project;
  const currentStage = stage;

  async function persist(updated: StudentProject[]) {
    setProjects(updated);
    if (!ownerId) return;
    try { await saveProjectsLocal(updated, ownerId); } catch (error) { console.error("[Project Studio] local save failed", error); }
  }

  function addEvidence(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!evidenceTitle.trim() || !evidenceContent.trim()) return;
    const now = new Date().toISOString();
    const evidenceId = newUuid();
    const updated = projects.map((item) => item.id !== currentProject.id ? item : ({
      ...item,
      status: "active" as const,
      updatedAt: now,
      evidence: [...item.evidence, { id: evidenceId, type: evidenceType, title: evidenceTitle.trim(), content: evidenceContent.trim(), createdAt: now, stageId: currentStage.id, source: "learner" as const }],
    }));
    void persist(updated);
    void emitProjectEvidenceAdded(currentProject.id, evidenceId, currentStage.id, currentProject.subject);
    setEvidenceTitle(""); setEvidenceContent("");
  }

  function moveStage() {
    if (stageIndex >= currentProject.stages.length - 1) return;
    const nextStage = currentProject.stages[stageIndex + 1];
    const updated = projects.map((item) => item.id !== currentProject.id ? item : ({ ...item, currentStageId: nextStage.id, status: "active" as const, updatedAt: new Date().toISOString() }));
    void persist(updated);
    void emitProjectStageCompleted(currentProject.id, currentStage.id, nextStage.id, currentProject.subject);
  }

  async function restoreProject(restored: StudentProject) {
    const now = new Date().toISOString();
    const next = { ...restored, updatedAt: now };
    await persist(projects.map((item) => item.id === currentProject.id ? next : item));
  }

  async function saveOutline(outline: ProjectOutline) {
    const now = new Date().toISOString();
    const updated = projects.map((item) => item.id !== currentProject.id ? item : ({ ...item, outline, updatedAt: now }));
    await persist(updated);
  }

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 md:px-8 md:py-8">
      <Link href="/projects" className="inline-flex items-center gap-2 text-sm font-semibold text-[var(--muted-foreground)] hover:text-[var(--foreground)]"><ArrowLeft className="h-4 w-4" /> Projects</Link>
      <header className="mt-5 rounded-3xl border border-[var(--card-border)] bg-[var(--surface)] p-6 shadow-sm md:p-8"><div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between"><div><p className="text-xs font-semibold uppercase tracking-wider text-[var(--primary)]">{project.subject} · {project.board}</p><h1 className="mt-2 text-3xl font-bold tracking-tight text-[var(--foreground)]">{project.title}</h1>{project.brief && <p className="mt-3 max-w-3xl text-sm leading-6 text-[var(--muted-foreground)]">{project.brief}</p>}</div><div className="rounded-xl border border-[var(--card-border)] bg-[var(--surface-2)] px-3 py-2 text-xs text-[var(--muted-foreground)]">{project.gradeOrForm || project.academicStage}</div></div><div className="mt-6 grid grid-cols-6 gap-1">{project.stages.map((item, index) => <div key={item.id} className="h-1.5 rounded-full bg-[var(--surface-3)]">{index <= stageIndex && <div className="h-full w-full rounded-full bg-[var(--primary)]" />}</div>)}</div></header>

      {workPlan && <section className="mt-6 rounded-2xl border border-[var(--card-border)] bg-[var(--surface)] p-6"><div className="flex items-start gap-3"><Wand2 className="mt-0.5 h-5 w-5 flex-shrink-0 text-[var(--primary)]" /><div><h2 className="font-bold text-[var(--foreground)]">Work-ready plan</h2><p className="mt-1 text-sm leading-6 text-[var(--muted-foreground)]">{workPlan.summary}</p></div></div><div className="mt-5 grid gap-4 md:grid-cols-2"><div className="rounded-xl bg-[var(--surface-2)] p-4"><h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--primary)]">Digital work</h3><ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-5 text-[var(--muted-foreground)]">{workPlan.digitalTasks.map((task) => <li key={task}>{task}</li>)}</ul></div><div className="rounded-xl bg-[var(--surface-2)] p-4"><h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--primary)]">Physical work</h3><ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-5 text-[var(--muted-foreground)]">{workPlan.physicalTasks.map((task) => <li key={task}>{task}</li>)}</ul></div><div className="rounded-xl border border-[var(--card-border)] p-4"><h3 className="text-xs font-semibold text-[var(--foreground)]">Deliverables</h3><ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-[var(--muted-foreground)]">{workPlan.deliverables.map((item) => <li key={item}>{item}</li>)}</ul></div><div className="rounded-xl border border-[var(--card-border)] p-4"><h3 className="text-xs font-semibold text-[var(--foreground)]">Evidence required</h3><ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-[var(--muted-foreground)]">{workPlan.requiredEvidence.map((item) => <li key={item}>{item}</li>)}</ul></div></div></section>}

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.2fr_.8fr]">
        <section className="rounded-2xl border border-[var(--card-border)] bg-[var(--surface)] p-6"><p className="text-xs font-semibold uppercase tracking-wider text-[var(--muted-foreground)]">Stage {stageIndex + 1} of {project.stages.length}</p><h2 className="mt-2 text-2xl font-bold text-[var(--foreground)]">{stage.title}</h2><p className="mt-2 text-sm leading-6 text-[var(--muted-foreground)]">{stage.description}</p><div className="mt-5 rounded-xl bg-[var(--surface-2)] p-4"><p className="text-sm font-semibold text-[var(--foreground)]">Your job</p><p className="mt-1 text-sm leading-5 text-[var(--muted-foreground)]">{stage.learnerAction}</p></div><div className="mt-4 rounded-xl border border-[var(--card-border)] p-4"><p className="text-sm font-semibold text-[var(--foreground)]">Evidence to collect</p><p className="mt-1 text-sm leading-5 text-[var(--muted-foreground)]">{stage.evidencePrompt}</p></div><div className="mt-6 flex items-center gap-3"><button type="button" onClick={moveStage} disabled={stageIndex >= project.stages.length - 1} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[var(--primary)] px-5 text-sm font-semibold text-[var(--primary-foreground)] disabled:cursor-not-allowed disabled:opacity-40">Complete stage <CheckCircle2 className="h-4 w-4" /></button><span className="text-xs text-[var(--muted-foreground)]">Only move on when your evidence is ready.</span></div></section>
        <aside className="rounded-2xl border border-[var(--card-border)] bg-[var(--surface)] p-6"><div className="flex items-center gap-2"><Lightbulb className="h-5 w-5 text-[var(--primary)]" /><h2 className="font-bold text-[var(--foreground)]">Cortex coach</h2></div>{coachAdvice && <><p className="mt-3 text-sm font-semibold text-[var(--foreground)]">{coachAdvice.title}</p><p className="mt-1 text-sm leading-6 text-[var(--muted-foreground)]">{coachAdvice.message}</p><div className="mt-3 rounded-xl bg-[var(--surface-2)] p-3"><p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--primary)]">Next action</p><p className="mt-1 text-xs leading-5 text-[var(--muted-foreground)]">{coachAdvice.nextAction}</p></div></>}<div className="mt-4 flex items-start gap-2 rounded-xl border border-[var(--card-border)] bg-[var(--surface-2)] p-3"><ShieldCheck className="mt-0.5 h-4 w-4 flex-shrink-0 text-[var(--primary)]" /><p className="text-xs leading-5 text-[var(--muted-foreground)]"><strong className="text-[var(--foreground)]">Evidence rule:</strong> Shadecode will help you structure real work, but it must not turn invented interviews, results, measurements or observations into project evidence.</p></div>{integrityFlags.length > 0 && <div className="mt-4 space-y-2">{integrityFlags.map((flag) => <div key={flag.code} className="rounded-xl border border-[var(--card-border)] p-3 text-xs leading-5 text-[var(--muted-foreground)]"><strong className="text-[var(--foreground)]">{flag.severity === "blocking" ? "Needs attention" : "Project check"}:</strong> {flag.message}</div>)}</div>}</aside>
      </div>
      <section className="mt-6 rounded-2xl border border-[var(--card-border)] bg-[var(--surface)] p-6"><div className="flex items-center gap-2"><ClipboardList className="h-5 w-5 text-[var(--primary)]" /><div><h2 className="font-bold text-[var(--foreground)]">Evidence notebook</h2><p className="text-xs text-[var(--muted-foreground)]">Capture what you actually did, found, measured or received.</p></div></div><form onSubmit={addEvidence} className="mt-5 grid gap-3 md:grid-cols-[1fr_180px]"><input required value={evidenceTitle} onChange={(e) => setEvidenceTitle(e.target.value)} placeholder="Evidence title" className="rounded-xl border border-[var(--card-border)] bg-[var(--surface-2)] px-3 py-3 text-sm outline-none focus:border-[var(--primary)]" /><select value={evidenceType} onChange={(e) => setEvidenceType(e.target.value as ProjectEvidenceType)} className="rounded-xl border border-[var(--card-border)] bg-[var(--surface-2)] px-3 py-3 text-sm outline-none">{evidenceTypes.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select><textarea required value={evidenceContent} onChange={(e) => setEvidenceContent(e.target.value)} rows={4} placeholder="Write your actual notes, findings, response, measurement, source details, etc." className="resize-y rounded-xl border border-[var(--card-border)] bg-[var(--surface-2)] px-3 py-3 text-sm outline-none focus:border-[var(--primary)] md:col-span-2" /><div className="md:col-span-2 flex justify-end"><button type="submit" className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-[var(--primary)] px-4 text-sm font-semibold text-[var(--primary-foreground)]"><Plus className="h-4 w-4" /> Save evidence</button></div></form><div className="mt-6 space-y-3">{stageEvidence.length === 0 ? <p className="rounded-xl border border-dashed border-[var(--card-border)] p-5 text-sm text-[var(--muted-foreground)]">No evidence captured for this stage yet. That's okay. Start with the first real thing you did.</p> : stageEvidence.map((item) => <article key={item.id} className="rounded-xl border border-[var(--card-border)] p-4"><div className="flex items-center justify-between gap-3"><h3 className="text-sm font-semibold text-[var(--foreground)]">{item.title}</h3><span className="rounded-md bg-[var(--primary-glow)] px-2 py-1 text-[10px] font-semibold text-[var(--primary)]">{item.type.replaceAll("_", " ")}</span></div><p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-[var(--muted-foreground)]">{item.content}</p></article>)}</div></section>
      <ProjectDocumentPanel project={currentProject} onSave={saveOutline} />
      <div className="mt-6"><ProjectRecoveryPanel ownerId={ownerId ?? ""} project={currentProject} onRestore={restoreProject} /></div>
    </div>
  );
}
