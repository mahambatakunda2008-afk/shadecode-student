import { test, devices, expect, type Locator, type Page } from "@playwright/test";
import fs from "node:fs";
import { signIn } from "../learn/auth";
import { classify, visitThenGoOffline, clock } from "./helpers";
import { installOfflineLessonFixture } from "./lesson-fixture";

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
    const shown = ((await page.locator("body").innerText().catch(() => "")) || "").replace(/\s+/g, " ").slice(0, 110);
    skipped.push(`${href} [${shown}]`);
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

async function dismissSurveyIfPresent(page: Page) {
  // The in-app feedback survey can appear asynchronously and cover controls
  // near the bottom of the mobile viewport. "Maybe later" is rendered as
  // clickable text rather than an accessible button in the current UI.
  const maybeLater = page.getByText("Maybe later", { exact: true });
  const close = page.getByRole("button", { name: "Dismiss survey" });
  await Promise.race([
    maybeLater.waitFor({ state: "visible", timeout: 5000 }),
    close.waitFor({ state: "visible", timeout: 5000 }),
  ]).catch(() => undefined);
  if (await maybeLater.isVisible().catch(() => false)) {
    await maybeLater.click({ timeout: 5000 });
    await expect(maybeLater).toBeHidden({ timeout: 5000 });
  } else if (await close.isVisible().catch(() => false)) {
    await close.click({ timeout: 5000 });
    await expect(close).toBeHidden({ timeout: 5000 });
  }
}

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

test("timetable: plan saves offline, survives reload and syncs once after reconnect", async ({ page, context }) => {
  test.setTimeout(180_000);
  await signIn(page);
  const stamp = clock();
  const subject = `Offline timetable ${stamp}`;
  const row: Record<string, unknown> = { page: "timetable offline save and reconnect" };
  try {
    await visitThenGoOffline(page, context, "/timetable");
    const subjectInput = page.getByLabel("Add a custom subject");
    await expect(subjectInput).toBeVisible({ timeout: 10_000 });
    await subjectInput.fill(subject);
    await subjectInput.press("Enter");
    const generateButton = page.getByRole("button", { name: /^Generate Schedule/ });
    await expect(generateButton).toBeEnabled({ timeout: 10_000 });
    await expect(page.getByText(subject, { exact: true }).first()).toBeVisible({ timeout: 10_000 });
    await dismissSurveyIfPresent(page);
    await generateButton.evaluate(element => element.scrollIntoView({ block: "center" }));
    await generateButton.click();
    await expect(page.getByText("Today's Plan")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText(subject, { exact: true }).last()).toBeVisible();

    await page.getByRole("button", { name: "Save Plan" }).click();
    await expect(page.getByRole("button", { name: /Saved/ })).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText("Saved on this device", { exact: false })).toBeVisible({ timeout: 10_000 });
    row.savedOffline = "ok";

    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.getByText("Today's Plan")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(subject, { exact: true }).last()).toBeVisible({ timeout: 10_000 });
    row.recoveredAfterOfflineReload = "ok";

    let syncRequestCount = 0;
    page.on("request", request => {
      if (new URL(request.url()).pathname.endsWith("/rest/v1/rpc/replace_own_timetable") &&
          request.method() === "POST") syncRequestCount += 1;
    });
    const syncResponse = page.waitForResponse(response => {
      const request = response.request();
      return new URL(response.url()).pathname.endsWith("/rest/v1/rpc/replace_own_timetable") &&
        request.method() === "POST";
    }, { timeout: 30_000 });
    await context.setOffline(false);
    const response = await syncResponse;
    row.reconnectSyncStatus = response.status();
    expect(response.ok(), "the deferred timetable RPC must succeed after reconnect").toBe(true);
    await page.waitForTimeout(1500);
    row.reconnectSyncRequests = syncRequestCount;
    expect(syncRequestCount, "one saved timetable should be submitted exactly once").toBe(1);

    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.getByText("Today's Plan")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(subject, { exact: true }).last()).toBeVisible({ timeout: 10_000 });
    row.afterReconnect = "ok";
  } finally {
    results.push(row);
    await context.setOffline(false).catch(() => undefined);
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

test("lesson: read and navigate a saved lesson offline", async ({ page, context }) => {
  test.setTimeout(180_000);
  await signIn(page);
  await installOfflineLessonFixture(page);
  const row: Record<string, unknown> = { page: "lesson offline reading" };
  try {
    // Completed lessons show a Completed badge instead of a Mark Complete button.
    // Select by actual lesson content so existing learner progress remains valid.
    const found = await findUsableLesson(page, "", (p) => p.locator("h1").first());
    const href = found.href;
    row.lesson = href ?? "none found";
    row.skippedLessons = found.skipped;
    if (!href) {
      throw new Error(found.candidates ? `REQUIRED OFFLINE LESSON FIXTURE MISSING: checked ${found.candidates} saved lesson(s): ${found.skipped.join(", ")}` : "REQUIRED OFFLINE LESSON FIXTURE MISSING: the E2E learner has no saved lesson.");
      return;
    }

    await visitThenGoOffline(page, context, href);
    await page.goto(href, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(2500);
    const heading = page.locator("h1").first();
    await expect(heading).toBeVisible({ timeout: 10_000 });
    row.heading = (await heading.innerText()).trim();
    const bodyBefore = await page.locator("body").innerText();
    expect(bodyBefore.length, "saved lesson content should render offline").toBeGreaterThan(500);
    row.contentCharacters = bodyBefore.length;

    const sectionLink = page.locator('a[href^="#"]').filter({ hasText: /Learning Objectives|Learning Journey|In this lesson/i }).first();
    if (await sectionLink.count()) {
      const fragment = await sectionLink.getAttribute("href");
      await sectionLink.click();
      await page.waitForTimeout(500);
      row.sectionNavigation = fragment && new URL(page.url()).hash === fragment ? "ok" : "clicked";
    } else {
      row.sectionNavigation = "no in-page contents link exposed";
    }
    row.verdict = "ok";
  } finally {
    results.push(row);
    await context.setOffline(false).catch(() => undefined);
  }
});

test("lesson quiz: answers survive offline reload and verify after reconnect", async ({ page, context }) => {
  test.setTimeout(240_000);
  await signIn(page);
  await installOfflineLessonFixture(page);
  const row: Record<string, unknown> = { page: "lesson quiz offline recovery and reconnect" };
  try {
    const found = await findUsableLesson(page, "/quiz", (p) => p.getByRole("radiogroup", { name: "Answer options" }));
    const href = found.href;
    row.skippedLessons = found.skipped;
    if (!href) {
      throw new Error(found.candidates ? `REQUIRED OFFLINE QUIZ FIXTURE MISSING: checked ${found.candidates} saved lesson(s): ${found.skipped.join(", ")}` : "REQUIRED OFFLINE QUIZ FIXTURE MISSING: the E2E learner has no saved lesson.");
      return;
    }

    await page.goto(`${href}/quiz`, { waitUntil: "domcontentloaded" });
    // The shared E2E learner may already have a completed attempt for this
    // lesson (another run can finish it between discovery and this navigation).
    // Start a fresh server-verified attempt instead of mistaking valid results
    // recovery for a quiz-loading regression.
    const completedAttempt = page.getByText("Quiz Complete");
    const answerGroup = page.getByRole("radiogroup", { name: "Answer options" });
    // Quiz recovery is asynchronous after navigation. Do not check for a
    // completed result before its checkpoint has finished loading, or a
    // completed attempt can appear just after the branch and look like a
    // failed retake.
    await expect.poll(async () =>
      (await completedAttempt.isVisible().catch(() => false)) ||
      (await answerGroup.isVisible().catch(() => false)),
      { timeout: 30_000 },
    ).toBe(true);
    if (await completedAttempt.isVisible().catch(() => false)) {
      await page.getByRole("button", { name: "Retake" }).click();
    }
    await expect(answerGroup).toBeVisible({ timeout: 30_000 });
    await dismissSurveyIfPresent(page);
    const questionCount = await page.getByRole("radio").count();
    if (questionCount !== 4) throw new Error(`Expected four answer options, found ${questionCount}`);
    row.quizLoadedOnline = "ok";

    await context.setOffline(true);
    const firstOption = page.getByRole("radio").first();
    await firstOption.click();
    await expect(firstOption).toHaveAttribute("aria-checked", "true", { timeout: 10_000 });
    const firstConfirm = page.getByRole("button", { name: "Confirm Answer" });
    await expect(firstConfirm).toBeEnabled({ timeout: 10_000 });
    await firstConfirm.click();
    // Wait for confirm() to finish its IndexedDB commit before reloading.
    const firstProgression = page.getByRole("button", { name: /^(Next Question|Verify & See Results)$/ }).first();
    await expect(firstProgression).toBeVisible({ timeout: 15_000 });
    await expect(firstProgression).toBeEnabled({ timeout: 15_000 });
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.getByRole("radiogroup", { name: "Answer options" })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole("radio").first()).toHaveAttribute("aria-checked", "true", { timeout: 10_000 });
// confirm() resolves only after the IndexedDB checkpoint commit; reload below verifies recovery.
    row.firstAnswerRecoveredAfterOfflineReload = "ok";

    let advanced = 0;
    while (await page.getByRole("button", { name: "Next Question" }).isVisible().catch(() => false)) {
      const progress = page.getByRole("progressbar", { name: "Quiz progress" });
      const previousProgress = await progress.getAttribute("aria-valuenow");
      await page.getByRole("button", { name: "Next Question" }).click();
      // The radiogroup remains mounted during transitions. Wait for the
      // progress value to change before interacting with the next question.
      await expect.poll(() => progress.getAttribute("aria-valuenow"), { timeout: 10_000 }).not.toBe(previousProgress);
      const firstOption = page.getByRole("radio").first();
      // Progress updates can render just before the answer controls finish
      // resetting from the previous question. Wait for the new unanswered
      // state, not merely the progress bar, before selecting an option.
      // Check both conditions together. Separate assertions can pass on two
      // different renders: enabled on the outgoing question, then checked on
      // the incoming one. Wait for one coherent unanswered control state.
      await expect.poll(async () => ({
        enabled: await firstOption.isEnabled().catch(() => false),
        checked: await firstOption.getAttribute("aria-checked").catch(() => null),
      }), { timeout: 15_000 }).toEqual({ enabled: true, checked: "false" });
      await firstOption.click({ timeout: 15_000 });
      await expect(firstOption).toHaveAttribute("aria-checked", "true", { timeout: 10_000 });
      const confirm = page.getByRole("button", { name: "Confirm Answer" });
      await expect(confirm).toBeEnabled({ timeout: 10_000 });
      // Confirmation swaps the control for the progression button in the same render.
      // Dispatch once so Playwright does not retry against a detached control.
      await confirm.evaluate((element) => (element as HTMLButtonElement).click());
      const progression = page.getByRole("button", { name: /^(Next Question|Verify & See Results)$/ }).first();
      await expect(progression).toBeVisible({ timeout: 15_000 });
      await expect(progression).toBeEnabled({ timeout: 15_000 });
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

test("lesson quiz: retake creates a fresh attempt without losing the previous result", async ({ page }) => {
  test.setTimeout(240_000);
  await signIn(page);
  await installOfflineLessonFixture(page);
  const observedAttemptIds = new Set<string>();
  const observedHistoryIds = new Set<string>();
  page.on("response", async (response) => {
    try {
      const url = new URL(response.url());
      const attemptMatch = url.pathname.match(new RegExp("^/api/learn/quiz/attempt/([^/]+)$"));
      if (attemptMatch && response.request().method() === "GET") {
        observedAttemptIds.add(decodeURIComponent(attemptMatch[1]));
      }
      if (url.pathname === "/api/learn/quiz" && response.request().method() === "POST" && response.ok()) {
        const body = await response.json();
        if (typeof body.attemptId === "string") observedAttemptIds.add(body.attemptId);
      }
      if (url.pathname === "/api/learn/quiz/attempt/history" && response.request().method() === "GET" && response.ok()) {
        const body = await response.json();
        if (Array.isArray(body.attempts)) {
          for (const attempt of body.attempts) {
            if (typeof attempt?.attemptId === "string") observedHistoryIds.add(attempt.attemptId);
          }
        }
      }
    } catch {
      // The assertions below use the visible result and the retake response.
    }
  });

  const found = await findUsableLesson(
    page,
    "/quiz",
    (p) => p.getByText("Quiz Complete").or(p.getByRole("radiogroup", { name: "Answer options" })),
  );
  if (!found.href) throw new Error(found.candidates ? `REQUIRED QUIZ RETAKE FIXTURE MISSING: checked ${found.candidates} saved lesson(s): ${found.skipped.join(", ")}` : "REQUIRED QUIZ RETAKE FIXTURE MISSING: the E2E learner has no saved lesson.");
  await page.goto(`${found.href}/quiz`, { waitUntil: "domcontentloaded" });

  const answerGroup = page.getByRole("radiogroup", { name: "Answer options" });
  const completed = page.getByText("Quiz Complete");
  await expect.poll(async () =>
    (await completed.isVisible().catch(() => false)) ||
    (await answerGroup.isVisible().catch(() => false)),
    { timeout: 30_000 },
  ).toBe(true);

  if (!(await completed.isVisible().catch(() => false))) {
    // Finish the actual quiz length. Lessons can have more than four questions.
    const verify = page.getByRole("button", { name: "Verify & See Results" });
    let verifySubmitted = false;
    for (let question = 0; question < 50; question += 1) {
      if (await verify.isVisible().catch(() => false)) break;
      await expect(answerGroup).toBeVisible({ timeout: 15_000 });
      const confirm = page.getByRole("button", { name: "Confirm Answer" });
      if (await confirm.isVisible().catch(() => false)) {
        const firstOption = page.getByRole("radio").first();
        if ((await firstOption.getAttribute("aria-checked")) !== "true") {
          // Wait until the newly rendered question is interactive. A DOM-level
          // click bypasses Playwright's actionability checks and can silently
          // do nothing while the option is temporarily disabled during a save.
          await expect(firstOption).toBeEnabled({ timeout: 15_000 });
          await dismissSurveyIfPresent(page);
          await firstOption.click({ timeout: 15_000 });
        }
        // Answer selection is persisted asynchronously to IndexedDB. Do not
        // race Confirm against that write: the control stays disabled until
        // the selected answer is durably checkpointed.
        await expect(firstOption).toHaveAttribute("aria-checked", "true", { timeout: 15_000 });
        await expect(confirm).toBeEnabled({ timeout: 10_000 });
        await confirm.click();
// confirm() resolves only after the IndexedDB checkpoint commit; reload below verifies recovery.
      }
      // Treat progression as one state transition. Polling two independent
      // locators and then checking one again can race the final-question render:
      // "Next Question" may be replaced by "Verify & See Results" between reads.
      const progression = page.getByRole("button", {
        name: /^(Next Question|Verify & See Results)$/,
      }).first();
      await expect(progression).toBeVisible({ timeout: 15_000 });
      await expect(progression).toBeEnabled({ timeout: 15_000 });
      const progressionLabel = (await progression.innerText()).trim();
      await dismissSurveyIfPresent(page);
      await progression.evaluate(element => element.scrollIntoView({ block: "center" }));
      if (progressionLabel.includes("Verify & See Results")) {
        await progression.click({ timeout: 10_000 });
        verifySubmitted = true;
        break;
      }
      const progress = page.getByRole("progressbar", { name: "Quiz progress" });
      const previousProgress = await progress.getAttribute("aria-valuenow");
      await progression.click({ timeout: 10_000 });
      // Wait for the actual question transition, not merely the persistent
      // radiogroup container, before selecting the next answer.
      await expect.poll(() => progress.getAttribute("aria-valuenow"), { timeout: 10_000 }).not.toBe(previousProgress);
      // The progress bar can update before the quiz has reset the option
      // controls for the next question. Require one coherent unanswered state.
      const nextOption = page.getByRole("radio").first();
      await expect.poll(async () => ({
        enabled: await nextOption.isEnabled().catch(() => false),
        checked: await nextOption.getAttribute("aria-checked").catch(() => null),
      }), { timeout: 15_000 }).toEqual({ enabled: true, checked: "false" });
    }
    if (!verifySubmitted) {
      await expect(verify).toBeVisible({ timeout: 10_000 });
      await expect(verify).toBeEnabled({ timeout: 15_000 });
      await verify.click({ timeout: 10_000 });
    }
    await expect(completed).toBeVisible({ timeout: 30_000 });
  }

  const priorResultText = (await page.locator("body").innerText()).match(/[0-9]+%/)?.[0] ?? "";
  expect(priorResultText, "the previous result should be visible before retaking").not.toBe("");

  await expect(page.getByRole("heading", { name: "Your attempts" })).toBeVisible({ timeout: 15_000 });
  await expect.poll(() => observedHistoryIds.size, { timeout: 15_000 }).toBeGreaterThan(0);
  const previousAttemptIds = new Set([...observedAttemptIds, ...observedHistoryIds]);
  const retakeResponsePromise = page.waitForResponse((response) =>
    new URL(response.url()).pathname === "/api/learn/quiz" &&
    response.request().method() === "POST",
    { timeout: 30_000 },
  );
  await page.getByRole("button", { name: "Retake" }).click();
  const retakeResponse = await retakeResponsePromise;
  expect(retakeResponse.ok(), "the server must issue a fresh retake attempt").toBe(true);
  const retakePayload = await retakeResponse.json();
  expect(typeof retakePayload.attemptId).toBe("string");
  expect(previousAttemptIds.has(retakePayload.attemptId), "the retake must receive a new attempt ID").toBe(false);

  await expect(answerGroup).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("Quiz Complete")).toHaveCount(0);
  const retakeFirstOption = page.getByRole("radio").first();
  await retakeFirstOption.click();
  await expect(retakeFirstOption).toHaveAttribute("aria-checked", "true", { timeout: 10_000 });
  const retakeConfirm = page.getByRole("button", { name: "Confirm Answer" });
  await expect(retakeConfirm).toBeEnabled({ timeout: 10_000 });
  await retakeConfirm.click();
  const retakeProgression = page.getByRole("button", { name: /^(Next Question|Verify & See Results)$/ }).first();
  await expect(retakeProgression).toBeVisible({ timeout: 15_000 });
  // Confirm performs an asynchronous durable checkpoint. The progression
  // control remains disabled until that write completes, so wait for the
  // committed state before reloading and verifying the recovered answer.
  await expect(retakeProgression).toBeEnabled({ timeout: 15_000 });
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(answerGroup).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole("radio").first()).toHaveAttribute("aria-checked", "true", { timeout: 10_000 });

  // Complete the retake as well. The results screen must retain both the
  // original verified attempt and the new attempt, not merely show the new ID.
  const verifyRetake = page.getByRole("button", { name: "Verify & See Results" });
  const retakeFinalProgression = page.getByRole("button", { name: /^(Next Question|Verify & See Results)$/ }).first();
  const retakeFinalProgress = page.getByRole("progressbar", { name: "Quiz progress" });
  for (let question = 0; question < 50; question += 1) {
    if (await verifyRetake.isVisible().catch(() => false)) break;
    const confirm = page.getByRole("button", { name: "Confirm Answer" });
    if (await confirm.isVisible().catch(() => false)) {
      const option = page.getByRole("radio").first();
      if ((await option.getAttribute("aria-checked")) !== "true") await option.click();
      await expect(option).toHaveAttribute("aria-checked", "true", { timeout: 15_000 });
      await expect(confirm).toBeEnabled({ timeout: 15_000 });
      await confirm.click();
    }
    await expect(retakeFinalProgression).toBeVisible({ timeout: 15_000 });
    await expect(retakeFinalProgression).toBeEnabled({ timeout: 15_000 });
    const label = (await retakeFinalProgression.innerText()).trim();
    if (label.includes("Verify & See Results")) {
      await retakeFinalProgression.click();
      break;
    }
    const previousProgress = await retakeFinalProgress.getAttribute("aria-valuenow");
    await retakeFinalProgression.click();
    await expect.poll(() => retakeFinalProgress.getAttribute("aria-valuenow"), { timeout: 15_000 })
      .not.toBe(previousProgress);
    await expect.poll(async () => ({
      enabled: await page.getByRole("radio").first().isEnabled().catch(() => false),
      checked: await page.getByRole("radio").first().getAttribute("aria-checked").catch(() => null),
    }), { timeout: 15_000 }).toEqual({ enabled: true, checked: "false" });
  }

  await expect(page.getByText("Quiz Complete")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("heading", { name: "Your attempts" })).toBeVisible({ timeout: 15_000 });
  await expect.poll(() => observedHistoryIds.size, { timeout: 15_000 }).toBeGreaterThanOrEqual(2);
  expect(observedHistoryIds.has(retakePayload.attemptId), "the new verified attempt must remain in account history").toBe(true);
  expect(
    [...previousAttemptIds].some((attemptId) => observedHistoryIds.has(attemptId)),
    "the previous completed attempt must remain archived after retaking",
  ).toBe(true);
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
  // /workmate is a legacy server redirect to /cortex-verify, not a distinct app screen.
  // Its redirect response cannot be cached as an offline document; test the destination instead.
  const routes = ["/analytics", "/insights/history", "/leaderboard", "/projects", "/subjects", "/studyspace", "/cortex-verify", "/code-lab", "/comp-lab", "/practical-practice", "/discovery", "/support", "/feedback"];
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
