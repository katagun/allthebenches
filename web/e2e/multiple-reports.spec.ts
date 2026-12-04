import { test, expect } from '@playwright/test';
import { octoberFrontierUrl } from './fixtures/frontier';

test('reports from distinct series stay unranked without downloading evidence', async ({ page }) => {
  const evidenceRequests: string[] = [];
  page.on('request', request => { if (/evidence-.*\.json/.test(request.url())) evidenceRequests.push(request.url()); });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(octoberFrontierUrl);
  const score = page.getByRole('button', { name: /Claude Fable 5.1, Terminal-Bench 4.0: Multiple evaluation series/ });
  await expect(score).toHaveText('Multiple series');
  await expect(score).toHaveAttribute('title', /grouped by evaluation series/);
  await expect(score).not.toHaveAttribute('data-heat');
  await expect(score).not.toHaveAttribute('data-best');
  expect(evidenceRequests).toHaveLength(0);
  await score.click();
  await expect(page.locator('.evidence-record')).toHaveCount(2);
  await expect(page.locator('.evidence-record').nth(0)).toContainText('55.8');
  await expect(page.locator('.evidence-record').nth(1)).toContainText('57.9');
  expect(evidenceRequests).toHaveLength(1);
});

for (const width of [1440, 390]) {
  test(`highlighting is limited to comparable numeric scores at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(octoberFrontierUrl);
    await expect(page.locator('.score-button:not(.missing)').first()).toBeVisible();
    const neutralScores = page.locator('.score-button:not(.missing):not([data-heat])');
    await expect(neutralScores.first()).toBeVisible();
    await expect(page.locator('.score-button.missing:is([data-heat],[data-best])')).toHaveCount(0);
  });
}
