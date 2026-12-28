import { test, expect } from '@playwright/test';

function randomLetters(len = 6): string {
  const chars = 'abcdefghijklmnopqrstuvwxyz';
  return Array.from({ length: len }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
}

test.describe('Lessons Library E2E', () => {
  test.skip(
    !process.env.E2E_EMAIL || !process.env.E2E_PASSWORD,
    'Set E2E_EMAIL and E2E_PASSWORD to run authenticated UI tests',
  );

  let createdId: string | null = null;

  test.afterEach(async ({ request }) => {
    if (createdId) {
      await request.delete(`/api/lessons/${createdId}`);
      createdId = null;
    }
  });

  test('lists, searches, filters by status/category, and deletes seeded lesson', async ({ page }) => {
    const uniqueTitle = `[E2E] Playwright Lesson ${randomLetters()}`;
    const seedRes = await page.request.post('/api/lessons', {
      data: {
        title: uniqueTitle,
        category: 'new_believers',
        series: 'New Believers',
        status: 'draft',
      },
    });
    expect(seedRes.status()).toBe(201);
    const seeded = await seedRes.json();
    createdId = seeded.id;

    await page.goto('/lessons');
    await expect(page.getByRole('heading', { name: 'Lessons' })).toBeVisible();
    await expect(page.getByRole('button', { name: /Total lessons/i })).toBeVisible();

    const searchInput = page.getByPlaceholder('Filter by title or series…');
    await searchInput.fill(uniqueTitle);
    const row = page.locator('tr', { hasText: uniqueTitle });
    await expect(row).toBeVisible();

    await page.getByRole('button', { name: 'Status' }).click();
    await page.getByRole('menuitem', { name: 'Draft' }).click();
    await expect(row).toBeVisible();

    await page.getByRole('button', { name: 'Draft' }).click();
    await page.getByRole('menuitem', { name: 'Published' }).click();
    await expect(row).toBeHidden();

    await page.getByRole('button', { name: 'Published' }).click();
    await page.getByRole('menuitem', { name: 'All statuses' }).click();
    await expect(row).toBeVisible();

    await page.getByRole('button', { name: /New Believers/i }).click();
    await expect(row).toBeVisible();
    await page.getByRole('button', { name: /Total lessons/i }).click();
    await expect(row).toBeVisible();

    await row.getByRole('button', { name: 'Row menu' }).click();
    await page.getByRole('menuitem', { name: /Delete/i }).click();
    await expect(page.getByText('Delete this lesson?')).toBeVisible();
    await page.getByRole('button', { name: 'Delete lesson' }).click();

    await expect(row).toBeHidden();
    const checkRes = await page.request.get(`/api/lessons/${createdId}`);
    expect(checkRes.status()).toBe(404);
    createdId = null;
  });
});
