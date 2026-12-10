"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import {
  NAVIGATION_PAYLOAD_CACHE_PREFIX,
  hasSavedNavigationPayload,
  savedNavigationPaths,
} from "@/lib/offline/navigationPayloads";

const normalizePath = (pathname: string) =>
  pathname.length > 1 && pathname.endsWith("/") ? pathname.slice(0, -1) : pathname;

/**
 * Keep the current React screen mounted when an offline destination has neither
 * a reusable Flight payload nor a saved HTML document. Reloading an unavailable
 * destination would replace a working screen with the generic offline fallback.
 */
export default function OfflineNavigationFallback() {
  const pathname = usePathname();
  const isOnline = useOnlineStatus();
  const savedPaths = useRef<Set<string>>(new Set());
  const savedDocuments = useRef<Set<string>>(new Set());
  const [unavailableNotice, setUnavailableNotice] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const refresh = async () => {
      if (typeof caches === "undefined") return;
      try {
        const urls: string[] = [];
        for (const name of await caches.keys()) {
          if (!name.startsWith(NAVIGATION_PAYLOAD_CACHE_PREFIX)) continue;
          for (const request of await (await caches.open(name)).keys()) urls.push(request.url);
        }
        const documents = new Set<string>();
        for (const name of await caches.keys()) {
          if (!name.startsWith("shadecode-pages-")) continue;
          const pageCache = await caches.open(name);
          for (const request of await pageCache.keys()) {
            const url = new URL(request.url);
            documents.add(normalizePath(url.pathname));
          }
        }
        if (!cancelled) {
          savedPaths.current = savedNavigationPaths(urls, window.location.origin);
          savedDocuments.current = documents;
        }
      } catch {
        // Keep the previous inventory. Unknown destinations are not safe to reload offline.
      }
    };
    const timer = window.setTimeout(() => void refresh(), 300);
    window.addEventListener("offline", refresh);
    window.addEventListener("online", refresh);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      window.removeEventListener("offline", refresh);
      window.removeEventListener("online", refresh);
    };
  }, [pathname]);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if ((navigator.onLine && isOnline) || event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

      const target = event.target;
      if (!(target instanceof Element)) return;
      const anchor = target.closest("a[href]") as HTMLAnchorElement | null;
      if (!anchor || anchor.hasAttribute("download")) return;
      if (anchor.target && anchor.target !== "_self") return;

      let destination: URL;
      try { destination = new URL(anchor.href, window.location.href); } catch { return; }
      if (destination.origin !== window.location.origin) return;
      if (destination.pathname === window.location.pathname && destination.search === window.location.search) return;
      if (hasSavedNavigationPayload(savedPaths.current, destination)) return;

      event.preventDefault();
      event.stopImmediatePropagation();

      // A cached document can be opened through the worker even without an RSC
      // payload. Otherwise stay on the current screen; never force a dead reload.
      if (savedDocuments.current.has(normalizePath(destination.pathname))) {
        window.location.assign(destination.href);
        return;
      }
      setUnavailableNotice(true);
      window.setTimeout(() => setUnavailableNotice(false), 2800);
    };

    // Capture before Next.js Link's bubble-phase router handler.
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [isOnline]);

  return unavailableNotice ? (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-1/2 z-[80] -translate-x-1/2 rounded-full border border-[var(--card-border)] bg-[var(--surface)] px-4 py-2 text-xs font-medium text-[var(--foreground)] shadow-lg"
    >
      That screen isn’t saved on this device yet. Your current work is still here.
    </div>
  ) : null;
}
