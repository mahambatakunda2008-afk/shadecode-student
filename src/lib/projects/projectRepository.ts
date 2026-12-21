import { deleteLocalRecord, getLocalRecord, putLocalRecord, type LocalRecord } from "../offline/indexedDb";
import type { StudentProject } from "./types";

const ENTITY = "student-project";
const key = (projectId: string) => `${ENTITY}:${projectId}`;

export async function saveProjectLocally(project: StudentProject): Promise<void> {
  if (!project.ownerUserId) throw new Error("Saving a project requires an exact owner ID");
  const record: LocalRecord = {
    id: key(project.id),
    entity: ENTITY,
    value: project,
    updatedAt: Date.now(),
    userId: project.ownerUserId,
  };
  await putLocalRecord(record);
}

export async function getProjectLocally(projectId: string, userId?: string): Promise<StudentProject | null> {
  if (!projectId || !userId) return null;
  const record = await getLocalRecord(key(projectId));
  if (record?.userId !== userId) return null;
  const project = record.value as StudentProject | undefined;
  return project?.ownerUserId === userId ? project : null;
}

export async function deleteProjectLocally(projectId: string, userId?: string): Promise<void> {
  if (!projectId || !userId) return;
  const current = await getProjectLocally(projectId, userId);
  if (current) await deleteLocalRecord(key(projectId));
}
