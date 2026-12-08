import { getRememberedUserId } from "@/lib/local-first/identity";

export interface ResolvedUser {
  id: string;
  email: string | null;
  /** "session" = confirmed by Supabase; "remembered" = device-local learner identity when no usable session is available. Remembered identity never authorizes cloud requests. */
  source: "session" | "remembered";
}

interface AuthLike {
  auth: { getSession: () => PromiseLike<{ data: { session: { user: { id: string; email?: string | null } } | null }; error?: unknown }> };
}

const SESSION_TIMEOUT_MS = 2_000;

async function withTimeout<T>(promise: PromiseLike<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([promise, new Promise<T>((_, reject) => { timer = setTimeout(() => reject(new Error("timeout")), ms); })]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Who is using the app, without a network round-trip.
 * `supabase.auth.getUser()` always calls the server, so offline it fails and screens mistake that for "signed out"
 * and redirect to /auth/login (a blank page offline). This reads the stored session instead and, when the network is
 * unavailable or a session has expired, falls back to the learner remembered on this device. A missing
 * session does not erase local access; explicit sign-out clears the remembered identity.
 * The remembered id is only used to open local data and the screen shell; server data stays protected by RLS.
 */
export async function resolveUser(
  supabase: AuthLike,
  deps: { online?: boolean; remembered?: string | null; timeoutMs?: number } = {},
): Promise<ResolvedUser | null> {
  const online = deps.online ?? (typeof navigator === "undefined" ? true : navigator.onLine);
  const remembered = deps.remembered !== undefined ? deps.remembered : getRememberedUserId();
  const fallback = (): ResolvedUser | null => (remembered ? { id: remembered, email: null, source: "remembered" } : null);

  if (!online) return fallback();
  try {
    const { data } = await withTimeout(supabase.auth.getSession(), deps.timeoutMs ?? SESSION_TIMEOUT_MS);
    const user = data?.session?.user;
    if (user?.id) return { id: user.id, email: user.email ?? null, source: "session" };
    // A missing session does not invalidate the learner's device-local
    // workspace. Explicit sign-out is handled by the auth state listener, which
    // clears the remembered identity; a stale/missing session does not.
    return fallback();
  } catch {
    return fallback();
  }
}
