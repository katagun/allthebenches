import { queryRows } from './rowQuery';
import { benchmarkScoreSummary } from './heatmap';
import { describe, expect, it } from 'vitest';
import { usageTotal, benchmarkMatchesOutsideView, benchmarkSearchForView, alternateSetupReports, comparisonCell, evaluationSeriesCells, exactScore, reportedCellScores, hasResultOnBenchmarks, numericScoreCount, orderColumnsByModelCoverage, rowsForView } from './selectors';
import type { AppData } from './snapshots';
import { DEFAULT_VIEW } from '../state/viewState';

function dataset(values: Record<string, Record<string, number | null>>, routes: unknown[] = [], prices: unknown[] = []): AppData {
  const configurations = Object.keys(values).map(id => ({ id, model_id: 'model', reasoning_label: id, mode: 'enabled' as const }));
  const cells = Object.entries(values).flatMap(([configuration_id, scores]) => Object.entries(scores).filter(([, value]) => value !== null).map(([benchmark_id, value]) => ({ configuration_id, benchmark_id, series_id: null, state: 'selected' as const, value: value!, unit: '%', observation_ids: [`o-${configuration_id}-${benchmark_id}`] })));
  return {
    catalog: {
      schema_version: '1', data_version: 'test', generated_at: null,
      labs: [{ id: 'lab', name: 'Lab', hq_country_codes: ['US'] }],
      models: [{ id: 'model', lab_ids: ['lab'], family_id: 'family', name: 'Model', access_state: 'available', weights_state: 'closed', modalities: ['text'] }],
      configurations,
      benchmarks: [{ id: 'b1', family_id: 'f1', name: 'Benchmark 1', version: '1', category: 'coding', modality: 'text', metric_name: 'score', unit: '%', direction: 'higher' }, { id: 'b2', family_id: 'f2', name: 'Benchmark 2', version: '1', category: 'math', modality: 'text', metric_name: 'score', unit: '%', direction: 'higher' }],
      presets: [{ id: DEFAULT_VIEW.presetId, version: '1', name: 'Frontier', model_configuration_ids: ['c1'], benchmark_ids: ['b1','b2'] }],
      coverage_gaps: [], metadata_claims: [], missing_cells: [], saturation: [],
    },
    results: { schema_version: '1', observations: [], cells },
    details: { schema_version: '1', sources: [], series: [], observations: [], external_mappings: [], metadata_claims: [] },
    market: { schema_version: '1', routes, prices, performance: [], usage: [] },
    manifest: { schema_version: '1', data_version: 'test', snapshot_id: 'test-snapshot', generated_at: null, files: {}, coverage: { models: 1, benchmarked_models: 1, observations: cells.length, display_cells: cells.length, benchmarks: 2 }, feeds: [] },
  } as unknown as AppData;
}

describe('table row selectors', () => {
  it('selects the reporting configuration per mobile benchmark without choosing the highest score', () => {
    const data = dataset({ c1: { b1: 50 }, c2: { b2: 0 }, c3: { b2: 99 } });
    const view = { ...structuredClone(DEFAULT_VIEW), visibleColumnIds: ['b1', 'b2'] };
    const select = (id: string) => rowsForView(data, view, new Set(['model']), 0, id);
    expect(select('b1').map(row => row.id)).toEqual(['c1']);
    const second = select('b2');
    expect(second.map(row => row.id)).toEqual(['c2']);
    expect(exactScore(data, second[0], 'b2')).toBe(0);
    expect(second[0].observations.get('b2')?.configuration_id).toBe('c2');
    expect(select('b1').map(row => row.id)).toEqual(['c1']);
    expect(rowsForView(data, view, new Set())[0].id).toBe('c1');
  });
  it('keeps an eligible preset configuration and respects filters and explicitly compared configurations on mobile', () => {
    const data = dataset({ c1: { b1: 20 }, c2: { b1: 90, b2: 80 } });
    data.catalog.models.push({ ...data.catalog.models[0], id: 'outside', name: 'Outside preset' });
    const view = { ...structuredClone(DEFAULT_VIEW), visibleColumnIds: ['b1', 'b2'] };
    expect(rowsForView(data, view, new Set(), 0, 'b1')[0].id).toBe('c1');
    expect(rowsForView(data, view, new Set(), 0, 'b2')[0].id).toBe('c2');
    const filtered = { ...view, filters: { ...view.filters, reasoningModes: ['c1'] } };
    const fixed = rowsForView(data, filtered, new Set(), 0, 'b2');
    expect(fixed.map(row => row.id)).toEqual(['c1']);
    expect(exactScore(data, fixed[0], 'b2')).toBeNull();
    const comparison = { ...view, compare: true, selectedConfigurationIds: ['c1'] };
    expect(rowsForView(data, comparison, new Set(), 0, 'b2').map(row => row.id)).toEqual(['c1']);
  });
  it('keeps ambiguous mobile evidence unranked instead of inventing a score', () => {
    const data = dataset({ c1: { b1: 50 }, c2: { b2: 70 } });
    data.results.cells[1].state = 'disputed';
    const view = { ...structuredClone(DEFAULT_VIEW), visibleColumnIds: ['b1', 'b2'] };
    const rows = rowsForView(data, view, new Set(), 0, 'b2');
    expect(rows[0].id).toBe('c2');
    expect(exactScore(data, rows[0], 'b2')).toBeNull();
  });
  it('searches benchmarks without filtering out models and preserves the selected benchmark set', () => {
    const data = dataset({ c1: { b1: 90, b2: 80 } });
    const view = { ...structuredClone(DEFAULT_VIEW), search: '  BENCHMARK 2  ', visibleColumnIds: ['b1', 'b2'] };
    expect(benchmarkSearchForView(data, view).benchmarks.map(item => item.id)).toEqual(['b2']);
    expect(rowsForView(data, view, new Set())).toHaveLength(1);
    expect(view.visibleColumnIds).toEqual(['b1', 'b2']);
    expect(benchmarkSearchForView(data, { ...view, search: '' }).benchmarks).toHaveLength(2);
    expect(rowsForView(data, { ...view, search: 'lab' }, new Set())).toHaveLength(1);
    expect(rowsForView(data, { ...view, search: 'model' }, new Set())).toHaveLength(1);
    expect(rowsForView(data, { ...view, search: 'no-such-match' }, new Set())).toHaveLength(0);
    expect(rowsForView(data, { ...view, categoryId: 'coding' }, new Set())).toHaveLength(0);
    expect(rowsForView(data, { ...view, filters: { ...view.filters, labIds: ['different-lab'] } }, new Set())).toHaveLength(0);
    expect(rowsForView(data, { ...view, visibleColumnIds: ['b1'] }, new Set())).toHaveLength(0);
  });
  it('chooses one highest-coverage configuration for the all-model primary row, counting zero', () => {
    const data = dataset({ c1: { b1: 90 }, c2: { b1: 10, b2: 0 } });
    const view = { ...structuredClone(DEFAULT_VIEW), visibleColumnIds: ['b1', 'b2'] };
    expect(rowsForView(data, view, new Set()).map(row => row.configuration.id)).toEqual(['c2']);
    expect(rowsForView(data, view, new Set(['model'])).map(row => row.configuration.id)).toEqual(['c2', 'c1']);
  });
  it('orders benchmark columns by distinct model coverage with stable ties', () => {
    const data = dataset({ c1: { b1: 90, b2: 80 } });
    data.catalog.models.push({ ...data.catalog.models[0], id: 'model-2', name: 'Model 2' });
    data.catalog.configurations.push({ id: 'c2', model_id: 'model-2' });
    data.results.cells.push({ configuration_id: 'c2', benchmark_id: 'b1', state: 'selected', value: 0, unit: '%', observation_ids: ['zero'] } as never);
    expect(orderColumnsByModelCoverage(data, ['b2', 'b1'])).toEqual(['b1', 'b2']);
    expect(orderColumnsByModelCoverage(data, ['b2', 'unknown'])).toEqual(['b2', 'unknown']);
  });
  it('counts unique numeric scores across all benchmarks and only the current page subset', () => {
    const data = dataset({ c1: { b1: 0, b2: 80 } });
    const row = rowsForView(data, structuredClone(DEFAULT_VIEW), new Set())[0];
    expect(numericScoreCount(row)).toBe(2);
    expect(numericScoreCount(row, ['b1'])).toBe(1);
    expect(hasResultOnBenchmarks(row, ['missing'])).toBe(false);
    expect(hasResultOnBenchmarks(row, ['b1'])).toBe(true);
    row.observations.set('b2', { ...row.observations.get('b2')!, state: 'disputed', value: null });
    expect(numericScoreCount(row)).toBe(1);
    expect(hasResultOnBenchmarks(row, ['b2'])).toBe(true);
  });
  it('retains a curated preset configuration even when another configuration has broader coverage', () => {
    const data = dataset({ c1: { b1: 90 }, c2: { b1: 10, b2: 0 } });
    data.catalog.models.push({ ...data.catalog.models[0], id: 'model-2', name: 'Other model' });
    data.catalog.presets[0].model_configuration_ids = ['c1'];
    const view = { ...structuredClone(DEFAULT_VIEW), visibleColumnIds: ['b1', 'b2'] };
    expect(rowsForView(data, view, new Set()).map(row => row.configuration.id)).toEqual(['c1']);
  });
  it('requires compound score thresholds on one exact configuration', () => {
    const data = dataset({ c1: { b1: 90, b2: 40 }, c2: { b1: 40, b2: 95 } });
    const view = { ...structuredClone(DEFAULT_VIEW), filters: { ...DEFAULT_VIEW.filters, scoreConditions: [{ benchmarkId: 'b1', operator: '>=' as const, value: 80 }, { benchmarkId: 'b2', operator: '>=' as const, value: 80 }] } };
    expect(rowsForView(data, view, new Set())).toEqual([]);
  });
  it('can surface an alternate configuration that satisfies all conditions while collapsed', () => {
    const data = dataset({ c1: { b1: 90, b2: 40 }, c2: { b1: 85, b2: 95 } });
    const view = { ...structuredClone(DEFAULT_VIEW), filters: { ...DEFAULT_VIEW.filters, scoreConditions: [{ benchmarkId: 'b1', operator: '>=' as const, value: 80 }, { benchmarkId: 'b2', operator: '>=' as const, value: 80 }] } };
    expect(rowsForView(data, view, new Set()).map(row => row.configuration.id)).toEqual(['c2']);
  });
  it('applies input and output limits to the same route', () => {
    const routes = [{ id: 'route-a', model_id: 'model', provider: 'A', availability: 'listed' }, { id: 'route-b', model_id: 'model', provider: 'B', availability: 'listed' }];
    const prices = [{ id: 'p-a', available: true, route_id: 'route-a', currency: 'USD', input_price: '1', output_price: '100', price_unit: 'USD / 1M tokens', observed_at: '2026-10-01', source_id: 's' }, { id: 'p-b', available: true, route_id: 'route-b', currency: 'USD', input_price: '10', output_price: '10', price_unit: 'USD / 1M tokens', observed_at: '2026-10-01', source_id: 's' }];
    const data = dataset({ c1: { b1: 90 } }, routes, prices);
    const view = { ...structuredClone(DEFAULT_VIEW), filters: { ...DEFAULT_VIEW.filters, maxInputPricePerMillion: 5, maxOutputPricePerMillion: 20 } };
    expect(rowsForView(data, view, new Set(), Date.parse('2026-10-02T00:00:00Z'))).toEqual([]);
    const updated = { ...data, market: {
      ...data.market,
      prices: [...data.market.prices, { ...prices[0], id: 'p-c', route_id: 'route-c', input_price: '4', output_price: '15' }],
      routes: [...data.market.routes, { id: 'route-c', model_id: 'model', provider: 'C', availability: 'listed' } as never],
    } } as AppData;
    expect(rowsForView(updated, view, new Set(), Date.parse('2026-10-02T00:00:00Z')).map(row => row.configuration.id)).toEqual(['c1']);
  });
  it('fails closed on an obsolete preset', () => {
    const data = dataset({ c1: { b1: 90 } });
    expect(rowsForView(data, { ...structuredClone(DEFAULT_VIEW), presetId: 'removed-preset' }, new Set())).toEqual([]);
  });
  it('compares multiple selected configurations from the same model', () => {
    const data = dataset({ c1: { b1: 90 }, c2: { b1: 85 } });
    const view = { ...structuredClone(DEFAULT_VIEW), compare: true, selectedConfigurationIds: ['c1', 'c2'] };
    expect(rowsForView(data, view, new Set()).map(row => row.configuration.id)).toEqual(['c1', 'c2']);
  });
  it('uses distinct total and active parameter claims', () => {
    const data = dataset({ c1: { b1: 90 } });
    data.catalog.metadata_claims.push(
      { id: 'total', entity_type: 'model', entity_id: 'model', field: 'total_parameters', value: 70, unit: 'B parameters', basis: 'disclosed', confidence_rationale: 'source', selected: true },
      { id: 'active', entity_type: 'model', entity_id: 'model', field: 'active_parameters', value: 8, unit: 'B parameters', basis: 'measured', confidence_rationale: 'source', selected: true },
    );
    const base = structuredClone(DEFAULT_VIEW);
    expect(rowsForView(data, { ...base, filters: { ...base.filters, minTotalParametersB: 60 } }, new Set())).toHaveLength(1);
    expect(rowsForView(data, { ...base, filters: { ...base.filters, minActiveParametersB: 10 } }, new Set())).toHaveLength(0);
  });
  it('excludes estimated parameter claims unless estimates are enabled', () => {
    const data = dataset({ c1: { b1: 90 } });
    data.catalog.metadata_claims.push({ id: 'estimate', entity_type: 'model', entity_id: 'model', field: 'total_parameters', value: 70, unit: 'B parameters', basis: 'third_party_estimate', confidence_rationale: 'estimate', selected: true });
    const base = structuredClone(DEFAULT_VIEW);
    expect(rowsForView(data, { ...base, filters: { ...base.filters, minTotalParametersB: 60, includeEstimates: false } }, new Set())).toHaveLength(0);
    expect(rowsForView(data, { ...base, filters: { ...base.filters, minTotalParametersB: 60, includeEstimates: true } }, new Set())).toHaveLength(1);
  });
  it('does not pass evidence filters when a configuration has no reviewed evidence', () => {
    const data = dataset({ c1: { b1: 90 } });
    const base = structuredClone(DEFAULT_VIEW);
    expect(rowsForView(data, { ...base, filters: { ...base.filters, independentOnly: true } }, new Set())).toHaveLength(0);
    expect(rowsForView(data, { ...base, filters: { ...base.filters, incompleteSetupAllowed: false } }, new Set())).toHaveLength(0);
  });
  it('reuses sparse dataset indexes across views and rebuilds them for a new AppData object', () => {
    const source = dataset({ c1: { b1: 90 } });
    let resultsReads = 0;
    let marketReads = 0;
    const data = new Proxy(source, { get(target, property, receiver) {
      if (property === 'results') resultsReads += 1;
      if (property === 'market') marketReads += 1;
      return Reflect.get(target, property, receiver);
    } });
    expect(rowsForView(data, structuredClone(DEFAULT_VIEW), new Set())).toHaveLength(1);
    const categoryView = { ...structuredClone(DEFAULT_VIEW), categoryId: 'math' };
    expect(rowsForView(data, categoryView, new Set())).toHaveLength(0);
    expect(resultsReads).toBe(1);
    expect(marketReads).toBe(1);

    const changed = dataset({ c1: { b1: 42 } });
    expect(rowsForView(changed, structuredClone(DEFAULT_VIEW), new Set())[0].observations.get('b1')?.value).toBe(42);
  });
  it.each([90, 91])('retains distinct series, including when their scores agree at %d', second => {
    const data = dataset({ c1: { b1: 90 } });
    data.results.cells[0].series_id = 'first-series';
    data.results.cells.push({ configuration_id: 'c1', benchmark_id: 'b1', series_id: 'other-series', state: 'selected', value: second, unit: '%', observation_ids: ['second-observation'] });
    data.catalog.saturation = [{ benchmark_id: 'b1', series_id: 'other-series', state: 'not_saturated' } as never];
    const [row] = rowsForView(data, structuredClone(DEFAULT_VIEW), new Set());
    const cell = row.observations.get('b1')!;
    expect(cell.state).toBe('multiple_series');
    expect(cell.value).toBeNull();
    expect(evaluationSeriesCells(cell)).toEqual(data.results.cells);
    expect(hasResultOnBenchmarks(row, ['b1'])).toBe(true);
    expect(exactScore(data, row, 'b1')).toBeNull();
    expect(exactScore(data, row, 'b1', ['not_saturated'])).toBe(second);
  });
  it('applies report filters to the selected benchmark and resolves its remaining reports', () => {
    const data = dataset({ c1: { b1: 90, b2: 99 } });
    const [arc, terminal] = data.results.cells;
    const selectedReport = arc.observation_ids[0];
    arc.series_id = 'arc';
    arc.state = 'disputed';
    arc.value = null;
    arc.observation_ids = [selectedReport, 'quoted-arc'];
    data.details.series = [{ id: 'arc', benchmark_id: 'b1', comparability_status: 'comparable' }];
    data.details.observations = [
      { id: selectedReport, configuration_id: 'c1', benchmark_id: 'b1', series_id: 'arc', value: 90, unit: '%',
        review_state: 'reviewed', reporting_relationship: 'evaluator_measurement', setup: { tools: false, harness: 'test', reasoning: 'high', pass_k: 1 } },
      { id: 'quoted-arc', configuration_id: 'c1', benchmark_id: 'b1', series_id: 'arc', value: 100, unit: '%',
        review_state: 'reviewed', reporting_relationship: 'quoted_result' },
      { id: terminal.observation_ids[0], configuration_id: 'c1', benchmark_id: 'b2', value: 99, unit: '%',
        review_state: 'reviewed', reporting_relationship: 'self_report' },
    ];
    const base = { ...structuredClone(DEFAULT_VIEW), visibleColumnIds: ['b1'] };
    for (const evidence of [{ independentOnly: true }, { providerReportedAllowed: false }, { incompleteSetupAllowed: false }]) {
      const filters = { ...base.filters, ...evidence };
      const view = { ...base, filters };
      const [row] = queryRows(data, view, new Set());
      expect(row.id).toBe('c1');
      expect(row.observations.get('b1')).toEqual(comparisonCell(data, 'c1', 'b1', filters));
      expect(row.observations.get('b1')?.observation_ids).toEqual([selectedReport]);
      expect(exactScore(data, row, 'b1')).toBe(90);
      expect(exactScore(data, row, 'b2')).toBe(99);
      const [both] = queryRows(data, { ...view, visibleColumnIds: ['b1', 'b2'] }, new Set());
      expect(both.observations.has('b2')).toBe(false);
      expect(rowsForView(data, { ...view, visibleColumnIds: ['b2'] }, new Set())).toEqual([]);
      expect(rowsForView(data, view, new Set(), 0, 'b2')).toEqual([]);
      expect(queryRows(data, { ...view, filters: { ...filters, scoreConditions: [{ benchmarkId: 'b1', operator: '>=', value: 95 }] } }, new Set())).toEqual([]);
    }
    expect(queryRows(data, { ...base, visibleColumnIds: ['b2'], filters: { ...base.filters, comparableOnly: true } }, new Set())).toEqual([]);
    expect(comparisonCell(data, 'c1', 'b1')?.state).toBe('disputed');

    const comparable = structuredClone(data);
    Object.assign(comparable.results.cells[0], { state: 'selected', value: 90, observation_ids: [selectedReport] });
    const view = { ...base, visibleColumnIds: ['b1', 'b2'], filters: { ...base.filters, comparableOnly: true } };
    const [row] = queryRows(comparable, view, new Set());
    expect(exactScore(comparable, row, 'b2')).toBe(99);
  });
  it('counts a reviewed variant once across providers and excludes the Other bucket', () => {
    const routes = ['one', 'two'].map(provider => ({ id: 'openrouter:' + provider, provider, model_id: 'model', upstream_model_id: 'vendor/model' }));
    const data = dataset({ c1: { b1: 90 } }, routes);
    const usage = { id: 'day', platform: 'OpenRouter', upstream_route_id: 'vendor/model', total: 15 };
    data.market.usage.push(usage as never, { ...usage, id: 'other', is_other_bucket: true } as never);
    expect(rowsForView(data, structuredClone(DEFAULT_VIEW), new Set())[0].usage).toEqual([usage]);
  });

  it('adds separate free and standard usage once for sorting and export on the same day', () => {
    const routes = ['vendor/model', 'vendor/model', 'vendor/model:free'].map((upstream_model_id, i) =>
      ({ id: 'openrouter:' + i, model_id: 'model', upstream_model_id }));
    const data = dataset({ c1: { b1: 90 } }, routes);
    const base = { id: 'standard', platform: 'OpenRouter', period_start: '2026-12-25', upstream_route_id: 'vendor/model', total: 15 };
    data.market.usage.push(base as never, { ...base, id: 'free', upstream_route_id: 'vendor/model:free', total: 3 } as never);
    const { usage } = rowsForView(data, structuredClone(DEFAULT_VIEW), new Set())[0];
    expect(usageTotal(usage)).toBe(18);
    expect(usageTotal([usage[0], { ...usage[1], period_start: '2026-12-24' }])).toBeUndefined();
    expect(usageTotal([])).toBeUndefined();
    expect(usageTotal([{ ...usage[0], total: 0 }])).toBe(0);
  });

  it('never assigns platform traffic through missing upstream IDs', () => {
    const data = dataset({ c1: { b1: 90 } }, [{ id: 'route', model_id: 'model', provider: 'Provider' }]);
    data.market.usage.push({ id: 'usage', platform: 'openrouter', upstream_route_id: undefined, total: 5 } as never);
    expect(rowsForView(data, structuredClone(DEFAULT_VIEW), new Set())[0].usage).toEqual([]);
  });
});

describe('outside-view benchmark matches', () => {
  it('finds catalog matches hidden by the current view and suggests the most focused preset', () => {
    const data = dataset({ c1: { b1: 90 } });
    data.catalog.benchmarks.push({ id: 'b3', family_id: 'f3', name: 'TRACES-like Benchmark', version: '1', category: 'safety', modality: 'text', metric_name: 'score', unit: '%', direction: 'higher' });
    data.catalog.presets.push(
      { id: 'traces_like', version: '1', name: 'TRACES-like', model_configuration_ids: ['c1'], benchmark_ids: ['b3'] },
      { id: 'everything', version: '1', name: 'Everything', model_configuration_ids: ['c1'], benchmark_ids: ['b1', 'b2', 'b3'] },
    );
    const view = { ...structuredClone(DEFAULT_VIEW), search: 'traces-like', visibleColumnIds: ['b1', 'b2'] };
    const outside = benchmarkMatchesOutsideView(data, view);
    expect(outside.totalCount).toBe(1);
    expect(outside.matches.map(item => item.benchmarkId)).toEqual(['b3']);
    expect(outside.suggestedPreset?.id).toBe('traces_like');
    expect(outside.suggestedPreset?.matchedBenchmarkIds).toEqual(['b3']);
    expect(benchmarkMatchesOutsideView(data, { ...view, search: 'Benchmark 2' }).totalCount).toBe(0);
    expect(benchmarkMatchesOutsideView(data, { ...view, search: '' }).totalCount).toBe(0);
    expect(benchmarkMatchesOutsideView(data, { ...view, search: 'traces-like', categoryId: 'coding' }).totalCount).toBe(0);
  });
});

describe('alternate setup evidence', () => {
  it('finds siblings for the exact benchmark, leaving the selected configuration unchanged', () => {
    const data = dataset({ c1: { b1: 90 }, c2: { b2: 42 }, c3: { b2: 0 }, c4: { b2: 42 } });
    data.catalog.configurations[3].model_id = 'other-model';
    const row = rowsForView(data, structuredClone(DEFAULT_VIEW), new Set())[0];
    expect(alternateSetupReports(data, row.id, 'b2').map(report => report.configuration.id)).toEqual(['c2', 'c3']);
    expect(row.observations.has('b2')).toBe(false);
    expect(alternateSetupReports(data, row.id, 'b1')).toEqual([]);
  });
  it('finds disputed, multiple and incompatible-unit reports as evidence', () => {
    const data = dataset({ c1: { b1: 90 }, c2: { b2: 42 }, c3: { b2: 15 }, c4: { b2: 3 } });
    data.results.cells[1].state = 'disputed';
    data.results.cells[2].observation_ids.push('conflicting-report');
    data.results.cells[3].unit = 'rating';
    expect(alternateSetupReports(data, 'c1', 'b2').map(report => report.configuration.id)).toEqual(['c2', 'c3', 'c4']);
  });
});

describe('exact score eligibility', () => {
  it('allows a single report but leaves multiple and disputed reports unranked', () => {
    const single = dataset({ c1: { b1: 90 }, c2: { b1: 70 } });
    expect(exactScore(single, rowsForView(single, structuredClone(DEFAULT_VIEW), new Set())[0], 'b1', [])).toBe(90);

    const multi = dataset({ c1: { b1: 90 }, c2: { b1: 70 } });
    multi.results.cells[0].observation_ids = ['r0', 'r1'];
    multi.details.observations = [80, 100].map((value, i) => ({ id: `r${i}`, configuration_id: 'c1', benchmark_id: 'b1', value, unit: '%', review_state: 'reviewed', reporting_relationship: 'self_report', series_id: null }));
    expect(exactScore(multi, rowsForView(multi, structuredClone(DEFAULT_VIEW), new Set(['model'])).find(row => row.id === 'c1')!, 'b1', [])).toBeNull();

    const contested = dataset({ c1: { b1: 90 }, c2: { b1: 70 } });
    contested.results.cells[0].state = 'disputed';
    const disputedRow = rowsForView(contested, structuredClone(DEFAULT_VIEW), new Set(['model'])).find(r => r.configuration.id === 'c1')!;
    expect(exactScore(contested, disputedRow, 'b1', [])).toBeNull();
  });
  it('never substitutes another setup when this configuration has no cell', () => {
    const data = dataset({ c1: { b2: 10 }, c2: { b1: 60 }, c3: { b1: 80 } });
    const row = rowsForView(data, structuredClone(DEFAULT_VIEW), new Set())[0];
    expect(row.configuration.id).toBe('c1');
    expect(exactScore(data, row, 'b1', [])).toBeNull();
    expect(exactScore(data, row, 'missing', [])).toBeNull();
  });
  it('leaves duplicate merged cells unranked', () => {
    const data = dataset({ c1: { b1: 90 } });
    data.results.cells.push({ configuration_id: 'c1', benchmark_id: 'b1', observation_ids: ['o-c1-b1b'], state: 'selected', value: 70, unit: '%', series_id: null });
    data.details.observations = [90, 70].map((value, i) => ({ id: i ? 'o-c1-b1b' : 'o-c1-b1', configuration_id: 'c1', benchmark_id: 'b1', value, unit: '%', review_state: 'reviewed', reporting_relationship: 'self_report', series_id: null }));
    const row = rowsForView(data, structuredClone(DEFAULT_VIEW), new Set())[0];
    expect(row.observations.get('b1')!.state).toBe('disputed');
    expect(exactScore(data, row, 'b1', [])).toBeNull();
  });
  it('treats saturation-excluded cells as missing', () => {
    const data = dataset({ c1: { b1: 90 } });
    data.results.cells[0].series_id = 's1';
    data.catalog.saturation = [{ benchmark_id: 'b1', series_id: 's1', state: 'stale' } as never];
    const row = rowsForView(data, structuredClone(DEFAULT_VIEW), new Set())[0];
    expect(exactScore(data, row, 'b1', [])).toBe(90);
    expect(exactScore(data, row, 'b1', ['stale'])).toBe(90);
    expect(exactScore(data, row, 'b1', ['other'])).toBeNull();
  });
});

describe('multiple-report score summaries', () => {
  function reports(values: number[]) {
    const data = dataset({ c1: { b1: 90 } });
    const cell = data.results.cells[0];
    cell.state = 'disputed';
    cell.value = null;
    cell.observation_ids = values.map((_, i) => `report-${i}`);
    data.details.observations = values.map((value, i) => ({ id: `report-${i}`, configuration_id: 'c1', benchmark_id: 'b1', value, unit: '%', review_state: 'reviewed', reporting_relationship: 'self_report' }));
    return { data, cell };
  }
  it('retains conflicting scores and zero without picking a winner', () => {
    const { data, cell } = reports([57.9, 0, 55.8, 57.9]);
    expect(reportedCellScores(data, cell, '%')).toEqual([0, 55.8, 57.9]);
    expect(cell.value).toBeNull();
    expect(cell.state).toBe('disputed');
  });
  it('collapses agreeing reports to one score', () => {
    const { data, cell } = reports([55.8, 55.8]);
    expect(reportedCellScores(data, cell, '%')).toEqual([55.8]);
  });
  it.each(['unit', 'review', 'missing', 'benchmark', 'nonfinite'])('does not summarize an invalid %s report set', kind => {
    const { data, cell } = reports([55.8, 57.9]);
    const record = data.details.observations[1];
    if (kind === 'unit') record.unit = 'rating';
    if (kind === 'review') record.review_state = 'retracted';
    if (kind === 'missing') data.details.observations.pop();
    if (kind === 'benchmark') record.benchmark_id = 'b2';
    if (kind === 'nonfinite') record.value = NaN;
    expect(reportedCellScores(data, cell, '%')).toEqual([]);
  });
});


describe('shared score policy across sorting, filters, and heat scales', () => {
  it('never lets multiple reports or another setup win or satisfy a score threshold', () => {
    const data = dataset({ c1: { b1: 99 }, c2: { b1: 20 }, c3: { b2: 100 } });
    data.results.cells[0].observation_ids = ['first', 'second'];
    const view = { ...structuredClone(DEFAULT_VIEW), sort: { id: 'b1', direction: 'desc' as const } };
    const rows = queryRows(data, view, new Set(['model']));
    expect(rows[0].id).toBe('c2');
    expect(rows.filter(row => exactScore(data, row, 'b1') === null).map(row => row.id).sort()).toEqual(['c1', 'c3']);
    expect(benchmarkScoreSummary(data, rows, 'b1', [])).toEqual({ scored: 1, ranges: new Map() });
    expect(rowsForView(data, { ...view, filters: { ...view.filters, scoreConditions: [{ benchmarkId: 'b1', operator: '>=', value: 50 }] } }, new Set(['model']))).toEqual([]);
  });
  it('counts all eligible numbers but groups only reviewed scores within the same comparable series and variant', () => {
    const data = dataset({ c1: { b1: 0 }, c2: { b1: 20 }, c3: { b1: 99 }, c4: { b1: 75 }, c5: { b1: 80 }, c6: { b1: 85 }, c7: { b1: 90 } });
    data.details.series = [
      { id: 'shared', benchmark_id: 'b1', comparability_status: 'comparable' },
      { id: 'separate', benchmark_id: 'b1', comparability_status: 'comparable' },
      { id: 'heterogeneous', benchmark_id: 'b1', comparability_status: 'heterogeneous' },
      { id: 'wrong-variant', benchmark_id: 'b2', comparability_status: 'comparable' },
    ];
    const seriesIds = ['shared', 'shared', 'separate', 'heterogeneous', 'wrong-variant', 'shared', 'shared'];
    data.results.cells.forEach((cell, index) => { cell.series_id = seriesIds[index]; });
    data.details.observations = data.results.cells.map((cell, index) => ({
      id: cell.observation_ids[0], configuration_id: cell.configuration_id, benchmark_id: cell.benchmark_id,
      value: cell.value!, unit: '%', reporting_relationship: 'self_report', series_id: seriesIds[index],
      review_state: index === 5 ? 'candidate' : 'reviewed',
    }));
    data.results.cells[6].unit = 'rating';
    const rows = queryRows(data, structuredClone(DEFAULT_VIEW), new Set(['model']));
    const summary = benchmarkScoreSummary(data, rows, 'b1', []);
    expect(summary.scored).toBe(6);
    expect([...summary.ranges]).toEqual([
      ['shared', { count: 2, min: 0, max: 20 }],
      ['separate', { count: 1, min: 99, max: 99 }],
    ]);
  });
  it('excludes saturation-hidden scores from sorting, thresholds, and winner scales', () => {
    const data = dataset({ c1: { b1: 99 }, c2: { b1: 0 } });
    data.details.series = ['s0', 's1'].map(id => ({ id, benchmark_id: 'b1', comparability_status: 'comparable' }));
    data.details.observations = [99, 0].map((value, index) => ({ id: `o-c${index + 1}-b1`, configuration_id: `c${index + 1}`, benchmark_id: 'b1', value, unit: '%', reporting_relationship: 'self_report', series_id: `s${index}`, review_state: 'reviewed' }));
    data.results.cells.forEach((cell, index) => { cell.series_id = `s${index}`; });
    data.catalog.saturation = [{ benchmark_id: 'b1', series_id: 's1', state: 'not_saturated' } as never];
    const view = { ...structuredClone(DEFAULT_VIEW), filters: { ...DEFAULT_VIEW.filters, saturationStates: ['not_saturated'] }, sort: { id: 'b1', direction: 'desc' as const } };
    const rows = queryRows(data, view, new Set(['model']));
    expect(rows.map(row => row.id)).toEqual(['c2', 'c1']);
    expect(benchmarkScoreSummary(data, rows, 'b1', view.filters.saturationStates)).toEqual({
      scored: 1,
      ranges: new Map([['s1', { count: 1, min: 0, max: 0 }]]),
    });
    expect(rowsForView(data, { ...view, filters: { ...view.filters, scoreConditions: [{ benchmarkId: 'b1', operator: '>', value: 0 }] } }, new Set(['model']))).toEqual([]);
  });
});
