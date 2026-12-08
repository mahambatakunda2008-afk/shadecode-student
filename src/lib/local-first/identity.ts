const USER_ID_KEY = "shadecode:active-user-id";

export function rememberActiveUser(userId: string): void {
  if (typeof window === "undefined") return;
  try { localStorage.setItem(USER_ID_KEY, userId); } catch {}
}

export function getRememberedUserId(): string | null {
  if (typeof window === "undefined") return null;
  try { return localStorage.getItem(USER_ID_KEY); } catch { return null; }
}

export function clearRememberedUser(): void {
  if (typeof window === "undefined") return;
  try { localStorage.removeItem(USER_ID_KEY); } catch {}
}

const DEVICE_LEARNER_KEY = "shadecode:device-learner-id";

/**
 * Stable local workspace identity. It is never a Supabase identity and must
 * never be sent to a server as proof of account ownership.
 */
export function getLocalLearnerId(): string | null {
  if (typeof window === "undefined") return null;
  const remembered = getRememberedUserId();
  if (remembered) return remembered;
  try {
    const existing = localStorage.getItem(DEVICE_LEARNER_KEY);
    if (existing) return existing;
    const id = `device:${typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`}`;
    localStorage.setItem(DEVICE_LEARNER_KEY, id);
    return id;
  } catch {
    return null;
  }
}
