"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import {
  NAVIGATION_PAYLOAD_CACHE_PREFIX,
  hasSavedNavigationPayload,
  savedNavigationPaths,
} from "@/lib/offline/navigationPayloads";

/**
 * Next.js client transitions require a server Flight (RSC) response. When offline, ordinary in-app links become
 * document navigations so the service worker can serve the saved HTML route, unless the service worker has a saved
 * navigation payload for the destination: then the router is allowed to make a soft (instant) transition. If a saved
 * payload cannot be used, the service worker answers with a clean error and Next itself falls back to a document load.
 */
export default function OfflineNavigationFallback() {
  const pathname = usePathname();
  const savedPaths = useRef<Set<string>>(new Set());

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
        if (!cancelled) savedPaths.current = savedNavigationPaths(urls, window.location.origin);
      } catch {
        // Keep the previous list; the safe default is a document navigation.
      }
    };
    // Payloads are saved just after a navigation completes, and the list must be ready before the connection drops.
    const timer = window.setTimeout(refresh, 1500);
    window.addEventListener("offline", refresh);
    return () => { cancelled = true; window.clearTimeout(timer); window.removeEventListener("offline", refresh); };
  }, [pathname]);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (navigator.onLine || event.defaultPrevented || event.button !== 0) return;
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
      window.location.assign(destination.href);
    };

    // Capture before Next.js Link's bubble-phase router handler.
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  return null;
}
