import { localWorkspaceStore, type LocalWorkspaceStore, type LocalWorkspaceRecord } from "./workspaceStore";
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

export const LEARN_DRAFT_ID = "learn:last-request";
export const LEGACY_LEARN_DRAFT_KEY = "shadecode:learn:last-request";

function browserStorage(): DraftStorage | null {
  if (typeof window === "undefined") return null;
  try { return window.localStorage; } catch { return null; }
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
): Promise<LearnDraft | null> {
  try {
    const record = await store.get<LearnDraftJson>(LEARN_DRAFT_ID);
    if (record && record.entity === "learn-draft" && isLearnDraft(record.payload)) return normalizeLearnDraft(record.payload);
  } catch {
    // OPFS can be unavailable or busy. The compatibility copy remains readable.
  }

  try {
    const raw = storage?.getItem(LEGACY_LEARN_DRAFT_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isLearnDraft(parsed)) return null;
    const draft = normalizeLearnDraft(parsed);
    // Additive, idempotent promotion. Keep the legacy copy for rollback/recovery.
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
): Promise<"workspace" | "fallback"> {
  const draft: LearnDraft = { ...input, updatedAt: Date.now() };
  // Write the small recovery copy first so a slow worker never blocks Generate.
  try { storage?.setItem(LEGACY_LEARN_DRAFT_KEY, JSON.stringify(draft)); } catch {}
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
