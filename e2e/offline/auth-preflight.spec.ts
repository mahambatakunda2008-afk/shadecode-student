import { test, expect } from "@playwright/test";
import { signIn } from "../learn/auth";

/**
 * Fail fast before the offline suite if the dedicated QA account is invalid.
 * This prevents every offline spec from repeating the same doomed login attempt.
 * A passing preflight only proves authentication works, not offline behavior.
 */
test("dedicated offline QA account can authenticate", async ({ page }) => {
  test.setTimeout(45_000);
  await signIn(page);
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.locator("body")).not.toContainText(/email or password is incorrect/i);
});
