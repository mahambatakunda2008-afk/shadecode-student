/**
 * In-app navigation payloads saved by the service worker (public/sw.js) are stored under keys shaped like
 * `/learn?__rsc=full&v=<layout context>&<real query>`. The page uses this to decide, synchronously, whether an
 * offline link click can be a soft navigation (a payload is saved) or must stay a document load.
 */

/** Cache name prefix used by public/sw.js for navigation payloads. Keep in sync with RSC_CACHE there. */
export const NAVIGATION_PAYLOAD_CACHE_PREFIX = "shadecode-rsc-keyed-";

const INTERNAL_PARAMS = new Set(["_rsc", "__rsc", "v"]);

/** `/path` plus the real query string (sorted, without Next's one-shot `_rsc` and the cache's own params). */
export function navigationPathKey(url: URL): string {
  const pathname = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, "") : url.pathname;
  const query = Array.from(url.searchParams.entries())
    .filter(([key]) => !INTERNAL_PARAMS.has(key))
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0))
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    .join("&");
  return query ? `${pathname}?${query}` : pathname;
}

/** Paths that have a saved full (non-prefetch) navigation payload, from the cache's request URLs. */
export function savedNavigationPaths(cachedUrls: readonly string[], origin: string): Set<string> {
  const saved = new Set<string>();
  for (const raw of cachedUrls) {
    let url: URL;
    try { url = new URL(raw, origin); } catch { continue; }
    if (url.origin !== origin || url.searchParams.get("__rsc") !== "full") continue;
    saved.add(navigationPathKey(url));
  }
  return saved;
}

export function hasSavedNavigationPayload(saved: ReadonlySet<string>, destination: URL): boolean {
  return saved.has(navigationPathKey(destination));
}
