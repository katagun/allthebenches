import { expect, test } from '@playwright/test';

test('INTELLECT-4 evaluation keeps six model columns outside cross-model rankings', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('./');
  await page.getByRole('combobox', { name: 'More model sets' }).click();
  await page.getByRole('option', { name: 'INTELLECT-4 evaluation' }).click();
  const table = page.getByRole('table').first();
  await expect(table.locator('tbody tr')).toHaveCount(14);
  await expect(table.getByRole('columnheader')).toHaveCount(7);
  await expect(table.locator('tbody tr [data-best]')).toHaveCount(0);
  await expect(table).toContainText('INTELLECT-4');
  await table.locator('tbody tr .score-button:not(.missing)').first().click();
  await expect(page.getByRole('dialog').locator('a[href*="PrimeIntellect/INTELLECT-4"]').first()).toBeVisible();
});
