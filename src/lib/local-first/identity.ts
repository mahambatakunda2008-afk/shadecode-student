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

    // Device-scoped identifiers are not authentication credentials, but they
    // still must not rely on predictable pseudo-random values. If secure
    // randomness is unavailable, do not create or persist a new identity.
    const webCrypto = globalThis.crypto;
    if (
      !webCrypto ||
      (typeof webCrypto.randomUUID !== "function" && typeof webCrypto.getRandomValues !== "function")
    ) return null;

    let id: string;
    if (typeof webCrypto.randomUUID === "function") {
      id = `device:${webCrypto.randomUUID()}`;
    } else {
      const bytes = new Uint8Array(16);
      webCrypto.getRandomValues(bytes);
      const randomHex = Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
      id = `device:${randomHex}`;
    }

    localStorage.setItem(DEVICE_LEARNER_KEY, id);
    return id;
  } catch {
    return null;
  }
}
