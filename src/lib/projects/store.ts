import { DEFAULT_PROJECT_REQUIREMENTS, ProjectRequirements, StudentProject, ZIMBABWE_SBA_PROJECT_STAGES } from "./types";
import { getLocalRecord, putLocalRecord } from "../offline/indexedDb";
import { atomicallySaveProject, atomicallyDeleteProject } from "./localProjectRepository";
import { createProjectSnapshot } from "./recovery";
import { queueProjectDelete, queueProjectUpsert } from "./sharedSync";
import { buildProjectWorkPlan } from "./workPlanBuilder";

const ENTITY = "student-project";
const collectionId = (userId: string) => `${ENTITY}:collection:${userId}`;

export async function loadProjectsLocalFirst(userId: string): Promise<StudentProject[]> {
  if (!userId) return [];
  const record = await getLocalRecord(collectionId(userId));
  if (!record?.value || !Array.isArray(record.value)) return [];
  return (record.value as StudentProject[]).filter((project) => project.ownerUserId === userId);
}

export async function saveProjectsLocal(projects: StudentProject[], userId: string): Promise<void> {
  if (!userId) throw new Error("Saving projects requires an authenticated owner");
  if (projects.some((project) => project.ownerUserId !== userId)) {
    throw new Error("Project owner does not match the active account");
  }
  for (const project of projects) {
    await createProjectSnapshot(project, "autosave");
    await atomicallySaveProject(project);
    await queueProjectUpsert(project);
  }
  await putLocalRecord({ id: collectionId(userId), entity: ENTITY, value: projects, updatedAt: Date.now(), userId });
}

export async function deleteProjectLocal(project: StudentProject, userId: string): Promise<void> {
  if (!userId || project.ownerUserId !== userId) throw new Error("Project owner does not match the active account");
  await createProjectSnapshot(project, "before-delete");
  await atomicallyDeleteProject(project.id, userId);
  const remaining = (await loadProjectsLocalFirst(userId)).filter((item) => item.id !== project.id);
  await putLocalRecord({ id: collectionId(userId), entity: ENTITY, value: remaining, updatedAt: Date.now(), userId });
  await queueProjectDelete(project.id, userId);
}

export function createProject(input: {
  ownerUserId: string;
  title: string;
  subject: string;
  board: string;
  academicStage: StudentProject["academicStage"];
  gradeOrForm?: string;
  brief?: string;
  dueDate?: string;
  requirements?: Partial<ProjectRequirements>;
}): StudentProject {
  const now = new Date().toISOString();
  const id = typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2, 14)}`;
  const requirements: ProjectRequirements = { ...DEFAULT_PROJECT_REQUIREMENTS, ...(input.requirements ?? {}) };
  if (!input.ownerUserId) throw new Error("Creating a project requires an authenticated owner");
  const project: StudentProject = {
    id,
    ownerUserId: input.ownerUserId,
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
