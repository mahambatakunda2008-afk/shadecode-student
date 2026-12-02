"use client";

import { useEffect } from "react";

/**
 * Next.js client transitions require a server Flight (RSC) response. That
 * response cannot be reconstructed from a cached HTML document. When offline,
 * turn ordinary in-app links into document navigations so the service worker
 * can serve the saved HTML route instead of asking the network for Flight data.
 */
export default function OfflineNavigationFallback() {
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
