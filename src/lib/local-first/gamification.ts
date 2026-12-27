import type { LocalRecord } from "./types";
import { localFirstStore } from "./store";

export interface LocalXpState {
  totalXp: number;
  level: number;
  updatedAt: string;
  appliedEventIds?: string[];
}

export interface LocalStreakState {
  current: number;
  longest: number;
  lastStudyDate: string | null;
  updatedAt: string;
}

export interface LocalAchievementState {
  achievementId: string;
  unlockedAt: string;
  progress?: number;
}

const xpId = (userId: string) => `xp:${userId}`;
const streakId = (userId: string) => `streak:${userId}`;
const achievementId = (userId: string, id: string) => `achievement:${userId}:${id}`;

function levelForXp(totalXp: number): number {
  return Math.max(1, Math.floor(totalXp / 100) + 1);
}

/** Pure reward calculation, shared by the IndexedDB writer and its replay tests. */
export function applyXpReward(current: LocalXpState | null, amount: number, idempotencyKey?: string, now = new Date()): LocalXpState {
  if (!Number.isFinite(amount) || amount <= 0) throw new Error("XP amount must be positive");
  if (idempotencyKey !== undefined && !idempotencyKey.trim()) throw new Error("XP idempotency key cannot be empty");

  const appliedEventIds = current?.appliedEventIds ?? [];
  if (idempotencyKey && appliedEventIds.includes(idempotencyKey)) return current!;

  const totalXp = Math.max(0, Math.floor((current?.totalXp ?? 0) + amount));
  const nextEventIds = idempotencyKey ? [...appliedEventIds, idempotencyKey].slice(-500) : appliedEventIds;
  return { totalXp, level: levelForXp(totalXp), updatedAt: now.toISOString(), appliedEventIds: nextEventIds };
}

export async function getXp(userId: string): Promise<LocalXpState | null> {
  const record = await localFirstStore.get<LocalXpState>(xpId(userId));
  return record?.userId === userId && !record.deletedAt ? record.payload : null;
}

/**
 * Local XP primitive. Supplying a stable event key makes retries/replays for
 * the same learner action idempotent on this device. Cross-device reward
 * authority and reconciliation remain a separate server contract.
 */
export async function awardXp(userId: string, amount: number, idempotencyKey?: string): Promise<LocalRecord<LocalXpState>> {
  if (!userId) throw new Error("XP requires an authenticated user");
  // Calculate against the record read inside IndexedDB's readwrite
  // transaction. Concurrent reward calls therefore build on one another
  // instead of racing through a separate get-then-upsert sequence.
  return localFirstStore.upsert({
    id: xpId(userId),
    entity: "xp",
    userId,
    payload: applyXpReward(null, amount, idempotencyKey),
    mergePayload: (existing) => {
      const current = existing as LocalXpState | null;
      return applyXpReward(current, amount, idempotencyKey);
    },
  });
}

export async function getStreak(userId: string): Promise<LocalStreakState | null> {
  const record = await localFirstStore.get<LocalStreakState>(streakId(userId));
  return record?.userId === userId && !record.deletedAt ? record.payload : null;
}

function utcDayKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function dayDistance(from: string, to: string): number {
  const left = Date.parse(`${from}T00:00:00Z`);
  const right = Date.parse(`${to}T00:00:00Z`);
  return Math.round((right - left) / 86400000);
}

export async function recordStudyDay(userId: string, date = new Date()): Promise<LocalRecord<LocalStreakState>> {
  if (!userId) throw new Error("Streak requires an authenticated user");
  const key = utcDayKey(date);
  const current = await getStreak(userId);
  if (current?.lastStudyDate === key) return (await localFirstStore.get<LocalStreakState>(streakId(userId)))!;
  const consecutive = current?.lastStudyDate ? dayDistance(current.lastStudyDate, key) === 1 : false;
  const nextCurrent = consecutive ? current!.current + 1 : 1;
  const longest = Math.max(current?.longest ?? 0, nextCurrent);
  return localFirstStore.upsert({ id: streakId(userId), entity: "streak", userId, payload: { current: nextCurrent, longest, lastStudyDate: key, updatedAt: new Date().toISOString() } });
}

export async function unlockAchievement(userId: string, id: string, progress?: number): Promise<LocalRecord<LocalAchievementState>> {
  if (!userId || !id) throw new Error("Achievement requires an authenticated user and ID");
  const existing = await localFirstStore.get<LocalAchievementState>(achievementId(userId, id));
  if (existing?.userId === userId && !existing.deletedAt) return existing;
  return localFirstStore.upsert({ id: achievementId(userId, id), entity: "achievement", userId, payload: { achievementId: id, unlockedAt: new Date().toISOString(), ...(progress === undefined ? {} : { progress }) } });
}
