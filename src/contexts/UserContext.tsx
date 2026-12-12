"use client";

import { createContext, useContext, useEffect, useState, useCallback, useMemo, type ReactNode } from "react";
import { createBrowserClient } from "@supabase/ssr";
import type { User } from "@supabase/supabase-js";
import { offlineSync } from "@/lib/offline/sync";
import { getRememberedUserId, getLocalLearnerId, rememberActiveUser, clearRememberedUser } from "@/lib/local-first/identity";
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
  const supabase = useMemo(() => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    return url && anonKey ? createBrowserClient(url, anonKey) : null;
  }, []);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchProfile = useCallback(async (userId: string, authUser?: User) => {
    const cached = readCachedProfile(userId); if (cached) setProfile(prioritizeComputerScience(cached));
    if (!supabase || !navigator.onLine) return;
    try {
      // Keep this projection aligned with the live public.profiles schema.
      // Legacy UI-only fields are derived locally instead of requesting columns
      // that do not exist in production.
      const result = await withTimeout(
        supabase.from("profiles")
          .select("id, username, display_name, level, xp, streak, weekly_xp, created_at, study_level, education_stage, subjects, curriculum_subjects, daily_goal_minutes, study_style")
          .eq("id", userId)
          .maybeSingle(),
        PROFILE_FETCH_TIMEOUT_MS,
      );
      if (result.error || !result.data) return;
      const row = result.data;
      const displayName = typeof row.display_name === "string" && row.display_name.trim()
        ? row.display_name
        : typeof row.username === "string" ? row.username : null;
      const xp = Number(row.xp ?? 0);
      const level = Number(row.level ?? 1);
      const createdAt = typeof row.created_at === "string" ? row.created_at : new Date().toISOString();
      const next: UserProfile = {
        id: userId,
        full_name: displayName,
        first_name: displayName?.trim().split(/\s+/)[0] ?? null,
        email: authUser?.email ?? cached?.email ?? null,
        avatar_url: typeof authUser?.user_metadata?.avatar_url === "string"
          ? authUser.user_metadata.avatar_url
          : typeof authUser?.user_metadata?.picture === "string"
            ? authUser.user_metadata.picture
            : cached?.avatar_url ?? null,
        level,
        xp,
        xp_to_next_level: Math.max(0, level * 100 - xp),
        streak: Number(row.streak ?? 0),
        weekly_xp: Number(row.weekly_xp ?? 0),
        focus_minutes_today: cached?.focus_minutes_today ?? 0,
        avg_score: cached?.avg_score ?? null,
        streak_message: cached?.streak_message ?? null,
        created_at: createdAt,
        updated_at: createdAt,
        study_level: (row.study_level ?? null) as StudyLevel | null,
        education_stage: typeof row.education_stage === "string" ? row.education_stage : null,
        subjects: Array.isArray(row.subjects) ? row.subjects as string[] : null,
        curriculum_subjects: Array.isArray(row.curriculum_subjects) ? row.curriculum_subjects : [],
        daily_goal_minutes: typeof row.daily_goal_minutes === "number" ? row.daily_goal_minutes : null,
        study_style: row.study_style === "structured" ? "structured" : "flexible",
      };
      const prioritized = prioritizeComputerScience(next);
      cacheProfile(prioritized);
      setProfile(prioritized);
    } catch {
      /* device state remains authoritative */
    }
  }, [supabase]);

  const refreshProfile = useCallback(async () => { if (user) await fetchProfile(user.id, user); }, [user, fetchProfile]);

  useEffect(() => {
    let mounted = true;

    const restoreDeviceIdentity = () => {
      // Prefer the last active workspace, but create a stable device-local
      // workspace when this installation has never had an authenticated user.
      const remembered = getRememberedUserId() ?? getLocalLearnerId();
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

    const initAuth = async () => {
      try {
        if (!navigator.onLine || !supabase) {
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
          if (previousUserId && previousUserId !== currentUser.id) clearPrivateRouteCaches();
          setUser(currentUser);
          const cached = readCachedProfile(currentUser.id);
          setProfile(cached ? prioritizeComputerScience(cached) : null);
          rememberActiveUser(currentUser.id);
          void fetchProfile(currentUser.id, currentUser);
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
    const subscription = supabase?.auth.onAuthStateChange((event, session) => {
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
        const previousUserId = getRememberedUserId();
        if (previousUserId && previousUserId !== session.user.id) {
          clearPrivateRouteCaches();
          setProfile(null);
        }
        rememberActiveUser(session.user.id);
        setUser(session.user);
        void fetchProfile(session.user.id, session.user);
      }
    }).data.subscription;

    return () => {
      mounted = false;
      window.removeEventListener("online", handleOnline);
      offlineSync.stopAutoSync();
      subscription?.unsubscribe();
    };
  }, [supabase, fetchProfile]);

  useEffect(() => { if (!user) return; const timer = window.setTimeout(() => { void offlineSync.startAutoSync(); void offlineSync.syncAll(); }, 1500); return () => { window.clearTimeout(timer); offlineSync.stopAutoSync(); }; }, [user]);
  useEffect(() => { if (!user) return; const handleOnline = () => void fetchProfile(user.id, user); window.addEventListener("online", handleOnline); return () => window.removeEventListener("online", handleOnline); }, [user, fetchProfile]);
  void offlineStorage;
  return <UserContext.Provider value={{ user, profile, loading, refreshProfile }}>{children}</UserContext.Provider>;
}
export function useUser(): UserContextValue { return useContext(UserContext); }
