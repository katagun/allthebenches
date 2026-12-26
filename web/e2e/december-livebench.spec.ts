import { expect, test } from '@playwright/test';

test('December LiveBench separates all seven suites and links their source', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('./');
  await page.getByRole('combobox', { name: 'More model sets' }).click();
  await page.getByRole('option', { name: 'LiveBench · December 16' }).click();
  const table = page.getByRole('table').first();
  await expect(table.locator('tbody tr')).toHaveCount(7);
  await expect(table.locator('tbody tr [data-best]')).toHaveCount(7);
  const score = table.locator('tbody tr').first().locator('[data-best]').first();
  await score.click();
  await expect(page.getByRole('dialog').locator('a[href="https://livebench.ai/data/20261216/table.csv"]').first()).toBeVisible();
});

test('mobile picker selects December coding separately from September', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('./');
  const picker = page.getByRole('button', { name: 'Choose benchmark', exact: true });
  await picker.click();
  await page.getByRole('searchbox', { name: 'Search benchmarks' }).fill('LiveBench V2 · Coding');
  await expect(page.getByRole('option', { name: /2026-09-02/ })).toBeVisible();
  await page.getByRole('option', { name: /2026-12-16/ }).click();
  await expect(picker).toContainText('2026-12-16');
  await expect(page.getByText('coding · 37 of 37 scored', { exact: true })).toBeVisible();
  const scores = page.locator('.portrait-model-card .score-button:not(.missing)');
  await expect(scores).toHaveCount(20);
  await page.getByRole('button', { name: 'Next model cards' }).click();
  await expect(scores).toHaveCount(17);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
