import { test, devices, expect, type Locator, type Page } from "@playwright/test";
import fs from "node:fs";
import { signIn } from "../learn/auth";
import { classify, visitThenGoOffline, clock } from "./helpers";

/**
 * Offline FUNCTIONALITY, not just page loading: use the features with the network off, reload offline to prove the
 * work stayed on the device, reconnect and confirm it synced without being lost or duplicated.
 * Tasks and Focus assert (the app promises they work without internet). Lessons, exams and the extra screens only
 * record what happened, so the matrix shows where work remains. Output: offline-metrics/functionality.json
 */
/**
 * The test account's lesson history is shared with other workflows that generate lessons into it, so the newest
 * entry can be a degraded or half-generated lesson. Walk the history (newest first) and use the first lesson that
 * actually renders what the test needs, and report which ones were skipped so a real regression is still visible.
 */
async function findUsableLesson(page: Page, suffix: string, probe: (p: Page) => Locator) {
  await page.goto("/learn/history", { waitUntil: "domcontentloaded" });
  await page.locator('a[href^="/learn/"]:not([href^="/learn/history"]):not([href^="/learn/paper"]):not([href^="/learn/subjects"]):not([href^="/learn/tutorials"])').first().waitFor({ timeout: 12_000 }).catch(() => undefined);
  const hrefs = await page.evaluate(() => {
    const skip = /^\/learn\/(history|paper|subjects|tutorials|components)(\/|$)/;
    const all = Array.from(document.querySelectorAll<HTMLAnchorElement>('a[href^="/learn/"]')).map((a) => a.getAttribute("href") ?? "");
    return Array.from(new Set(all.filter((h) => h && !skip.test(h)))).slice(0, 6);
  });
  const skipped: string[] = [];
  for (const href of hrefs) {
    await page.goto(`${href}${suffix}`, { waitUntil: "domcontentloaded" });
    const usable = await probe(page).first().waitFor({ state: "visible", timeout: 10_000 }).then(() => true, () => false);
    if (usable) return { href, skipped, candidates: hrefs.length };
    skipped.push(href);
  }
  return { href: null as string | null, skipped, candidates: hrefs.length };
}

const { defaultBrowserType: _ignored, ...pixel } = devices["Pixel 7"];
void _ignored;
test.use({ ...pixel, viewport: { width: 390, height: 800 }, serviceWorkers: "allow" });

const OUT = "offline-metrics";
const results: Record<string, unknown>[] = [];
test.beforeAll(() => fs.mkdirSync(OUT, { recursive: true }));
test.afterAll(() => fs.writeFileSync(`${OUT}/functionality.json`, JSON.stringify(results, null, 2)));
test.beforeEach(async ({ page }) => { page.on("dialog", (d) => void d.accept()); });

test("cold restart: remembered learner can reopen the app with the network disabled", async ({ page, context }) => {
  test.setTimeout(180_000);
  await signIn(page);
  await visitThenGoOffline(page, context, "/dashboard");
  const rememberedUserId = await page.evaluate(() => localStorage.getItem("shadecode:active-user-id"));
  expect(rememberedUserId, "a successful sign-in should persist the local learner identity").toBeTruthy();

  // Closing the page and opening a fresh one in the same browser context models a cold
  // app restart while retaining the installed service worker and device-local storage.
  await page.close();
  const restarted = await context.newPage();
  restarted.on("dialog", (dialog) => void dialog.accept());
  await restarted.goto("/dashboard", { waitUntil: "domcontentloaded", timeout: 20_000 });
  await expect(restarted).not.toHaveURL(/\/auth\/login/);
  await expect(restarted.locator("body")).not.toContainText("You're offline", { timeout: 8_000 });
  await expect.poll(() => restarted.evaluate(() => localStorage.getItem("shadecode:active-user-id"))).toBe(rememberedUserId);
  const body = await restarted.locator("body").innerText();
  expect(body.trim().length, "the app shell must render after an offline cold restart").toBeGreaterThan(80);
});

test("tasks: add subject, add task and complete it offline; survives reload; syncs on reconnect", async ({ page, context }) => {
  test.setTimeout(240_000);
  await signIn(page);
  const stamp = clock();
  const subject = `OfflineQA ${stamp}`;
  const task = `Offline task ${stamp}`;
  const row: Record<string, unknown> = { page: "tasks offline workflow" };
  try {
    await visitThenGoOffline(page, context, "/tasks");
    await page.goto("/tasks", { waitUntil: "domcontentloaded" });
    await page.getByLabel("Subject name").fill(subject);
    await page.getByLabel("Subject name").press("Enter");
    await expect(page.getByText(subject).first()).toBeVisible({ timeout: 8000 });
    row.addSubjectOffline = "ok";
    const taskInput = page.getByLabel(`New task for ${subject}`);
    await taskInput.fill(task);
    await taskInput.press("Enter");
    await expect(page.getByText(task).first()).toBeVisible({ timeout: 8000 });
    row.addTaskOffline = "ok";
    await page.getByRole("button", { name: `Complete ${task}` }).click();
    await expect(page.getByRole("button", { name: `${task} completed` })).toBeVisible({ timeout: 8000 });
    row.completeTaskOffline = "ok";

    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForTimeout(3000);
    row.persistsAfterOfflineReload = (await page.getByText(task).count()) > 0 ? "ok" : "LOST";
    expect(row.persistsAfterOfflineReload, "the task must still be there after reloading offline").toBe("ok");

    await context.setOffline(false);
    await page.waitForTimeout(12_000); // allow auto-sync
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForTimeout(4000);
    const count = await page.getByText(task, { exact: true }).count();
    row.afterReconnect = count === 1 ? "ok (1 copy)" : count === 0 ? "LOST after sync" : `DUPLICATED x${count}`;
    expect(count, "after reconnecting the task should exist exactly once").toBe(1);
  } finally {
    results.push(row);
    await context.setOffline(false);
    await page.getByRole("button", { name: `Delete ${subject}` }).click({ timeout: 4000 }).catch(() => undefined);
  }
});

test("focus: timer starts and counts down offline", async ({ page, context }) => {
  test.setTimeout(180_000);
  await signIn(page);
  const row: Record<string, unknown> = { page: "focus timer offline" };
  try {
    await visitThenGoOffline(page, context, "/focus");
    await page.goto("/focus", { waitUntil: "domcontentloaded" });
    const readTime = async () => ((await page.locator("body").innerText()).match(/\b\d{1,2}:\d{2}\b/) ?? [""])[0];
    await expect.poll(readTime, { timeout: 10_000 }).not.toBe("");
    // The primary label depends on the learner's study level ("Start focus" / "Start studying" / "Start work"),
    // and a restored session can show "Pause" or "Start again". Reset to a known idle state, then use the
    // study-level-agnostic "Start…" button, and record what the page actually offered if it is missing.
    await page.getByRole("button", { name: /^reset$/i }).click();
    const startButton = page.getByRole("button", { name: /^start\b/i }).first();
    try {
      await startButton.waitFor({ state: "visible", timeout: 15_000 });
    } catch (error) {
      row.buttonsSeen = await page.getByRole("button").allInnerTexts();
      throw error;
    }
    const before = await readTime();
    await startButton.click();
    await page.waitForTimeout(4000);
    const after = await readTime();
    row.before = before; row.after = after;
    row.verdict = before !== after ? "ok (counting down)" : "NOT RUNNING";
    expect(after, "the timer should be counting down offline").not.toBe(before);
  } finally {
    results.push(row);
    await context.setOffline(false).catch(() => undefined);
  }
});

test("lesson: open a saved lesson offline and interact with it", async ({ page, context }) => {
  test.setTimeout(180_000);
  await signIn(page);
  const row: Record<string, unknown> = { page: "lesson offline interaction" };
  try {
    const found = await findUsableLesson(page, "", (p) => p.getByRole("button", { name: "Mark Complete" }));
    const href = found.href;
    row.lesson = href ?? "none found";
    row.skippedLessons = found.skipped;
    if (!found.candidates) return;
    if (!href) throw new Error(`None of ${found.candidates} history lessons rendered the personal-notes editor: ${found.skipped.join(", ")}`);
    await visitThenGoOffline(page, context, href);
    await page.goto(href, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(3500);
    Object.assign(row, await classify(page));
    const before = await page.locator("body").innerText();
    const target = page.locator('[role="radio"], [role="option"], button:has-text("Check"), button:has-text("Submit"), button:has-text("Reveal"), button:has-text("Show answer")').first();
    row.interactiveControls = await page.locator('[role="radio"], [role="option"], button:has-text("Check"), button:has-text("Submit"), button:has-text("Reveal"), button:has-text("Show answer")').count();
    if (await target.count()) {
      await target.click({ timeout: 4000 }).catch(() => undefined);
      await page.waitForTimeout(1500);
      row.reactedToTap = (await page.locator("body").innerText()) !== before ? "yes" : "no change";
    }

    // Personal notes must be durable local-first data, not merely a rendered textarea.
    const note = `Offline recovery note ${Date.now()}: explain this topic in my own words.`;
    const notes = page.getByLabel("Personal notes for this lesson");
    if (await notes.count()) {
      await notes.fill(note);
      await expect(page.getByText("Saved on device")).toBeVisible({ timeout: 10_000 });
      row.notesSavedOffline = "ok";
      await page.reload({ waitUntil: "domcontentloaded" });
      try {
        await expect(page.getByLabel("Personal notes for this lesson")).toHaveValue(note, { timeout: 12_000 });
      } catch (error) {
        const field = page.getByLabel("Personal notes for this lesson");
        row.notesRecoveryDiagnostics = {
          lesson: href,
          fieldDisabled: await field.isDisabled().catch(() => "unknown"),
          fieldValueLength: (await field.inputValue().catch(() => "")).length,
          statusTexts: await page.getByRole("status").allInnerTexts().catch(() => []),
          activeUserId: await page.evaluate(() => localStorage.getItem("shadecode:active-user-id")).catch(() => null),
          online: await page.evaluate(() => navigator.onLine).catch(() => null),
        };
        throw new Error(`${(error as Error).message}\nDiagnostics: ${JSON.stringify(row.notesRecoveryDiagnostics)}`);
      }
      row.notesRecoveredAfterOfflineReload = "ok";

      // Completion is student work too: save it locally, reload without a
      // network, and make sure the cached lesson reflects the pending progress.
      await page.getByRole("button", { name: "Mark Complete" }).click();
      await expect(page.getByText(/Completed · \+\d+ XP/)).toBeVisible({ timeout: 10_000 });
      row.completionSavedOffline = "ok";
      await page.reload({ waitUntil: "domcontentloaded" });
      await expect(page.getByText(/Completed · \+\d+ XP/)).toBeVisible({ timeout: 15_000 });
      row.completionRecoveredAfterOfflineReload = "ok";
    } else {
      row.notesSavedOffline = "NOT AVAILABLE";
      row.notesRecoveredAfterOfflineReload = "NOT RUN";
      throw new Error("Lesson page did not expose its personal-notes editor");
    }
  } finally {
    results.push(row);
    await context.setOffline(false).catch(() => undefined);
  }
});

test("lesson quiz: answers survive offline reload and verify after reconnect", async ({ page, context }) => {
  test.setTimeout(240_000);
  await signIn(page);
  const row: Record<string, unknown> = { page: "lesson quiz offline recovery and reconnect" };
  try {
    const found = await findUsableLesson(page, "/quiz", (p) => p.getByRole("radiogroup", { name: "Answer options" }));
    const href = found.href;
    row.skippedLessons = found.skipped;
    if (!found.candidates) throw new Error("No saved lesson is available for the quiz recovery test");
    if (!href) throw new Error(`None of ${found.candidates} history lessons rendered a quiz: ${found.skipped.join(", ")}`);

    await page.goto(`${href}/quiz`, { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("radiogroup", { name: "Answer options" })).toBeVisible({ timeout: 30_000 });
    const questionCount = await page.getByRole("radio").count();
    if (questionCount !== 4) throw new Error(`Expected four answer options, found ${questionCount}`);
    row.quizLoadedOnline = "ok";

    await context.setOffline(true);
    await page.getByRole("radio").first().click();
    await page.getByRole("button", { name: "Confirm Answer" }).click();
    await expect(page.getByText("Answer saved")).toBeVisible({ timeout: 10_000 });
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.getByRole("radiogroup", { name: "Answer options" })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole("radio").first()).toHaveAttribute("aria-checked", "true", { timeout: 10_000 });
    await expect(page.getByText("Answer saved")).toBeVisible({ timeout: 10_000 });
    row.firstAnswerRecoveredAfterOfflineReload = "ok";

    let advanced = 0;
    while (await page.getByRole("button", { name: "Next Question" }).count()) {
      await page.getByRole("button", { name: "Next Question" }).click();
      await page.getByRole("radiogroup", { name: "Answer options" }).waitFor();
      await page.getByRole("radio").first().click();
      await page.getByRole("button", { name: "Confirm Answer" }).click();
      await expect(page.getByText("Answer saved")).toBeVisible({ timeout: 10_000 });
      advanced += 1;
    }
    row.additionalOfflineAnswers = advanced;
    await expect(page.getByRole("button", { name: "Verify & See Results" })).toBeVisible();
    await page.getByRole("button", { name: "Verify & See Results" }).click();
    await expect(page.getByRole("alert").filter({ hasText: /\S/ })).toBeVisible({ timeout: 15_000 });
    row.submissionRetainedOffline = "ok";

    await context.setOffline(false);
    await page.reload({ waitUntil: "domcontentloaded" });
    const quizComplete = page.getByText("Quiz Complete");
    const verifyButton = page.getByRole("button", { name: "Verify & See Results" });
    // Wait for either automatic recovery or the retry control. Checking
    // immediately after reload races the asynchronous recovery effect.
    await expect.poll(async () =>
      (await quizComplete.isVisible().catch(() => false)) ||
      (await verifyButton.isVisible().catch(() => false)),
      { timeout: 30_000 },
    ).toBe(true);
    if (!(await quizComplete.isVisible().catch(() => false))) {
      await verifyButton.click();
      try {
        await expect(quizComplete).toBeVisible({ timeout: 30_000 });
      } catch (error) {
        row.verifyAfterReconnectDiagnostics = {
          lesson: href,
          alerts: await page.getByRole("alert").allInnerTexts().catch(() => []),
          statuses: await page.getByRole("status").allInnerTexts().catch(() => []),
          online: await page.evaluate(() => navigator.onLine).catch(() => null),
          bodyStart: ((await page.locator("body").innerText().catch(() => "")) || "").replace(/\s+/g, " ").slice(0, 500),
        };
        throw new Error(`${(error as Error).message}\nDiagnostics: ${JSON.stringify(row.verifyAfterReconnectDiagnostics)}`);
      }
    }
    row.serverVerificationAfterReconnect = "ok";
  } finally {
    results.push(row);
    await context.setOffline(false).catch(() => undefined);
  }
});

test("exam simulation: can an exam be started offline", async ({ page, context }) => {
  test.setTimeout(180_000);
  await signIn(page);
  const row: Record<string, unknown> = { page: "exam-sim offline start" };
  const failed: string[] = [];
  try {
    await visitThenGoOffline(page, context, "/exam-sim");
    page.on("requestfailed", (r) => failed.push(new URL(r.url()).pathname));
    await page.goto("/exam-sim", { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(3000);
    row.buttons = (await page.getByRole("button").allInnerTexts()).map((t) => t.trim()).filter(Boolean).slice(0, 14);
    const start = page.getByRole("button", { name: /enter exam room|start|begin|build|generate/i }).first();
    if (await start.count()) {
      await start.click({ timeout: 4000 }).catch(() => undefined);
      await page.waitForTimeout(5000);
      Object.assign(row, await classify(page));
      row.urlAfter = new URL(page.url()).pathname;
    } else row.start = "no start control found";
    row.failedRequests = [...new Set(failed)].slice(0, 8);
  } finally {
    results.push(row);
    await context.setOffline(false).catch(() => undefined);
  }
});

test("more screens open offline", async ({ page, context }) => {
  test.setTimeout(280_000);
  await signIn(page);
  const routes = ["/analytics", "/insights/history", "/leaderboard", "/projects", "/subjects", "/studyspace", "/workmate", "/cortex-verify", "/code-lab", "/comp-lab", "/practical-practice", "/discovery", "/support", "/feedback"];
  for (const r of routes) { await page.goto(r, { waitUntil: "domcontentloaded" }).catch(() => undefined); await page.waitForTimeout(1500); }
  await page.goto("/dashboard", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2500);
  await context.setOffline(true);
  for (const r of routes) {
    const started = Date.now();
    const nav = await page.goto(r, { waitUntil: "domcontentloaded", timeout: 15_000 }).then(() => "loaded").catch(() => "load-failed");
    const ms = Date.now() - started;
    await page.waitForTimeout(2500);
    const c = nav === "load-failed" ? { verdict: "load-failed", heading: "", textLength: 0 } : await classify(page);
    results.push({ page: `hard ${r}`, ...c, domContentLoadedMs: ms });
  }
  await context.setOffline(false).catch(() => undefined);
});
