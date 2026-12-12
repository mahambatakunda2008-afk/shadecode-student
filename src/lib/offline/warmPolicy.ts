/**
 * When and what to save for offline use. Pure, so the data-cost rules are tested.
 * Core routes are provisioned automatically on any connection. The worker uses low concurrency;
 */

/** Must match VERSION in public/sw.js: a new worker version saves again. */
export const OFFLINE_WARM_VERSION = "11";
export const WARM_INTERVAL_MS = 12 * 60 * 60 * 1000;
export const WARM_START_DELAY_MS = 8_000;

export const OFFLINE_PROVISIONING_RETRY_BASE_MS = 30_000;
export const OFFLINE_PROVISIONING_RETRY_MAX_MS = 15 * 60_000;

/** Bounded exponential backoff for incomplete lesson/curriculum/quiz batches. */
export function offlineProvisioningRetryDelay(attempt: number): number {
  const safeAttempt = Number.isFinite(attempt) ? Math.max(0, Math.floor(attempt)) : 0;
  return Math.min(
    OFFLINE_PROVISIONING_RETRY_MAX_MS,
    OFFLINE_PROVISIONING_RETRY_BASE_MS * 2 ** Math.min(safeAttempt, 5),
  );
}

export const CORE_OFFLINE_ROUTES: ReadonlyArray<{ href: string; label: string }> = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/learn", label: "Learn" },
  { href: "/exam-sim", label: "Practice exams" },
  { href: "/exam-hub", label: "Past papers" },
  { href: "/exams", label: "Exam schedule" },
  { href: "/study", label: "Study" },
  { href: "/study-plan", label: "Study plan" },
  { href: "/curriculum", label: "Curriculum" },
  { href: "/focus", label: "Focus timer" },
  { href: "/tasks", label: "Tasks" },
  { href: "/timetable", label: "Timetable" },
  { href: "/achievements", label: "Achievements" },
  { href: "/settings", label: "Settings" },
];

export interface WarmNavGroup {
  items: ReadonlyArray<{ href: string; label?: string }>;
}

/**
 * Warm only destinations exposed by this learner's resolved navigation.
 * Dashboard and Settings are always included; admin, API and malformed paths
 * are deliberately excluded. The worker applies its own 1,000-route safety cap.
 */
export function getOfflineWarmRoutes(groups: ReadonlyArray<WarmNavGroup>): string[] {
  const routes = new Set<string>(["/dashboard", "/settings"]);
  for (const group of groups) {
    for (const item of group.items) {
      const href = item.href;
      if (
        typeof href !== "string" ||
        !/^\/[a-z0-9/-]+$/i.test(href) ||
        href.startsWith("//") ||
        href.includes("..") ||
        href.startsWith("/admin") ||
        href.startsWith("/api/") ||
        href.startsWith("/teacher")
      ) continue;
      routes.add(href);
    }
  }
  return [...routes];
}

export interface WarmContext {
  hasServiceWorker: boolean;
  online: boolean;
  saveData: boolean;
  effectiveType?: string | null;
  /** When routes were last saved on this device for this learner, or null if never. */
  lastWarmAt: number | null;
  now: number;
}

export function shouldWarmRoutes(context: WarmContext): boolean {
  if (!context.hasServiceWorker || !context.online) return false;
  if (context.lastWarmAt === null) return true;
  return context.now - context.lastWarmAt >= WARM_INTERVAL_MS;
}

/** Per learner, so signing in as someone else on a shared phone saves their screens too. */
export const warmStorageKey = (userId: string) => `shadecode:offline-warm:${OFFLINE_WARM_VERSION}:${userId}`;

export const coreRouteHrefs = () => CORE_OFFLINE_ROUTES.map((route) => route.href);

/** A save counts as done when it mostly worked, so a flaky connection retries sooner instead of waiting 12 hours. */
export function warmSucceeded(result: { pages: number; skipped: number; failed: number }): boolean {
  const saved = result.pages + result.skipped;
  return saved > 0 && result.failed === 0;
}
