import { test, expect } from "@playwright/test";

test("survey stays compact until requested, can close, and submits feedback", async ({ page }) => {
  test.setTimeout(60_000);

  await page.route("**/api/surveys", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        survey: {
          id: "e2e-survey",
          title: "Learning experience",
          prompt: "How is your study experience?",
          questions: [
            { id: "choice", type: "single", label: "What is working?", options: ["Lessons", "Practice"] },
            { id: "rating", type: "scale", label: "Rate your experience", min: 1, max: 5 },
            { id: "comment", type: "text", label: "Anything else?" },
          ],
        },
      }),
    });
  });
  await page.route("**/api/surveys/respond", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true }) });
  });

  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("button", { name: "Quick feedback" })).toBeVisible({ timeout: 35_000 });
  await expect(page.getByRole("heading", { name: "Learning experience" })).toHaveCount(0);

  await page.getByRole("button", { name: "Quick feedback" }).click();
  const survey = page.getByRole("region", { name: "Quick feedback survey" });
  await expect(survey).toBeVisible();
  await expect(survey.getByRole("heading", { name: "Learning experience" })).toBeVisible();

  await survey.getByRole("button", { name: "Close survey" }).click();
  await expect(page.getByRole("button", { name: "Quick feedback" })).toBeVisible();
  await page.getByRole("button", { name: "Quick feedback" }).click();

  const expanded = page.getByRole("region", { name: "Quick feedback survey" });
  await expanded.getByRole("button", { name: "Lessons" }).click();
  await expanded.getByRole("button", { name: "5", exact: true }).click();
  await expanded.locator("textarea").fill("The offline study flow is useful.");
  const submitResponse = page.waitForResponse((response) =>
    new URL(response.url()).pathname === "/api/surveys/respond" &&
    response.request().method() === "POST",
  );
  await expanded.getByRole("button", { name: "Send feedback" }).click();
  const response = await submitResponse;
  expect(response.ok()).toBe(true);
  expect(response.request().postDataJSON()).toEqual({
    surveyId: "e2e-survey",
    answers: {
      choice: "Lessons",
      rating: 5,
      comment: "The offline study flow is useful.",
    },
  });
  await expect(page.getByRole("button", { name: "Quick feedback" })).toHaveCount(0);
});
