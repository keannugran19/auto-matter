import { test, expect } from '@playwright/test';

test('unauthenticated /lessons redirects to /login', async ({ page }) => {
  await page.goto('/lessons');
  await expect(page).toHaveURL(/\/login/);
});

test('unauthenticated /workstation redirects to /login with next param', async ({ page }) => {
  await page.goto('/workstation');
  await expect(page).toHaveURL(/\/login\?next=%2Fworkstation/);
});

test('unauthenticated GET /api/lessons returns 401', async ({ request }) => {
  const res = await request.get('/api/lessons');
  expect(res.status()).toBe(401);
  expect(await res.json()).toEqual({ error: 'Unauthorized' });
});

test('/login renders auth controls and shows error on invalid credentials', async ({ page }) => {
  await page.goto('/login');
  await expect(page.getByRole('tab', { name: 'Sign in' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Create account' })).toBeVisible();

  await page.getByRole('button', { name: 'Forgot password?' }).click();
  await expect(page.getByText('Reset your password')).toBeVisible();
  await page.getByRole('button', { name: 'Back to sign in' }).click();

  await page.locator('#signin-email').fill('invalid-e2e@example.com');
  await page.locator('#signin-password').fill('wrongpass123');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.locator('.text-destructive').first()).toBeVisible({ timeout: 10_000 });
});

test('valid sign-in redirects to /lessons', async ({ page }) => {
  const email = process.env.E2E_EMAIL;
  const password = process.env.E2E_PASSWORD;
  test.skip(!email || !password, 'Set E2E_EMAIL and E2E_PASSWORD to run authenticated UI tests');

  await page.goto('/login');
  await page.locator('#signin-email').fill(email!);
  await page.locator('#signin-password').fill(password!);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/lessons/);
  await expect(page.getByRole('heading', { name: 'Lessons' })).toBeVisible();
});
