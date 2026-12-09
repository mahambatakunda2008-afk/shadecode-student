import { test, devices, expect, type Page } from "@playwright/test";
import fs from "node:fs";
import { signIn } from "../learn/auth";
import { CORE_OFFLINE_ROUTES } from "../../src/lib/offline/warmPolicy";

/**
 * Real offline run: sign in on a phone-sized browser, let the app save its screens, switch the network off, then
 * open every core screen (hard navigation) and tap between screens (soft navigation). Report-only: it records what
 * each screen shows offline and never fails on content, so the result is an honest matrix to fix from.
 * Output: offline-metrics/offline.json (one annotation per screen in CI).
 */
const { defaultBrowserType: _ignored, ...pixel } = devices["Pixel 7"];
void _ignored;
test.use({ ...pixel, viewport: { width: 390, height: 800 }, serviceWorkers: "allow" });

const OUT = "offline-metrics";
const results: Record<string, unknown>[] = [];
test.beforeAll(() => fs.mkdirSync(OUT, { recursive: true }));
test.afterAll(() => fs.writeFileSync(`${OUT}/offline.json`, JSON.stringify(results, null, 2)));

async function savedPageCount(page: Page) {
  return page.evaluate(async () => {
    const names = (await caches.keys()).filter((n) => n.startsWith("shadecode-pages-"));
    let total = 0;
    for (const n of names) total += (await (await caches.open(n)).keys()).length;
    return total;
  });
}

type Verdict = "ok" | "offline-page" | "error-screen" | "blank" | "load-failed";

async function classify(page: Page): Promise<{ verdict: Verdict; heading: string; textLength: number }> {
  const title = await page.title().catch(() => "");
  const body = (await page.locator("body").innerText({ timeout: 4000 }).catch(() => "")) || "";
  const heading = ((await page.locator("h1").first().innerText({ timeout: 1500 }).catch(() => "")) || "").slice(0, 60);
  let verdict: Verdict = "ok";
  if (/Offline/i.test(title) && /You're offline/i.test(body)) verdict = "offline-page";
  else if (/something went wrong|application error|unexpected error|failed to load this page/i.test(body) && body.length < 600) verdict = "error-screen";
  else if (body.trim().length < 80) verdict = "blank";
  return { verdict, heading, textLength: body.trim().length };
}

test("offline navigation across the core screens", async ({ page, context }) => {
  test.setTimeout(300_000);
  await signIn(page);

  // Let the app save its screens, as a real learner's device would after first sign-in.
  for (const r of CORE_OFFLINE_ROUTES) await page.goto(r.href, { waitUntil: "domcontentloaded" }).catch(() => undefined);
  await page.goto("/dashboard", { waitUntil: "domcontentloaded" });
  let saved = 0;
  for (let i = 0; i < 30 && saved < CORE_OFFLINE_ROUTES.length; i += 1) {
    await page.waitForTimeout(2000);
    saved = await savedPageCount(page);
  }
  results.push({ page: "warm-up", savedPages: saved, expected: CORE_OFFLINE_ROUTES.length });

  // Best effort: open one lesson online so lesson pages are covered as well.
  const routes = CORE_OFFLINE_ROUTES.map((r) => r.href);
  await page.goto("/learn/history", { waitUntil: "domcontentloaded" }).catch(() => undefined);
  await page.waitForTimeout(2500);
  const lessonHref = await page.evaluate(() => {
    const skip = /^\/learn\/(history|paper|subjects|tutorials|components)(\/|$)/;
    const a = Array.from(document.querySelectorAll<HTMLAnchorElement>('a[href^="/learn/"]')).find((el) => !skip.test(el.getAttribute("href") ?? ""));
    return a?.getAttribute("href") ?? null;
  });
  if (lessonHref) {
    await page.goto(lessonHref, { waitUntil: "domcontentloaded" }).catch(() => undefined);
    await page.waitForTimeout(3000);
    routes.push(lessonHref);
  }
  await page.goto("/dashboard", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1500);

  // Diagnostics: what Next actually sends for in-app navigation, what the service worker keeps, and how offline taps are answered.
  const rscSeen: Record<string, unknown>[] = [];
  const onRscRequest = (req: { url: () => string; headers: () => Record<string, string> }) => {
    const h = req.headers();
    if ((h["rsc"] || req.url().includes("_rsc=")) && rscSeen.length < 12) {
      const u = new URL(req.url());
      rscSeen.push({ path: u.pathname, prefetch: h["next-router-prefetch"] ?? "no", seg: h["next-router-segment-prefetch"] ? "y" : "n", tree: h["next-router-state-tree"] ? "y" : "n" });
    }
  };
  page.on("request", onRscRequest);

  // A learner's normal online use: tap between the main screens. This is what saves the in-app navigation payloads
  // the service worker reuses offline; a screen never opened this way falls back to a full page load.
  for (const target of ["/learn", "/tasks", "/exam-sim", "/dashboard", "/learn", "/tasks", "/exam-sim", "/dashboard"]) {
    const link = page.locator(`.ssc-bottom-nav a[href="${target}"]`).first();
    if (!(await link.count())) continue;
    await link.click({ timeout: 5000 }).catch(() => undefined);
    await page.waitForURL(`**${target}`, { timeout: 10_000 }).catch(() => undefined);
    await page.waitForTimeout(1500);
  }

  page.off("request", onRscRequest);
  results.push({ page: "diag online rsc requests", seen: rscSeen.map((r) => `${r.path} pf=${r.prefetch} seg=${r.seg} tree=${r.tree}`).join(" ; ") });
  results.push({
    page: "diag rsc cache after online taps",
    summary: await page.evaluate(async () => {
      for (const name of await caches.keys()) {
        if (!name.includes("rsc")) continue;
        const urls = (await (await caches.open(name)).keys()).map((r) => r.url.replace(location.origin, ""));
        const keyed = urls.filter((u) => u.includes("__rsc="));
        return `total=${urls.length} keyed=${keyed.length} legacy=${urls.length - keyed.length} keyedSample=${keyed.slice(0, 4).join(" | ")}`;
      }
      return "no rsc cache";
    }).catch((error) => String(error)),
  });

  // Network off. Cold hard navigation to every screen.
  await context.setOffline(true);
  for (const href of routes) {
    const started = Date.now();
    const failed: string[] = [];
    const onFail = (req: { url: () => string }) => failed.push(new URL(req.url()).pathname);
    page.on("requestfailed", onFail);
    const nav = await page.goto(href, { waitUntil: "domcontentloaded", timeout: 15_000 }).then(() => "loaded").catch(() => "load-failed");
    const ms = Date.now() - started;
    await page.waitForTimeout(3000); // let the screen hydrate and try its own data loading
    const c = nav === "load-failed" ? { verdict: "load-failed" as Verdict, heading: "", textLength: 0 } : await classify(page);
    page.off("requestfailed", onFail);
    results.push({ page: `hard ${href}`, ...c, domContentLoadedMs: ms, failedRequests: [...new Set(failed)].slice(0, 6) });
  }

  // Tap between screens through the bottom nav, as a learner would.
  await page.goto("/dashboard", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2500);
  const offlineRsc: Record<string, unknown>[] = [];
  const onRscResponse = (res: { url: () => string; status: () => number; headers: () => Record<string, string>; fromServiceWorker: () => boolean; request: () => { headers: () => Record<string, string> } }) => {
    const rh = res.request().headers();
    // Only real navigation requests: prefetches are answered in bulk and would fill the log.
    if ((rh["rsc"] || res.url().includes("_rsc=")) && !rh["next-router-prefetch"] && offlineRsc.length < 12) {
      const u = new URL(res.url());
      offlineRsc.push({ line: `${u.pathname} ${res.status()} ${(res.headers()["content-type"] ?? "?").slice(0, 16)} sw=${res.fromServiceWorker() ? "y" : "n"} pf=${rh["next-router-prefetch"] ?? "no"} tree=${rh["next-router-state-tree"] ? "y" : "n"}` });
    }
  };
  const offlineRscFailed: string[] = [];
  const onRscFailed = (req: { url: () => string; headers: () => Record<string, string> }) => {
    if (req.url().includes("_rsc=") && !req.headers()["next-router-prefetch"] && offlineRscFailed.length < 12) offlineRscFailed.push(new URL(req.url()).pathname);
  };
  page.on("response", onRscResponse);
  page.on("requestfailed", onRscFailed);
  for (const target of ["/learn", "/tasks", "/exam-sim", "/dashboard"]) {
    let link = page.locator(`.ssc-bottom-nav a[href="${target}"]`).first();
    if (!(await link.count())) {
      // Tasks lives in the More sheet for the school navigation profile.
      await page.getByRole("button", { name: /^Open More/ }).click();
      link = page.getByRole("dialog").locator(`a[href="${target}"]`).first();
    }
    if (!(await link.count())) { results.push({ page: `tap ${target}`, verdict: "no-nav-link" }); continue; }
    await page.evaluate(() => { (window as unknown as { __spa?: number }).__spa = 1; });
    const started = Date.now();
    await link.click({ timeout: 5000 }).catch(() => undefined);
    await page.waitForURL(`**${target}`, { timeout: 10_000 }).catch(() => undefined);
    const ms = Date.now() - started;
    await page.waitForTimeout(2500);
    const softNav = await page.evaluate(() => (window as unknown as { __spa?: number }).__spa === 1).catch(() => false);
    const c = await classify(page);
    results.push({ page: `tap ${target}`, ...c, tapToUrlMs: ms, kind: softNav ? "soft (instant)" : "full reload" });
  }

  page.off("response", onRscResponse);
  page.off("requestfailed", onRscFailed);
  results.push({ page: "diag offline rsc responses", resp: offlineRsc.map((r) => r.line).join(" ; "), failed: offlineRscFailed.join(",") });
  await page.screenshot({ path: `${OUT}/final-offline.png`, fullPage: false }).catch(() => undefined);
  await context.setOffline(false);
  expect(saved, "the app should have saved at least some screens before going offline").toBeGreaterThan(0);

  // Next.js cannot reconstruct an uncached Flight response offline. The installed
  // OfflineNavigationFallback deliberately uses a document navigation so the service
  // worker can return the cached HTML. A full reload is therefore expected; what matters
  // is that the destination renders real app content rather than an offline/error/blank page.
  const brokenTaps = results
    .filter((row) => String(row.page).startsWith("tap ") &&
      ["offline-page", "error-screen", "blank", "load-failed", "no-nav-link"].includes(String(row.verdict)))
    .map((row) => ({ page: String(row.page), verdict: row.verdict }));
  expect(brokenTaps, "cached in-app destinations must render usable content while offline").toEqual([]);
});
