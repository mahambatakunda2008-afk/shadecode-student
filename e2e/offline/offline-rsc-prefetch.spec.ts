import { test, devices, expect } from "@playwright/test";
import { signIn } from "../learn/auth";

const { defaultBrowserType: _ignored, ...pixel } = devices["Pixel 7"];
void _ignored;
test.use({ ...pixel, viewport: { width: 390, height: 800 }, serviceWorkers: "allow" });

async function hasTasksRsc(page: import("@playwright/test").Page): Promise<boolean> {
  return page.evaluate(async () => {
    const names = (await caches.keys()).filter((name) => name.startsWith("shadecode-rsc-"));
    for (const name of names) {
      const cache = await caches.open(name);
      const requests = await cache.keys();
      if (requests.some((request) => new URL(request.url).pathname === "/tasks")) return true;
    }
    return false;
  });
}

test("offline warm-up preserves RSC for a permitted soft navigation", async ({ page, context }) => {
  test.setTimeout(120_000);
  await signIn(page);
  await page.goto("/dashboard", { waitUntil: "domcontentloaded" });

  // The learner has not opened Tasks in this session. OfflineWarmup should prefetch
  // the permitted route and the service worker should retain its RSC response.
  await expect.poll(() => hasTasksRsc(page), { timeout: 45_000, intervals: [1000, 2000, 3000] }).toBe(true);

  await context.setOffline(true);
  try {
    const tasksLink = page.locator('.ssc-bottom-nav a[href="/tasks"]').first();
    await expect(tasksLink).toBeVisible({ timeout: 5000 });
    await tasksLink.click({ timeout: 5000 });
    await page.waitForURL("**/tasks", { timeout: 10_000 });
    await expect.poll(async () => (await page.locator("body").innerText()).trim().length, { timeout: 10_000 }).toBeGreaterThan(80);
    const body = await page.locator("body").innerText();
    expect(body).not.toMatch(/application error|something went wrong/i);
  } finally {
    await context.setOffline(false);
  }
});
