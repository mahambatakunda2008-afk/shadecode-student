// src/app/(app)/layout.tsx
"use client";

import { useEffect, useMemo, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { createBrowserClient } from "@supabase/ssr";

import { UserProvider } from "@/contexts/UserContext";
import { AchievementsProvider } from "@/contexts/AchievementsContext";
import { Sidebar } from "@/components/layout/Sidebar";
import { BottomNav } from "@/components/layout/BottomNav";
import { AdminSidebar } from "@/components/layout/AdminSidebar";
import { AdminBottomNav } from "@/components/layout/AdminBottomNav";
import { AchievementToast } from "@/components/AchievementToast";
import { FeedbackWidget } from "@/components/FeedbackWidget";
import AppInstallNotice from "@/components/app/AppInstallNotice";
import CortexCommandBar from "@/components/cortex/CortexCommandBar";
import CortexGenerationIndicator from "@/components/cortex/CortexGenerationIndicator";
import LessonEvidenceRecorder from "@/components/studyspace/LessonEvidenceRecorder";
import ExperienceRouteGuard from "@/components/academic/ExperienceRouteGuard";
import ExperienceContextBanner from "@/components/academic/ExperienceContextBanner";
import OfflineStatus from "@/components/OfflineStatus";
import OfflineWarmup from "@/components/offline/OfflineWarmup";
import { installLearningEventSync } from "@/lib/intelligence/emitLearningEvent";
import { resolveUser } from "@/lib/offline/resolveUser";
import { ShadecodeIconDefs } from "@/components/brand/ShadecodeFeatureIcon";
import { installTractionSync, trackEvent, trackPageView } from "@/lib/traction/client";
import { clearRememberedUser } from "@/lib/local-first/identity";

const ADMIN_CACHE_PREFIX = "shadecode:admin:";
/** Which user last proved to be an admin on this device; lets the admin shell paint first instead of flashing the student one. */
const LAST_ADMIN_KEY = "shadecode:admin:last";
const ROLE_REFRESH_TIMEOUT_MS = 4_000;

function readBooleanCache(prefix: string, userId: string): boolean | null {
  if (typeof window === "undefined") return null;
  try { const value = window.localStorage.getItem(`${prefix}${userId}`); return value === null ? null : value === "true"; } catch { return null; }
}
function writeBooleanCache(prefix: string, userId: string, value: boolean): void {
  if (typeof window === "undefined") return;
  try { window.localStorage.setItem(`${prefix}${userId}`, String(value)); } catch {}
}
async function withTimeout<T>(promise: PromiseLike<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try { return await Promise.race([promise, new Promise<T>((_, reject) => { timer = setTimeout(() => reject(new Error(`Timed out after ${timeoutMs}ms`)), timeoutMs); })]); }
  finally { if (timer) clearTimeout(timer); }
}

/** Authenticated application shell. Comp Lab owns its own workspace chrome instead of rendering inside the study navigation shell. */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [isAdmin, setIsAdmin] = useState(false);
  // Next.js may prerender this client component during a deployment build.
  // Defer client creation until the public Supabase configuration is present.
  const supabase = useMemo(() => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !anonKey) return null;
    return createBrowserClient(url, anonKey);
  }, []);
  const isCompLab = pathname === "/comp-lab" || pathname.startsWith("/comp-lab/");

  useEffect(() => installLearningEventSync(), []);
  useEffect(() => installTractionSync(), []);

  useEffect(() => {
    if (!supabase) return;
    let cancelled = false;
    const bootstrap = async () => {
      try {
        const resolved = await resolveUser(supabase, { online: navigator.onLine });
        if (cancelled) return;
        if (!resolved) { router.replace("/auth/login"); return; }
        // A remembered identity permits access to device-local learning data only.
        // It is never sufficient for privileged routes or authenticated server requests.
        if (resolved.source === "remembered") {
          setIsAdmin(false);
          void trackPageView();
          return;
        }
        const user = { id: resolved.id };
        void trackPageView();
        const cachedAdmin = readBooleanCache(ADMIN_CACHE_PREFIX, user.id);
        if (cachedAdmin !== null) setIsAdmin(cachedAdmin);
        else {
          // A different account is signed in than the one that was admin here: never keep the optimistic admin shell.
          try { if (window.localStorage.getItem(LAST_ADMIN_KEY) !== user.id) setIsAdmin(false); } catch {}
        }
        if (typeof navigator !== "undefined" && !navigator.onLine) return;
        try {
          const adminResult = await withTimeout(supabase.rpc("has_role", { user_id: user.id, role_name: "admin" }), ROLE_REFRESH_TIMEOUT_MS);
          if (cancelled || adminResult.error) return;
          const nextIsAdmin = Boolean(adminResult.data);
          setIsAdmin(nextIsAdmin); writeBooleanCache(ADMIN_CACHE_PREFIX, user.id, nextIsAdmin);
          try { if (nextIsAdmin) window.localStorage.setItem(LAST_ADMIN_KEY, user.id); else window.localStorage.removeItem(LAST_ADMIN_KEY); } catch {}
          const path = window.location.pathname;
          if (nextIsAdmin && (path === "/dashboard" || path === "/onboarding")) router.replace("/admin");
        } catch (error) { console.warn("[AppLayout] Background role refresh unavailable:", error); }
      } catch (error) { console.warn("[AppLayout] Non-blocking auth bootstrap unavailable:", error); }
    };
    void bootstrap();
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_IN") void trackEvent("user_logged_in", { authMethod: "session" });
      if (event === "SIGNED_OUT") { clearRememberedUser(); try { window.localStorage.removeItem(LAST_ADMIN_KEY); } catch {} setIsAdmin(false); router.replace("/auth/login"); }
    });
    return () => { cancelled = true; subscription.unsubscribe(); };
  }, [router, supabase]);

  const skipLink = <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[20000] focus:rounded-[10px] focus:bg-[var(--surface-raised)] focus:px-4 focus:py-3 focus:text-sm focus:font-semibold focus:text-[var(--foreground)] focus:shadow-[var(--shadow-lg)]">Skip to main content</a>;
  if (isAdmin) return <div className="relative h-screen flex overflow-hidden bg-[var(--background)] text-[var(--foreground)]">{skipLink}<OfflineStatus /><aside className="hidden md:flex md:w-[256px] md:flex-shrink-0"><AdminSidebar /></aside><main id="main-content" tabIndex={-1} className="flex-1 overflow-y-auto min-w-0 pb-[80px] md:pb-0"><LessonEvidenceRecorder />{children}</main><div className="md:hidden fixed bottom-0 left-0 right-0 z-[9999]"><AdminBottomNav /></div></div>;
  if (isCompLab) return <UserProvider><AchievementsProvider><div className="relative h-screen overflow-hidden bg-[var(--background)] text-[var(--foreground)]">{skipLink}<OfflineStatus /><OfflineWarmup /><ExperienceRouteGuard /><main id="main-content" tabIndex={-1} className="h-full min-w-0 overflow-y-auto"><LessonEvidenceRecorder />{children}</main><CortexCommandBar /><CortexGenerationIndicator /></div></AchievementsProvider></UserProvider>;
  return <UserProvider><AchievementsProvider><div className="relative h-screen flex overflow-hidden bg-[var(--background)] text-[var(--foreground)]">{skipLink}<OfflineStatus /><OfflineWarmup /><ExperienceRouteGuard /><aside className="hidden md:flex md:w-[256px] md:flex-shrink-0"><Sidebar /></aside><main id="main-content" tabIndex={-1} className="flex-1 overflow-y-auto min-w-0 pb-[80px] md:pb-0 focus:outline-none"><LessonEvidenceRecorder /><ExperienceContextBanner /><AppInstallNotice />{children}</main><div className="md:hidden fixed bottom-0 left-0 right-0 z-[9999]"><BottomNav /></div><CortexCommandBar hideLauncherOnMobile /><CortexGenerationIndicator /><AchievementToast /><FeedbackWidget /></div></AchievementsProvider></UserProvider>;
}
