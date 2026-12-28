import fs from 'node:fs';
import path from 'node:path';
import { test as setup } from '@playwright/test';

const AUTH_FILE = path.resolve(__dirname, '../playwright/.auth/user.json');

setup('authenticate Supabase test user', async ({ page }) => {
  fs.mkdirSync(path.dirname(AUTH_FILE), { recursive: true });

  const email = process.env.E2E_EMAIL;
  const password = process.env.E2E_PASSWORD;
  if (!email || !password) {
    // Write empty storageState so dependent chromium specs skip cleanly without ENOENT.
    fs.writeFileSync(AUTH_FILE, JSON.stringify({ cookies: [], origins: [] }, null, 2));
    return;
  }

  await page.goto('/login');
  await page.locator('#signin-email').fill(email);
  await page.locator('#signin-password').fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.waitForURL(/\/lessons/);
  await page.context().storageState({ path: AUTH_FILE });
});
