import { localWorkspaceStore, type LocalWorkspaceStore, type LocalWorkspaceRecord } from "./workspaceStore";
import { getActiveWorkspaceId, listLocalWorkspaces } from "./workspaceIdentity";
import type { WorkspaceJson } from "../storage/sqliteWorkspace";

export type LearnDraftMode = "guided" | "standard" | "challenge";
export type LearnDraftInput = { subject: string; topic: string; mode: LearnDraftMode };
export type LearnDraft = {
  subject: string;
  topic: string;
  mode: LearnDraftMode;
  updatedAt: number;
  [key: string]: WorkspaceJson;
};
type LearnDraftJson = LearnDraft;
type DraftStore = Pick<LocalWorkspaceStore, "get" | "put">;
interface DraftStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}
export interface LearnDraftScope {
  workspaceId: string;
  workspaceCount: number;
}

export const LEARN_DRAFT_ID = "learn:last-request";
export const LEGACY_LEARN_DRAFT_KEY = "shadecode:learn:last-request";

function browserStorage(): DraftStorage | null {
  if (typeof window === "undefined") return null;
  try { return window.localStorage; } catch { return null; }
}

function resolveWorkspaceScope(): LearnDraftScope | null {
  try {
    const workspaceId = getActiveWorkspaceId();
    return workspaceId ? { workspaceId, workspaceCount: listLocalWorkspaces().length } : null;
  } catch {
    return null;
  }
}

function scopedFallbackKey(scope: LearnDraftScope): string {
  return `${LEGACY_LEARN_DRAFT_KEY}:${scope.workspaceId}`;
}

type DraftShape = { subject: string; topic: string; mode: LearnDraftMode; updatedAt?: number };

function isLearnDraft(value: unknown): value is DraftShape {
  if (!value || typeof value !== "object") return false;
  const draft = value as Record<string, unknown>;
  return typeof draft.subject === "string"
    && typeof draft.topic === "string"
    && (draft.mode === "guided" || draft.mode === "standard" || draft.mode === "challenge");
}

function normalizeLearnDraft(value: DraftShape): LearnDraft {
  return {
    subject: value.subject,
    topic: value.topic,
    mode: value.mode,
    updatedAt: typeof value.updatedAt === "number" ? value.updatedAt : Date.now(),
  };
}

export async function readLearnDraft(
  store: DraftStore = localWorkspaceStore,
  storage: DraftStorage | null = browserStorage(),
  scope: LearnDraftScope | null = resolveWorkspaceScope(),
): Promise<LearnDraft | null> {
  try {
    const record = await store.get<LearnDraftJson>(LEARN_DRAFT_ID);
    if (record && record.entity === "learn-draft" && isLearnDraft(record.payload)) return normalizeLearnDraft(record.payload);
  } catch {
    // OPFS can be unavailable or busy. The workspace-scoped fallback remains readable.
  }

  if (!scope || !storage) return null;
  try {
    const scopedRaw = storage.getItem(scopedFallbackKey(scope));
    if (scopedRaw) {
      const scopedDraft: unknown = JSON.parse(scopedRaw);
      if (isLearnDraft(scopedDraft)) return normalizeLearnDraft(scopedDraft);
    }

    // The old key had no owner. It is safe to promote only when this device
    // has exactly one workspace. With multiple learners, never guess its owner.
    if (scope.workspaceCount !== 1) return null;
    const legacyRaw = storage.getItem(LEGACY_LEARN_DRAFT_KEY);
    if (!legacyRaw) return null;
    const legacyDraft: unknown = JSON.parse(legacyRaw);
    if (!isLearnDraft(legacyDraft)) return null;
    const draft = normalizeLearnDraft(legacyDraft);
    storage.setItem(scopedFallbackKey(scope), JSON.stringify(draft));
    // Additive, idempotent promotion. Keep the legacy source for rollback.
    void store.put({
      id: LEARN_DRAFT_ID,
      entity: "learn-draft",
      payload: draft,
    } satisfies LocalWorkspaceRecord<LearnDraftJson>).catch(() => undefined);
    return draft;
  } catch {
    return null;
  }
}

export async function saveLearnDraft(
  input: LearnDraftInput,
  store: DraftStore = localWorkspaceStore,
  storage: DraftStorage | null = browserStorage(),
  scope: LearnDraftScope | null = resolveWorkspaceScope(),
): Promise<"workspace" | "fallback"> {
  const draft: LearnDraft = { ...input, updatedAt: Date.now() };
  // Keep a per-workspace fallback first so a slow worker never blocks Generate.
  try {
    if (scope && storage) {
      storage.setItem(scopedFallbackKey(scope), JSON.stringify(draft));
      // Preserve rollback compatibility only while there is one unambiguous workspace.
      if (scope.workspaceCount === 1) storage.setItem(LEGACY_LEARN_DRAFT_KEY, JSON.stringify(draft));
    }
  } catch {}
  try {
    await store.put({
      id: LEARN_DRAFT_ID,
      entity: "learn-draft",
      payload: draft,
    } satisfies LocalWorkspaceRecord<LearnDraftJson>);
    return "workspace";
  } catch {
    return "fallback";
  }
}
