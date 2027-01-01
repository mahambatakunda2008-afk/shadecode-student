import { test, expect } from "@playwright/test";
import { signIn } from "./auth";

const requestedSubject = (process.env.E2E_LEARN_SUBJECT || "").trim();
const requestedTopic = (process.env.E2E_LEARN_TOPICS || "").split(",").map((topic) => topic.trim()).filter(Boolean)[0] || "";

const learnLogs: string[] = [];

test.describe("Learn deep-generation browser contract", () => {
  // One generation per run: a Playwright retry restarts the same durable job and invalidates the first attempt's lease.
  test.describe.configure({ retries: 0 });
  test.setTimeout(420_000);
  test.beforeEach(async ({ page }) => {
    await signIn(page);
    learnLogs.length = 0;
      page.on("console", (message) => {
        const text = message.text();
        if (text.includes("[LEARN]") || text.includes("[Cortex")) learnLogs.push(text.slice(0, 400));
      });
      await page.goto("/learn");
    await expect(page.getByRole("heading", { name: /Make the hard stuff/ })).toBeVisible();
  });

  test("builds and renders a substantive lesson from the signed-in user curriculum", async ({ page }) => {
      const subjectSelect = page.locator("#learn-subject");
      await expect(subjectSelect).toBeVisible({ timeout: 15_000 });
      await expect.poll(async () => subjectSelect.locator("option").count(), { timeout: 15_000 }).toBeGreaterThan(1);

      const options = await subjectSelect.locator("option").evaluateAll((elements) =>
        elements.map((element) => ({ value: (element as HTMLOptionElement).value, label: (element.textContent || "").trim() }))
          .filter((option) => option.value && option.label)
      );
      const selected = requestedSubject
        ? options.find((option) => option.label.toLowerCase() === requestedSubject.toLowerCase())
        : options[0];
      expect(selected, requestedSubject ? `Subject "${requestedSubject}" is not available in this user's Learn subjects. Available: ${options.map((option) => option.label).join(" | ")}` : "No usable Learn subject was available.").toBeTruthy();
      await subjectSelect.selectOption({ value: selected!.value });
      expect(requestedTopic, "E2E_LEARN_TOPICS must name a real broad topic from the signed-in user curriculum; no synthetic fallback is allowed.").toBeTruthy();
      const topic = requestedTopic;
      const aiSwitch = page.getByRole("switch", { name: "Enable Cortex AI" });
      await expect(aiSwitch).toBeVisible({ timeout: 10_000 });
      if ((await aiSwitch.getAttribute("aria-checked")) !== "true") await aiSwitch.click();
      await expect(aiSwitch).toHaveAttribute("aria-checked", "true");
      await page.locator("#learn-topic").fill(topic);
      await page.getByRole("button", { name: /Start learning/ }).click();

      await expect.poll(async () => {
        // A successful generation navigates to /learn/<id>, which destroys the evaluate context mid-poll.
        if (/\/learn\/[^/?#]+$/.test(new URL(page.url()).pathname)) return "navigated";
        try {
          return await page.evaluate(() => {
        if (/\/learn\/[^/]+$/.test(window.location.pathname)) return "navigated";
        try {
          const raw = localStorage.getItem("shadecode:cortex:generation-jobs:v2");
          const jobs = raw ? JSON.parse(raw) : [];
          const latest = Array.isArray(jobs) ? [...jobs].reverse().find((job: { kind?: string }) => job?.kind === "lesson") : null;
          if (latest?.status === "failed") return `failed: ${latest.error || "unknown generation error"}`;
          if (latest?.status === "complete") return "complete";
          return latest?.status || "waiting";
        } catch {
          return "waiting";
        }
      })
        } catch {
          return "navigated";
        }
      }, { timeout: 130_000, intervals: [1000] }).toMatch(/^(navigated|complete)$/);
      await expect(page.locator("h1.lesson-title")).toBeVisible({ timeout: 15_000 });
      // The app opens the lesson shell immediately ("Cortex is building ...") and fills it in section by
      // section from the browser, so wait for the finished lesson before judging its content.
      try {
        await expect.poll(async () => {
          const text = (await page.locator("main").innerText()).toLowerCase();
          return text.includes("cortex is building") ? "building" : "built";
        }, { timeout: 240_000, intervals: [2000], message: "Lesson never finished building" }).toBe("built");
      } catch (error) {
        const finalText = (await page.locator("main").innerText().catch(() => "")).slice(0, 300).replace(/\s+/g, " ");
        throw new Error(`${error instanceof Error ? error.message : String(error)}\nPage: ${finalText}\nBrowser logs:\n${learnLogs.slice(-25).join("\n")}`);
      }

      const units = page.locator(".lesson-unit");
      await expect.poll(async () => units.count(), { timeout: 15_000 }).toBeGreaterThanOrEqual(16);

      const unitCount = await units.count();
      expect(unitCount).toBeGreaterThanOrEqual(16);

      const unitLengths = await units.evaluateAll((elements) =>
        elements.map((element) => (element.textContent || "").trim().length)
      );
      const substantive = unitLengths.filter((length) => length >= 100).length;
      expect(substantive).toBeGreaterThanOrEqual(10);

      const body = (await page.locator("main").innerText()).toLowerCase();
      for (const required of [
        "the big picture",
        "structure and patterns",
        "how it works",
        "worked example",
        "put it together",
        "go deeper",
        "practice",
      ]) {
        expect(body, `Missing deep-learning section: ${required}`).toContain(required);
      }

      expect(body).not.toContain("no content yet");
      expect(body.length).toBeGreaterThan(3500);

      const lessonId = new URL(page.url()).pathname.split("/").filter(Boolean).at(-1);
      expect(lessonId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);

      // Acceptance: the generated lesson must be durably saved to the learner's
      // account, completion must reach the server, and a fresh page load must
      // reopen the same lesson with its content and progress intact.
      const progressWrite = page.waitForResponse((response) => {
        const url = new URL(response.url());
        return url.pathname === "/api/learn" && response.request().method() === "PATCH";
      });
      await page.getByRole("button", { name: /Mark Complete/ }).click();
      const progressResponse = await progressWrite;
      expect(progressResponse.ok(), "Lesson completion must be acknowledged by the server").toBeTruthy();

      const reopenRead = page.waitForResponse((response) => {
        const url = new URL(response.url());
        return url.pathname === "/api/learn" &&
          url.searchParams.get("lessonId") === lessonId &&
          response.request().method() === "GET";
      });
      await page.reload();
      const reopenResponse = await reopenRead;
      expect(reopenResponse.ok(), "The generated lesson must reopen from the authenticated API").toBeTruthy();
      const reopened = await reopenResponse.json();
      expect(reopened.lesson?.id).toBe(lessonId);
      expect(reopened.lesson?.blocks?.length).toBeGreaterThanOrEqual(16);
      expect(reopened.lesson?.progress).toBe(100);
      await expect(page.getByText(/Completed · \+\d+ XP/)).toBeVisible();

      // The reader must emit a real persisted reading-time event, not merely
      // update an in-memory timer. The tracker batches these at its 30s tick.
      const readingTimeWrite = page.waitForResponse((response) => {
        const request = response.request();
        if (request.method() !== "POST" || new URL(response.url()).pathname !== "/api/learn/activity") return false;
        try {
          const payload = request.postDataJSON();
          return Array.isArray(payload.events) && payload.events.some((event: { type?: string }) => event?.type === "reading_time");
        } catch {
          return false;
        }
      }, { timeout: 45_000 });
      const activityResponse = await readingTimeWrite;
      expect(activityResponse.ok(), "Reading-time events must be accepted by the authenticated activity API").toBeTruthy();
      const activityBody = await activityResponse.json();
      expect(activityBody.accepted).toBeGreaterThan(0);

      // Quiz acceptance and recovery: generate a quiz, durably checkpoint the
      // first answer, reload mid-attempt, finish the quiz, then reload the
      // results and verify the account history still contains the attempt.
      await page.getByRole("link", { name: /Test Yourself/ }).click();
      const answerGroup = page.getByRole("radiogroup", { name: "Answer options" });
      await expect(answerGroup).toBeVisible({ timeout: 90_000 });
      await answerGroup.getByRole("radio").first().click();
      await page.getByRole("button", { name: "Confirm Answer" }).click();
      await expect(page.getByRole("button", { name: "Next Question" })).toBeVisible({ timeout: 15_000 });

      // A full page reload must restore the same in-progress attempt and
      // selected/confirmed answer from the durable local checkpoint.
      await page.reload();
      await expect(answerGroup).toBeVisible({ timeout: 60_000 });
      await expect(answerGroup.getByRole("radio").first()).toHaveAttribute("aria-checked", "true");
      await expect(page.getByRole("button", { name: /Next Question|Verify & See Results/ })).toBeVisible();

      let quizSubmitted = false;
      for (let questionIndex = 0; questionIndex < 20; questionIndex += 1) {
        const nextAction = page.getByRole("button", { name: /Next Question|Verify & See Results/ });
        const actionLabel = (await nextAction.innerText()).trim();
        if (actionLabel.includes("Verify & See Results")) {
          const historyRead = page.waitForResponse((response) => {
            const url = new URL(response.url());
            return url.pathname === "/api/learn/quiz/attempt/history" &&
              url.searchParams.get("lessonId") === lessonId &&
              response.request().method() === "GET";
          });
          await nextAction.click();
          const historyResponse = await historyRead;
          expect(historyResponse.ok(), "Verified quiz attempt history must be readable from the account").toBeTruthy();
          const historyBody = await historyResponse.json();
          expect(historyBody.attempts?.length).toBeGreaterThan(0);
          quizSubmitted = true;
          break;
        }

        // The current answer is already confirmed. Advance first, then answer
        // and checkpoint the next question before the loop continues.
        await nextAction.click();
        await expect(answerGroup).toBeVisible();
        await answerGroup.getByRole("radio").first().click();
        await page.getByRole("button", { name: "Confirm Answer" }).click();
        await expect(page.getByRole("button", { name: /Next Question|Verify & See Results/ })).toBeVisible();
      }
      expect(quizSubmitted, "Quiz must reach server verification and saved history").toBeTruthy();
      await expect(page.getByRole("heading", { name: "Your attempts" })).toBeVisible();
      await expect(page.getByText(/1 saved/)).toBeVisible();

      const historyAfterReload = page.waitForResponse((response) => {
        const url = new URL(response.url());
        return url.pathname === "/api/learn/quiz/attempt/history" &&
          url.searchParams.get("lessonId") === lessonId &&
          response.request().method() === "GET";
      });
      await page.reload();
      const reopenedHistory = await historyAfterReload;
      expect(reopenedHistory.ok(), "Quiz history must survive a results-page reload").toBeTruthy();
      await expect(page.getByText(/1 saved/)).toBeVisible();

      await page.screenshot({
        path: `test-results/learn-${topic.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.png`,
        fullPage: true,
      });
  });
});
