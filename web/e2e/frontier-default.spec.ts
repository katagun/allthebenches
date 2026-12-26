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

test('Frontier keeps Vals and shows seven comparable max-effort LiveBench categories with their own evidence', async ({ page }) => {
  await page.setViewportSize({ width: 2314, height: 1267 });
  await page.goto('./');
  const table = page.getByRole('table', { name: 'Benchmark results, benchmarks in rows' });
  const liveBench = table.locator('tbody tr').filter({ hasText: 'LiveBench V2' });
  await expect(liveBench).toHaveCount(7);
  await expect(liveBench.locator('.score-setup')).toHaveCount(21);
  await expect(liveBench.locator('[data-heat]')).toHaveCount(21);
  await expect(liveBench.locator('[data-best]')).toHaveCount(7);
  await expect(table.locator('tbody tr').first().locator('.benchmark-coverage')).toHaveText('12 of 13 scored');
  // Newest-first alone splits the comparable models across laptop pages.
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(table.locator('thead th')).toHaveCount(8);
  await expect(liveBench.locator('[data-heat]')).toHaveCount(21);
  await page.getByRole('checkbox', { name: '2+ comparable scores' }).check();
  await expect(liveBench).toHaveCount(7);
  const coding = table.getByRole('button', { name: /DeepSeek V4\.1 Flash 1017, LiveBench V2 · coding: 96 %, max reasoning/ });
  await expect(coding).toHaveAttribute('data-best');
  await coding.click();
  const series = page.locator('[data-evaluation-series="livebench_v2_20260902_coding_series_20261205"]');
  await expect(page.getByRole('dialog').locator('a[href="https://livebench.ai/data/20261014/table.csv"]').first()).toBeVisible();
  await expect(series).toContainText('deepseek-v4.1-flash-1017');
});

test('mobile Frontier opens the LiveBench configuration for a category', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('./');
  await page.getByRole('button', { name: 'Choose benchmark', exact: true }).click();
  await page.getByRole('option', { name: /LiveBench V2 · coding .*2026-09-02/ }).click();
  const score = page.getByRole('button', { name: /Kimi K3\.1 Pro, LiveBench V2 · coding: 81\.8 %/ });
  await score.click();
  await expect(page.locator('[data-evaluation-series="livebench_v2_20260902_coding_series_20261205"]')).toContainText('kimi-k3.1-pro');
});

test('mobile benchmark picker distinguishes AA-Omniscience v1.1 and opens the exact report', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('./');
  await page.getByRole('button', { name: 'Choose benchmark', exact: true }).click();
  await page.getByRole('option').filter({ hasText: 'AA-Omniscience' }).filter({ hasText: 'Net score' }).click();
  await expect(page.getByRole('button', { name: 'Choose benchmark', exact: true })).toContainText('v1.1');
  await page.getByRole('button', { name: /Claude Fable 5\.2, AA-Omniscience: 66\.76/ }).click();
  await expect(page.locator('[data-evaluation-series="aa_omniscience_index_v11_20261212"]')).toContainText('Max, Default Fallback');
});
