import { expect, test } from '@playwright/test';

for (const [name, scores, source] of [
  ['DecisionBench', 8, 'decisionbench.lol/leaderboard.json'],
  ['SWE-Decide', 10, 'swe-decide.dev/api/leaderboard'],
  ['TML Varloop', 50, 'thinkingmachines.ai/model-card/tml-d24-varloop-research'],
] as const) {
  test(`${name} exposes the source and preserves evaluation settings`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('./');
    await page.getByRole('combobox', { name: 'More model sets' }).click();
    await page.getByRole('option', { name, exact: true }).click();
    const table = page.getByRole('table').first();
    await expect(table.locator('tbody tr')).toHaveCount(scores);
    if (name === 'TML Varloop') {
      for (const label of ['1 pass', '2 passes', '3 passes', '4 passes', '5 passes']) {
        await expect(table.getByRole('columnheader').filter({ hasText: label })).toHaveCount(1);
      }
      await expect(table.locator('tbody tr [data-best]')).toHaveCount(0);
    }
    await table.locator('tbody tr .score-button:not(.missing)').first().click();
    await expect(page.getByRole('dialog').locator(`a[href*="${source}"]`).first()).toBeVisible();
  });
}
