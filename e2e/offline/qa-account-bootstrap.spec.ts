import { test, expect } from '@playwright/test';

// Authenticate only with a pre-provisioned QA learner. This workflow may point at
// production Supabase, so it must never create users or mutate account state.
test('verify existing offline QA learner can sign in', async ({ page }) => {
  const email = process.env.E2E_EMAIL;
  const password = process.env.E2E_PASSWORD;
  if (!email || !password) throw new Error('E2E_QA_EMAIL and E2E_QA_PASSWORD are required.');

  await page.goto('/auth/login');
  await page.getByLabel('Email').fill(email);
  await page.locator('#login-password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();

  await page.waitForURL(url => url.pathname === '/dashboard', { timeout: 15000 }).catch(async () => {
    const alert = page.getByRole('alert');
    const message = (await alert.count()) ? (await alert.first().innerText()).trim() : 'Login did not reach the dashboard.';
    throw new Error('Existing QA learner sign-in failed. No signup was attempted. Check the dedicated QA credentials and onboarding state. Details: ' + message);
  });
  await expect(page).toHaveURL(url => url.pathname === '/dashboard');
});
