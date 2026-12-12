/** Collect and persist same-origin media referenced by a downloaded lesson. */
export const LESSON_ASSET_CACHE = "shadecode-lesson-assets-v1";
const ASSET_PATTERN = /\.(?:avif|gif|jpe?g|png|svg|webp|pdf|woff2?)(?:[?#].*)?$/i;

export function collectLessonAssetUrls(value: unknown, origin: string): string[] {
  const found = new Set<string>();
  const visit = (item: unknown, depth: number) => {
    if (depth > 12 || item == null) return;
    if (typeof item === "string") {
      // Strip protocol-relative URLs first, or their final slash can look like a local path.
      const searchable = item.replace(/(^|[\s"'(])\/\/[^\s"'<>()[\]]+/g, "$1 ");
      const candidates = searchable.match(/(?:https?:\/\/[^\s"'<>()[\]]+|(?<!\/)\/(?!\/)[^\s"'<>()[\]]+)/g) ?? [];
      for (const candidate of candidates) {
        try {
          const url = new URL(candidate.replace(/[),.;]+$/, ""), origin);
          if (url.origin === origin && !url.pathname.startsWith("/api/") && ASSET_PATTERN.test(url.pathname)) found.add(url.href);
        } catch { /* ignore malformed references */ }
      }
      return;
    }
    if (Array.isArray(item)) { for (const child of item) visit(child, depth + 1); return; }
    if (typeof item === "object") for (const child of Object.values(item as Record<string, unknown>)) visit(child, depth + 1);
  };
  visit(value, 0);
  return [...found];
}

export async function cacheLessonAssets(value: unknown): Promise<{ cached: string[]; missing: string[] }> {
  if (typeof window === "undefined") return { cached: [], missing: [] };
  const urls = collectLessonAssetUrls(value, window.location.origin);
  if (!("caches" in window) || typeof fetch !== "function") return { cached: [], missing: urls };
  const cached: string[] = [];
  const missing: string[] = [];
  let cache: Cache;
  try { cache = await window.caches.open(LESSON_ASSET_CACHE); }
  catch { return { cached, missing: urls }; }
  for (const url of urls) {
    try {
      const existing = await cache.match(url);
      if (existing) { cached.push(url); continue; }
      const response = await fetch(url, { credentials: "same-origin" });
      if (!response.ok || response.type === "opaque") { missing.push(url); continue; }
      await cache.put(url, response.clone());
      cached.push(url);
    } catch { missing.push(url); }
  }
  return { cached, missing };
}
