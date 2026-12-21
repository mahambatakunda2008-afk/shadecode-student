import type { StudySessionState, StudySpaceMode } from "./types";
import { deleteStudySession, getStudySession, saveStudySession } from "./store";

function requireOwner(ownerId: string): string {
  if (!ownerId?.trim()) throw new Error("StudySpace sessions require an exact owner ID");
  return ownerId.trim();
}

export function createStudySession(ownerId: string, workId: string, mode: StudySpaceMode, remainingMs?: number): StudySessionState {
  const now = new Date().toISOString();
  return { ownerId: requireOwner(ownerId), workId, mode, status: "active", startedAt: now, updatedAt: now, remainingMs };
}

export async function pauseStudySession(ownerId: string, session: StudySessionState): Promise<StudySessionState> {
  const owner = requireOwner(ownerId);
  if (session.ownerId !== owner) throw new Error("StudySpace session owner mismatch");
  const next = { ...session, ownerId: owner, status: "paused" as const, updatedAt: new Date().toISOString() };
  await saveStudySession(owner, next);
  return next;
}

export async function resumeStudySession(ownerId: string, workId: string): Promise<StudySessionState | undefined> {
  const owner = requireOwner(ownerId);
  const existing = await getStudySession(owner, workId);
  if (!existing || existing.status === "submitted" || existing.status === "synced") return existing;
  const next = { ...existing, ownerId: owner, status: "active" as const, updatedAt: new Date().toISOString() };
  await saveStudySession(owner, next);
  return next;
}

export async function completeStudySession(ownerId: string, workId: string): Promise<void> {
  const owner = requireOwner(ownerId);
  const existing = await getStudySession(owner, workId);
  if (!existing) return;
  await saveStudySession(owner, { ...existing, ownerId: owner, status: "submitted", updatedAt: new Date().toISOString() });
}

export { deleteStudySession, getStudySession, saveStudySession };
