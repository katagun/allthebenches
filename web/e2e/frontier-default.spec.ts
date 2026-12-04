import { expect, test } from '@playwright/test';
import { octoberFrontierUrl } from './fixtures/frontier';

const decemberReleases = [
  'Claude Fable 5.2', 'Gemini 4 Carbon', 'Gemini 4 Hydrogen', 'Gemini 4 Neon',
  'Amazon Ergo', 'Inkling 2 Small', 'Inkling 2 Mini', 'DeepSeek V4.1 Flash 1017',
  'Kimi K3.1 Pro', 'MiniMax M3.1 Flash', 'MiniMax M4', 'Qwen4-Max',
];

test('December Frontier opens with the benchmarked releases and keeps October links valid', async ({ page }) => {
  await page.setViewportSize({ width: 2314, height: 1267 });
  await page.goto('./');
  const table = page.getByRole('table', { name: 'Benchmark results, benchmarks in rows' });
  const frontier = page.getByRole('button', { name: 'Frontier', exact: true });
  const frontierRow = table.locator('tbody tr').first();
  await expect(frontier).toHaveAttribute('aria-pressed', 'true');
  await expect(frontierRow.getByRole('link', { name: 'Vals Index v2.2', exact: true })).toBeVisible();
  await expect(frontierRow.locator('.benchmark-coverage')).toHaveText('12 of 13 scored');
  for (const name of decemberReleases) {
    await expect(table.locator('thead').getByRole('link', { name, exact: true })).toBeVisible();
  }
  const fable = frontierRow.getByRole('button', { name: /Claude Fable 5\.2, Vals Index v2\.2: 70\.06/ });
  await expect(fable).toHaveAttribute('data-best');

  await page.goto(octoberFrontierUrl);
  await expect(frontier).toHaveAttribute('aria-pressed', 'false');
  await expect(frontierRow.getByRole('link', { name: 'Vals Index', exact: true })).toBeVisible();
  await expect(frontierRow.locator('.benchmark-coverage')).toHaveText('1 of 13 scored');
  await expect(table.locator('thead').getByRole('link', { name: 'Claude Fable 5.2' })).toHaveCount(0);
  await frontier.click();
  await expect(fable).toHaveText('70.06%');
  await page.reload();
  await expect(fable).toHaveText('70.06%');
});

test('mobile Frontier opens on Vals Index v2.2 with scores for the December releases', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('./');
  await expect(page.getByRole('button', { name: 'Choose benchmark' })).toContainText('Vals Index v2.2');
  const scores = page.locator('.portrait-model-score .score-button:not(.missing)');
  await expect(scores).toHaveCount(decemberReleases.length);
  for (const name of decemberReleases) {
    const card = page.locator('.portrait-model-card').filter({ has: page.getByRole('link', { name, exact: true }) });
    await expect(card.locator('.mobile-score-bar')).toBeVisible();
  }
});
