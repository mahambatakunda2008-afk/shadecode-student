import { test, expect } from '@playwright/test';

// Create the dedicated QA identity through the app's real signup flow on the local CI server.
// No production website, service-role key, auth-table SQL, or authentication bypass is used.
test('bootstrap dedicated offline QA account and complete onboarding', async ({ page }) => {
  const email = process.env.E2E_EMAIL;
  const password = process.env.E2E_PASSWORD;
  if (!email || !password) throw new Error('E2E_QA_EMAIL and E2E_QA_PASSWORD are required.');

  await page.goto('/auth/login');
  await page.getByLabel('Email').fill(email);
  await page.locator('#login-password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL(url => url.pathname === '/dashboard' || url.pathname === '/onboarding', { timeout: 8000 }).catch(() => undefined);

  if (page.url().includes('/dashboard') || page.url().includes('/onboarding')) {
    if (page.url().includes('/onboarding')) await completeOnboarding(page);
    await expect(page).toHaveURL(url => url.pathname === '/dashboard');
    return;
  }

  await page.goto('/auth/signup');
  await page.getByLabel('Your name').fill('Shadecode Offline QA');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.locator('#signup-password').fill(password);
  await page.locator('#signup-confirm-password').fill(password);
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.waitForURL(url => ['/onboarding', '/auth/verify', '/dashboard'].includes(url.pathname), { timeout: 20000 }).catch(async () => {
    const alert = page.getByRole('alert');
    const message = (await alert.count()) ? (await alert.first().innerText()).trim() : 'No signup response was rendered.';
    throw new Error('QA account signup failed: ' + message);
  });

  if (page.url().includes('/auth/verify')) {
    throw new Error('Supabase created the QA account but requires email verification. Verify the message sent to E2E_QA_EMAIL, then rerun this workflow.');
  }
  if (page.url().includes('/onboarding')) await completeOnboarding(page);
  await expect(page).toHaveURL(url => url.pathname === '/dashboard');
});

async function completeOnboarding(page: import('@playwright/test').Page) {
  await page.getByRole('button', { name: 'Senior secondary' }).click();
  await page.getByRole('button', { name: /Continue/ }).click();
  await page.getByLabel('School level / year').selectOption('Form 5');
  await page.getByLabel('Curriculum / exam board').selectOption('Cambridge International');
  await page.getByRole('button', { name: /Continue/ }).click();
  await page.getByRole('button', { name: /^Mathematics/ }).first().click();
  await page.getByRole('button', { name: /Continue/ }).click();
  await page.getByRole('button', { name: /Start learning/ }).click();
  await expect(page).toHaveURL(url => url.pathname === '/dashboard', { timeout: 30000 });
}