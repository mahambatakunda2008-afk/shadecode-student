/* Shadecode Student service worker v10. Page/RSC caches rotate after schema-aligned client updates;
 * static assets and lesson assets are retained to preserve offline materials.
 * Design notes: docs/OFFLINE_ARCHITECTURE.md
 *
 * - Documents are cached by PATH (not full URL), network-first with a timeout, so a weak connection
 *   falls back to the saved copy instead of hanging.
 * - A page is only cached when it is a real HTML 200 that was NOT redirected (never a login page saved as /dashboard).
 * - WARM_ROUTES lets the app save the learner's permitted destinations and their JavaScript while online.
 * - In-app navigation payloads (RSC) are saved under a stable key (route + full/prefetch + the layouts the client
 *   already held), not the one-shot `_rsc` URL, so tapping between screens offline is a soft navigation, not a reload.
 * - Authenticated pages and RSC payloads are removed on sign-out and account changes. API calls are never intercepted.
 */
const VERSION = "10";
const STATIC_CACHE = "shadecode-static-v9";
const PAGE_CACHE = "shadecode-pages-v10";
const LESSON_PAGE_CACHE = "shadecode-lesson-pages-v1";
// Rotate stale route payloads after the schema update; keep immutable static and lesson assets.
const RSC_CACHE = "shadecode-rsc-keyed-v10";
const LESSON_ASSET_CACHE = "shadecode-lesson-assets-v1";
const OFFLINE_URL = "/offline.html";
const STATIC_RE = /\.(?:js|css|svg|png|jpg|jpeg|gif|webp|avif|ico|pdf|woff2?)$/i;
const NETWORK_TIMEOUT_MS = 6_000;
const MAX_PAGES = 80;
const MAX_LESSON_PAGES = 60;
const MAX_RSC = 120;
const WARM_FRESH_MS = 6 * 60 * 60 * 1000;
const WARM_ASSET_CONCURRENCY = 4;
const MAX_WARM_ROUTES = 30;

const isPublicEntry = (pathname) => pathname === "/" || pathname === "/auth" || pathname.startsWith("/auth/");
const normalizePath = (pathname) => (pathname.length > 1 && pathname.endsWith("/") ? pathname.slice(0, -1) : pathname);
const pageKey = (pathname) => self.location.origin + normalizePath(pathname);
const LESSON_ROUTE_RE = /^\/learn\/(?!(?:history|paper|subjects|tutorials|components)(?:\/|$))[^/]+(?:\/quiz)?$/;
const isLessonRoute = (pathname) => LESSON_ROUTE_RE.test(normalizePath(pathname));
const pageCacheName = (pathname) => isLessonRoute(pathname) ? LESSON_PAGE_CACHE : PAGE_CACHE;
const pageCacheMax = (name) => name === LESSON_PAGE_CACHE ? MAX_LESSON_PAGES : MAX_PAGES;
const isImmutableAsset = (pathname) => pathname.startsWith("/_next/static/");
const isStaticAsset = (pathname) => isImmutableAsset(pathname) || pathname.startsWith("/_next/image") || STATIC_RE.test(pathname);

function isCacheableDocument(response) {
  if (!response || !response.ok || response.redirected || response.type === "opaque") return false;
  return /text\/html/i.test(response.headers.get("content-type") || "");
}

async function trim(cache, max) {
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - max; i += 1) await cache.delete(keys[i]);
}

async function offlineFallback() {
  return (await caches.match(OFFLINE_URL)) || Response.error();
}

function fetchWithTimeout(request) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("network timeout")), NETWORK_TIMEOUT_MS);
    fetch(request).then(
      (response) => { clearTimeout(timer); resolve(response); },
      (error) => { clearTimeout(timer); reject(error); }
    );
  });
}

async function savePage(pathname, response) {
  const name = pageCacheName(pathname);
  const cache = await caches.open(name);
  await cache.put(pageKey(pathname), response);
  await trim(cache, pageCacheMax(name));
}

async function matchPage(pathname) {
  const cache = await caches.open(pageCacheName(pathname));
  return cache.match(pageKey(pathname), { ignoreVary: true });
}

async function migrateLessonPages() {
  const corePages = await caches.open(PAGE_CACHE);
  const lessonPages = await caches.open(LESSON_PAGE_CACHE);
  for (const request of await corePages.keys()) {
    const pathname = new URL(request.url).pathname;
    if (!isLessonRoute(pathname)) continue;
    const response = await corePages.match(request, { ignoreVary: true });
    if (!response) continue;
    await lessonPages.put(request, response);
    await corePages.delete(request);
  }
  await trim(lessonPages, MAX_LESSON_PAGES);
}

async function handleNavigation(event, request, url) {
  if (isPublicEntry(url.pathname)) {
    try {
      return await fetchWithTimeout(request);
    } catch {
      if (url.pathname === "/") {
        const home = await matchPage("/dashboard");
        if (home) return home;
      }
      return offlineFallback();
    }
  }

  const cached = await matchPage(url.pathname);
  if (typeof navigator !== "undefined" && navigator.onLine === false) return cached || offlineFallback();
  try {
    const response = await fetchWithTimeout(request);
    if (isCacheableDocument(response)) event.waitUntil(savePage(url.pathname, response.clone()).catch(() => undefined));
    return response;
  } catch {
    return cached || offlineFallback();
  }
}

// Next sends the client's current route tree with every in-app navigation. The server only re-sends the segments
// that differ from it, so a payload is only valid for a client holding the same layouts. Returns the layout context
// that matters, or null when the header is missing/unreadable (callers then fall back to exact-URL matching).
function routerTreeNames(header) {
  try {
    let tree = JSON.parse(decodeURIComponent(header));
    const names = [];
    while (Array.isArray(tree)) {
      const segment = tree[0];
      names.push(String(Array.isArray(segment) ? segment[0] : segment));
      const next = tree[1] && tree[1].children;
      if (!next) break;
      tree = next;
    }
    return names.length ? names : null;
  } catch {
    return null;
  }
}

function rscVariant(request, url) {
  const header = request.headers.get("Next-Router-State-Tree");
  if (!header || request.headers.has("Next-Router-Segment-Prefetch")) return null;
  const names = routerTreeNames(header);
  if (!names) return null;
  if (names[names.length - 1].startsWith("__PAGE__")) names.pop();
  let group = 0;
  names.forEach((name, index) => { if (name.startsWith("(")) group = index; });
  // Same top-level subtree (e.g. /learn/history -> /learn/abc): nested layouts are shared and omitted from the
  // payload, so it is only valid for this exact origin. Otherwise only the route-group layouts are shared.
  const below = names.slice(group + 1);
  const target = url.pathname.split("/")[1] || "";
  const sameSubtree = below.length > 0 && below[0] === target;
  return (sameSubtree ? names : names.slice(0, group + 1)).join(">");
}

function rscKey(url, kind, variant) {
  const query = Array.from(url.searchParams.entries())
    .filter((entry) => entry[0] !== "_rsc")
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    .map((entry) => encodeURIComponent(entry[0]) + "=" + encodeURIComponent(entry[1]))
    .join("&");
  return self.location.origin + normalizePath(url.pathname) + "?__rsc=" + kind + "&v=" + encodeURIComponent(variant) + (query ? "&" + query : "");
}

async function handleRsc(event, request, url) {
  const cache = await caches.open(RSC_CACHE);
  const isPrefetch = request.headers.get("Next-Router-Prefetch") === "1";
  const treeVariant = rscVariant(request, url);
  // Next's prefetches usually carry no router tree. Their payload is the route's own shell, not a diff against the
  // client's tree, so key them by route alone instead of storing one copy per one-shot `_rsc` value.
  const variant = treeVariant !== null ? treeVariant : isPrefetch && !request.headers.has("Next-Router-Segment-Prefetch") ? "-" : null;
  // A prefetch payload can be a partial loading shell, so it may answer prefetches but never a real navigation.
  const lookupKeys = variant === null ? [request] : isPrefetch ? [rscKey(url, "prefetch", variant), rscKey(url, "full", variant)] : [rscKey(url, "full", variant)];
  const storeKey = variant === null ? request : rscKey(url, isPrefetch ? "prefetch" : "full", variant);
  const lookup = async () => {
    for (const key of lookupKeys) {
      const hit = await cache.match(key, { ignoreVary: true });
      if (hit) return hit;
    }
    return undefined;
  };
  const storable = (response) =>
    response && response.ok && !response.redirected &&
    (variant === null || (response.headers.get("content-type") || "").includes("text/x-component"));

  if (typeof navigator !== "undefined" && navigator.onLine === false) return (await lookup()) || Response.error();
  try {
    const response = await fetchWithTimeout(request);
    if (storable(response)) {
      event.waitUntil(cache.put(storeKey, response.clone()).then(() => trim(cache, MAX_RSC)).catch(() => undefined));
    }
    return response;
  } catch {
    return (await lookup()) || Response.error();
  }
}

async function handleAsset(event, request, url) {
  const lessonAssets = await caches.open(LESSON_ASSET_CACHE);
  const lessonAsset = await lessonAssets.match(request);
  if (lessonAsset) return lessonAsset;
  const cache = await caches.open(STATIC_CACHE);
  const immutable = isImmutableAsset(url.pathname);
  const cached = await cache.match(request, immutable ? { ignoreSearch: true } : undefined);
  if (cached && immutable) return cached;
  try {
    const response = await fetchWithTimeout(request);
    if (response.ok) event.waitUntil(cache.put(request, response.clone()).catch(() => undefined));
    return response;
  } catch {
    return cached || Response.error();
  }
}

function extractAssetUrls(html) {
  const found = new Set();
  const pattern = /(?:\/_next\/)?static\/(?:chunks|css|media)\/[^"'\\\s<>)]*?\.(?:js|css|woff2?)(?:\?[^"'\\\s<>)]*)?/g;
  for (const match of html.matchAll(pattern)) {
    const path = match[0].startsWith("/_next/") ? match[0] : `/_next/${match[0]}`;
    found.add(path);
  }
  return [...found];
}

function safeRoute(route) {
  if (typeof route !== "string" || !route.startsWith("/") || route.startsWith("//") || route.includes("..")) return null;
  const pathname = route.split("?")[0];
  if (pathname.startsWith("/api/") || pathname.startsWith("/_next/") || pathname.startsWith("/admin") || pathname.startsWith("/teacher") || isPublicEntry(pathname)) return null;
  return route.split("#")[0];
}

const isFresh = (response) => {
  const date = Date.parse(response.headers.get("date") || "");
  return Number.isFinite(date) && Date.now() - date < WARM_FRESH_MS;
};

async function runPool(items, size, task) {
  const queue = [...items];
  await Promise.all(Array.from({ length: Math.min(size, queue.length) }, async () => {
    while (queue.length) await task(queue.shift());
  }));
}

async function warmRoutes(routes) {
  const result = { pages: 0, skipped: 0, assets: 0, failed: 0 };
  const mainPages = await caches.open(PAGE_CACHE);
  const lessonPages = await caches.open(LESSON_PAGE_CACHE);
  const statics = await caches.open(STATIC_CACHE);
  const assetUrls = new Set();

  for (const raw of routes.slice(0, MAX_WARM_ROUTES)) {
    const path = safeRoute(raw);
    if (!path) continue;
    const pages = isLessonRoute(path.split("?")[0]) ? lessonPages : mainPages;
    try {
      const existing = await pages.match(pageKey(path), { ignoreVary: true });
      let html;
      if (existing && isFresh(existing)) {
        result.skipped += 1;
        html = await existing.clone().text();
      } else {
        const response = await fetchWithTimeout(new Request(new URL(path, self.location.origin).href, { credentials: "same-origin", headers: { accept: "text/html" }, redirect: "follow" }));
        if (!isCacheableDocument(response)) { result.failed += 1; continue; }
        html = await response.clone().text();
        await pages.put(pageKey(path), response);
        result.pages += 1;
      }
      extractAssetUrls(html).forEach((asset) => assetUrls.add(asset));
    } catch {
      result.failed += 1;
    }
  }
  await trim(mainPages, MAX_PAGES);
  await trim(lessonPages, MAX_LESSON_PAGES);

  const missing = [];
  for (const asset of assetUrls) if (!(await statics.match(asset, { ignoreSearch: true }))) missing.push(asset);
  await runPool(missing, WARM_ASSET_CONCURRENCY, async (asset) => {
    try {
      const response = await fetchWithTimeout(asset);
      if (response.ok) { await statics.put(asset, response); result.assets += 1; } else result.failed += 1;
    } catch {
      result.failed += 1;
    }
  });
  return result;
}

async function notifyClients(message) {
  const clients = await self.clients.matchAll({ includeUncontrolled: true });
  clients.forEach((client) => client.postMessage(message));
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(STATIC_CACHE).then((cache) => cache.add(OFFLINE_URL)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  const keep = new Set([STATIC_CACHE, PAGE_CACHE, RSC_CACHE, LESSON_ASSET_CACHE, LESSON_PAGE_CACHE]);
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith("shadecode-") && !keep.has(key)).map((key) => caches.delete(key))))
      .then(() => migrateLessonPages().catch(() => undefined))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname === "/sw.js" || url.pathname.startsWith("/api/") || request.headers.has("authorization")) return;

  const isRsc = url.searchParams.has("_rsc") || request.headers.get("RSC") === "1";
  const safely = (handler) => handler.catch(() => fetch(request));

  if (request.mode === "navigate") {
    event.respondWith(safely(handleNavigation(event, request, url)));
    return;
  }
  if (isRsc) {
    event.respondWith(safely(handleRsc(event, request, url)));
    return;
  }
  if (isStaticAsset(url.pathname)) event.respondWith(safely(handleAsset(event, request, url)));
});

self.addEventListener("message", (event) => {
  const data = event.data || {};
  if (data.type === "SKIP_WAITING") self.skipWaiting();
  if (data.type === "CLEAR_APP_CACHE") {
    event.waitUntil(Promise.all([caches.delete(PAGE_CACHE), caches.delete(RSC_CACHE), caches.delete(LESSON_PAGE_CACHE)]));
  }
  if (data.type === "CLEAR_ACCOUNT_DATA") {
    event.waitUntil((async () => {
      const privateCaches = [PAGE_CACHE, RSC_CACHE, LESSON_PAGE_CACHE, LESSON_ASSET_CACHE];
      const results = await Promise.all(privateCaches.map((name) => caches.delete(name)));
      const port = event.ports?.[0];
      if (results.every(Boolean) || results.every((deleted, index) => !deleted && !privateCaches[index])) {
        port?.postMessage({ type: "ACCOUNT_DATA_CLEARED" });
      } else {
        port?.postMessage({ type: "ACCOUNT_DATA_CLEAR_FAILED" });
      }
    })().catch(() => {
      event.ports?.[0]?.postMessage({ type: "ACCOUNT_DATA_CLEAR_FAILED" });
    }));
  }
  if (data.type === "WARM_LESSON" && typeof data.route === "string") {
    const route = safeRoute(data.route);
    if (route && isLessonRoute(route.split("?")[0])) event.waitUntil(warmRoutes([route]).catch(() => undefined));
  }
  if (data.type === "WARM_ROUTES" && Array.isArray(data.routes)) {
    event.waitUntil(
      warmRoutes(data.routes)
        .then((result) => notifyClients({ type: "WARM_DONE", version: VERSION, ...result }))
        .catch(() => notifyClients({ type: "WARM_DONE", version: VERSION, pages: 0, skipped: 0, assets: 0, failed: 1 }))
    );
  }
});
