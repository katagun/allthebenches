import { test, expect, type Page } from '@playwright/test';
import { octoberFrontierUrl } from './fixtures/frontier';
import { DEFAULT_VIEW, encodeViewState } from '../src/state/viewState';

async function ready(page: Page, matrix = true, url = './') {
  await page.goto(url);
  if (page.viewportSize()!.width <= 1100) {
    await expect(page.locator('.portrait-model-card').first()).toBeVisible();
    if (matrix) await showMatrix(page);
  } else await expect(page.locator('tbody tr').first()).toBeAttached();
  await expect(page.getByText('Updating comparison…', { exact: false })).toHaveCount(0);
}

async function options(page: Page) {
  if (page.viewportSize()!.width > 1100) return;
  if (await page.locator('.mobile-settings[data-state=open]').count()) {
    await page.getByRole('button', { name: 'Done', exact: true }).click();
  } else await page.getByRole('button', { name: /^Options/ }).click();
}
async function advanced(page: Page) {
  if (page.viewportSize()!.width <= 1100 && !await page.locator('.mobile-advanced[open]').count()) await page.locator('.mobile-advanced summary').click();
}
async function showMatrix(page: Page) {
  await options(page);
  await advanced(page);
  await page.getByRole('button', { name: 'Matrix view', exact: true }).click();
  await expect(page.locator('thead')).toBeVisible();
}
async function control(page: Page, name: string) {
  if (page.viewportSize()!.width <= 1100 && !await page.locator('.mobile-settings[data-state=open]').count()) await options(page);
  await page.getByRole('button', { name, exact: true }).click();
  // The new headers can appear while the worker still shows the previous model page.
  if (name === 'All models') await expect(page.getByText('Updating comparison…', { exact: false })).toHaveCount(0);
}

async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
}

for (const width of [320, 375, 390, 430, 768, 1024]) {
  for (const orientation of ['benchmarks', 'models']) {
    test(`${width}px ${orientation}: space budget, controls and sticky scrolling`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await ready(page);
      if (orientation === 'models') {
        await options(page);
        await advanced(page);
        await page.getByRole('combobox', { name: 'Table orientation' }).click();
        await page.getByRole('option', { name: 'Model rows', exact: true }).click();
        await options(page);
      }
      await noOverflow(page);
      const card = await page.locator('.table-card').boundingBox();
      expect(card!.y).toBeLessThan(320);
      expect(card!.height).toBeGreaterThan(844 * 0.5);
      const header = await page.locator('thead').boundingBox();
      expect(header!.height).toBeLessThan(190);
      await expect(page.getByRole('button', { name: 'Options', exact: true })).toHaveAttribute('aria-expanded', 'false');
      // All-model coverage provides enough rows to require vertical scrolling.
      await control(page, 'All models');
      if (page.viewportSize()!.width <= 1100) await options(page);
      await expect(page.locator('tbody tr').nth(15)).toBeAttached();
      const scroll = page.locator('[data-slot="table-container"]');
      await scroll.evaluate(el => { el.scrollTop = 350; el.scrollLeft = 150; });
      await expect.poll(() => scroll.evaluate(el => el.scrollTop)).toBeGreaterThan(100);
      const positions = await scroll.evaluate(el => {
        const box = el.getBoundingClientRect();
        const head = el.querySelector('thead th')!.getBoundingClientRect();
        const label = el.querySelector('tbody .sticky-model-cell')!.getBoundingClientRect();
        return { top: head.top - box.top, left: label.left - box.left, horizontal: el.scrollLeft, overflow: el.scrollWidth - el.clientWidth };
      });
      expect(Math.abs(positions.top)).toBeLessThanOrEqual(2);
      expect(Math.abs(positions.left)).toBeLessThanOrEqual(2);
      if (positions.overflow > 1) expect(positions.horizontal).toBeGreaterThan(0);
      await noOverflow(page);
      await options(page);
      await expect(page.getByRole('button', { name: 'Filters', exact: true })).toBeVisible();
      await noOverflow(page);
      await page.getByRole('button', { name: 'Filters', exact: true }).click();
      await expect(page.getByRole('button', { name: 'Apply filters', exact: true })).toBeInViewport();
      await noOverflow(page);
      await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    });
  }
}

test('desktop toolbar stays on one row', async ({ page }) => {
  await page.setViewportSize({ width: 1422, height: 900 });
  await ready(page);
  await expect(page.getByRole('button', { name: 'Options', exact: true })).toBeHidden();
  await noOverflow(page);
  const centers = await page.locator('.primary-controls .toolbar > :not(.dense-toggle)').evaluateAll(elements => elements.map(el => {
    const r = el.getBoundingClientRect(); return r.top + r.height / 2;
  }));
  expect(Math.max(...centers) - Math.min(...centers)).toBeLessThan(3);
});

for (const width of [375, 390, 430]) {
  test(`${width}px optional dense matrix fits available width`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await ready(page);
    await options(page);
    await advanced(page);
    await page.getByRole('button', { name: 'Dense matrix', exact: true }).click();
    await options(page);
    await expect(page.locator('thead th')).toHaveCount(5);
    const scroll = page.locator('[data-slot="table-container"]');
    expect(await scroll.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    await noOverflow(page);
  });
}

for (const width of [390, 1422]) {
  test(`${width}px choose models, compare and restore shared state`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await ready(page);
    await control(page, 'Choose models');
    await page.getByRole('searchbox', { name: 'Find a model' }).fill('Claude 3');
    const choices = page.getByRole('dialog').getByRole('checkbox');
    await choices.nth(0).check();
    await choices.nth(1).check();
    await page.getByRole('button', { name: 'Compare selected models', exact: true }).click();
    await expect(page.locator('.selection-strip button')).toHaveCount(2);
    if (width <= 1100) await options(page);
    await expect(page.locator('thead th')).toHaveCount(3);
    await noOverflow(page);
    await page.reload();
    if (width <= 1100) await showMatrix(page);
    await expect(page.locator('thead th')).toHaveCount(3);
    if (width <= 1100) {
      await options(page);
      await expect(page.locator('.selection-strip button')).toHaveCount(2);
      await page.getByRole('button', { name: 'Show all rows', exact: true }).click();
      await expect(page.getByRole('button', { name: 'Compare 2 selected', exact: true })).toBeVisible();
      return;
    }
    await expect(page.getByRole('button', { name: 'Compare', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: 'Explore', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Explore', exact: true })).toHaveAttribute('aria-pressed', 'true');
  });
}

test('picker permits more than five selections and discards cancelled edits', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await ready(page);
  await control(page, 'Choose models');
  const choices = page.getByRole('dialog').getByRole('checkbox');
  for (let i = 0; i < 8; i++) await choices.nth(i).check();
  await expect(choices.nth(7)).toBeChecked();
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(page.locator('.selection-strip')).toHaveCount(0);
  await control(page, 'Choose models');
  await expect(page.getByRole('button', { name: 'Compare selected models', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await page.getByRole('button', { name: 'Choose benchmarks', exact: true }).click();
  await page.getByRole('searchbox', { name: 'Find a benchmark' }).fill('GraphWalks');
  await expect(page.locator('.column-group').first()).toContainText('GraphWalks');
  await noOverflow(page);
});

for (const width of [390, 768, 1422]) {
  test(`${width}px model and benchmark pages, evidence and matrix return`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await ready(page);
    await control(page, 'All models');
    if (width <= 1100) await options(page);
    const matrixUrl = page.url();
    const modelLink = page.locator('.model-link').first();
    const modelName = (await modelLink.locator('.model-name').innerText()).trim();
    const modelHeading = page.getByRole('heading', { level: 1, name: modelName, exact: true });
    await modelLink.click();
    await expect(modelHeading).toBeVisible();
    await expect(page.locator('.entity-score').first()).toBeVisible();
    await noOverflow(page);
    await page.reload();
    await expect(modelHeading).toBeVisible();
    await page.locator('.entity-score summary').first().click();
    await expect(page.locator('.entity-score details[open]')).toContainText('Source locator');
    await expect(page.locator('.entity-source-link').first()).toHaveAttribute('href', /^https?:/);
    await page.locator('.entity-score-title a').first().click();
    await expect(page.locator('.entity-kind')).toHaveText('Benchmark variant');
    await expect(page.locator('.entity-score').first()).toBeVisible();
    await noOverflow(page);
    await page.getByRole('searchbox', { name: 'Search scores' }).fill('zzzz-no-match');
    await expect(page.getByText('No scores match your search.')).toBeVisible();
    await page.locator('.entity-back').click();
    if (width <= 1100) await showMatrix(page);
    await expect(page.locator('tbody tr').first()).toBeVisible();
    expect(page.url().replace(/#$/, '')).toBe(matrixUrl.replace(/#$/, ''));
    await page.locator('.benchmark-detail-link').first().click();
    await expect(page.locator('.entity-kind')).toHaveText('Benchmark variant');
    await page.getByRole('link', { name: 'View this benchmark in the matrix →', exact: true }).click();
    if (width <= 1100) await showMatrix(page);
    await expect(page.locator('tbody tr')).toHaveCount(1);
    await noOverflow(page);
    if (width <= 1100) await options(page);
    await page.getByRole('button', { name: 'Choose benchmarks', exact: true }).click();
    await expect(page.getByRole('dialog').getByRole('checkbox', { checked: true })).toBeDisabled();
    await page.getByRole('button', { name: 'Done', exact: true }).click();
  });
}

test('invalid entity URLs are recoverable', async ({ page }) => {
  await page.goto('./#/models/%E0%A4%A');
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
  await page.locator('.entity-back').click();
  await expect(page.locator('tbody tr').first()).toBeVisible();
  await page.goto('./#/benchmarks/not-a-real-benchmark');
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
});


test('wide desktop comparisons keep compact columns and bounded rendering', async ({ page }) => {
  await page.setViewportSize({ width: 2506, height: 1239 });
  await ready(page);
  await control(page, 'Choose models');
  const choices = page.getByRole('dialog').getByRole('checkbox');
  for (let i = 0; i < 20; i++) await choices.nth(i).check();
  await page.getByRole('button', { name: 'Compare selected models', exact: true }).click();
  await expect(page.locator('.selection-strip button')).toHaveCount(20);
  const modelCount = await page.locator('thead th').count() - 1;
  expect(modelCount).toBeGreaterThanOrEqual(14);
  expect(modelCount).toBeLessThanOrEqual(16);
  const widths = await page.locator('thead th:not(:first-child)').evaluateAll(elements => elements.map(el => el.getBoundingClientRect().width));
  for (const width of widths) expect(width).toBeCloseTo(150, 0);
  expect(await page.locator('tbody td').count()).toBeLessThanOrEqual(50 * 25);
  await noOverflow(page);
  await page.getByRole('button', { name: 'Next models', exact: true }).click();
  await expect(page.locator('thead th')).toHaveCount(20 - modelCount + 1);
  const lastWidths = await page.locator('thead th:not(:first-child)').evaluateAll(elements => elements.map(el => el.getBoundingClientRect().width));
  for (const width of lastWidths) expect(width).toBeCloseTo(150, 0);
  expect(new URL(page.url()).searchParams.has('v')).toBe(false);
  expect(new URL(page.url()).hash).toMatch(/^#\/\?v=b1\./);
  const request = page.waitForRequest(request => request.isNavigationRequest());
  await page.reload();
  expect((await request).url().length).toBeLessThan(200);
  await expect(page.locator('.selection-strip button')).toHaveCount(20);
  await expect(page.locator('thead th')).toHaveCount(modelCount + 1);
});

test('model identity logos appear on model and benchmark reference pages', async ({ page }) => {
  await page.goto('./#/models/claude_opus55');
  await expect(page.locator('h1 .model-identity img')).toBeVisible();
  await page.locator('.entity-score-title a').first().click();
  await expect(page.locator('.entity-kind')).toHaveText('Benchmark variant');
  await expect(page.locator('.entity-score-title .model-identity img').first()).toBeVisible();
  const icons = page.locator('.entity-score-title .model-identity img');
  expect(await icons.evaluateAll(images => images.every(img => (img as HTMLImageElement).complete && (img as HTMLImageElement).naturalWidth > 0))).toBe(true);
});

for (const width of [375, 768, 1422]) {
  test(`${width}px searchable catalogs, exact model matrix and coverage`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('./#/models');
    await expect(page.getByRole('heading', { level: 1, name: 'Models', exact: true })).toBeVisible();
    await expect(page.locator('.catalog-card')).toHaveCount(24);
    await noOverflow(page);
    await page.getByRole('searchbox', { name: 'Search catalog' }).fill('Claude Opus 5.5');
    await expect(page.locator('.catalog-card')).toHaveCount(1);
    await expect(page.locator('.catalog-card .model-brand-icon')).toBeVisible();
    await page.locator('.catalog-card-bottom a').click();
    await expect(page.locator('.model-link').first()).toContainText('Claude Opus 5.5');
    await noOverflow(page);
    if (width <= 1100) await options(page);
    await page.getByRole('link', { name: 'Benchmarks', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Benchmark variants' })).toBeVisible();
    await page.getByRole('searchbox', { name: 'Search catalog' }).fill('zzzzz-no-match');
    await expect(page.getByText(/No matches/)).toBeVisible();
    await page.getByRole('button', { name: 'Reset filters' }).click();
    await expect(page.locator('.catalog-card')).toHaveCount(24);
    await noOverflow(page);
    await page.getByRole('link', { name: 'Coverage & evidence', exact: true }).first().click();
    await expect(page.getByRole('heading', { level: 1, name: 'Coverage & evidence' })).toBeVisible();
    await page.locator('.gap-list summary').first().click();
    await expect(page.locator('.gap-list details[open] p')).toBeVisible();
    await expect(page.getByRole('link', { name: 'manifest.json ↓' })).toHaveAttribute('href', /data\/manifest.json$/);
    await noOverflow(page);
    await page.reload();
    await expect(page.getByRole('heading', { level: 1, name: 'Coverage & evidence' })).toBeVisible();
  });
}

for (const width of [375, 1422]) {
  test(`${width}px directory state survives detail navigation, Back and reload`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('./#/models');
    const search = page.getByRole('searchbox', { name: 'Search catalog' });
    await search.fill('Mistral');
    await expect(page.locator('.catalog-card')).toHaveCount(7);
    for (const model of ['Mistral 5 Nano', 'Mistral 5 Flash', 'Mistral Large 4 1029']) {
      await expect(page.locator('.catalog-card').getByRole('link', { name: model, exact: true })).toBeVisible();
    }
    await page.locator('.catalog-card h2 a').first().click();
    await expect(page.locator('.entity-score').first()).toBeVisible();
    await expect(page.locator('.entity-back')).toHaveText('Back to models');
    await page.goBack();
    await expect(search).toHaveValue('Mistral');
    await page.reload();
    await expect(search).toHaveValue('Mistral');
    await page.getByRole('link', { name: 'Benchmarks', exact: true }).click();
    await expect(search).toHaveValue('');
    await search.fill('GraphWalks');
    await page.locator('.catalog-card h2 a').first().click();
    await expect(page.locator('.entity-score').first()).toBeVisible();
    await page.getByRole('link', { name: 'Back to benchmarks', exact: true }).click();
    await expect(search).toHaveValue('GraphWalks');
    await page.getByRole('link', { name: 'Models', exact: true }).click();
    await expect(search).toHaveValue('Mistral');
    await noOverflow(page);
  });
}

test('matrix search is preserved when navigating immediately, then Back and Forward', async ({ page }) => {
  await ready(page);
  await page.getByRole('searchbox', { name: 'Search models, labs, or benchmarks', exact: true }).fill('Gemini');
  await page.getByRole('link', { name: 'Models', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Models', exact: true })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('searchbox', { name: 'Search models, labs, or benchmarks', exact: true })).toHaveValue('Gemini');
  await page.goForward();
  await expect(page.getByRole('heading', { name: 'Models', exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Matrix', exact: true }).click();
  await expect(page.getByRole('searchbox', { name: 'Search models, labs, or benchmarks', exact: true })).toHaveValue('Gemini');
});

for (const theme of ['system', 'class', 'light']) {
  test(`portrait ${theme}: heatmap scores have readable resting and interactive contrast`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ colorScheme: theme === 'system' ? 'dark' : 'light' });
    await ready(page, false);
    if (theme === 'class') await page.evaluate(() => document.documentElement.classList.add('dark'));
    const scores = page.locator('.portrait-model-score .score-button:not(.missing)');
    await expect(scores.first()).toBeVisible();
    for (const interaction of ['rest', 'hover', 'focus']) {
      for (const score of await scores.all()) {
        if (interaction === 'hover') await score.hover();
        if (interaction === 'focus') { await page.mouse.move(0, 0); await page.keyboard.press('Tab'); await score.focus(); }
        const contrast = await score.evaluate(element => {
          const canvas = document.createElement('canvas');
          canvas.width = canvas.height = 1;
          const context = canvas.getContext('2d')!;
          const paint = (color: string) => { context.fillStyle = color; context.fillRect(0, 0, 1, 1); };
          const luminance = () => {
            const rgb = [...context.getImageData(0, 0, 1, 1).data].slice(0, 3).map(value => {
              const c = value / 255;
              return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
            });
            return rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722;
          };
          const ancestors: Element[] = [];
          for (let parent = element.parentElement; parent; parent = parent.parentElement) ancestors.unshift(parent);
          paint('white');
          for (const parent of ancestors) paint(getComputedStyle(parent).backgroundColor);
          const style = getComputedStyle(element);
          paint(style.backgroundColor);
          const heat = getComputedStyle(element, '::before');
          context.globalAlpha = Number(heat.opacity);
          paint(heat.backgroundColor);
          context.globalAlpha = 1;
          const background = luminance();
          paint(style.color);
          const text = luminance();
          return (Math.max(text, background) + .05) / (Math.min(text, background) + .05);
        });
        expect(contrast).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
}

for (const theme of ['system', 'class']) {
  for (const orientation of ['benchmarks', 'models']) {
    test(`dark ${theme} ${orientation}: score hover and focus retain readable contrast`, async ({ page }) => {
      // Keep both members of a comparable Frontier series on the same model page.
      await page.setViewportSize({ width: 2314, height: 900 });
      await page.emulateMedia({ colorScheme: theme === 'system' ? 'dark' : 'light' });
      await ready(page);
      if (theme === 'class') await page.evaluate(() => document.documentElement.classList.add('dark'));
      if (orientation === 'models') {
        await advanced(page);
        await page.getByRole('combobox', { name: 'Table orientation' }).click();
        await page.getByRole('option', { name: 'Model rows', exact: true }).click();
      }
      const score = page.locator('.score-button[data-heat]').first();
      await expect(score).toBeVisible();
      for (const interaction of ['hover', 'focus']) {
        if (interaction === 'hover') await score.hover();
        else { await page.mouse.move(0, 0); await page.keyboard.press('Tab'); await score.focus(); }
        if (interaction === 'focus') expect(await score.evaluate(element => element.matches(':focus-visible'))).toBe(true);
        const contrast = await score.evaluate(element => {
          const style = getComputedStyle(element);
          const canvas = document.createElement('canvas');
          canvas.width = canvas.height = 1;
          const context = canvas.getContext('2d')!;
          const luminance = (color: string) => {
            context.clearRect(0, 0, 1, 1); context.fillStyle = color; context.fillRect(0, 0, 1, 1);
            const rgb = [...context.getImageData(0, 0, 1, 1).data].slice(0, 3).map(v => {
              const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
            });
            return rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722;
          };
          const text = luminance(style.color), background = luminance(style.backgroundColor);
          return (Math.max(text, background) + .05) / (Math.min(text, background) + .05);
        });
        expect(contrast).toBeGreaterThanOrEqual(4.5);
      }
    });
  }
}

test('portrait cards switch benchmarks and keep evidence, model details, selection, and missing scores available', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await ready(page, false);
  const cards = page.locator('.portrait-model-card');
  await expect(page.locator('.portrait-comparison')).toBeVisible();
  await expect(page.locator('.portrait-comparison tbody')).toHaveCount(0);
  await expect(cards.first()).toBeVisible();
  const numericScore = page.locator('.portrait-model-score .score-button:not(.missing)').first();
  await expect(numericScore).toBeVisible();
  expect(await numericScore.evaluate(button => { const parent = getComputedStyle(button.parentElement!); return parent.position === 'relative' && parent.isolation === 'isolate'; })).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('portrait-cards-390x844.png'), fullPage: false });

  const picker = page.locator('.portrait-benchmark-picker');
  const originalTitle = await picker.locator('strong').innerText();
  const originalUrl = page.url();
  await picker.click();
  const search = page.getByRole('searchbox', { name: 'Search benchmarks' });
  await search.fill('GraphWalks');
  await expect(page.getByRole('option').first()).toBeVisible();
  await expect(picker.locator('strong')).toHaveText(originalTitle);
  const newBenchmark = await page.getByRole('option').first().locator('strong').innerText();
  await page.getByRole('option').first().click();
  await expect(picker.locator('strong')).toHaveText(newBenchmark);
  expect(page.url()).not.toBe(originalUrl);
  await page.reload();
  await expect(picker.locator('strong')).toHaveText(newBenchmark);
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(page.locator('.portrait-comparison')).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('.portrait-comparison')).toBeVisible();
  await expect(page.locator('.portrait-benchmark-picker strong')).toHaveText(newBenchmark);

  const evidenceScore = page.locator('.portrait-model-card .score-button').first();
  await evidenceScore.click();
  await expect(page.getByRole('heading', { name: 'Result evidence' })).toBeVisible();
  await expect(page.getByText('Configuration', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).click();

  const selectedModel = page.locator('.portrait-model-card .model-link').first();
  const modelName = (await selectedModel.locator('.model-name').innerText()).trim();
  await selectedModel.click();
  await expect(page.getByRole('heading', { level: 1, name: modelName, exact: true })).toBeVisible();
  await page.locator('.entity-back').click();
  await expect(page.locator('.portrait-comparison')).toBeVisible();
  await options(page);
  const hideEmpty = page.getByLabel('Hide rows empty on this page');
  if (await hideEmpty.isChecked()) await hideEmpty.uncheck();
  await options(page);
  await expect(page.locator('.portrait-model-card .score-button.missing').first()).toBeVisible();
  await options(page);
  await advanced(page);
        await page.getByRole('combobox', { name: 'Table orientation' }).click();
  await page.getByRole('option', { name: 'Model rows', exact: true }).click();
  await options(page);
  await expect(page.locator('thead')).toBeVisible();
  await expect(page.locator('.portrait-comparison')).toBeHidden();
});

test('landscape uses model rows and desktop remains a matrix', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await ready(page, false);
  await expect(page.locator('.portrait-model-card').first()).toBeVisible();
  await expect(page.locator('table')).toHaveCount(0);
  await noOverflow(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.locator('thead')).toBeVisible();
  await noOverflow(page);
});

test('benchmark rows stay compact with linked names and separate sorting', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await ready(page);
  await expect(page.getByText('About benchmark', { exact: true })).toHaveCount(0);
  const label = page.locator('tbody .benchmark-detail-link').first();
  await expect(label).toHaveAttribute('href', /benchmarks/);
  const firstRow = page.locator('tbody tr').first();
  expect((await firstRow.boundingBox())!.height).toBeLessThanOrEqual(48);
  await label.focus();
  await expect(page.getByRole('tooltip')).toContainText('is better');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('tooltip')).toHaveCount(0);
  await firstRow.getByRole('button', { name: /^Sort by/ }).click();
  await expect(page.locator('table')).toBeVisible();
  await expect(page.locator('.entity-kind')).toHaveCount(0);
  await page.locator('tbody .benchmark-detail-link').first().click();
  await expect(page.locator('.entity-kind')).toHaveText('Benchmark variant');
});

test('expanded catalog keeps categories and numeric scores inside compact desktop bounds', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await ready(page);
  await control(page, 'All models');
      if (page.viewportSize()!.width <= 1100) await options(page);
  await expect(page.getByText('Updating comparison…', { exact: false })).toHaveCount(0);
  await expect(page.locator('.results-caption').first()).toContainText('configurations');
  expect((await page.locator('.category-nav').boundingBox())!.height).toBeLessThanOrEqual(44);
  expect(await page.locator('.score-button').evaluateAll(buttons => buttons.filter(button => /^[-\d]/.test(button.textContent ?? '') && button.scrollWidth > button.clientWidth + 1).length)).toBe(0);
  await noOverflow(page);
});

test('cold matrix renders without evidence downloads and lazy evidence remains accessible', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', request => { if (request.url().includes('/data/')) requests.push(request.url()); });
  await page.route('**/data/details.json', route => route.abort());
  await page.route('**/data/results.json', route => route.abort());
  await ready(page);
  expect(requests.filter(url => url.endsWith('/comparison.json'))).toHaveLength(1);
  expect(requests.some(url => /evidence-.*\.json/.test(url))).toBe(false);
  await page.locator('.score-button:not(.missing)').first().click();
  await expect(page.getByRole('heading', { name: 'Result evidence', exact: true })).toBeVisible();
  await expect(page.locator('.evidence-record').first()).toBeVisible();
  expect(requests.filter(url => /evidence-.*\.json/.test(url))).toHaveLength(1);
});

test('Mistral missing cells link to other setups without substituting their scores', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await ready(page);
  await page.getByRole('searchbox', { name: 'Search models, labs, or benchmarks', exact: true }).fill('Mistral');
  const alternate = page.getByRole('button', { name: /Mistral Large 4, Vals Index: No score for this setup/ });
  await expect(alternate).toHaveText(/^—\s*Reports$/);
  await expect(alternate).toHaveAttribute('title', /View reports for other setups/);
  await expect(alternate).not.toHaveAttribute('data-heat');
  await expect(alternate).not.toHaveAttribute('data-best');
  await alternate.click();
  await expect(page.getByRole('heading', { name: 'Reports for other setups (1)' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Vals AI/ })).toBeVisible();
  await page.locator('.alternative-setup').click();
  await expect(page.locator('.evidence-record')).toContainText('48.66');
  await expect(page.getByRole('heading', { name: 'Sources', exact: true })).toBeVisible();
});

test('benchmark coverage and comparable-series winners follow the visible model page', async ({ page }) => {
  await page.setViewportSize({ width: 2314, height: 1267 });
  await ready(page, true, octoberFrontierUrl);
  const vals = page.locator('tbody tr').filter({ has: page.getByRole('link', { name: 'Vals Index', exact: true }) });
  await expect(vals.locator('.benchmark-coverage')).toHaveText('1 of 13 scored');
  await expect(vals.getByRole('button', { name: /Gemini 4 Argon, Vals Index: 68.9/ })).toBeVisible();
  await expect(vals.locator('[data-best], [data-heat]')).toHaveCount(0);

  const terminal = page.locator('tbody tr').filter({ has: page.getByRole('link', { name: 'Terminal-Bench 4.0', exact: true }) });
  await expect(terminal.locator('.benchmark-coverage')).toHaveText('6 of 13 scored');
  await expect(terminal.locator('[data-best]')).toHaveText('57.1%');
  await expect(terminal.locator('[data-heat]')).toHaveCount(2);
  await expect(terminal.getByRole('button', { name: /GPT-6 Astra, Terminal-Bench 4.0: 57.9/ })).not.toHaveAttribute('data-best');

  await page.getByRole('button', { name: 'Next models' }).click();
  await expect(vals.locator('.benchmark-coverage')).toHaveText('0 of 2 scored');
  await expect(terminal.locator('[data-best], [data-heat]')).toHaveCount(0);

  await page.getByRole('combobox', { name: 'Table orientation' }).click();
  await page.getByRole('option', { name: 'Model rows', exact: true }).click();
  await expect(page.getByRole('columnheader').filter({ has: page.getByRole('link', { name: 'Vals Index', exact: true }) })
    .locator('.benchmark-coverage')).toHaveText('1 of 15 scored');
});

test('All models puts comparable benchmarks first on each model page without hiding other rows', async ({ page }) => {
  await page.setViewportSize({ width: 2314, height: 1267 });
  await ready(page);
  await control(page, 'All models');
  const order = page.getByRole('combobox', { name: 'Benchmark row order' });
  const filter = page.getByRole('checkbox', { name: '2+ comparable scores', exact: true });
  const table = page.getByRole('table', { name: 'Benchmark results, benchmarks in rows' });
  const benchmarks = table.locator('tbody .benchmark-detail-link');
  const comparable = table.locator('tbody tr:has([data-best]) .benchmark-detail-link');
  const modelPages = page.getByRole('navigation', { name: 'Model column pages' });
  const benchmarkPages = page.getByRole('navigation', { name: 'Benchmark row pages' });

  await expect(order).toHaveText('Comparable scores first');
  await expect(filter).not.toBeChecked();
  await expect(benchmarks).toHaveCount(50);
  const openingRows = await benchmarks.allTextContents();
  await filter.check();
  await expect(benchmarkPages).toContainText(/hidden/);
  const matchingRows = await benchmarks.allTextContents();
  expect(matchingRows.length).toBeGreaterThan(0);
  expect(matchingRows.length).toBeLessThan(openingRows.length);
  // New releases shift the first page. Each retained top-level result must
  // preserve its position and show a real winner in an exact series.
  const topLevel = await table.locator('tbody tr:not(.leaderboard-slice) .benchmark-detail-link').allTextContents();
  expect(topLevel.length).toBeGreaterThan(0);
  expect(openingRows.slice(0, topLevel.length)).toEqual(topLevel);
  for (const group of ['WebDev', 'Text', 'Vision', 'Document', 'Agent']) {
    const row = table.locator('tbody tr').filter({ has: page.getByRole('button', { name: `Expand ${group} Arena results` }) });
    await expect(row.locator('[data-best]').first()).toBeVisible();
  }
  await expect(comparable).toHaveCount(matchingRows.length);
  await filter.uncheck();

  await benchmarkPages.getByRole('button', { name: 'Next benchmarks' }).click();
  await expect(benchmarkPages).toContainText('Benchmarks 51–100');
  const scroll = page.locator('.transposed-scroll');
  await scroll.evaluate(element => { element.scrollTop = 500; });
  await expect.poll(() => scroll.evaluate(element => element.scrollTop)).toBeGreaterThan(0);
  await modelPages.getByRole('button', { name: 'Next models' }).click();
  await expect(benchmarkPages).toContainText('Benchmarks 1–50');
  await expect.poll(() => scroll.evaluate(element => element.scrollTop)).toBe(0);
  await expect.poll(() => benchmarks.allTextContents()).not.toEqual(openingRows);
  const secondPageLead = await comparable.first().textContent() ?? '';
  await expect(benchmarks.first()).toHaveText(secondPageLead);
  const secondPageRows = await benchmarks.allTextContents();

  const currentModelPage = await modelPages.locator('span').filter({ hasText: /^Models / }).textContent();
  await order.click();
  await page.getByRole('option', { name: 'Catalog order' }).click();
  await expect(order).toHaveText('Catalog order');
  await expect(modelPages).toContainText(currentModelPage ?? '');
  await expect.poll(() => benchmarks.allTextContents()).not.toEqual(secondPageRows);
  const catalogOrderedRows = await benchmarks.allTextContents();
  expect(catalogOrderedRows).not.toEqual(openingRows);
  await page.reload();
  await expect(order).toHaveText('Catalog order');
  await expect.poll(() => benchmarks.allTextContents()).toEqual(catalogOrderedRows);
});

test('All models groups Text Arena under its latest overall result', async ({ page }) => {
  await page.setViewportSize({ width: 2314, height: 1267 });
  await ready(page);
  await control(page, 'All models');
  const table = page.getByRole('table', { name: 'Benchmark results, benchmarks in rows' });
  const expand = table.getByRole('button', { name: 'Expand Text Arena results' });
  const collapse = table.getByRole('button', { name: 'Collapse Text Arena results' });
  const overall = table.locator('tbody tr').filter({ has: page.getByRole('button', { name: 'Expand Text Arena results' }) });
  const slices = table.locator('tbody tr.leaderboard-slice[data-leaderboard-group="text"]');
  const benchmarkPages = page.getByRole('navigation', { name: 'Benchmark row pages' });

  const response = await page.request.get(new URL('./data/catalog.json', page.url()).href);
  expect(response.ok()).toBeTruthy();
  const catalog = await response.json() as { benchmarks: { id: string; family_id: string; version: string }[] };
  const latest = catalog.benchmarks.filter(item => ['arena_text_preference', 'arena_hf_text_overall'].includes(item.family_id))
    .sort((a, b) => b.version.localeCompare(a.version))[0];
  const totalResults = catalog.benchmarks.filter(item => item.family_id === 'arena_text_preference' || item.family_id.startsWith('arena_hf_text_')).length;
  await expect(benchmarkPages).toContainText(/Benchmarks 1–50 of \d+/);
  const pageLabel = benchmarkPages.locator('span[aria-live]');
  const openingPage = await pageLabel.innerText();
  const overallLink = overall.locator('.benchmark-detail-link');
  await expect(overallLink).toBeVisible();
  expect((await overallLink.getAttribute('href'))?.split('?')[0].split('/').at(-1)).toBe(latest.id);
  await expect(overall.locator('.benchmark-variant-label')).toHaveText(`Overall · ${latest.version.match(/\d{4}-\d{2}-\d{2}/)?.[0]}`);
  await expect(slices).toHaveCount(0);

  await expand.focus();
  await expand.press('Space');
  await expect(collapse).toHaveAttribute('aria-expanded', 'true');
  const slicePages = table.getByRole('navigation', { name: 'Text Arena result pages' });
  await expect(slicePages).toContainText(`1–24 of ${totalResults - 1}`);
  await expect(slices).toHaveCount(24);
  await expect(slices.first().locator('.benchmark-variant-label')).toHaveText(/^2026-/);
  await slicePages.getByRole('button', { name: 'Next Text Arena results' }).click();
  await expect(slicePages).toContainText(`25–48 of ${totalResults - 1}`);
  await expect(pageLabel).toHaveText(openingPage);
  await collapse.click();
  await expect(slices).toHaveCount(0);

  const filter = page.getByRole('checkbox', { name: '2+ comparable scores', exact: true });
  await page.getByRole('button', { name: 'Next models' }).click();
  await filter.check();
  await expand.click();
  await expect(slices).toHaveCount(24);
  await expect(slices.filter({ hasNot: page.locator('[data-best]') })).toHaveCount(0);

  await filter.uncheck();
  await page.getByRole('searchbox', { name: 'Search models, labs, or benchmarks', exact: true }).fill('Text Arena · Chinese');
  await expect(collapse).toBeVisible();
  await expect(slices.locator('.benchmark-variant-label').filter({ hasText: '2026-10-15' })).toHaveCount(1);
  await expect(slices.locator('.benchmark-variant-label').filter({ hasText: '2026-11-22' })).toHaveCount(1);
  await expect(table.locator(`a[href*="/benchmarks/${latest.id}?"]`)).toHaveCount(0);
});

test('All models expands Vision, Search, WebDev, and Document Arena independently', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const groups = [
    { id: 'vision', name: 'Vision Arena', date: '2026-11-25', overall: 'arena_hf_vision_overall_20261125',
      slices: ['arena_vision_overall_bt_20261009', 'arena_hf_vision_ocr_20261125', 'arena_hf_vision_style_control_overall_20261125'] },
    { id: 'search', name: 'Search Arena', date: '2026-11-19', overall: 'arena_hf_search_overall_20261119',
      slices: ['arena_search_overall_bt_20261013', 'arena_hf_search_factuality_overall_20261119', 'arena_hf_search_style_control_overall_20261119'] },
    { id: 'webdev', name: 'WebDev Arena', date: '2026-12-10', overall: 'arena_hf_webdev_overall_20261210',
      slices: ['arena_webdev_overall_bt_20261016', 'arena_hf_webdev_overall_20261202', 'arena_hf_webdev_overall_20261204',
        'arena_hf_webdev_image_to_webdev_20261130', 'arena_hf_webdev_webdev_20261210',
        'arena_hf_webdev_webdev_html_20261210', 'arena_hf_webdev_webdev_react_20261210',
        'arena_hf_webdev_webdev_html_20261202', 'arena_hf_webdev_webdev_html_20261204',
        'arena_hf_webdev_webdev_react_20261202', 'arena_hf_webdev_webdev_react_20261204'] },
    { id: 'document', name: 'Document Arena', date: '2026-11-30', overall: 'arena_hf_document_overall_20261130',
      slices: ['arena_hf_document_overall_20260913', 'arena_hf_document_style_control_overall_20260913', 'arena_hf_document_style_control_overall_20261130'] },
  ];
  const epochId = 'epoch_webdev_arena_external';
  const visibleColumnIds = [...groups.flatMap(group => [group.overall, ...group.slices]), epochId];
  const shared = encodeViewState({ ...DEFAULT_VIEW, presetId: 'all_models_oct2026', visibleColumnIds });
  await ready(page, true, `./#/?v=${shared}`);
  const table = page.getByRole('table', { name: 'Benchmark results, benchmarks in rows' });
  await expect(table.locator('tbody .benchmark-detail-link')).toHaveCount(groups.length + 1);
  for (const group of groups) {
    const expand = table.getByRole('button', { name: `Expand ${group.name} results`, exact: true });
    const overall = table.locator(`tbody tr[data-leaderboard-group="${group.id}"]`).first();
    await expect(expand).toHaveAttribute('aria-expanded', 'false');
    await expect(overall.locator('.benchmark-variant-label')).toHaveText(`Overall · ${group.date}`);
    const href = await overall.locator('.benchmark-detail-link').getAttribute('href');
    expect(href?.split('?')[0].split('/').at(-1)).toBe(group.overall);
    await expand.click();
    const slices = table.locator(`tbody .leaderboard-slice[data-leaderboard-group="${group.id}"]`);
    await expect(slices).toHaveCount(group.slices.length);
    const ids = await slices.locator('a').evaluateAll(links => links.map(link => link.getAttribute('href')?.split('?')[0].split('/').at(-1)));
    expect(ids.sort()).toEqual([...group.slices].sort());
  }

  await table.getByRole('button', { name: 'Collapse Search Arena results', exact: true }).click();
  await expect(table.getByRole('button', { name: 'Collapse Vision Arena results', exact: true })).toHaveAttribute('aria-expanded', 'true');
  await expect(table.getByRole('button', { name: 'Collapse WebDev Arena results', exact: true })).toHaveAttribute('aria-expanded', 'true');
  for (const [id, date] of [['arena_hf_webdev_webdev_html_20261202', '2026-12-02'],
    ['arena_hf_webdev_webdev_html_20261204', '2026-12-04'], ['arena_hf_webdev_webdev_react_20261202', '2026-12-02'],
    ['arena_hf_webdev_webdev_react_20261204', '2026-12-04']]) {
    const slice = table.locator('.leaderboard-slice[data-leaderboard-group="webdev"]')
      .filter({ has: page.locator(`a[href*="/benchmarks/${id}?"]`) });
    await expect(slice.locator('.benchmark-variant-label')).toHaveText(date);
  }
  await expect(table.getByRole('button', { name: 'Collapse Document Arena results', exact: true })).toHaveAttribute('aria-expanded', 'true');
  const epoch = table.locator(`a[href*="/benchmarks/${epochId}?"]`);
  await expect(epoch).toBeVisible();

  await page.getByRole('searchbox', { name: 'Search models, labs, or benchmarks', exact: true }).fill('WebDev Arena');
  await expect(table.getByRole('button', { name: 'Expand WebDev Arena results', exact: true })).toBeVisible();
  await expect(table.getByRole('button', { name: /Vision Arena results/ })).toHaveCount(0);
  await expect(table.getByRole('button', { name: /Search Arena results/ })).toHaveCount(0);
  await expect(epoch).toBeVisible();
});

test('All models groups Agent Arena signals under its overall IPS score', async ({ page }) => {
  await page.setViewportSize({ width: 2314, height: 1267 });
  await ready(page);
  await control(page, 'All models');
  const search = page.getByRole('searchbox', { name: 'Search models, labs, or benchmarks', exact: true });
  const table = page.getByRole('table', { name: 'Benchmark results, benchmarks in rows' });
  const expand = table.getByRole('button', { name: 'Expand Agent Arena results', exact: true });
  const collapse = table.getByRole('button', { name: 'Collapse Agent Arena results', exact: true });
  const overall = table.locator('tr[data-leaderboard-group="agent"]:not(.leaderboard-slice)');
  const slices = table.locator('.leaderboard-slice[data-leaderboard-group="agent"]');

  const response = await page.request.get(new URL('./data/catalog.json', page.url()).href);
  expect(response.ok()).toBeTruthy();
  const catalog = await response.json() as { benchmarks: { id: string; family_id: string; version: string }[] };
  const results = catalog.benchmarks.filter(item => item.family_id === 'arena_agent_signals' || item.family_id.startsWith('arena_hf_agent_'));
  const latest = results.filter(item => item.family_id === 'arena_hf_agent_overall')
    .sort((a, b) => b.version.localeCompare(a.version))[0];
  await search.fill('Agent Arena');
  await expect(expand).toHaveAttribute('aria-expanded', 'false');
  await expect(overall.locator('.benchmark-variant-label')).toHaveText(
    `Overall · IPS score · ${latest.version.match(/\d{4}-\d{2}-\d{2}/)?.[0]}`);
  const href = await overall.locator('.benchmark-detail-link').getAttribute('href');
  expect(href?.split('?')[0].split('/').at(-1)).toBe(latest.id);
  await expect(slices).toHaveCount(0);

  await expand.click();
  await expect(slices).toHaveCount(Math.min(24, results.length - 1));
  await collapse.click();
  await expect(slices).toHaveCount(0);

  await search.fill('Agent Arena Bash Reliability');
  await expect(collapse).toHaveAttribute('aria-expanded', 'true');
  await expect(overall).toHaveCount(0);
  for (const date of ['2026-12-03', '2026-12-04', '2026-12-12']) {
    const id = `arena_hf_agent_bash_reliability_overall_${date.replaceAll('-', '')}`;
    const bash = slices.filter({ has: page.locator(`a[href*="/benchmarks/${id}?"]`) });
    await expect(bash.locator('.benchmark-variant-label')).toHaveText(`IPS score · ${date}`);
  }

  await search.fill('Agent Arena Confirmed Success');
  await expect(collapse).toHaveAttribute('aria-expanded', 'true');
  await expect(overall).toHaveCount(0);
  const confirmedSuccess = results.filter(item => item.id === 'arena_agent_confirmed_success_20261016'
    || item.family_id === 'arena_hf_agent_task_outcome_explicit_overall');
  await expect(slices).toHaveCount(Math.min(24, confirmedSuccess.length));
  const labels = slices.locator('.benchmark-variant-label');
  await expect(labels.filter({ hasText: /^percent · 2026-10-16$/ })).toHaveCount(1);
  await expect(labels.filter({ hasText: /^IPS score · 2026-10-16$/ })).toHaveCount(1);
  for (const date of ['2026-12-03', '2026-12-04', '2026-12-12']) {
    const id = `arena_hf_agent_task_outcome_explicit_overall_${date.replaceAll('-', '')}`;
    const result = slices.filter({ has: page.locator(`a[href*="/benchmarks/${id}?"]`) });
    await expect(result.locator('.benchmark-variant-label')).toHaveText(`IPS score · ${date}`);
  }

  const shared = encodeViewState({ ...DEFAULT_VIEW, presetId: 'all_models_oct2026',
    visibleColumnIds: ['arena_agent_net_improvement_20261016', 'arena_hf_agent_overall_20261016'] });
  await ready(page, true, `./#/?v=${shared}`);
  await expect(overall.locator('.benchmark-variant-label')).toHaveText('Overall · IPS score · 2026-10-16');
  await expand.click();
  await expect(slices.locator('.benchmark-variant-label')).toHaveText('percent · 2026-10-16');
});

test('All models shows the publisher LiveBench Overall and expands V2 categories before V1 tasks', async ({ page }) => {
  await page.setViewportSize({ width: 2314, height: 1267 });
  await ready(page);
  await control(page, 'All models');
  const search = page.getByRole('searchbox', { name: 'Search models, labs, or benchmarks', exact: true });
  await search.fill('LiveBench');
  const table = page.getByRole('table', { name: 'Benchmark results, benchmarks in rows' });
  const expand = table.getByRole('button', { name: 'Expand LiveBench results', exact: true });
  const collapse = table.getByRole('button', { name: 'Collapse LiveBench results', exact: true });
  const overall = table.locator('tr[data-leaderboard-group="livebench"]:not(.leaderboard-slice)');
  const slices = table.locator('.leaderboard-slice[data-leaderboard-group="livebench"]');

  await expect(expand).toHaveAttribute('aria-expanded', 'false');
  await expect(overall.locator('.benchmark-variant-label')).toHaveText('Overall · V2 · 2026-09-02');
  const href = await overall.locator('.benchmark-detail-link').getAttribute('href');
  expect(href?.split('?')[0].split('/').at(-1)).toBe('livebench_v2_20260902_overall');
  await expect(slices).toHaveCount(0);

  await expand.click();
  const pages = table.getByRole('navigation', { name: 'LiveBench result pages' });
  await expect(pages).toContainText('1–24 of 37');
  await expect(slices.locator('.benchmark-variant-label').filter({ hasText: /^V2 · / })).toHaveCount(14);
  await expect(slices.nth(6).locator('.benchmark-variant-label')).toHaveText('V2 · 2026-12-16');
  await expect(slices.nth(13).locator('.benchmark-variant-label')).toHaveText('V2 · 2026-09-02');
  await expect(slices.nth(14).locator('.benchmark-variant-label')).toHaveText('V1 · 2026-06-25');
  await pages.getByRole('button', { name: 'Next LiveBench results' }).click();
  await expect(pages).toContainText('25–37 of 37');
  await expect(slices).toHaveCount(13);
  await collapse.click();
  await expect(slices).toHaveCount(0);

  await search.fill('LiveBench V2 · coding');
  await expect(collapse).toHaveAttribute('aria-expanded', 'true');
  await expect(overall).toHaveCount(0);
  await expect(slices).toHaveCount(2);
  await expect(slices.locator('.benchmark-detail-link')).toHaveText([/coding/i, /coding/i]);
});

test('All models keeps Vals Index v2.2 as the collapsed Vals row', async ({ page }) => {
  await page.setViewportSize({ width: 2314, height: 1267 });
  await ready(page);
  await control(page, 'All models');
  const search = page.getByRole('searchbox', { name: 'Search models, labs, or benchmarks', exact: true });
  const table = page.getByRole('table', { name: 'Benchmark results, benchmarks in rows' });
  const expand = table.getByRole('button', { name: 'Expand Vals results', exact: true });
  const collapse = table.getByRole('button', { name: 'Collapse Vals results', exact: true });
  const overall = table.locator('tr[data-leaderboard-group="vals"]:not(.leaderboard-slice)');
  const slices = table.locator('.leaderboard-slice[data-leaderboard-group="vals"]');

  const response = await page.request.get(new URL('./data/catalog.json', page.url()).href);
  expect(response.ok()).toBeTruthy();
  const catalog = await response.json() as { benchmarks: { id: string; family_id: string }[] };
  const expected = catalog.benchmarks.filter(item => /^vals(?:_|$)/.test(item.family_id)
    && !['vals_index_v22', 'vals_terminal_bench_science_unversioned_as_reported',
      'vals_swe_bench_verified_unversioned_as_reported'].includes(item.id));
  const link = table.getByRole('link', { name: 'Vals Index v2.2', exact: true });
  await expect(link).toBeVisible();
  await expect(expand).toHaveAttribute('aria-expanded', 'false');
  await expect(slices).toHaveCount(0);

  await search.fill('Vals');
  await expect(table.locator('tr[data-leaderboard-group="terminal-bench"] a[href*="/benchmarks/vals_terminal_bench_science_unversioned_as_reported?"]')).toBeVisible();
  await expect(table.locator('tr[data-leaderboard-group="swe-bench"] a[href*="/benchmarks/vals_swe_bench_verified_unversioned_as_reported?"]')).toBeVisible();
  const href = await overall.getByRole('link', { name: 'Vals Index v2.2', exact: true }).getAttribute('href');
  expect(href?.split('?')[0].split('/').at(-1)).toBe('vals_index_v22');
  await expand.click();
  const pages = table.getByRole('navigation', { name: 'Vals result pages' });
  const ids: string[] = [];
  for (let offset = 0; offset < expected.length; offset += 24) {
    await expect(pages).toContainText(`${offset + 1}–${Math.min(offset + 24, expected.length)} of ${expected.length}`);
    const hrefs = await slices.locator('.benchmark-detail-link').evaluateAll(links => links.map(link => link.getAttribute('href') ?? ''));
    ids.push(...hrefs.map(href => href.split('?')[0].split('/').at(-1) ?? ''));
    if (offset + 24 < expected.length) await pages.getByRole('button', { name: 'Next Vals results' }).click();
  }
  expect(ids.sort()).toEqual(expected.map(item => item.id).sort());
  await collapse.click();
  await expect(slices).toHaveCount(0);

  await search.fill('Finance Agent');
  await expect(collapse).toHaveAttribute('aria-expanded', 'true');
  await expect(overall).toHaveCount(0);
  await expect(slices.getByRole('link', { name: 'Vals Finance Agent v2', exact: true })).toBeVisible();
});

test('All models groups Artificial Analysis under its Intelligence Index', async ({ page }) => {
  await page.setViewportSize({ width: 2314, height: 1267 });
  await ready(page);
  await control(page, 'All models');
  const search = page.getByRole('searchbox', { name: 'Search models, labs, or benchmarks', exact: true });
  await search.fill('Artificial Analysis');
  const table = page.getByRole('table', { name: 'Benchmark results, benchmarks in rows' });
  const expand = table.getByRole('button', { name: 'Expand Artificial Analysis results', exact: true });
  const collapse = table.getByRole('button', { name: 'Collapse Artificial Analysis results', exact: true });
  const overall = table.locator('tr[data-leaderboard-group="artificial-analysis"]:not(.leaderboard-slice)');
  const slices = table.locator('.leaderboard-slice[data-leaderboard-group="artificial-analysis"]');
  const link = overall.getByRole('link', { name: 'Artificial Analysis Intelligence Index v4.3.2', exact: true });
  await expect(expand).toHaveAttribute('aria-expanded', 'false');
  await expect(link).toBeVisible();
  expect((await link.getAttribute('href'))?.split('?')[0].split('/').at(-1)).toBe('aa_intelligence_index_v432');
  await expect(slices).toHaveCount(0);

  const response = await page.request.get(new URL('./data/catalog.json', page.url()).href);
  expect(response.ok()).toBeTruthy();
  const catalog = await response.json() as { benchmarks: { id: string; owner?: string }[] };
  const expected = catalog.benchmarks.filter(item => item.owner?.split(' / ').includes('Artificial Analysis')
    && !['aa_intelligence_index_v432', 'aa_terminal_hard'].includes(item.id));
  await expand.click();
  const pages = table.getByRole('navigation', { name: 'Artificial Analysis result pages' });
  const ids: string[] = [];
  for (let offset = 0; offset < expected.length; offset += 24) {
    await expect(pages).toContainText(`${offset + 1}–${Math.min(offset + 24, expected.length)} of ${expected.length}`);
    const hrefs = await slices.locator('.benchmark-detail-link').evaluateAll(links => links.map(link => link.getAttribute('href') ?? ''));
    ids.push(...hrefs.map(href => href.split('?')[0].split('/').at(-1) ?? ''));
    if (offset + 24 < expected.length) await pages.getByRole('button', { name: 'Next Artificial Analysis results' }).click();
  }
  expect(ids.sort()).toEqual(expected.map(item => item.id).sort());
  await expect(table.locator('tr[data-leaderboard-group="terminal-bench"] a[href*="/benchmarks/aa_terminal_hard?"]')).toBeVisible();
  await expect(table.locator('tr:not([data-leaderboard-group]) a[href*="/benchmarks/mistral_cybergym_e2e?"]')).toBeVisible();
  await collapse.click();
  await expect(slices).toHaveCount(0);

  await search.fill('AA-Omniscience');
  await expect(collapse).toHaveAttribute('aria-expanded', 'true');
  await expect(overall).toHaveCount(0);
  await expect(slices).toHaveCount(6);
  const current = slices.filter({ hasText: 'v1.1' });
  const legacy = slices.filter({ hasNotText: 'v1.1' });
  expect((await current.locator('.benchmark-variant-label').allTextContents()).sort()).toEqual(['Accuracy', 'Hallucination rate', 'Net score']);
  expect((await legacy.locator('.benchmark-variant-label').allTextContents()).sort()).toEqual(['Accuracy', 'Hallucination rate', 'Index']);
  // New releases may have scores from different runs. Check the page with
  // the reviewed December cohort before asserting best-in-series markers.
  const fable = table.getByRole('button', { name: /Claude Fable 5\.2, AA-Omniscience: 66\.76/ });
  const next = page.getByRole('button', { name: 'Next models', exact: true });
  while (!await fable.count() && await next.isEnabled()) await next.click();
  await expect(fable).toBeVisible();
  await expect(current.locator('[data-best]')).toHaveCount(3);
  await expect(legacy.locator('[data-best]')).toHaveCount(0);
  await fable.click();
  await expect(page.locator('[data-evaluation-series="aa_omniscience_index_v11_20261212"]')).toContainText('claude-fable-5-2');
});

test('All models starts with the Epoch Capabilities Index and expands its archive benchmarks', async ({ page }) => {
  await page.setViewportSize({ width: 2314, height: 1267 });
  await ready(page);
  await control(page, 'All models');
  const table = page.getByRole('table', { name: 'Benchmark results, benchmarks in rows' });
  const expand = table.getByRole('button', { name: 'Expand Epoch AI results', exact: true });
  const collapse = table.getByRole('button', { name: 'Collapse Epoch AI results', exact: true });
  const overall = table.locator('tr[data-leaderboard-group="epoch-ai"]:not(.leaderboard-slice)');
  const slices = table.locator('.leaderboard-slice[data-leaderboard-group="epoch-ai"]');
  await expect(expand).toHaveAttribute('aria-expanded', 'false');
  await expect(overall.getByRole('link', { name: /Epoch Capabilities Index.*Model-level score/ })).toBeVisible();
  await expect(slices).toHaveCount(0);

  const next = page.getByRole('button', { name: 'Next models', exact: true });
  const fableScore = overall.getByRole('button', { name: /Claude Fable 5.2, Epoch Capabilities Index: 172.87 index points/ });
  while (!await fableScore.count() && await next.isEnabled()) await next.click();
  await expect(fableScore).toHaveAttribute('data-heat', 'true');
  await fableScore.click();
  const evidence = page.getByRole('dialog');
  await expect(evidence.getByText('Epoch model aggregate', { exact: false }).first()).toBeVisible();
  await expect(evidence.getByRole('link', { name: /Capabilities Index score download/ })).toHaveAttribute('href', 'https://epoch.ai/data/eci_scores.csv');
  await page.keyboard.press('Escape');

  const search = page.getByRole('searchbox', { name: 'Search models, labs, or benchmarks', exact: true });
  await search.fill('Epoch AI');
  await expect(expand).toHaveAttribute('aria-expanded', 'false');
  await expand.click();
  const response = await page.request.get(new URL('./data/catalog.json', page.url()).href);
  expect(response.ok()).toBeTruthy();
  const catalog = await response.json() as { benchmarks: { id: string; family_id: string }[] };
  const expected = catalog.benchmarks.filter(item => item.family_id.startsWith('epoch_') && item.id !== 'epoch_capabilities_index_20261205');
  const pages = table.getByRole('navigation', { name: 'Epoch AI result pages' });
  const ids: string[] = [];
  for (let offset = 0; offset < expected.length; offset += 24) {
    await expect(pages).toContainText(`${offset + 1}–${Math.min(offset + 24, expected.length)} of ${expected.length}`);
    const hrefs = await slices.locator('.benchmark-detail-link').evaluateAll(links => links.map(link => link.getAttribute('href') ?? ''));
    ids.push(...hrefs.map(href => href.split('?')[0].split('/').at(-1) ?? ''));
    if (offset + 24 < expected.length) await pages.getByRole('button', { name: 'Next Epoch AI results' }).click();
  }
  expect(ids.sort()).toEqual(expected.map(item => item.id).sort());
  await collapse.click();
  await expect(slices).toHaveCount(0);
});

for (const width of [390, 2314]) {
  test(`${width}px All models groups ARC Prize under the latest Standard result`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 1267 });
    await ready(page);
    await control(page, 'All models');
    if (width === 390) await options(page);
    const search = page.getByRole('searchbox', { name: 'Search models, labs, or benchmarks', exact: true });
    await search.fill('ARC Prize');
    const table = page.getByRole('table', { name: 'Benchmark results, benchmarks in rows' });
    const open = table.getByRole('button', { name: 'Expand ARC Prize results', exact: true });
    const close = table.getByRole('button', { name: 'Collapse ARC Prize results', exact: true });
    const overall = table.locator('tr[data-leaderboard-group="arc-prize"]:not(.leaderboard-slice)');
    const slices = table.locator('.leaderboard-slice[data-leaderboard-group="arc-prize"] .benchmark-detail-link');
    await expect(open).toHaveAttribute('aria-expanded', 'false');
    await expect(overall.getByRole('link', { name: 'ARC-AGI-3 · Standard', exact: true })).toHaveAttribute('href', /\/benchmarks\/arc_agi_3_standard\?/);
    await expect(slices).toHaveCount(0);

    await open.click();
    await expect(close).toHaveAttribute('aria-expanded', 'true');
    await expect(slices).toHaveCount(4);
    const paths = await slices.evaluateAll(links => links.map(link => link.getAttribute('href')?.split('?')[0].split('/').at(-1)));
    expect(paths.slice(0, 2).sort()).toEqual(['arc_agi_3_provider_adapter', 'arc_agi_3_unspecified']);
    expect(paths.slice(2)).toEqual(['arc_agi_2_semi_private', 'arc_agi_1_semi_private']);
    await close.click();
    await expect(slices).toHaveCount(0);

    await search.fill('ARC-AGI');
    await expect(table.locator('tr[data-leaderboard-group="epoch-ai"] a[href*="/benchmarks/epoch_arc_agi_2_external?"]')).toBeVisible();
    await expect(open).toHaveAttribute('aria-expanded', 'false');
  });
}

for (const width of [390, 2314]) {
  test(`${width}px All models groups Terminal-Bench under version 4.0`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 1267 });
    await ready(page);
    await control(page, 'All models');
    if (width === 390) await options(page);
    const search = page.getByRole('searchbox', { name: 'Search models, labs, or benchmarks', exact: true });
    await search.fill('Terminal-Bench');
    const table = page.getByRole('table', { name: 'Benchmark results, benchmarks in rows' });
    const open = table.getByRole('button', { name: 'Expand Terminal-Bench results', exact: true });
    const close = table.getByRole('button', { name: 'Collapse Terminal-Bench results', exact: true });
    const overall = table.locator('tr[data-leaderboard-group="terminal-bench"]:not(.leaderboard-slice)');
    const slices = table.locator('.leaderboard-slice[data-leaderboard-group="terminal-bench"] .benchmark-detail-link');

    await expect(open).toHaveAttribute('aria-expanded', 'false');
    await expect(overall.getByRole('link', { name: 'Terminal-Bench 4.0', exact: true })).toHaveAttribute('href', /\/benchmarks\/terminal_bench_4\?/);
    await expect(slices).toHaveCount(0);
    await open.click();
    await expect(close).toHaveAttribute('aria-expanded', 'true');
    await expect(slices).toHaveCount(8);
    const paths = await slices.evaluateAll(links => links.map(link => link.getAttribute('href')?.split('?')[0].split('/').at(-1)));
    expect(paths.slice(0, 2).sort()).toEqual(['terminal_bench_41_adjusted', 'terminal_bench_41_savant']);
    expect(paths.slice(2, 4).sort()).toEqual(['spark_terminalbench_21', 'terminal_bench_21']);
    expect(paths.slice(4).sort()).toEqual(['aa_terminal_hard', 'terminal_science_01', 'terminal_science_savant', 'vals_terminal_bench_science_unversioned_as_reported']);
    await expect(table.getByRole('link', { name: /Terminal-Bench 2\.1.*Meta evaluation/ })).toBeVisible();
    await expect(table.getByRole('link', { name: /Terminal-Bench 2\.1.*Publisher reports/ })).toBeVisible();

    await close.click();
    await expect(slices).toHaveCount(0);
    await search.fill('Terminal-Bench 4.1');
    await expect(overall).toHaveCount(0);
    await expect(slices).toHaveCount(2);
    await expect(slices.filter({ hasText: 'Subquadratic' })).toHaveCount(1);
  });
}

for (const width of [390, 2314]) {
  test(`${width}px All models groups SWE-bench under Pro V2 Full`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 1267 });
    await ready(page);
    await control(page, 'All models');
    if (width === 390) await options(page);
    const search = page.getByRole('searchbox', { name: 'Search models, labs, or benchmarks', exact: true });
    await search.fill('SWE-bench');
    const table = page.getByRole('table', { name: 'Benchmark results, benchmarks in rows' });
    const open = table.getByRole('button', { name: 'Expand SWE-bench results', exact: true });
    const close = table.getByRole('button', { name: 'Collapse SWE-bench results', exact: true });
    const overall = table.locator('tr[data-leaderboard-group="swe-bench"]:not(.leaderboard-slice)');
    const slices = table.locator('.leaderboard-slice[data-leaderboard-group="swe-bench"] .benchmark-detail-link');
    await expect(open).toHaveAttribute('aria-expanded', 'false');
    await expect(overall.getByRole('link', { name: /SWE-bench Pro V2.*Public Full/ })).toHaveAttribute('href', /\/benchmarks\/swe_bench_pro_v2_full\?/);
    await expect(slices).toHaveCount(0);

    if (width === 2314) {
      const next = page.getByRole('button', { name: 'Next models', exact: true });
      const inkling = overall.getByRole('button', { name: /Inkling 2 Small, SWE-bench Pro V2: 97\.66 %/ });
      while (!await inkling.count() && await next.isEnabled()) await next.click();
      await inkling.click();
      const evidence = page.getByRole('dialog');
      await expect(evidence.getByRole('link', { name: /SWE-bench Pro V2 leaderboard/ })).toHaveAttribute('href', 'https://labs.scale.com/leaderboard/swe_bench_pro_public_v2');
      await page.keyboard.press('Escape');
    }

    await open.click();
    await expect(close).toHaveAttribute('aria-expanded', 'true');
    await expect(slices).toHaveCount(12);
    const ids = await slices.evaluateAll(links => links.map(link => link.getAttribute('href')?.split('?')[0].split('/').at(-1)));
    expect(ids.sort()).toEqual([
      'swe_bench_full_official', 'swe_bench_lite_official', 'swe_bench_multilingual_official',
      'swe_bench_multimodal_qwen_dev', 'swe_bench_pro_v1_private', 'swe_bench_pro_v1_public',
      'swe_bench_pro_v2_hard', 'swe_bench_verified_official',
      'swe_pro_v2_flint', 'swe_pro_v2_hard_solar', 'swe_verified_flint',
      'vals_swe_bench_verified_unversioned_as_reported',
    ]);
    await close.click();
    await expect(slices).toHaveCount(0);

    await search.fill('SWE-bench Verified');
    await expect(overall).toHaveCount(0);
    await expect(slices.filter({ hasText: 'SWE-bench Verified' })).toHaveCount(3);
  });
}

test('All models opens independently sourced Multilingual and original Pro private scores', async ({ page }) => {
  await page.setViewportSize({ width: 2314, height: 1267 });
  await ready(page);
  await control(page, 'All models');
  const search = page.getByRole('searchbox', { name: 'Search models, labs, or benchmarks', exact: true });
  const table = page.getByRole('table', { name: 'Benchmark results, benchmarks in rows' });
  const nextModels = page.getByRole('button', { name: 'Next models', exact: true });
  const evidence = page.getByRole('dialog');

  for (const variant of [
    {
      search: 'SWE-bench Multilingual', benchmark: /SWE-bench Multilingual.*Official board/,
      score: /Claude Opus 4\.6, SWE-bench Multilingual: 72 %/, source: /official Multilingual leaderboard/,
      url: /raw\.githubusercontent\.com\/SWE-bench\/swe-bench.github.io\/[a-f0-9]+\/data\/leaderboards\.json/,
    },
    {
      search: 'Original private split', benchmark: /SWE-bench Pro.*Original private split/,
      score: /Muse Spark 1\.1, SWE-bench Pro: 51\.5 %/, source: /archived original SWE-bench Pro Private leaderboard/,
      url: /web\.archive\.org\/web\/20260814163558id_\/https:\/\/labs\.scale\.com\/leaderboard\/swe_bench_pro_private/,
    },
    {
      search: 'Original private split', benchmark: /SWE-bench Pro.*Original private split/,
      score: /Claude Opus 4\.6, SWE-bench Pro: 47\.1 %/, source: /original SWE-bench Pro Private leaderboard/,
      url: /labs\.scale\.com\/leaderboard\/swe_bench_pro\?tab=private/,
    },
    {
      search: 'Original private split', benchmark: /SWE-bench Pro.*Original private split/,
      score: /GPT-5\.2-Codex, SWE-bench Pro: 27\.74 %/, source: /archived original SWE-bench Pro Private leaderboard/,
      url: /web\.archive\.org\/web\/20260411152112id_\/https:\/\/labs\.scale\.com\/leaderboard\/swe_bench_pro_private/,
    },
    {
      search: 'Original private split', benchmark: /SWE-bench Pro.*Original private split/,
      score: /Gemini 3 Pro Preview, SWE-bench Pro: 17\.94871795 %/, source: /archived original SWE-bench Pro Private leaderboard/,
      url: /web\.archive\.org\/web\/20260129040419id_\/https:\/\/scale\.com\/leaderboard\/swe_bench_pro_private/,
    },
    {
      search: 'Original private split', benchmark: /SWE-bench Pro.*Original private split/,
      score: /Claude Opus 4\.1, SWE-bench Pro: 17\.75 %/, source: /archived original SWE-bench Pro Private leaderboard/,
      url: /web\.archive\.org\/web\/20260129040419id_\/https:\/\/scale\.com\/leaderboard\/swe_bench_pro_private/,
    },
    {
      search: 'Original private split', benchmark: /SWE-bench Pro.*Original private split/,
      score: /GPT-4o \(2024-11-20\), SWE-bench Pro: 3\.62 %/, source: /archived original SWE-bench Pro Private leaderboard/,
      url: /web\.archive\.org\/web\/20260129040419id_\/https:\/\/scale\.com\/leaderboard\/swe_bench_pro_private/,
    },
  ]) {
    await search.fill(variant.search);
    await expect(table.getByRole('link', { name: variant.benchmark })).toBeAttached();
    const score = table.getByRole('button', { name: variant.score });
    while (!await score.count() && await nextModels.isEnabled()) await nextModels.click();
    await expect(score).not.toHaveAttribute('data-heat');
    await score.click();
    await expect(evidence.getByRole('link', { name: variant.source })).toHaveAttribute('href', variant.url);
    await page.keyboard.press('Escape');
  }
});

test('2+ comparable scores hides benchmark rows on the current model page', async ({ page }) => {
  await page.setViewportSize({ width: 2314, height: 1267 });
  await ready(page, true, octoberFrontierUrl);
  const filter = page.getByRole('checkbox', { name: '2+ comparable scores', exact: true });
  const table = page.getByRole('table', { name: 'Benchmark results, benchmarks in rows' });
  const benchmarks = table.locator('tbody .benchmark-detail-link');
  const modelPages = page.getByRole('navigation', { name: 'Model column pages' });
  await expect(benchmarks).toHaveCount(31);
  const qualifying = await table.locator('tbody tr:has([data-best]) .benchmark-detail-link').allTextContents();
  expect(qualifying.length).toBeGreaterThan(0);
  expect(qualifying.length).toBeLessThan(31);

  await filter.check();
  await expect(benchmarks).toHaveText(qualifying);
  await expect(table.getByRole('link', { name: 'Vals Index', exact: true })).toHaveCount(0);
  await page.reload();
  await expect(filter).toBeChecked();
  await expect(benchmarks).toHaveText(qualifying);

  await modelPages.getByRole('button', { name: 'Next models' }).click();
  await expect(benchmarks).toHaveCount(0);
  await expect(page.getByText(/No benchmarks on this model page have 2\+ comparable scores/)).toBeVisible();
  await filter.uncheck();
  await expect(modelPages).toContainText('Models 14–15 of 15');
  await expect(benchmarks).toHaveCount(31);
  await filter.check();
  await modelPages.getByRole('button', { name: 'Previous models' }).click();
  await expect(benchmarks).toHaveText(qualifying);
});
