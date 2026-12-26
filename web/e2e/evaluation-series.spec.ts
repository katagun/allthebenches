import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { DEFAULT_VIEW, type ViewState } from '../src/state/viewState';

function comparisonUrl(configurationId: string, visibleColumnIds: string[], filters = DEFAULT_VIEW.filters): string {
  const view: ViewState = {
    ...DEFAULT_VIEW, presetId: 'all_models_oct2026', compare: true,
    selectedConfigurationIds: [configurationId], visibleColumnIds, filters,
  };
  return `./#/?v=${encodeURIComponent(JSON.stringify(view))}`;
}

for (const width of [1440, 390]) {
  test(`distinct protocols remain separate and unranked at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(comparisonUrl('aa_qwen38_max_unknown', ['aa_automationbench_657']));
    const score = page.getByRole('button', { name: /AutomationBench-AA: Multiple evaluation series/ });
    await expect(score).toHaveText('Multiple series');
    await expect(score).not.toHaveAttribute('data-heat');
    await expect(score).not.toHaveAttribute('data-best');
    await score.click();
    const dialog = page.getByRole('dialog');
    const series = dialog.locator('[data-evaluation-series]');
    await expect(series).toHaveCount(2);
    await expect(series.nth(0).locator('.evidence-record')).toHaveCount(1);
    await expect(series.nth(1).locator('.evidence-record')).toHaveCount(1);
    await expect(series.nth(0)).toContainText('49.23');
    await expect(series.nth(1)).toContainText('56.19');
    await expect(dialog.getByText('Reports conflict within this evaluation series.')).toHaveCount(0);
  });
}

test('conflicting reports within one evaluation series stay disputed', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(comparisonUrl('epoch_config_claude_opus_5_max', ['epoch_arc_agi_2_external']));
  const score = page.getByRole('button', { name: /ARC-AGI-2 \(Epoch\): Disputed result/ });
  await expect(score).toHaveText('Disputed');
  await score.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.locator('[data-evaluation-series]')).toHaveCount(1);
  await expect(dialog.locator('.evidence-record')).toHaveCount(2);
  await expect(dialog.getByText('Reports conflict within this evaluation series.')).toBeVisible();
});

test('the independent filter keeps ARC-AGI and excludes the same setup’s provider report from the drawer and CSV', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(comparisonUrl('claude_opus55_xhigh', ['arc_agi_1_semi_private', 'terminal_bench_4']));
  const arc = page.getByRole('button', { name: /Claude Opus 5.5, ARC-AGI-1: 97.5 %/ });
  const terminal = page.getByRole('button', { name: /Claude Opus 5.5, Terminal-Bench 4.0:/ });
  await expect(terminal).toHaveText('66.4%');
  await page.getByRole('button', { name: /^Filters/ }).click();
  await page.getByRole('checkbox', { name: 'Independent evaluations only' }).check();
  await page.getByRole('button', { name: 'Apply filters', exact: true }).click();
  await expect(arc).toHaveText('97.5%');
  await expect(terminal).toHaveClass(/\bmissing\b/);
  await terminal.click();
  await expect(page.getByRole('dialog').getByText('No matching reports')).toBeVisible();
  await expect(page.getByRole('dialog').locator('.evidence-record')).toHaveCount(0);
  await page.getByRole('button', { name: 'Close', exact: true }).click();

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Export CSV', exact: true }).click(),
  ]);
  const csv = await readFile(await download.path(), 'utf8');
  expect(csv).toContain('"o_arc_claude_opus55_xhigh_arc_agi_1_semi_private"');
  expect(csv).toContain('"excluded by active filters"');
  expect(csv).not.toContain('"o_claude_opus55_terminal_bench_4_021"');
});

for (const width of [1440, 390]) {
  test(`LiveBench keeps both Grok 4.6 xHigh captures unranked at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    for (const [metric, october, december] of [['reasoning', '90.5', '91.2'], ['data_analysis', '73.9', '75.3']]) {
      const benchmark = `livebench_v2_20260902_${metric}`;
      await page.goto(comparisonUrl('livebench_grok46_xhigh', [benchmark]));
      const score = page.getByRole('button', { name: /Grok 4\.6, LiveBench V2 .*Multiple evaluation series/ });
      await expect(score).toHaveText('Multiple series');
      await expect(score).not.toHaveAttribute('data-best');
      await expect(score).not.toHaveAttribute('data-heat');
      await score.click();
      const dialog = page.getByRole('dialog');
      await expect(dialog.locator('[data-evaluation-series]')).toHaveCount(2);
      for (const [suffix, value, url] of [
        ['', october, 'https://github.com/katagun/allthebenches/blob/98f20e729cc005b2ce1a9faf97af2492fd4a1590/data/expansion/source-snapshots/livebench/table_2026_09_02.csv'],
        ['_20261205', december, 'https://livebench.ai/data/20261014/table.csv'],
      ]) {
        const record = dialog.locator(`[data-evaluation-series="${benchmark}_series${suffix}"] .evidence-record`);
        await expect(record.locator('.evidence-value')).toContainText(value);
        await expect(record).toContainText('grok-4.6');
        await expect(record).toContainText('xhigh');
        await expect(record.locator('.source-list a')).toHaveAttribute('href', url);
      }
      await page.getByRole('button', { name: 'Close', exact: true }).click();
    }
  });
}

for (const width of [1440, 390]) {
  test(`Artificial Analysis keeps changed reports separate and unranked at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    for (const [config, benchmark, locator, october, december, refresh] of [
      ['aa_claude_opus55_max', 'aa_mlcr_hard', '[claude-opus-5-5].mlcrOverall', '66.6666666666667 %', '27.7777777777778 %'],
      ['aa_grok47_xhigh', 'aa_gdpval_v21', '[grok-4-7].gdpval', '1,711.07 Elo', '1,719.17 Elo', '1,722.4 Elo'],
      ['aa_grok47_xhigh', 'terminal_science_01', '[grok-4-7].terminalBenchScience', '4.76190476190476 %', '11.4285714285714 %', '13.3333333333333 %'],
      ['aa_grok47_xhigh', 'aa_mlcr_hard', '[grok-4-7].mlcrOverall', '15 %', '20 %'],
    ]) {
      await page.goto(comparisonUrl(config, [benchmark]));
      const score = page.getByRole('button', { name: /Multiple evaluation series/ });
      await expect(score).toHaveText('Multiple series');
      await expect(score).not.toHaveAttribute('data-best');
      await expect(score).not.toHaveAttribute('data-heat');
      await score.click();
      const dialog = page.getByRole('dialog');
      const reports = [['models', october], ['initialModels', december]];
      if (refresh) reports.push(['initialModels', refresh]);
      await expect(dialog.locator('[data-evaluation-series]')).toHaveCount(reports.length);
      for (const [array, value] of reports) {
        const record = dialog.locator('.evidence-record')
          .filter({ has: page.getByText(array + locator, { exact: true }) })
          .filter({ has: page.locator('.evidence-value').filter({ hasText: value }) });
        await expect(record.locator('.evidence-value')).toContainText(value);
        await expect(record.locator('.source-list a')).toHaveAttribute('href', 'https://artificialanalysis.ai/models/mistral-large-4');
      }
      await page.getByRole('button', { name: 'Close', exact: true }).click();
    }
  });
}
