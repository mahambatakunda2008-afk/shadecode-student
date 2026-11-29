import type { Page, BrowserContext } from "@playwright/test";

export type Verdict = "ok" | "offline-page" | "error-screen" | "blank" | "load-failed";

export async function classify(page: Page): Promise<{ verdict: Verdict; heading: string; textLength: number }> {
  const title = await page.title().catch(() => "");
  const body = (await page.locator("body").innerText({ timeout: 4000 }).catch(() => "")) || "";
  const heading = ((await page.locator("h1").first().innerText({ timeout: 1500 }).catch(() => "")) || "").slice(0, 60);
  let verdict: Verdict = "ok";
  if (/Offline/i.test(title) && /You're offline/i.test(body)) verdict = "offline-page";
  else if (/something went wrong|application error|unexpected error|unavailable|try again/i.test(body) && body.length < 700) verdict = "error-screen";
  else if (body.trim().length < 80) verdict = "blank";
  return { verdict, heading, textLength: body.trim().length };
}

/** Visit a route online until the service worker controls the page and has saved it, then cut the network. */
export async function visitThenGoOffline(page: Page, context: BrowserContext, route: string) {
  await page.goto(route, { waitUntil: "domcontentloaded" });
  await page.evaluate(() => navigator.serviceWorker?.ready.then(() => true).catch(() => false)).catch(() => false);
  await page.waitForTimeout(2500);
  await page.reload({ waitUntil: "domcontentloaded" }); // second load is controlled by the worker and refreshes the saved copy
  await page.waitForTimeout(2500);
  await context.setOffline(true);
}

export const clock = () => Date.now().toString(36);
