import { test, expect } from "@playwright/test";
import { signIn } from "../learn/auth";

/**
 * Release gate: the learner must not open any lesson route while online to
 * make its content available offline. Provisioning is driven by app startup.
 */
test("all saved Learn lessons are provisioned before any lesson page is opened", async ({ page, context }) => {
  test.setTimeout(240_000);
  await signIn(page);

  const userId = await page.evaluate(() => localStorage.getItem("shadecode:active-user-id"));
  expect(userId, "sign-in must persist the local learner identity").toBeTruthy();

  const reportHandle = await page.waitForFunction((id) => {
    const raw = localStorage.getItem(`shadecode:offline-lesson-provision:v1:${id}`);
    if (!raw) return false;
    try { return JSON.parse(raw); } catch { return false; }
  }, userId, { timeout: 180_000 });
  const report = await reportHandle.jsonValue() as {
    total: number; ready: number; failed: number; incomplete: number;
  };

  test.skip(report.total === 0, "The E2E learner has no completed saved Learn lessons to provision.");
  expect(report.failed, "no lesson pack may fail provisioning").toBe(0);
  expect(report.ready, "every completed saved lesson must be offline-ready").toBe(report.total);

  const saved = await page.evaluate(async (id) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("shadecode-offline");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      return await new Promise<Array<{ id: string; offlineReady?: boolean; blocks?: unknown[] }>>((resolve, reject) => {
        const tx = db.transaction(["lessonsByUser"], "readonly");
        const request = tx.objectStore("lessonsByUser").index("userId").getAll(id);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    } finally { db.close(); }
  }, userId);

  const readyIds = new Set(saved.filter((lesson) =>
    lesson.offlineReady === true && Array.isArray(lesson.blocks) && lesson.blocks.length > 0
  ).map((lesson) => lesson.id));
  expect(readyIds.size, "IndexedDB must contain every lesson marked ready").toBe(report.total);

  const cachedLessonRoutes = await page.evaluate(async (ids) => {
    const names = (await caches.keys()).filter((name) => name.startsWith("shadecode-pages-")).sort();
    if (!names.length) return [];
    const cache = await caches.open(names[names.length - 1]);
    const paths = new Set((await cache.keys()).map((request) => new URL(request.url).pathname));
    return ids.filter((id) => paths.has(`/learn/${id}`));
  }, [...readyIds]);
  expect(cachedLessonRoutes.length, "every saved lesson route must be prewarmed without visiting it").toBe(report.total);

  // No lesson route has been opened online. Disconnect and navigate directly.
  await context.setOffline(true);
  const lessonId = [...readyIds][0];
  await page.goto(`/learn/${lessonId}`, { waitUntil: "domcontentloaded", timeout: 30_000 });
  await expect(page.locator("h1").first()).toBeVisible({ timeout: 15_000 });
  await expect(page.locator("body")).not.toContainText(/This lesson has not been saved on this device yet/i);
  expect((await page.locator("body").innerText()).length).toBeGreaterThan(500);
});
