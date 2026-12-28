import fs from 'node:fs';
import { test, expect } from '@playwright/test';
import { DOCX_MIME, ORIGINAL_DOCX, REFERENCE_DOCX, filePayload } from './helpers/docx';

function randomLetters(len = 6): string {
  const chars = 'abcdefghijklmnopqrstuvwxyz';
  return Array.from({ length: len }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
}

test.describe('Document Workstation E2E', () => {
  test.skip(
    !process.env.E2E_EMAIL || !process.env.E2E_PASSWORD,
    'Set E2E_EMAIL and E2E_PASSWORD to run authenticated UI tests',
  );

  test('uploads fixtures, runs transfer, verifies report and download', async ({ page }) => {
    // Letters-only suffix avoids /api/transfer parsing digits into Postgres lesson.number.
    const targetName = `e2e-climate-${randomLetters()}.docx`;
    let lessonId: string | undefined;
    let runId: string | undefined;

    try {
      await page.goto('/workstation');
      await expect(page.getByRole('heading', { name: 'Document Workstation' })).toBeVisible();

      const fileInputs = page.locator('input[type="file"]');
      await fileInputs.nth(0).setInputFiles({
        name: targetName,
        mimeType: DOCX_MIME,
        buffer: fs.readFileSync(ORIGINAL_DOCX),
      });
      await fileInputs.nth(1).setInputFiles(filePayload(REFERENCE_DOCX));

      const rememberSwitch = page.locator('#remember-default');
      if ((await rememberSwitch.getAttribute('aria-checked')) === 'true') {
        await rememberSwitch.click();
      }

      await page.getByRole('button', { name: 'Default', exact: true }).click();
      await page.getByRole('button', { name: /Transfer formatting/i }).click();

      await page.waitForURL(/\/lessons\/([^/]+)\/report\/([^/]+)/, { timeout: 30_000 });
      const match = new URL(page.url()).pathname.match(/\/lessons\/([^/]+)\/report\/([^/]+)/);
      expect(match).not.toBeNull();
      lessonId = match![1];
      runId = match![2];

      await expect(page.getByRole('heading', { name: 'Format Transfer Verification' })).toBeVisible({
        timeout: 30_000,
      });
      await expect(page.getByText(/Transfer verified|Transferred/).first()).toBeVisible();
      await expect(page.getByText('Paragraphs', { exact: true })).toBeVisible();
      await expect(page.getByText('Roles Transferred', { exact: true })).toBeVisible();

      await page.getByRole('tab', { name: /Role Diff/i }).click();
      await expect(page.getByText(/Body/i).first()).toBeVisible();

      const [download] = await Promise.all([
        page.waitForEvent('download'),
        page.getByRole('button', { name: /Download \.docx/i }).click(),
      ]);
      expect(download.suggestedFilename().endsWith('.docx')).toBe(true);
    } finally {
      if (runId) {
        await page.request.delete(`/api/transfer/${runId}`);
      }
      if (lessonId) {
        await page.request.delete(`/api/lessons/${lessonId}`);
      }
    }
  });
});
