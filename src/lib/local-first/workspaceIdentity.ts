const WORKSPACES_KEY = "shadecode:local-workspaces:v1";
const ACTIVE_WORKSPACE_KEY = "shadecode:active-workspace-id";

export interface LocalWorkspaceDescriptor {
  id: string;
  label: string;
  createdAt: number;
  updatedAt: number;
}

function storage(): Storage | null {
  if (typeof window === "undefined") return null;
  try { return window.localStorage; } catch { return null; }
}

function createId(): string {
  return `workspace:${typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`}`;
}

function readRegistry(store: Storage): LocalWorkspaceDescriptor[] {
  try {
    const parsed: unknown = JSON.parse(store.getItem(WORKSPACES_KEY) ?? "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is LocalWorkspaceDescriptor =>
      Boolean(item && typeof item === "object"
        && typeof item.id === "string" && item.id.startsWith("workspace:")
        && typeof item.label === "string"
        && typeof item.createdAt === "number"
        && typeof item.updatedAt === "number"),
    );
  } catch {
    return [];
  }
}

function writeRegistry(store: Storage, workspaces: LocalWorkspaceDescriptor[]): void {
  store.setItem(WORKSPACES_KEY, JSON.stringify(workspaces));
}

/**
 * Local workspace identity is independent of device and remote account identity.
 * This registry stores only workspace labels and timestamps, never learner data.
 */
export function listLocalWorkspaces(): LocalWorkspaceDescriptor[] {
  const store = storage();
  return store ? readRegistry(store) : [];
}

export function createLocalWorkspace(label = "Learner workspace"): LocalWorkspaceDescriptor {
  const store = storage();
  if (!store) throw new Error("Local workspace storage is unavailable.");
  const now = Date.now();
  const workspace = { id: createId(), label: label.trim() || "Learner workspace", createdAt: now, updatedAt: now };
  const workspaces = readRegistry(store);
  writeRegistry(store, [...workspaces, workspace]);
  if (!store.getItem(ACTIVE_WORKSPACE_KEY)) store.setItem(ACTIVE_WORKSPACE_KEY, workspace.id);
  return workspace;
}

/** Returns the selected local workspace, creating a guest workspace if needed. */
export function getActiveWorkspaceId(): string | null {
  const store = storage();
  if (!store) return null;
  const workspaces = readRegistry(store);
  const selected = store.getItem(ACTIVE_WORKSPACE_KEY);
  if (selected && workspaces.some((workspace) => workspace.id === selected)) return selected;
  if (workspaces.length) {
    store.setItem(ACTIVE_WORKSPACE_KEY, workspaces[0].id);
    return workspaces[0].id;
  }
  return createLocalWorkspace().id;
}

export function setActiveWorkspaceId(workspaceId: string): void {
  const store = storage();
  if (!store) throw new Error("Local workspace storage is unavailable.");
  if (!readRegistry(store).some((workspace) => workspace.id === workspaceId)) {
    throw new Error("The selected local workspace does not exist on this device.");
  }
  store.setItem(ACTIVE_WORKSPACE_KEY, workspaceId);
}

export function updateLocalWorkspaceLabel(workspaceId: string, label: string): void {
  const store = storage();
  if (!store) throw new Error("Local workspace storage is unavailable.");
  const normalizedLabel = label.trim().slice(0, 80);
  if (!normalizedLabel) throw new Error("Workspace label cannot be empty.");
  const workspaces = readRegistry(store);
  const index = workspaces.findIndex((workspace) => workspace.id === workspaceId);
  if (index < 0) throw new Error("The local workspace does not exist on this device.");
  const updated = [...workspaces];
  updated[index] = { ...updated[index], label: normalizedLabel, updatedAt: Date.now() };
  writeRegistry(store, updated);
}
