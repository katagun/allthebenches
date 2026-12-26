import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { clearSnapshotCache, loadSnapshots, loadEvidence, type AppData } from './snapshots';
import { rowsForView } from './selectors';
import { DEFAULT_VIEW } from '../state/viewState';
import comparisonText from '../../public/data/comparison.json?raw';
const comparison = JSON.parse(comparisonText);
import detailsText from '../../public/data/details.json?raw';
const details = JSON.parse(detailsText);
import catalogText from '../../public/data/catalog.json?raw';
const catalog = JSON.parse(catalogText);
import resultsText from '../../public/data/results.json?raw';
const results = JSON.parse(resultsText);
import marketText from '../../public/data/market.json?raw';
const market = JSON.parse(marketText);
import manifestText from '../../public/data/manifest.json?raw';
const manifest = JSON.parse(manifestText);
beforeEach(() => { clearSnapshotCache(); });
afterEach(() => { vi.unstubAllGlobals(); });
const response = (value: unknown) => ({ ok: true, json: async () => value });
it('deduplicates startup and lazy evidence loads across navigation', async () => {
  const fetcher = vi.fn(async (url: string) => response(url.endsWith('comparison.json') ? comparison : details));
  vi.stubGlobal('fetch', fetcher);
  const [a,b] = await Promise.all([loadSnapshots('/test/'),loadSnapshots('/test/')]);
  expect(a).toBe(b); expect(fetcher).toHaveBeenCalledTimes(1);
  expect(a.details.sources).toEqual([]);
  const [full,again] = await Promise.all([loadEvidence(a),loadEvidence(a)]);
  expect(full).toBe(again); expect(full.details).toEqual(details);
  expect(fetcher).toHaveBeenLastCalledWith(`/test/data/${comparison.evidence_file}`);
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(await loadSnapshots('/test/')).toBe(a);
});
it('allows retry after failed startup or evidence requests', async () => {
  const fetcher = vi.fn().mockResolvedValueOnce({ok:false,status:503}).mockResolvedValueOnce(response(comparison))
    .mockResolvedValueOnce({ok:false,status:503}).mockResolvedValueOnce(response(details));
  vi.stubGlobal('fetch',fetcher);
  await expect(loadSnapshots('/retry/')).rejects.toThrow('503');
  const data = await loadSnapshots('/retry/');
  await expect(loadEvidence(data)).rejects.toThrow('503');
  expect((await loadEvidence(data)).details).toEqual(details);
});
// Exercise every preset for each filter, with a separate failure and time budget per case.
const parityCases = {
  default: {},
  comparable: { comparableOnly: true },
  independent: { independentOnly: true },
  excludeProvider: { providerReportedAllowed: false },
  complete: { incompleteSetupAllowed: false },
};
for (const [name, filter] of Object.entries(parityCases)) {
  it(`compact data preserves every preset with the ${name} filter`, async () => {
    vi.stubGlobal('fetch', vi.fn(async () => response(comparison)));
    const compact = await loadSnapshots('/parity/');
    const full = { catalog, results, details, market, manifest } as unknown as AppData;
    const asOf = Date.now();
    for (const preset of full.catalog.presets) {
      const view = { ...structuredClone(DEFAULT_VIEW), presetId: preset.id, visibleColumnIds: preset.benchmark_ids ?? [],
        filters: { ...DEFAULT_VIEW.filters, ...filter } };
      const summarize = (data: AppData) => rowsForView(data, view, new Set(), asOf)
        .map(row => ({ id: row.id, count: row.reviewedCount, cells: [...row.observations] }));
      expect(summarize(compact), preset.id).toEqual(summarize(full));
    }
  });
}

it('reconstructs every display cell and the exact report values before downloading evidence', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => response(comparison)));
  const startup = await loadSnapshots('/values/');
  expect(startup.results.cells).toEqual(results.cells);
  const records = new Map(startup.details.observations.map(record => [record.id, record]));
  expect(records.size).toBe(details.observations.length);
  for (const report of details.observations) {
    expect(records.get(report.id)).toMatchObject({
      benchmark_id: report.benchmark_id, configuration_id: report.configuration_id,
      series_id: report.series_id, review_state: report.review_state, reporting_relationship: report.reporting_relationship,
      value: report.value, unit: report.unit,
    });
  }
});

it('reads the previous comparison format during a cached rollout', async () => {
  const legacy = { catalog, market, manifest, cells: results.cells, series: details.series,
    observations: details.observations, evidence_file: comparison.evidence_file };
  vi.stubGlobal('fetch', vi.fn(async () => response(legacy)));
  const startup = await loadSnapshots('/legacy/');
  expect(startup.results.cells).toEqual(results.cells);
  expect(startup.details.observations).toEqual(details.observations);
});

it('loads route performance only with content-addressed evidence and keeps startup immutable', async () => {
  const fetcher = vi.fn(async (url: string) => response(url.endsWith('comparison.json') ? comparison : { ...details, route_performance: market.performance }));
  vi.stubGlobal('fetch', fetcher);
  const data = await loadSnapshots('/performance/');
  expect(data.market.performance).toEqual([]);
  expect(fetcher).toHaveBeenCalledTimes(1);
  const full = await loadEvidence(data);
  expect(full.market.performance).toEqual(market.performance);
  expect(full.market.performance.length).toBeGreaterThan(0);
  expect(data.market.performance).toEqual([]);
  expect(full.details).toEqual(details);
});

it('keeps LiveBench and Vals setups distinct in saved, expanded, filtered and Compare views', () => {
  const data = { catalog, results, details, market, manifest } as unknown as AppData;
  const view = structuredClone(DEFAULT_VIEW);
  const model = 'kimi_k31_pro';
  const vals = 'vals_kimi_k31_pro_overall_v22';
  const live = 'livebench_kimi_k31_pro_max';
  const coding = 'livebench_v2_20260902_coding';
  const rows = (expanded = false) => rowsForView(data, view, new Set(expanded ? [model] : []))
    .filter(row => row.model.id === model);
  expect(rows()[0].observations.get(coding)?.configuration_id).toBe(live);
  expect(rows()[0].observations.get('vals_index_v22')?.configuration_id).toBe(vals);
  expect(rows(true).find(row => row.id === vals)?.observations.has(coding)).toBe(false);
  expect(rows(true).find(row => row.id === live)?.observations.get(coding)?.value).toBe(81.8);
  view.presetId = 'frontier_dec2026';
  expect(rows()[0].observations.has(coding)).toBe(false);
  view.presetId = DEFAULT_VIEW.presetId;
  view.filters.reasoningModes = ['max'];
  expect(rows()[0].observations.has('vals_index_v22')).toBe(false);
  view.filters.reasoningModes = [];
  view.compare = true;
  view.selectedConfigurationIds = [vals];
  expect(rows()[0].observations.has(coding)).toBe(false);
});

it('keeps the original report identities when Arena or AA has the most scores in All models', () => {
  const data = { catalog, results, details, market, manifest } as unknown as AppData;
  const view = { ...structuredClone(DEFAULT_VIEW), presetId: 'all_models_oct2026' };
  const rows = (expand = false) => rowsForView(data, view, new Set(expand ? ['kimi_k31_pro'] : []));
  const primary = rows().find(row => row.model.id === 'kimi_k31_pro')!;
  expect(primary.id).toBe('arena_hf_kimi_k31_pro_max');
  expect(primary.observations.get('arena_hf_text_overall_20261122')?.configuration_id).toBe(primary.id);
  expect(primary.observations.get('livebench_v2_20260902_coding')?.configuration_id).toBe('livebench_kimi_k31_pro_max');
  expect(primary.observations.get('vals_index_v22')?.configuration_id).toBe('vals_kimi_k31_pro_overall_v22');
  expect(primary.observations.get('epoch_capabilities_index_20261205')?.configuration_id).toBe('epoch_eci_aggregate_kimi_k31_pro');
  const expanded = rows(true).find(row => row.id === primary.id)!;
  expect([...expanded.observations.values()].every(cell => cell.configuration_id === primary.id)).toBe(true);
  view.filters.reasoningModes = ['max'];
  expect(rows().find(row => row.id === primary.id)?.observations.has('vals_index_v22')).toBe(false);
  view.filters.reasoningModes = [];
  view.search = 'AA-Omniscience';
  const aa = rows().find(row => row.model.id === 'kimi_k31_pro')!;
  expect(aa.id).toBe('aa_kimi_k31_pro_max');
  expect(aa.observations.get('aa_omniscience_index_v11')?.configuration_id).toBe(aa.id);
});

it('reads indexed rows cached before column packing', async () => {
  const cached = { ...comparison, format: 1, cells: [0],
    observations: [['old-report', 0, 0, null, 'reviewed', 'evaluator_measurement', 0, 12.25, 0]] };
  vi.stubGlobal('fetch', vi.fn(async () => response(cached)));
  const data = await loadSnapshots('/indexed/');
  expect(data.results.cells[0]).toMatchObject({
    observation_ids: ['old-report'], value: 12.25, benchmark_id: catalog.benchmarks[0].id,
  });
});

it('rejects incomplete score columns instead of shifting evidence references', async () => {
  const malformed = { ...comparison, columns: [...comparison.columns] };
  malformed.columns[7] = malformed.columns[7].slice(1);
  vi.stubGlobal('fetch', vi.fn(async () => response(malformed)));
  await expect(loadSnapshots('/incomplete/')).rejects.toThrow('Inconsistent comparison columns');
});

it('reads cached v2 explicit cells and rejects overlapping v3 groups', async () => {
  const cached = { ...comparison, format: 2, cells: [0] };
  vi.stubGlobal('fetch', vi.fn(async () => response(cached)));
  const data = await loadSnapshots('/cached-columns/');
  expect(data.results.cells).toHaveLength(1);
  expect(data.results.cells[0].observation_ids).toEqual([data.details.observations[0].id]);
  const invalid = { ...comparison, format: 3, cells: [[0, 0, null, 'agreed', 1, 0, [0, 0]]] };
  vi.stubGlobal('fetch', vi.fn(async () => response(invalid)));
  await expect(loadSnapshots('/overlap/')).rejects.toThrow('Invalid grouped report');
});
