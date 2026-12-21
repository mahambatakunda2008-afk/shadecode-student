import { DEFAULT_PROJECT_REQUIREMENTS, ProjectRequirements, StudentProject, ZIMBABWE_SBA_PROJECT_STAGES } from "./types";
import { atomicallySaveProject, atomicallyDeleteProject, listOwnedProjects } from "./localProjectRepository";
import { createProjectSnapshot } from "./recovery";
import { queueProjectDelete, queueProjectUpsert } from "./sharedSync";
import { buildProjectWorkPlan } from "./workPlanBuilder";
import { withAccountDataWriteLock, isAccountErasurePending } from "@/lib/offline/accountWriteBarrier";

const STORAGE_PREFIX = "shadecode:project-studio:v2:";
const LEGACY_STORAGE_KEY = "shadecode-project-studio-v1";

function requireOwner(ownerId: string): void {
  if (!ownerId || ownerId.trim() !== ownerId) throw new Error("Project Studio requires an exact owner ID");
}
function storageKey(ownerId: string): string { return `${STORAGE_PREFIX}${ownerId}`; }

export function hasLegacyUnownedProjects(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const raw = window.localStorage.getItem(LEGACY_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) && parsed.length > 0;
  } catch { return false; }
}

export function clearProjectStudioCache(ownerId: string): boolean {
  requireOwner(ownerId);
  if (typeof window === "undefined") return true;
  window.localStorage.removeItem(storageKey(ownerId));
  return window.localStorage.getItem(storageKey(ownerId)) === null;
}

function readOwnedCache(ownerId: string): StudentProject[] {
  if (typeof window === "undefined") return [];
  try {
    if (isAccountErasurePending(ownerId)) return [];
    const raw = window.localStorage.getItem(storageKey(ownerId));
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((project): project is StudentProject =>
      Boolean(project && typeof project === "object" && project.ownerId === ownerId));
  } catch { return []; }
}
async function writeOwnedCache(ownerId: string, projects: StudentProject[]): Promise<void> {
  if (typeof window === "undefined") return;
  const safe = projects.map((project) => {
    if (project.ownerId && project.ownerId !== ownerId) throw new Error("Project owner does not match active account");
    return { ...project, ownerId };
  });
  await withAccountDataWriteLock(ownerId, async () => { window.localStorage.setItem(storageKey(ownerId), JSON.stringify(safe)); });
}

/**
 * The old unscoped key is intentionally not imported here. Its records have no
 * owner metadata, so assigning them to whichever account logs in first is unsafe.
 */
export function loadProjects(ownerId: string): StudentProject[] {
  requireOwner(ownerId);
  return readOwnedCache(ownerId);
}

export async function loadProjectsLocalFirst(ownerId: string): Promise<StudentProject[]> {
  requireOwner(ownerId);
  const owned = await listOwnedProjects(ownerId);
  if (owned.length) {
    await writeOwnedCache(ownerId, owned);
    return owned;
  }
  return readOwnedCache(ownerId);
}

export function saveProjects(projects: StudentProject[], ownerId: string): Promise<void> {
  return saveProjectsLocal(projects, ownerId);
}

export async function saveProjectsLocal(projects: StudentProject[], ownerId: string): Promise<void> {
  requireOwner(ownerId);
  const ownedProjects = projects.map((project) => {
    if (project.ownerId && project.ownerId !== ownerId) throw new Error("Project owner does not match active account");
    return { ...project, ownerId };
  });
  for (const project of ownedProjects) {
    await createProjectSnapshot(ownerId, project, "autosave");
    await atomicallySaveProject(ownerId, project);
    await queueProjectUpsert(ownerId, project);
  }
  await writeOwnedCache(ownerId, ownedProjects);
}

export async function deleteProjectLocal(ownerId: string, project: StudentProject): Promise<void> {
  requireOwner(ownerId);
  if (project.ownerId !== ownerId) throw new Error("Project owner does not match active account");
  await createProjectSnapshot(ownerId, project, "before-delete");
  await atomicallyDeleteProject(ownerId, project.id);
  const remaining = (await listOwnedProjects(ownerId)).filter((item) => item.id !== project.id);
  await writeOwnedCache(ownerId, remaining);
  await queueProjectDelete(ownerId, project.id);
}

export function createProject(input: {
  ownerId: string;
  title: string;
  subject: string;
  board: string;
  academicStage: StudentProject["academicStage"];
  gradeOrForm?: string;
  brief?: string;
  dueDate?: string;
  requirements?: Partial<ProjectRequirements>;
}): StudentProject {
  requireOwner(input.ownerId);
  const now = new Date().toISOString();
  const id = typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2, 14)}`;
  const requirements: ProjectRequirements = { ...DEFAULT_PROJECT_REQUIREMENTS, ...(input.requirements ?? {}) };
  const project: StudentProject = {
    ownerId: input.ownerId,
    id,
    title: input.title.trim() || "Untitled project",
    subject: input.subject.trim() || "General",
    board: input.board.trim() || "Not specified",
    academicStage: input.academicStage,
    gradeOrForm: input.gradeOrForm?.trim() || undefined,
    brief: input.brief?.trim() || undefined,
    requirements,
    status: "planning",
    currentStageId: ZIMBABWE_SBA_PROJECT_STAGES[0].id,
    stages: ZIMBABWE_SBA_PROJECT_STAGES,
    evidence: [],
    outline: undefined,
    createdAt: now,
    updatedAt: now,
  };
  project.workPlan = buildProjectWorkPlan(project.subject, requirements, now);
  return project;
}

/** Compatibility entry point retained for the existing Project Studio pages. */
export function buildInitialWorkPlan(project: StudentProject): StudentProject["workPlan"] {
  return buildProjectWorkPlan(project.subject, project.requirements ?? DEFAULT_PROJECT_REQUIREMENTS);
}

/** Rebuilds the production plan after a learner edits the project requirements. */
export function rebuildProjectWorkPlan(project: StudentProject): StudentProject {
  const requirements = project.requirements ?? DEFAULT_PROJECT_REQUIREMENTS;
  return {
    ...project,
    requirements,
    workPlan: buildProjectWorkPlan(project.subject, requirements),
    updatedAt: new Date().toISOString(),
  };
}
