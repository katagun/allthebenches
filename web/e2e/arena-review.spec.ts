import { expect, test } from '@playwright/test';

for (const width of [390, 1440]) {
  test(`Text Arena keeps GPT-5.2 and its High setup separate at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('./#/benchmarks/arena_hf_text_overall_20261122');
    await page.getByRole('searchbox', { name: 'Search scores' }).fill('GPT-5.2');
    const cards = page.locator('.entity-score').filter({ has: page.getByRole('link', { name: 'GPT-5.2', exact: true }) });
    await expect(cards).toHaveCount(2);
    for (const [label, value] of [['GPT-5.2', '1411.9286285080884'], ['GPT-5.2 (High)', '1416.3012428894203']]) {
      const card = cards.filter({ hasText: `row '${label}'` });
      await card.locator('summary').click();
      await expect(card.locator('details[open]')).toContainText(`${value} Arena rating points`);
      await expect(card.locator('.entity-source-link')).toHaveAttribute('href',
        'https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset/blob/c1520cf6165cc53004f972f7907790bb8d0d832e/text/latest-00000-of-00001.parquet');
    }
  });
}
