"use client";

import { createContext, useContext, useEffect, useState, useCallback, useMemo, type ReactNode } from "react";
import { createBrowserClient } from "@supabase/ssr";
import type { User } from "@supabase/supabase-js";
import { offlineSync } from "@/lib/offline/sync";
import { getLocalLearnerId, getRememberedUserId, rememberActiveUser, clearRememberedUser } from "@/lib/local-first/identity";
import { handoffDeviceWorkspaceToAccount } from "@/lib/local-first/deviceWorkspaceHandoff";
import { offlineStorage } from "@/lib/offline/storage";
import { isComputerScienceCurriculumSubject } from "@/lib/academic/code-lab";
import type { StudyLevel } from "@/types";

export interface UserProfile { id: string; full_name: string | null; first_name: string | null; email: string | null; avatar_url: string | null; level: number; xp: number; xp_to_next_level: number; streak: number; weekly_xp: number; focus_minutes_today: number; avg_score: number | null; streak_message: string | null; created_at: string; updated_at: string; study_level: StudyLevel | null; education_stage?: string | null; subjects: string[] | null; curriculum_subjects: unknown[] | null; daily_goal_minutes: number | null; study_style: "structured" | "flexible" | null; }
export interface UserContextValue { user: User | null; profile: UserProfile | null; loading: boolean; refreshProfile: () => Promise<void>; }

const PROFILE_CACHE_PREFIX = "shadecode:profile:";
const AUTH_BOOT_TIMEOUT_MS = 2_000;
const PROFILE_FETCH_TIMEOUT_MS = 4_000;
const UserContext = createContext<UserContextValue>({ user: null, profile: null, loading: true, refreshProfile: async () => {} });

function readCachedProfile(userId: string): UserProfile | null { if (typeof window === "undefined") return null; try { const raw = localStorage.getItem(`${PROFILE_CACHE_PREFIX}${userId}`); return raw ? JSON.parse(raw) as UserProfile : null; } catch { return null; } }
function cacheProfile(profile: UserProfile): void { try { localStorage.setItem(`${PROFILE_CACHE_PREFIX}${profile.id}`, JSON.stringify(profile)); } catch {} }
function prioritizeComputerScience(profile: UserProfile): UserProfile {
  if (!Array.isArray(profile.curriculum_subjects)) return profile;
  const subjects = [...profile.curriculum_subjects];
  subjects.sort((a, b) => Number(isComputerScienceCurriculumSubject(b)) - Number(isComputerScienceCurriculumSubject(a)));
  return { ...profile, curriculum_subjects: subjects };
}
async function withTimeout<T>(promise: PromiseLike<T>, ms: number): Promise<T> { let timer: ReturnType<typeof setTimeout> | undefined; try { return await Promise.race([promise, new Promise<T>((_, reject) => { timer = setTimeout(() => reject(new Error("Timed out")), ms); })]); } finally { if (timer) clearTimeout(timer); } }

/** Private HTML and RSC caches are URL-keyed, so clear them whenever the active account changes. */
function clearPrivateRouteCaches(): void {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
  const message = { type: "CLEAR_APP_CACHE" };
  const controller = navigator.serviceWorker.controller;
  controller?.postMessage(message);
  void navigator.serviceWorker.getRegistration().then((registration) => {
    const active = registration?.active;
    if (active && active !== controller) active.postMessage(message);
  }).catch(() => { /* No active worker: nothing to clear. */ });
}

export function UserProvider({ children }: { children: ReactNode }) {
  const supabase = useMemo(() => createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!), []);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchProfile = useCallback(async (userId: string) => {
    const cached = readCachedProfile(userId); if (cached) setProfile(prioritizeComputerScience(cached));
    if (!navigator.onLine) return;
    try { const result = await withTimeout(supabase.from("profiles").select(`id, full_name, first_name, email, avatar_url, level, xp, xp_to_next_level, streak, weekly_xp, focus_minutes_today, avg_score, streak_message, created_at, updated_at, study_level, education_stage, subjects, curriculum_subjects, daily_goal_minutes, study_style`).eq("id", userId).single(), PROFILE_FETCH_TIMEOUT_MS); if (!result.error && result.data) { const next = prioritizeComputerScience(result.data as UserProfile); cacheProfile(next); setProfile(next); } } catch { /* device state remains authoritative */ }
  }, [supabase]);

  const refreshProfile = useCallback(async () => { if (user) await fetchProfile(user.id); }, [user, fetchProfile]);

  useEffect(() => {
    let mounted = true;

    const restoreDeviceIdentity = () => {
      const remembered = getRememberedUserId();
      if (!remembered) return;
      const cached = readCachedProfile(remembered);
      if (cached) setProfile(prioritizeComputerScience(cached));
      // This is a local identity for opening this learner's device data only.
      // It is not an authenticated Supabase session and must never authorize server requests.
      setUser({
        id: remembered,
        email: cached?.email ?? undefined,
        app_metadata: {},
        user_metadata: {},
        aud: "authenticated",
        created_at: cached?.created_at ?? new Date(0).toISOString(),
      } as User);
    };

    const activateVerifiedSession = async (currentUser: User) => {
      const previousUserId = getRememberedUserId();
      if (previousUserId && previousUserId !== currentUser.id) clearPrivateRouteCaches();

      let handoffComplete = true;
      if (!previousUserId) {
        const deviceWorkspaceId = getLocalLearnerId();
        if (deviceWorkspaceId?.startsWith("device:")) {
          try {
            await handoffDeviceWorkspaceToAccount(deviceWorkspaceId, currentUser.id);
          } catch {
            // Keep the device identity active if any local lane cannot be copied.
            // The original data remains intact and a later verified refresh retries.
            handoffComplete = false;
          }
        }
      }

      if (!mounted) return;
      if (handoffComplete) rememberActiveUser(currentUser.id);
      setUser(currentUser);
      const cached = readCachedProfile(currentUser.id);
      setProfile(cached ? prioritizeComputerScience(cached) : null);
      void fetchProfile(currentUser.id);
    };

    const initAuth = async () => {
      try {
        if (!navigator.onLine) {
          restoreDeviceIdentity();
          return;
        }
        try {
          const { data: { session }, error } = await withTimeout(supabase.auth.getSession(), AUTH_BOOT_TIMEOUT_MS);
          if (!mounted) return;
          if (!session && error) { restoreDeviceIdentity(); return; }
          const currentUser = session?.user ?? null;
          const previousUserId = getRememberedUserId();
          if (!currentUser) {
            // A missing session is not an instruction to erase this learner's
            // local workspace. Explicit sign-out is handled by SIGNED_OUT below.
            if (previousUserId) {
              restoreDeviceIdentity();
              return;
            }
            clearPrivateRouteCaches();
            setUser(null);
            setProfile(null);
            return;
          }
          await activateVerifiedSession(currentUser);
        } catch {
          // A failed refresh or weak connection must not discard the device identity.
          if (mounted) restoreDeviceIdentity();
        }
      } finally {
        // Protected routes must wait until the first session check settles.
        // Releasing loading before getSession() resolves can redirect a returning
        // learner to login and then dashboard during a reconnect/reload.
        if (mounted) setLoading(false);
      }
    };

    if (navigator.onLine) {
      const remembered = getRememberedUserId();
      const cached = remembered ? readCachedProfile(remembered) : null;
      if (cached) setProfile(prioritizeComputerScience(cached));
    } else {
      restoreDeviceIdentity();
    }
    void initAuth();

    // Keep the app able to promote its local identity back to a verified session
    // when connectivity returns, even if it was launched in airplane mode.
    const handleOnline = () => { void initAuth(); };
    window.addEventListener("online", handleOnline);
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (!mounted) return;
      if (event === "SIGNED_OUT") {
        clearPrivateRouteCaches();
        clearRememberedUser();
        offlineSync.stopAutoSync();
        setUser(null);
        setProfile(null);
        return;
      }
      if (!session) return;
      if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED") {
        void activateVerifiedSession(session.user);
      }
    });

    return () => {
      mounted = false;
      window.removeEventListener("online", handleOnline);
      offlineSync.stopAutoSync();
      subscription.unsubscribe();
    };
  }, [supabase, fetchProfile]);

  useEffect(() => { if (!user) return; const timer = window.setTimeout(() => { void offlineSync.startAutoSync(); void offlineSync.syncAll(); }, 1500); return () => { window.clearTimeout(timer); offlineSync.stopAutoSync(); }; }, [user]);
  useEffect(() => { if (!user) return; const handleOnline = () => void fetchProfile(user.id); window.addEventListener("online", handleOnline); return () => window.removeEventListener("online", handleOnline); }, [user, fetchProfile]);
  void offlineStorage;
  return <UserContext.Provider value={{ user, profile, loading, refreshProfile }}>{children}</UserContext.Provider>;
}
export function useUser(): UserContextValue { return useContext(UserContext); }
