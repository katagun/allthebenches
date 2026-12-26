import { benchmarkLeaderboardNames, epochCapabilitiesIndexId } from './leaderboardGroups';
import { eligiblePrices, marketPriceEvidence, priceAtMost, priceFiltersActive } from './prices';
import type { AppData, ObservationIndex } from './snapshots';
import type { BenchmarkVariant, Configuration, DisplayCell, Lab, ModelRelease, Observation, PriceObservation, ServingRoute, UsageObservation } from '../generated/dataset';
import { CURRENT_FRONTIER_PRESET_ID, type ViewState } from '../state/viewState';
export type ComparisonCell = DisplayCell | (Omit<DisplayCell, 'state'> & {
  state: 'multiple_series';
  seriesCells: DisplayCell[];
});
export type DisplayRow = { liveBenchSetup?: Configuration; valsSetup?: Configuration; id: string; configuration: Configuration; model: ModelRelease; lab: Lab; labs: Lab[]; expanded: boolean; observations: Map<string, ComparisonCell>; prices: PriceObservation[]; routes: ServingRoute[]; usage: UsageObservation[]; reviewedCount: number };
// One entry per platform variant, after deduplication across endpoint providers.
// Only combine known counts from the same daily OpenRouter window.
export function usageTotal(records: UsageObservation[]): number | undefined {
  const first = records[0];
  if (!first || records.some(record => record.is_other_bucket || record.total == null
    || record.platform !== first.platform || record.period_start !== first.period_start
    || record.period_end !== first.period_end || record.metric !== first.metric)) return undefined;
  const total = records.reduce((sum, record) => sum + (record.total ?? 0), 0);
  return Number.isSafeInteger(total) ? total : undefined;
}

const list = <T,>(v: T[] | undefined): T[] => v ?? [];
const epochIndexConfigurationId = (modelId: string) => `epoch_eci_aggregate_${modelId}`;
const pairedSeriesId = (id: string) => id === 'vals_index_v22' ? 'series_vals_index_v22_overall'
  : id.startsWith('livebench_v2_20260902_') ? `${id}_series_20261205` : undefined;
const isComparable = (status?: string | null) => status === 'comparable';
const number = (x: unknown) => { const parsed = typeof x === 'number' ? x : typeof x === 'string' && x.trim() !== '' ? Number(x) : NaN; return Number.isFinite(parsed) ? parsed : null; };
type ParameterField = 'total_parameters' | 'active_parameters';
type SelectorIndexes = {
  benchmarkUnits: Map<string, string>;
  presetsById: Map<string, AppData['catalog']['presets'][number]>;
  configurationsById: Map<string, Configuration>;
  configurationsByModel: Map<string, Configuration[]>;
  configurationOrder: Map<string, number>;
  modelsById: Map<string, ModelRelease>;
  labsById: Map<string, Lab>;
  seriesById: Map<string, AppData['details']['series'][number]>;
  categoryBenchmarkIds: Map<string, string[]>;
  knownConfigurationIds: Set<string>;
  cellsByConfiguration: Map<string, Map<string, ComparisonCell>>;
  saturationByBenchmark: Map<string, Map<string | null, string>>;
  reviewedCountByConfiguration: Map<string, number>;
  observationsById: Map<string, ObservationIndex>;
  parameterClaims: Map<string, AppData['catalog']['metadata_claims'][number]>;
  routesByModel: Map<string, ServingRoute[]>;
  pricesByRoute: Map<string, PriceObservation[]>;
  pricesByModel: Map<string, PriceObservation[]>;
  usageByModel: Map<string, UsageObservation[]>;
  priceOrder: Map<string, number>;
  usageOrder: Map<string, number>;
};
const indexesByData = new WeakMap<AppData, SelectorIndexes>();
const claimKey = (modelId: string, field: ParameterField) => `${modelId}\u0000${field}`;

export function evaluationSeriesCells(cell: ComparisonCell): readonly DisplayCell[] {
  return cell.state === 'multiple_series' ? cell.seriesCells : [cell];
}

function summarizeSeries(seriesCells: DisplayCell[]): ComparisonCell | undefined {
  const [first] = seriesCells;
  if (seriesCells.length < 2) return first;
  return {
    configuration_id: first.configuration_id, benchmark_id: first.benchmark_id, series_id: null,
    state: 'multiple_series', unit: null, value: null, seriesCells,
    observation_ids: seriesCells.flatMap(cell => cell.observation_ids),
  };
}

function combinePublishedCells(previous: ComparisonCell, incoming: DisplayCell): ComparisonCell {
  const series = evaluationSeriesCells(previous);
  const same = series.find(cell => (cell.series_id ?? null) === (incoming.series_id ?? null));
  if (!same) return summarizeSeries([...series, incoming])!;
  const agree = same.state !== 'disputed' && incoming.state !== 'disputed'
    && same.value !== null && same.value === incoming.value && same.unit === incoming.unit;
  const merged: DisplayCell = {
    ...same, state: agree ? 'agreed' : 'disputed',
    value: agree ? same.value : null, unit: agree ? same.unit : null,
    observation_ids: [...new Set([...same.observation_ids, ...incoming.observation_ids])],
  };
  return summarizeSeries(series.map(cell => cell === same ? merged : cell))!;
}

/** Sort all-model benchmark columns by the number of distinct releases with numeric scores. */
export function orderColumnsByModelCoverage(data: AppData, ids: string[]): string[] {
  const indexes = selectorIndexes(data);
  const coverage = new Map(ids.map(id => [id, new Set<string>()]));
  for (const [configurationId, cells] of indexes.cellsByConfiguration) {
    const modelId = indexes.configurationsById.get(configurationId)?.model_id;
    if (!modelId) continue;
    for (const [benchmarkId, cell] of cells) {
      const models = coverage.get(benchmarkId);
      if (models && cell.state !== 'disputed' && cell.value !== null && Number.isFinite(Number(cell.value))) models.add(modelId);
    }
  }
  const originalOrder = new Map(ids.map((id, index) => [id, index]));
  return [...ids].sort((a, b) => (coverage.get(b)?.size ?? 0) - (coverage.get(a)?.size ?? 0) || (originalOrder.get(a) ?? 0) - (originalOrder.get(b) ?? 0));
}

function selectorIndexes(data: AppData): SelectorIndexes {
  const cached = indexesByData.get(data);
  if (cached) return cached;

  const { catalog, results, details, market } = data;
  const indexes: SelectorIndexes = {
    benchmarkUnits: new Map(catalog.benchmarks.map(benchmark => [benchmark.id, benchmark.unit])),
    presetsById: new Map(list(catalog.presets).map(preset => [preset.id, preset])),
    configurationsById: new Map(list(catalog.configurations).map(configuration => [configuration.id, configuration])),
    configurationsByModel: new Map(),
    configurationOrder: new Map(),
    modelsById: new Map(list(catalog.models).map(model => [model.id, model])),
    labsById: new Map(list(catalog.labs).map(lab => [lab.id, lab])),
    seriesById: new Map(list(details.series).map(series => [series.id, series])),
    categoryBenchmarkIds: new Map(),
    knownConfigurationIds: new Set(),
    cellsByConfiguration: new Map(),
    saturationByBenchmark: new Map(),
    reviewedCountByConfiguration: new Map(),
    observationsById: new Map(list(details.observations).map(record => [record.id, record])),
    parameterClaims: new Map(),
    routesByModel: new Map(),
    pricesByRoute: new Map(),
    pricesByModel: new Map(),
    usageByModel: new Map(),
    priceOrder: new Map(),
    usageOrder: new Map(),
  };

  for (const [index, configuration] of list(catalog.configurations).entries()) {
    indexes.configurationOrder.set(configuration.id, index);
    const group = indexes.configurationsByModel.get(configuration.model_id);
    if (group) group.push(configuration); else indexes.configurationsByModel.set(configuration.model_id, [configuration]);
  }
  for (const benchmark of list(catalog.benchmarks)) {
    const group = indexes.categoryBenchmarkIds.get(benchmark.category);
    if (group) group.push(benchmark.id); else indexes.categoryBenchmarkIds.set(benchmark.category, [benchmark.id]);
  }
  for (const observation of list(results.observations)) {
    if (observation.review_state === 'reviewed') indexes.knownConfigurationIds.add(observation.configuration_id);
    if (observation.review_state === 'reviewed') indexes.reviewedCountByConfiguration.set(observation.configuration_id, (indexes.reviewedCountByConfiguration.get(observation.configuration_id) ?? 0) + 1);
  }
  for (const cell of list(results.cells)) {
    if (cell.value !== null) indexes.knownConfigurationIds.add(cell.configuration_id);
    let byBenchmark = indexes.cellsByConfiguration.get(cell.configuration_id);
    if (!byBenchmark) indexes.cellsByConfiguration.set(cell.configuration_id, byBenchmark = new Map());
    const found = byBenchmark.get(cell.benchmark_id);
    byBenchmark.set(cell.benchmark_id, found ? combinePublishedCells(found, cell) : cell);
  }
  const benchmarkOrder = new Map(list(catalog.benchmarks).map((benchmark, index) => [benchmark.id, index]));
  for (const byBenchmark of indexes.cellsByConfiguration.values()) {
    const sorted = [...byBenchmark].sort(([a], [b]) => (benchmarkOrder.get(a) ?? Number.MAX_SAFE_INTEGER) - (benchmarkOrder.get(b) ?? Number.MAX_SAFE_INTEGER));
    byBenchmark.clear();
    for (const [id, cell] of sorted) byBenchmark.set(id, cell);
  }
  for (const assessment of list(catalog.saturation)) {
    let series = indexes.saturationByBenchmark.get(assessment.benchmark_id);
    if (!series) indexes.saturationByBenchmark.set(assessment.benchmark_id, series = new Map());
    series.set(assessment.series_id ?? null, assessment.state);
  }
  for (const claim of list(catalog.metadata_claims)) {
    if (claim.entity_type !== 'model' || !claim.selected || !['total_parameters', 'active_parameters'].includes(claim.field)) continue;
    const key = claimKey(claim.entity_id, claim.field as ParameterField);
    const previous = indexes.parameterClaims.get(key);
    if (!previous || (claim.claimed_at ?? '').localeCompare(previous.claimed_at ?? '') >= 0) indexes.parameterClaims.set(key, claim);
  }
  const usageByUpstreamRoute = new Map<string | null | undefined, UsageObservation[]>();
  for (const [index, usage] of list(market.usage).entries()) {
    if (!usage.upstream_route_id || usage.is_other_bucket) continue;
    indexes.usageOrder.set(usage.id, index);
    const group = usageByUpstreamRoute.get(usage.upstream_route_id);
    if (group) group.push(usage); else usageByUpstreamRoute.set(usage.upstream_route_id, [usage]);
  }
  for (const [index, price] of marketPriceEvidence(market).entries()) {
    indexes.priceOrder.set(price.id, index);
    if (price.route_id == null) continue;
    const group = indexes.pricesByRoute.get(price.route_id);
    if (group) group.push(price); else indexes.pricesByRoute.set(price.route_id, [price]);
  }
  for (const route of list(market.routes)) {
    const group = indexes.routesByModel.get(route.model_id);
    if (group) group.push(route); else indexes.routesByModel.set(route.model_id, [route]);
  }
  for (const [modelId, routes] of indexes.routesByModel) {
    const modelPrices: PriceObservation[] = [];
    const modelUsage = new Map<string, UsageObservation>();
    for (const route of routes) {
      modelPrices.push(...list(indexes.pricesByRoute.get(route.id)));
      if (!route.id.startsWith('openrouter:')) continue;
      for (const usage of [...list(usageByUpstreamRoute.get(route.upstream_model_id)), ...list(usageByUpstreamRoute.get(route.id))]) modelUsage.set(usage.id, usage);
    }
    indexes.pricesByModel.set(modelId, modelPrices.sort((a, b) => (indexes.priceOrder.get(a.id) ?? 0) - (indexes.priceOrder.get(b.id) ?? 0)));
    indexes.usageByModel.set(modelId, [...modelUsage.values()].sort((a, b) => (indexes.usageOrder.get(a.id) ?? 0) - (indexes.usageOrder.get(b.id) ?? 0)));
  }

  indexesByData.set(data, indexes);
  return indexes;
}

function parameterClaims(indexes: SelectorIndexes, modelId: string, field: ParameterField) {
  return indexes.parameterClaims.get(claimKey(modelId, field));
}
function parameterRange(indexes: SelectorIndexes, modelId: string, field: ParameterField, includeEstimates: boolean): [number, number] | null {
  const claim = parameterClaims(indexes, modelId, field); if (!claim || (!includeEstimates && !['disclosed', 'measured'].includes(claim.basis))) return null;
  const value = claim.value;
  if (typeof value === 'number') return [value, value];
  if (Array.isArray(value) && value.length === 2) { const lo = number(value[0]); const hi = number(value[1]); if (lo !== null && hi !== null) return [lo, hi]; }
  if (value && typeof value === 'object') { const lo = number((value as { min?: unknown }).min); const hi = number((value as { max?: unknown }).max); if (lo !== null && hi !== null) return [lo, hi]; }
  return null;
}
function completeSetup(o: ObservationIndex, seriesComparability?: string | null): boolean {
  const setup = o.setup ?? {};
  const required = ['tools', 'harness', 'reasoning', 'pass_k', 'task_count', 'prompt_protocol', 'grader', 'fallback_models', 'resource_budget'];
  const known = (key: string) => Object.entries(setup).some(([k, value]) => (k === key || (key === 'pass_k' && ['sampling', 'passk'].includes(k)) || (key === 'resource_budget' && ['budget', 'limits'].includes(k))) && value !== null && value !== undefined && value !== 'unknown' && value !== 'not reported' && value !== 'not stated');
  const seriesDeclared = seriesComparability === 'comparable';
  return required.filter(known).length >= 4 && seriesDeclared && Object.values(setup).every(value => value !== null && value !== undefined && value !== 'unknown' && value !== 'not reported' && value !== 'not stated');
}

function reportFiltersActive(filters: ViewState['filters']): boolean {
  return filters.independentOnly || !filters.providerReportedAllowed || !filters.incompleteSetupAllowed;
}

function cellWithMatchingReports(indexes: SelectorIndexes, cell: ComparisonCell, filters: ViewState['filters']): ComparisonCell | undefined {
  const eligible = evaluationSeriesCells(cell).flatMap(group => {
    const series = indexes.seriesById.get(group.series_id ?? '');
    const comparable = series?.benchmark_id === group.benchmark_id && isComparable(series.comparability_status);
    const reports = group.observation_ids.flatMap(id => {
      const report = indexes.observationsById.get(id);
      if (report?.review_state !== 'reviewed' || report.configuration_id !== group.configuration_id
        || report.benchmark_id !== group.benchmark_id || (report.series_id ?? null) !== (group.series_id ?? null)) return [];
      const relationship = report.reporting_relationship;
      if (!filters.providerReportedAllowed && (relationship === 'self_report' || relationship === 'quoted_result')) return [];
      if (filters.independentOnly && relationship !== 'evaluator_measurement' && relationship !== 'third_party_reproduction') return [];
      if (!filters.incompleteSetupAllowed && !completeSetup(report, comparable ? 'comparable' : undefined)) return [];
      return [report];
    });
    if (!reports.length) return [];
    if (reports.length === group.observation_ids.length) return [group];
    const [first] = reports;
    const agrees = reports.every(report => report.value === first.value && report.unit === first.unit);
    return [{
      ...group, state: reports.length === 1 ? 'selected' as const : agrees ? 'agreed' as const : 'disputed' as const,
      value: agrees ? first.value : null, unit: agrees ? first.unit : null,
      observation_ids: reports.map(report => report.id),
    }];
  });
  return summarizeSeries(eligible);
}

/** Evidence for one exact configuration and benchmark, optionally within the active comparison policy. */
export function comparisonCell(data: AppData, configurationId: string, benchmarkId: string, filters?: ViewState['filters']): ComparisonCell | undefined {
  const indexes = selectorIndexes(data);
  const cell = indexes.cellsByConfiguration.get(configurationId)?.get(benchmarkId);
  if (!cell || !filters) return cell;
  const eligible = reportFiltersActive(filters) ? cellWithMatchingReports(indexes, cell, filters) : cell;
  return cellForSaturation(data, eligible, filters.saturationStates);
}
export type OutsideViewBenchmarkMatch = { benchmarkId: string; name: string; presetIds: string[] };
export type OutsideViewSearch = {
  totalCount: number;
  matches: OutsideViewBenchmarkMatch[];
  suggestedPreset: { id: string; name: string; matchedBenchmarkIds: string[] } | null;
};

function benchmarkMatchesSearch(benchmark: BenchmarkVariant, query: string) {
  return [benchmark.name, benchmark.version, benchmark.metric_name, benchmark.subset, ...benchmarkLeaderboardNames(benchmark)]
    .filter(Boolean).join(' ').toLowerCase().includes(query);
}

/** Benchmarks matching the query across the whole catalog but hidden by the current view. */
export function benchmarkMatchesOutsideView(data: AppData, view: ViewState, limit = 5): OutsideViewSearch {
  const empty: OutsideViewSearch = { totalCount: 0, matches: [], suggestedPreset: null };
  const query = view.search.trim().toLowerCase();
  if (!query) return empty;
  const preset = data.catalog.presets.find(item => item.id === view.presetId);
  const visibleIds = new Set(view.visibleColumnIds.length ? view.visibleColumnIds : list(preset?.benchmark_ids));
  const matches = list(data.catalog.benchmarks).filter(item =>
    !visibleIds.has(item.id)
    && (view.categoryId === null || item.category === view.categoryId)
    && (!view.filters.saturationStates.length || data.catalog.saturation.some(state => state.benchmark_id === item.id && view.filters.saturationStates.includes(state.state)))
    && benchmarkMatchesSearch(item, query));
  if (!matches.length) return empty;
  const limited = matches.slice(0, Math.max(0, limit));
  const withPresets: OutsideViewBenchmarkMatch[] = limited.map(item => ({
    benchmarkId: item.id,
    name: item.name,
    presetIds: list(data.catalog.presets).filter(candidate => candidate.id !== view.presetId && list(candidate.benchmark_ids).includes(item.id)).map(candidate => candidate.id),
  }));
  const matchedIds = new Set(matches.map(item => item.id));
  const suggested = list(data.catalog.presets)
    .filter(candidate => candidate.id !== view.presetId)
    .map(candidate => ({ candidate, matched: list(candidate.benchmark_ids).filter(id => matchedIds.has(id)) }))
    .filter(entry => entry.matched.length > 0)
    .sort((a, b) => b.matched.length - a.matched.length || list(a.candidate.benchmark_ids).length - list(b.candidate.benchmark_ids).length || a.candidate.name.localeCompare(b.candidate.name))[0];
  return {
    totalCount: matches.length,
    matches: withPresets,
    suggestedPreset: suggested ? { id: suggested.candidate.id, name: suggested.candidate.name, matchedBenchmarkIds: suggested.matched } : null,
  };
}

/** Search benchmark metadata within the current view without changing saved column selections. */
export function benchmarkSearchForView(data: AppData, view: ViewState) {
  const preset = data.catalog.presets.find(item => item.id === view.presetId);
  const ids = view.visibleColumnIds.length ? view.visibleColumnIds : list(preset?.benchmark_ids);
  const byId = new Map(data.catalog.benchmarks.map(item => [item.id, item]));
  const benchmarks = ids.map(id => byId.get(id)).filter((item): item is AppData['catalog']['benchmarks'][number] => !!item
    && (view.categoryId === null || item.category === view.categoryId)
    && (!view.filters.saturationStates.length || data.catalog.saturation.some(state => state.benchmark_id === item.id && view.filters.saturationStates.includes(state.state))));
  const query = view.search.trim().toLowerCase();
  const matches = query ? benchmarks.filter(item => benchmarkMatchesSearch(item, query)) : [];
  return { benchmarks: matches.length ? matches : benchmarks, matchesBenchmark: matches.length > 0 };
}

function applyFilters(data: AppData, indexes: SelectorIndexes, row: DisplayRow, view: ViewState, matchesBenchmark: boolean, evidenceBenchmarkIds: string[]): boolean {
  const f = view.filters;
  if (view.compare && !view.selectedConfigurationIds.includes(row.configuration.id)) return false;
  if (view.search.trim() && !matchesBenchmark && !`${row.model.name} ${row.model.version ?? ''} ${row.labs.map(lab => lab.name).join(' ')} ${row.configuration.reasoning_label ?? ''}`.toLowerCase().includes(view.search.trim().toLowerCase())) return false;
  if (f.labIds.length && !f.labIds.some(id => row.labs.some(lab => lab.id === id))) return false;
  if (f.countryCodes.length && !f.countryCodes.some(code => row.labs.some(lab => list(lab.hq_country_codes).includes(code)))) return false;
  if (f.releaseYears.length && !f.releaseYears.includes(Number(row.model.release_date?.slice(0, 4)))) return false;
  if (f.accessStates.length && !f.accessStates.includes(row.model.access_state ?? 'unknown')) return false;
  if (f.weightsAvailable !== null && (row.model.weights_state === 'available') !== f.weightsAvailable) return false;
  if (f.modalities.length && !f.modalities.some(x => list(row.model.modalities).includes(x))) return false;
  if (f.architectureIds.length) return false; // The current canonical model contract has no architecture field.
  if (f.reasoningModes.length && !f.reasoningModes.includes(row.configuration.reasoning_label ?? row.configuration.mode ?? 'unknown')) return false;
  const seriesFor = (id: string) => {
    const cell = cellForSaturation(data, row.observations.get(id), f.saturationStates);
    return cell ? evaluationSeriesCells(cell) : [];
  };
  const numericReport = (cell: DisplayCell) => cell.state !== 'disputed'
    && cell.unit === indexes.benchmarkUnits.get(cell.benchmark_id) && numeric(cell.value) !== null;
  const hasNumericReport = (id: string) => seriesFor(id).some(numericReport);
  if (f.benchmarkIds.length && !f.benchmarkIds.some(hasNumericReport)) return false;
  if (view.categoryId && !list(indexes.categoryBenchmarkIds.get(view.categoryId)).some(hasNumericReport)) return false;
  for (const condition of f.scoreConditions) { const v = exactScore(data, row, condition.benchmarkId, f.saturationStates); if (v === null) return false; const c = condition.value; if (!(condition.operator === '>=' ? v >= c : condition.operator === '<=' ? v <= c : condition.operator === '>' ? v > c : condition.operator === '<' ? v < c : v === c)) return false; }
  if (reportFiltersActive(f) && evidenceBenchmarkIds.length
    && !evidenceBenchmarkIds.some(id => seriesFor(id).some(cell => cell.observation_ids.length > 0))) return false;
  if (f.comparableOnly && evidenceBenchmarkIds.length && !evidenceBenchmarkIds.some(id => seriesFor(id).some(cell => {
    const series = indexes.seriesById.get(cell.series_id ?? '');
    return numericReport(cell) && series?.benchmark_id === id && isComparable(series.comparability_status);
  }))) return false;
  const sizeConditions = [f.minTotalParametersB, f.maxTotalParametersB, f.minActiveParametersB, f.maxActiveParametersB].some(x => x !== null);
  if (sizeConditions) {
    const total = parameterRange(indexes, row.model.id, 'total_parameters', f.includeEstimates); const active = parameterRange(indexes, row.model.id, 'active_parameters', f.includeEstimates);
    if (f.maxTotalParametersB !== null && (!total || total[1] > f.maxTotalParametersB)) return false;
    if (f.minTotalParametersB !== null && (!total || total[0] < f.minTotalParametersB)) return false;
    if (f.maxActiveParametersB !== null && (!active || active[1] > f.maxActiveParametersB)) return false;
    if (f.minActiveParametersB !== null && (!active || active[0] < f.minActiveParametersB)) return false;
  }
  if (priceFiltersActive(f) && !row.prices.some(price =>
    (f.maxInputPricePerMillion === null || priceAtMost(price.input_price, f.maxInputPricePerMillion))
    && (f.maxOutputPricePerMillion === null || priceAtMost(price.output_price, f.maxOutputPricePerMillion)))) return false;
  if (f.openRouterUsageAvailable !== null) {
    const available = row.usage.some(u => u.platform.toLowerCase() === 'openrouter' && u.total !== null && u.total !== undefined);
    if (available !== f.openRouterUsageAvailable) return false;
  }
  return true;
}
export function rowsForView(data: AppData, view: ViewState, expandedIds: Set<string>, asOf = Date.now(), resultBenchmarkId?: string): DisplayRow[] {
  const indexes = selectorIndexes(data);
  const preset = indexes.presetsById.get(view.presetId);
  if (!preset) return [];
  const presetConfigIds = new Set(list(preset.model_configuration_ids));
  const allModelPreset = presetIncludesAllModels(data, preset.id);
  const modelIds = new Set([...presetConfigIds].map(id => indexes.configurationsById.get(id)?.model_id).filter((x): x is string => !!x));
  if (!presetConfigIds.size || !modelIds.size) return [];
  let configurations = [...modelIds].flatMap(modelId => list(indexes.configurationsByModel.get(modelId)))
    .sort((a, b) => (indexes.configurationOrder.get(a.id) ?? 0) - (indexes.configurationOrder.get(b.id) ?? 0));
  if (!view.includeUnbenchmarked) configurations = configurations.filter(c => indexes.knownConfigurationIds.has(c.id));
  const configurationsByModel = new Map<string, Configuration[]>();
  for (const configuration of configurations) {
    const group = configurationsByModel.get(configuration.model_id);
    if (group) group.push(configuration); else configurationsByModel.set(configuration.model_id, [configuration]);
  }
  const benchmarkSearch = benchmarkSearchForView(data, view);
  const selectedBenchmarks = benchmarkSearch.benchmarks.map(benchmark => benchmark.id);
  const evidenceBenchmarks = resultBenchmarkId ? [resultBenchmarkId] : selectedBenchmarks;
  const filterReports = reportFiltersActive(view.filters);
  const scopeEvidence = evidenceBenchmarks.length > 0 && (view.filters.comparableOnly || filterReports);
  const reportBenchmarks = new Set([
    ...evidenceBenchmarks, ...view.filters.benchmarkIds, ...view.filters.scoreConditions.map(condition => condition.benchmarkId),
  ]);
  if (view.sort) reportBenchmarks.add(view.sort.id);
  const candidates: DisplayRow[] = configurations.map(configuration => {
    const model = indexes.modelsById.get(configuration.model_id)!; const labs = model.lab_ids.map(id => indexes.labsById.get(id)).filter((x): x is Lab => !!x); const lab = labs[0]!;
    const routes = list(indexes.routesByModel.get(model.id));
    const published = indexes.cellsByConfiguration.get(configuration.id) ?? new Map<string, ComparisonCell>();
    let observations = published;
    if (filterReports) {
      observations = new Map(published);
      for (const id of reportBenchmarks) {
        const cell = published.get(id);
        if (!cell) continue;
        const filtered = cellWithMatchingReports(indexes, cell, view.filters);
        if (filtered) observations.set(id, filtered);
        else observations.delete(id);
      }
    }
    return { id: configuration.id, configuration, model, lab, labs, expanded: expandedIds.has(model.id), observations, prices: eligiblePrices(list(indexes.pricesByModel.get(model.id)), routes, view.filters, asOf), routes, usage: list(indexes.usageByModel.get(model.id)), reviewedCount: indexes.reviewedCountByConfiguration.get(configuration.id) ?? 0 };
  }).filter(row => !!row.model && !!row.lab && applyFilters(data, indexes, row, view, benchmarkSearch.matchesBenchmark, evidenceBenchmarks));
  const byModel = new Map<string, DisplayRow[]>();
  for (const row of candidates) { const group = byModel.get(row.model.id); if (group) group.push(row); else byModel.set(row.model.id, [row]); }
  const output: DisplayRow[] = [];
  if (view.compare) return candidates.filter(row => view.selectedConfigurationIds.includes(row.configuration.id));
  const showEpochIndex = allModelPreset && view.orientation === 'benchmarks-rows'
    && !view.filters.reasoningModes.length && selectedBenchmarks.includes(epochCapabilitiesIndexId);
  const reportCount = (row: DisplayRow) => scopeEvidence ? evidenceBenchmarks.reduce((count, id) =>
    count + (cellForSaturation(data, row.observations.get(id), view.filters.saturationStates)?.observation_ids.length ?? 0), 0)
    : row.reviewedCount;
  for (const [modelId, matched] of byModel) {
    const allConfigIds = new Set(list(configurationsByModel.get(modelId)).map(c => c.id));
    const matchedOptions = matched.filter(row => allConfigIds.has(row.configuration.id));
    const primary = allModelPreset
      ? [...matchedOptions].sort((a, b) => {
        const coverage = (row: DisplayRow) => selectedBenchmarks.reduce((count, id) => count + Number(exactScore(data, row, id, view.filters.saturationStates) !== null), 0);
        return coverage(b) - coverage(a) || (indexes.configurationOrder.get(a.configuration.id) ?? 0) - (indexes.configurationOrder.get(b.configuration.id) ?? 0);
      })[0]
      : matchedOptions.find(row => presetConfigIds.has(row.configuration.id)) ?? [...matchedOptions].sort((a,b) => reportCount(b) - reportCount(a) || (a.configuration.reasoning_label ?? '').localeCompare(b.configuration.reasoning_label ?? ''))[0];
    if (!primary) continue;
    if (resultBenchmarkId) {
      // A single-benchmark model card represents the configuration that reported
      // its score. Prefer the normal primary if eligible, then catalog order;
      // never choose a configuration because its score is larger.
      const eligible = (row: DisplayRow) => exactScore(data, row, resultBenchmarkId, view.filters.saturationStates) !== null;
      const reporting = eligible(primary) ? primary : matchedOptions.find(eligible)
        ?? (primary.observations.has(resultBenchmarkId) ? primary : matchedOptions.find(row => row.observations.has(resultBenchmarkId)))
        ?? primary;
      output.push(reporting);
      continue;
    }
    // Switching the most-covered setup to AA or Arena must not hide the same release's
    // reviewed Vals or LiveBench comparisons. Only explicit publisher setups
    // may supply missing cells, never a sibling chosen by score.
    const collapsed = !expandedIds.has(modelId) && !view.filters.reasoningModes.length;
    const publisherPrimary = allModelPreset && (primary.id.startsWith(`aa_${modelId}_`)
      || primary.id.startsWith(`arena_hf_${modelId}_`));
    const valsId = `vals_${modelId}_overall_v22`;
    const frontierVals = preset.id === CURRENT_FRONTIER_PRESET_ID && primary.id === valsId;
    let displayed = primary;
    if (collapsed && (frontierVals || publisherPrimary)) {
      const liveBench = matchedOptions.find(row => row.id === `livebench_${modelId}_max` && presetConfigIds.has(row.id));
      const vals = publisherPrimary ? matchedOptions.find(row => row.id === valsId && presetConfigIds.has(row.id)) : undefined;
      if (liveBench || vals) {
        const observations = new Map(primary.observations);
        for (const id of selectedBenchmarks) {
          if (observations.has(id)) continue;
          const sibling = id === 'vals_index_v22' ? vals : liveBench;
          const cell = sibling?.observations.get(id);
          if (sibling && cell && cell.configuration_id === sibling.id
            && cell.series_id === pairedSeriesId(id) && comparableScoreSeries(data, sibling, id, view.filters.saturationStates)) {
            observations.set(id, cell);
          }
        }
        displayed = { ...primary, observations, liveBenchSetup: liveBench?.configuration, valsSetup: vals?.configuration };
      }
    }
    const epochIndex = showEpochIndex && collapsed
      ? matchedOptions.find(row => row.id === epochIndexConfigurationId(modelId))?.observations.get(epochCapabilitiesIndexId)
      : undefined;
    output.push(epochIndex && !displayed.observations.has(epochCapabilitiesIndexId)
      ? { ...displayed, observations: new Map(displayed.observations).set(epochCapabilitiesIndexId, epochIndex) }
      : displayed);
    if (expandedIds.has(modelId) || preset.id === 'tml_varloop') output.push(...matchedOptions.filter(row => row.id !== primary.id));
  }
  return output;
}
/** Detect broad presets by membership rather than a date-specific preset ID. */
export function presetIncludesAllModels(data: AppData, presetId: string): boolean {
  const indexes = selectorIndexes(data);
  const preset = indexes.presetsById.get(presetId);
  const included = new Set(list(preset?.model_configuration_ids).map(id => indexes.configurationsById.get(id)?.model_id));
  return data.catalog.models.length > 0 && data.catalog.models.every(model => included.has(model.id));
}
export function setupComplete(o: Observation): boolean { return completeSetup(o); }
export function numeric(value: number | string | null | undefined): number | null { if (value === null || value === undefined) return null; const n = Number(value); return Number.isFinite(n) ? n : null; }
export function valueForCell(row: DisplayRow, benchmarkId: string): ComparisonCell | undefined { return row.observations.get(benchmarkId); }
/** Disputed and multi-series cells still have reported evidence and keep their rows visible. */
export function hasResultOnBenchmarks(row: DisplayRow, benchmarkIds: readonly string[]): boolean {
  return benchmarkIds.some(id => { const cell = row.observations.get(id); return !!cell && (cell.state === 'disputed' || cell.state === 'multiple_series' || numeric(cell.value) !== null); });
}
/** The single unambiguous reported value on one exact configuration. Disputed, multi-report, and missing cells never qualify. */
export function singleReportedValue(row: DisplayRow, benchmarkId: string): number | null {
  return singleCellValue(row.observations.get(benchmarkId));
}
function singleCellValue(cell?: ComparisonCell): number | null {
  if (!cell || (cell.state !== 'selected' && cell.state !== 'agreed') || cell.observation_ids.length !== 1) return null;
  return numeric(cell.value);
}
/** Saturation applies to each series independently. */
export function cellForSaturation(data: AppData, cell: ComparisonCell | undefined, saturationStates: string[]): ComparisonCell | undefined {
  if (!cell || !saturationStates.length) return cell;
  const states = selectorIndexes(data).saturationByBenchmark.get(cell.benchmark_id);
  if (!states) return undefined;
  return summarizeSeries(evaluationSeriesCells(cell).filter(group => {
    const state = states.get(group.series_id ?? null);
    return state !== undefined && saturationStates.includes(state);
  }));
}
/** One exact, unambiguous score drives display, sorting, colors, and mobile bars. */
export function exactScore(data: AppData, row: DisplayRow, benchmarkId: string, saturationStates: string[] = []): number | null {
  const cell = cellForSaturation(data, row.observations.get(benchmarkId), saturationStates);
  if (!cell) return null;
  const unit = selectorIndexes(data).benchmarkUnits.get(benchmarkId);
  if (cell.unit !== unit) return null;
  return singleCellValue(cell);
}
/** A reviewed report can be highlighted only against peers in its declared comparable series. */
export function comparableScoreSeries(data: AppData, row: DisplayRow, benchmarkId: string, saturationStates: string[] = []) {
  const indexes = selectorIndexes(data);
  const cell = cellForSaturation(data, row.observations.get(benchmarkId), saturationStates);
  const report = cell?.observation_ids.length === 1 ? indexes.observationsById.get(cell.observation_ids[0]) : undefined;
  const pairedSetup = benchmarkId === 'vals_index_v22' ? row.valsSetup : row.liveBenchSetup;
  const validConfiguration = report?.configuration_id === row.configuration.id
    || (pairedSetup?.model_id === row.model.id && cell?.configuration_id === pairedSetup.id
      && report?.configuration_id === pairedSetup.id && report.series_id === pairedSeriesId(benchmarkId))
    || (benchmarkId === epochCapabilitiesIndexId && report?.configuration_id === epochIndexConfigurationId(row.model.id));
  if (report?.review_state !== 'reviewed' || !validConfiguration || report.benchmark_id !== benchmarkId
    || !report.series_id || report.series_id !== cell?.series_id) return undefined;
  const series = indexes.seriesById.get(report.series_id);
  return series?.benchmark_id === benchmarkId && isComparable(series.comparability_status) ? series : undefined;
}
/** Compact configuration label shared by the desktop badge and portrait cards. */
export function shortReasoning(row: DisplayRow): string {
  const label = row.configuration.reasoning_label;
  return label && /^(none|off|on|low|medium|high|xhigh|max|minimal|default|auto|[1-5] pass(?:es)?)$/i.test(label) ? label : row.configuration.mode === 'not_applicable' ? 'n/a' : row.configuration.mode ?? 'unknown';
}
export function numericScoreCount(row: DisplayRow, benchmarkIds?: readonly string[]): number {
  const ids = benchmarkIds ? new Set(benchmarkIds) : null;
  let count = 0;
  for (const [id, cell] of row.observations) if ((!ids || ids.has(id)) && cell.state !== 'disputed' && cell.value !== null && Number.isFinite(Number(cell.value))) count++;
  return count;
}
export function categoryLabels(benchmarks: AppData['catalog']['benchmarks']): string[] { return [...new Set(benchmarks.map(b => b.category))]; }

/** Evidence attached to sibling configurations of this release for this exact benchmark. */
export function alternateSetupReports(data: AppData, configurationId: string, benchmarkId: string, filters?: ViewState['filters']) {
  const index = selectorIndexes(data);
  const current = index.configurationsById.get(configurationId);
  if (!current) return [];
  return list(index.configurationsByModel.get(current.model_id)).flatMap(configuration => {
    if (configuration.id === configurationId) return [];
    const cell = comparisonCell(data, configuration.id, benchmarkId, filters);
    return cell?.observation_ids.length ? [{ configuration, cell }] : [];
  });
}

/** Summarize only the published reports attached to this exact cell, in its benchmark unit. */
export function reportedCellScores(data: AppData, cell: ComparisonCell, unit: string): number[] {
  if (cell.state === 'multiple_series') return [];
  const index = selectorIndexes(data);
  const reports = cell.observation_ids.map(id => index.observationsById.get(id));
  // An incomplete or mixed-unit set cannot truthfully be presented as a complete range.
  if (!reports.length || reports.some(record => !record || record.configuration_id !== cell.configuration_id
    || record.benchmark_id !== cell.benchmark_id || (record.series_id ?? null) !== (cell.series_id ?? null)
    || record.unit !== unit || !Number.isFinite(record.value)
    || !['reviewed', 'disputed'].includes(record.review_state ?? ''))) return [];
  return [...new Set(reports.map(record => record!.value))].sort((a, b) => a - b);
}
