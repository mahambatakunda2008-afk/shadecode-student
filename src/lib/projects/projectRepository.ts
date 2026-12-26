import { deleteLocalRecordIfOwned, getLocalRecordForOwner, putLocalRecord, type LocalRecord } from "../offline/indexedDb";
import type { StudentProject } from "./types";

const ENTITY = "student-project";
const key = (projectId: string) => `${ENTITY}:${projectId}`;

function requireOwner(ownerId: string): void {
  if (!ownerId || ownerId.trim() !== ownerId) throw new Error("Project repository requires an exact owner ID");
}

export async function saveProjectLocally(ownerId: string, project: StudentProject): Promise<void> {
  requireOwner(ownerId);
  if (project.ownerId && project.ownerId !== ownerId) throw new Error("Project owner does not match repository owner");
  const record: LocalRecord = {
    id: key(project.id),
    entity: ENTITY,
    ownerId,
    value: { ...project, ownerId },
    updatedAt: Date.now(),
  };
  await putLocalRecord(record);
}

export async function getProjectLocally(ownerId: string, projectId: string): Promise<StudentProject | null> {
  requireOwner(ownerId);
  const record = await getLocalRecordForOwner(key(projectId), ownerId);
  return (record?.value as StudentProject | undefined) ?? null;
}

export async function deleteProjectLocally(ownerId: string, projectId: string): Promise<void> {
  requireOwner(ownerId);
  await deleteLocalRecordIfOwned(key(projectId), ownerId);
}
