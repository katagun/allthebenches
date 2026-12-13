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

for (const width of [390, 1440]) {
  test(`December Arena refresh preserves exact model setups and sources at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const revision = '59bcb8bdf6ece76553766e8d78e5008db9c636e9';
    for (const [partition, date, model, label, value] of [
      ['agent', '20261212', 'Claude Fable 5.2', 'Claude Fable 5.2 (Max)', '0.32926081971629273 IPS score'],
      ['webdev', '20261210', 'Claude Fable 5.2', 'Claude Fable 5.2 (xHigh)', '1815.4926677047265 Arena rating points'],
      ['webdev', '20261210', 'MiniMax M4', 'MiniMax-M4', '1732.3468855319468 Arena rating points'],
    ]) {
      await page.goto(`./#/benchmarks/arena_hf_${partition}_overall_${date}`);
      await page.getByRole('searchbox', { name: 'Search scores' }).fill(model);
      const card = page.locator('.entity-score').filter({ has: page.getByRole('link', { name: model, exact: true }) });
      await card.locator('summary').click();
      await expect(card.locator('details[open]')).toContainText(`row '${label}'`);
      await expect(card.locator('details[open]')).toContainText(value);
      await expect(card.locator('.entity-source-link')).toHaveAttribute('href',
        `https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset/blob/${revision}/${partition}/latest-00000-of-00001.parquet`);
    }
  });
}
