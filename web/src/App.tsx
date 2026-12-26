import { MobilePriceSummary, ModelPrices } from './components/ModelPrices';
import { FeedHealth } from './components/FeedHealth';
import { marketPriceEvidence, priceFreshness } from './data/prices';
import { compactScore } from './data/formatScore';
import { BenchmarkHeading } from './components/BenchmarkHeading';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { columnVisibilityFeature, flexRender, rowSortingFeature, tableFeatures, useTable, type ColumnDef, type SortingState } from '@tanstack/react-table';
import { ArrowDown, ArrowDownUp, ArrowUp, ChevronDown, ChevronRight, Download, ExternalLink, Filter, Search, Share2, SlidersHorizontal, X } from 'lucide-react';
import type { AppData } from './data/snapshots';
import { loadSnapshots, loadEvidence, type FullAppData } from './data/snapshots';
import { usageTotal, rowsForView, benchmarkMatchesOutsideView, benchmarkSearchForView, cellForSaturation, comparisonCell, evaluationSeriesCells, alternateSetupReports, comparableScoreSeries, exactScore, categoryLabels, hasResultOnBenchmarks, numeric, numericScoreCount, orderColumnsByModelCoverage, presetIncludesAllModels, shortReasoning, type DisplayRow } from './data/selectors';
import { benchmarkScoreSummary, scoreColor, isBestScore, type BenchmarkScoreSummary } from './data/heatmap';
import { useViewRows } from './data/useViewRows';
import { useColumnCapacity, MODEL_COLUMN_WIDTH, DATA_COLUMN_WIDTH } from './data/useColumnCapacity';
import type { BenchmarkVariant, Configuration, ModelRelease, PriceObservation, Source } from './generated/dataset';
import { ThemeToggle } from './components/ThemeToggle';
import { TransposedTable } from './components/TransposedTable';
import { PortraitComparison } from './components/PortraitComparison';
import { HeaderTooltip } from './components/HeaderTooltip';
import { ModelPicker } from './components/ModelPicker';
import { ModelIdentity } from './components/ModelIdentity';
import { Badge } from './components/ui/badge';
import { Button } from './components/ui/button';
import { Checkbox } from './components/ui/checkbox';
import { Input } from './components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './components/ui/select';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from './components/ui/sheet';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from './components/ui/table';
import { loadInitialState, saveView, writeUrl, clearUrlState, forgetView, viewUrl, routeHref } from './state/stateRuntime';
import { CURRENT_FRONTIER_PRESET_ID, DEFAULT_VIEW, type ScoreCondition, type ViewState, type ValidationContext } from './state/viewState';

type Panel = { kind: 'filters' | 'columns' | 'picker' } | { kind: 'model' | 'prices'; modelId: string } | { kind: 'score'; configurationId: string; benchmarkId: string } | null;
type Notice = { kind: 'error' | 'info'; text: string } | null;
const CATEGORY_LABELS: Record<string, string> = { text: 'Text', reasoning: 'Reasoning', math: 'Math', coding: 'Coding', agent: 'Agent', safety: 'Safety', search: 'Search', vision: 'Vision', 'long-context': 'Long context', multimodal: 'Multimodal', cybersecurity: 'Cybersecurity', reliability: 'Reliability', finance: 'Finance', legal: 'Legal', medical: 'Medical' };
const CONFIGURATIONS_PER_PAGE = 50;
const appTableFeatures = tableFeatures({ columnVisibilityFeature, rowSortingFeature });
const formatNum = (n: number | null | undefined, digits = 20) => n === null || n === undefined ? '—' : Number(n).toLocaleString(undefined, { maximumFractionDigits: digits });
const fmtDate = (value?: string | null) => value ? new Date(value).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' }) : 'Unknown';
const arr = <T,>(v: T[] | undefined): T[] => v ?? [];
const priceDisplay = (value: number | string | null | undefined, currency = 'USD') => { const n = numeric(value); return n === null ? '—' : n === 0 ? 'Free' : `${currency === 'USD' ? '$' : `${currency} `}${n}`; };
function priceRange(prices: PriceObservation[], field: 'input_price' | 'output_price') { const values = prices.map(p => numeric(p[field])).filter((n): n is number => n !== null); if (!values.length) return '—'; const lo = Math.min(...values); const hi = Math.max(...values); const currency = prices[0]?.currency ?? 'USD'; return lo === hi ? priceDisplay(lo, currency) : `${priceDisplay(lo, currency)}–${priceDisplay(hi, currency)}`; }
const cleanBenchmarkName = (benchmark: BenchmarkVariant) => benchmark.version && benchmark.name.toLowerCase().endsWith(` ${benchmark.version.toLowerCase()}`) ? benchmark.name.slice(0, -benchmark.version.length).trim().replace(/[–-]$/, '').trim() : benchmark.name;
const displayVersion = (version: string) => version === 'unversioned-as-reported' ? 'version not specified' : version;
const modelDescription = (item: DisplayRow) => `${item.model.name}\n${item.lab.name}${item.model.release_date ? ` · Released ${item.model.release_date}` : ''}\n${accessLabel(item.model)}\nConfiguration: ${item.configuration.id}\nSetup: ${item.configuration.reasoning_label ?? 'Not reported'}\nReasoning mode: ${item.configuration.mode ?? 'unknown'}${item.configuration.reasoning_budget_tokens != null ? ` · Budget: ${item.configuration.reasoning_budget_tokens} tokens` : ''}${item.configuration.precision ? `\nPrecision: ${item.configuration.precision}` : ''}`;
const accessLabel = (model: ModelRelease) => `${model.access_state ?? 'unknown'} access · weights ${model.weights_state ?? 'unknown'}`;
const setupText = (setup: Record<string, unknown> | undefined) => setup ? Object.entries(setup).map(([k, v]) => `${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`).join(' · ') : 'Setup not reported';

function getValidationContext(data: AppData): ValidationContext {
  return { knownPresetIds: new Set(data.catalog.presets.map(x => x.id)), knownCategoryIds: new Set(categoryLabels(data.catalog.benchmarks)), knownColumnIds: new Set([...data.catalog.benchmarks.map(x => x.id), 'market:price', 'market:usage']), knownConfigurationIds: new Set(data.catalog.configurations.map(x => x.id)), knownBenchmarkIds: new Set(data.catalog.benchmarks.map(x => x.id)) };
}
function getStorage(): Storage | null { try { return window.localStorage; } catch { return null; } }
function currentFrontierPreset(data: AppData) {
  return data.catalog.presets.find(preset => preset.id === CURRENT_FRONTIER_PRESET_ID)
    ?? data.catalog.presets.find(preset => preset.id === 'frontier_oct2026');
}
export function makeDefault(data: AppData): ViewState {
  const preset = currentFrontierPreset(data) ?? data.catalog.presets[0];
  const columns = arr(preset?.benchmark_ids).filter(id => data.catalog.benchmarks.some(b => b.id === id));
  return { ...structuredClone(DEFAULT_VIEW), presetId: preset?.id ?? DEFAULT_VIEW.presetId, visibleColumnIds: columns };
}
function viewForPreset(data: AppData, view: ViewState, presetId: string): ViewState {
  const preset = data.catalog.presets.find(x => x.id === presetId);
  if (!preset) return view;
  const columns = arr(preset.benchmark_ids).filter(id => data.catalog.benchmarks.some(b => b.id === id));
  const visibleColumnIds = presetIncludesAllModels(data, presetId) ? orderColumnsByModelCoverage(data, columns) : columns;
  const sort = view.sort && (visibleColumnIds.includes(view.sort.id) || view.sort.id === 'model' || view.sort.id.startsWith('market:')) ? view.sort : null;
  return { ...view, presetId, visibleColumnIds, selectedConfigurationIds: [], compare: false, sort, portraitBenchmarkId: null, includeUnbenchmarked: presetIncludesAllModels(data, presetId) ? view.includeUnbenchmarked : false };
}
function safeInitial(data: AppData): ReturnType<typeof loadInitialState> {
  const storage = getStorage();
  const context = getValidationContext(data);
  const unavailableStorage = { getItem: () => null, setItem: () => { throw new Error('Storage unavailable'); }, removeItem: () => { throw new Error('Storage unavailable'); } } as unknown as Storage;
  const initialized = loadInitialState(window.location, storage ?? unavailableStorage, import.meta.env.BASE_URL, context);
  if (initialized.source === 'default') initialized.view = makeDefault(data);
  if (!storage && initialized.source !== 'url') initialized.notice = 'Browser storage is unavailable. The view will work for this visit.';
  return initialized;
}

function App() {
  const [data, setData] = useState<AppData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [view, setView] = useState<ViewState | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [panel, setPanel] = useState<Panel>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [source, setSource] = useState<'url' | 'saved' | 'default'>('default');
  const [remembered, setRemembered] = useState(false);
  const [storageKeyValue, setStorageKeyValue] = useState('');
  const [saveError, setSaveError] = useState(false);
  const [copied, setCopied] = useState(false);
  const [denseMatrix, setDenseMatrix] = useState(false);
  const [mobileOptions, setMobileOptions] = useState(false);
  const [portraitMatrix, setPortraitMatrix] = useState(false);
  const [portraitPhone, setPortraitPhone] = useState(false);
  const [landscapePhone, setLandscapePhone] = useState(false);
  const [density, setDensity] = useState<'standard' | 'comfortable'>('standard');
  const [columnPage, setColumnPage] = useState(0);
  const [configurationPage, setConfigurationPage] = useState(0);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const landscape = window.matchMedia('(max-width: 1100px) and (orientation: landscape)');
    const portrait = window.matchMedia('(max-width: 1100px) and (orientation: portrait)');
    const update = () => { setLandscapePhone(landscape.matches); setPortraitPhone(portrait.matches); };
    update(); landscape.addEventListener('change', update); portrait.addEventListener('change', update);
    return () => { landscape.removeEventListener('change', update); portrait.removeEventListener('change', update); };
  }, []);
  const marketColumnCount = Number(!!view?.visibleColumnIds.includes('market:price')) + Number(!!view?.visibleColumnIds.includes('market:usage'));
  const mobileView = portraitPhone || landscapePhone;
  const transposedLayout = view?.orientation === 'benchmarks-rows';
  const { tableRef, columnsPerPage } = useColumnCapacity(transposedLayout ? 0 : marketColumnCount, transposedLayout, denseMatrix);
  const pageCapacity = landscapePhone && transposedLayout ? 5 : columnsPerPage;
  const topRef = useRef<HTMLDivElement>(null);

  useEffect(() => { let alive = true; loadSnapshots().then(snapshot => { if (!alive) return; setData(snapshot); const initial = safeInitial(snapshot); setView(initial.view); setSource(initial.source); setRemembered(initial.remembered); setStorageKeyValue(initial.key); if (initial.notice) setNotice({ kind: 'info', text: initial.notice }); if (initial.unresolved.length) setNotice({ kind: 'info', text: `Some saved conditions refer to unavailable data and currently match nothing: ${initial.unresolved.join(', ')}.` }); }).catch(error => { if (alive) setLoadError(error instanceof Error ? error.message : 'Could not load the dataset.'); }); return () => { alive = false; }; }, []);

  const persist = useCallback((next: ViewState, mode: 'push' | 'replace' = 'push', searchOnly = false) => {
    setView(next);
    // Keep navigation links current even when leaving immediately after typing.
    writeUrl(next, searchOnly ? 'replace' : mode);
    if (remembered && source !== 'url') {
      const storage = getStorage();
      const ok = !!storage && saveView(storage, storageKeyValue, next);
      setSaveError(!ok);
      if (!ok) setNotice({ kind: 'error', text: 'Could not save this view in this browser.' });
    }
  }, [remembered, source, storageKeyValue]);

  useEffect(() => {
    if (!data) return;
    const onPop = () => {
      const initial = safeInitial(data);
      setView(initial.view); setSource(initial.source); setRemembered(initial.remembered); setNotice(initial.notice ? { kind: 'info', text: initial.notice } : null);
      if (initial.unresolved.length) setNotice({ kind: 'info', text: `Unresolved saved conditions currently match nothing: ${initial.unresolved.join(', ')}.` });
    };
    window.addEventListener('popstate', onPop); return () => window.removeEventListener('popstate', onPop);
  }, [data]);

  const context = useMemo(() => { const base = data ? getValidationContext(data) : {}; return { ...base, knownColumnIds: new Set([...(base.knownColumnIds ?? []), 'market:price', 'market:usage']) }; }, [data]);
  const { rows, busy: rowsBusy, error: rowsError, asOf } = useViewRows(data, view, expanded);

  const mobileRowsForBenchmark = useCallback((benchmarkId: string) => data && view ? rowsForView(data, view, new Set(), asOf, benchmarkId) : [], [data, view, asOf]);

  const rowPageResetKey = JSON.stringify({ search: view?.search, presetId: view?.presetId, categoryId: view?.categoryId, compare: view?.compare, includeUnbenchmarked: view?.includeUnbenchmarked, hideEmptyPageRows: view?.hideEmptyPageRows, columnPage, pageCapacity, sort: view?.sort, filters: view?.filters, expanded: [...expanded].sort() });
  useEffect(() => { setConfigurationPage(0); }, [rowPageResetKey]);
  const benchmarkSearch = useMemo(() => {
    if (!data || !view) return null;
    return benchmarkSearchForView(data, view);
  }, [data, view]);
  const visibleBenchmarks = benchmarkSearch?.benchmarks ?? [];
  const mobileBenchmarkCatalog = useMemo(() => data && view ? benchmarkSearchForView(data, {
    ...view, search: '', visibleColumnIds: data.catalog.benchmarks.map(benchmark => benchmark.id),
  }).benchmarks : [], [data, view]);
  const outsideSearch = useMemo(() => {
    if (!data || !view || !benchmarkSearch) return null;
    if (benchmarkSearch.matchesBenchmark) return null;
    if (rowsBusy || rows.length > 0) return null;
    const outside = benchmarkMatchesOutsideView(data, view);
    return outside.totalCount > 0 && outside.suggestedPreset ? outside : null;
  }, [data, view, benchmarkSearch, rowsBusy, rows.length]);
  const columnPageCount = Math.max(1, Math.ceil(visibleBenchmarks.length / pageCapacity));
  const safeColumnPage = Math.min(columnPage, columnPageCount - 1);
  const firstBenchmarkIndex = safeColumnPage * pageCapacity;
  const renderedBenchmarks = useMemo(() => benchmarkSearch?.benchmarks.slice(firstBenchmarkIndex, firstBenchmarkIndex + pageCapacity) ?? [], [benchmarkSearch, firstBenchmarkIndex, pageCapacity]);
  const pageBenchmarkIds = useMemo(() => renderedBenchmarks.map(benchmark => benchmark.id), [renderedBenchmarks]);
  const totalConfigurationCount = rows.length;
  const pageRows = useMemo(() => view?.hideEmptyPageRows
    ? rows.filter(row => hasResultOnBenchmarks(row, pageBenchmarkIds))
    : rows, [rows, view?.hideEmptyPageRows, pageBenchmarkIds]);
  const configurationPageCount = Math.max(1, Math.ceil(pageRows.length / CONFIGURATIONS_PER_PAGE));
  const safeConfigurationPage = Math.min(configurationPage, configurationPageCount - 1);
  const firstConfigurationIndex = safeConfigurationPage * CONFIGURATIONS_PER_PAGE;
  const modelPageRows = useMemo(() => pageRows.slice(firstConfigurationIndex, firstConfigurationIndex + CONFIGURATIONS_PER_PAGE), [pageRows, firstConfigurationIndex]);
  const modelPageScores = useMemo(() => {
    const summaries = new Map<string, BenchmarkScoreSummary>();
    if (!transposedLayout && data && view) {
      for (const id of pageBenchmarkIds) summaries.set(id, benchmarkScoreSummary(data, modelPageRows, id, view.filters.saturationStates));
    }
    return summaries;
  }, [transposedLayout, data, view, pageBenchmarkIds, modelPageRows]);
  const renderedColumnIds = useMemo(() => new Set([
    ...renderedBenchmarks.map(benchmark => benchmark.id),
    ...(view?.visibleColumnIds.includes('market:price') ? ['price'] : []),
    ...(view?.visibleColumnIds.includes('market:usage') ? ['usage'] : []),
  ]), [renderedBenchmarks, view?.visibleColumnIds]);
  const sortedBenchmarkIndex = visibleBenchmarks.findIndex(benchmark => benchmark.id === view?.sort?.id);

  useEffect(() => {
    if (columnPage !== safeColumnPage) setColumnPage(safeColumnPage);
  }, [columnPage, safeColumnPage]);
  useEffect(() => { setColumnPage(0); }, [view?.visibleColumnIds, view?.categoryId, view?.filters.saturationStates, view?.search]);
  useEffect(() => {
    if (sortedBenchmarkIndex >= 0) setColumnPage(Math.floor(sortedBenchmarkIndex / pageCapacity));
  }, [view?.sort?.id, sortedBenchmarkIndex, pageCapacity]);

  const columns = useMemo<ColumnDef<typeof appTableFeatures, DisplayRow>[]>(() => {
    if (!data || !view) return [];
    const scoreColumns: ColumnDef<typeof appTableFeatures, DisplayRow>[] = renderedBenchmarks.map(benchmark => ({ id: benchmark.id, accessorFn: row => exactScore(data, row, benchmark.id, view.filters.saturationStates) ?? undefined, sortUndefined: 'last', sortDescFirst: benchmark.direction === 'higher', header: () => <div className="bench-heading"><span>{cleanBenchmarkName(benchmark)}</span><small>{displayVersion(benchmark.version)} · {benchmark.unit} · {benchmark.direction === 'higher' ? 'higher' : 'lower'} is better</small></div>, cell: ({ row }) => <ScoreButton summary={modelPageScores.get(benchmark.id)} data={data} row={row.original} benchmark={benchmark} filters={view.filters} onOpen={() => setPanel({ kind: 'score', configurationId: row.original.observations.get(benchmark.id)?.configuration_id ?? row.original.configuration.id, benchmarkId: benchmark.id })} /> }));
    const base: ColumnDef<typeof appTableFeatures, DisplayRow>[] = [{ id: 'model', accessorFn: row => `${row.lab.name} ${row.model.name}`, header: 'Model & reasoning', cell: ({ row }) => { const item = row.original; const pageScoreCount = numericScoreCount(item, renderedBenchmarks.map(benchmark => benchmark.id)); const totalScoreCount = numericScoreCount(item); const siblings = data.catalog.configurations.filter(c => c.model_id === item.model.id); const expandable = siblings.length > 1 && !view.compare && view.presetId !== 'tml_varloop'; return <HeaderTooltip text={`${modelDescription(item)}\nScores: ${pageScoreCount} on page · ${totalScoreCount} total`}><div className="model-cell"><Checkbox aria-label={`Select ${item.model.name}, ${item.configuration.reasoning_label ?? 'unknown reasoning'}`} checked={view.selectedConfigurationIds.includes(item.configuration.id)} onCheckedChange={checked => { const selected = checked ? [...new Set([...view.selectedConfigurationIds, item.configuration.id])] : view.selectedConfigurationIds.filter(x => x !== item.configuration.id); persist({ ...view, selectedConfigurationIds: selected, compare: view.compare && selected.length > 0 }); }} /><div className="model-ident"><div className="model-title-line">{expandable && <Button variant="ghost" size="icon" className="expand-button" aria-label={`${expanded.has(item.model.id) ? 'Collapse' : 'Expand'} ${item.model.name} configurations`} aria-expanded={expanded.has(item.model.id)} onClick={() => setExpanded(prev => { const next = new Set(prev); next.has(item.model.id) ? next.delete(item.model.id) : next.add(item.model.id); return next; })}>{expanded.has(item.model.id) ? <ChevronDown /> : <ChevronRight />}</Button>}<a className="model-link" href={routeHref(`/models/${encodeURIComponent(item.model.id)}`)}><ModelIdentity name={item.model.name} labId={item.lab.id} labName={item.lab.name}/></a></div><Badge variant="muted" className="reasoning-label"><span className="reasoning-prefix">{item.id.startsWith('tml_varloop_') ? 'Loop setting' : 'Reasoning'}: </span>{shortReasoning(item)}</Badge></div></div></HeaderTooltip>; } }, ...scoreColumns];
    if (view.visibleColumnIds.includes('market:price')) base.push({ id: 'price', header: 'API price ranges by route', accessorFn: r => r.prices.length === 1 ? numeric(r.prices[0].input_price) ?? undefined : undefined, sortUndefined: 'last', sortDescFirst: false, cell: ({ row }) => <span className="market-cell">{row.original.prices.length ? <><span>Input range {priceRange(row.original.prices, 'input_price')}</span><span>Output range {priceRange(row.original.prices, 'output_price')}</span><small>Ranges across {row.original.prices.length} routes · units {row.original.prices[0]?.price_unit ?? 'as reported'}{row.original.prices.some(price => priceFreshness(price, asOf) === 'stale') ? ' · Includes stale quotes' : ' · Quotes under 48 hours old'}</small></> : '—'}</span> });
    if (view.visibleColumnIds.includes('market:usage')) base.push({ id: 'usage', header: 'OpenRouter public token volume', accessorFn: r => usageTotal(r.usage), sortUndefined: 'last', cell: ({ row }) => <span className="market-cell">{row.original.usage.length ? row.original.usage.map(usage => <small key={usage.id}>{usage.platform_variant_id?.endsWith(':free') ? 'Free · ' : row.original.usage.length > 1 ? 'Standard · ' : ''}{usage.total == null ? 'Outside published top 50 / unavailable' : `${formatNum(usage.total, 0)} tokens`} · UTC {usage.period_start} · all settings</small>) : 'Outside published top 50 / unavailable'}</span> });
    return base;
  }, [data, view, renderedBenchmarks, persist, expanded, modelPageScores, asOf]);

  const sortState = useMemo<SortingState>(() => view?.sort ? [{ id: view.sort.id, desc: view.sort.direction === 'desc' }] : [], [view?.sort]);
  const table = useTable({ features: appTableFeatures, data: rows, columns, getRowId: row => row.id, state: { sorting: sortState }, onSortingChange: updater => { if (!view) return; const next = typeof updater === 'function' ? updater(sortState) : updater; const first = next[0]; const direction = first ? (first.desc ? 'desc' : 'asc') : null; const benchmark = data?.catalog.benchmarks.find(b => b.id === first?.id); setConfigurationPage(0); persist({ ...view, sort: first ? { id: first.id, direction: direction! } : null }, 'push'); if (!first && benchmark) void benchmark; }, manualSorting: true, enableSortingRemoval: true });
  const tableRowsById = table.getRowModel().rowsById;
  const renderedRows = modelPageRows.map(row => tableRowsById[row.id]);
  const ariaColumnIndex = (columnId: string) => {
    if (columnId === 'model') return 1;
    if (columnId === 'price') return visibleBenchmarks.length + 2;
    if (columnId === 'usage') return visibleBenchmarks.length + (view?.visibleColumnIds.includes('market:price') ? 3 : 2);
    return visibleBenchmarks.findIndex(benchmark => benchmark.id === columnId) + 2;
  };
  const totalRenderedColumnCount = 1 + visibleBenchmarks.length + Number(view?.visibleColumnIds.includes('market:price')) + Number(view?.visibleColumnIds.includes('market:usage'));

  const applyFilters = (next: ViewState, rememberDraft: boolean) => {
    setPanel(null); setView(next); writeUrl(next, 'push');
    if (rememberDraft) {
      const storage = getStorage(); const ok = !!storage && saveView(storage, storageKeyValue, next);
      setRemembered(ok); setSource('saved'); setSaveError(!ok);
      if (!ok) setNotice({ kind: 'error', text: 'Could not save this view in this browser.' }); else setNotice(null);
    } else if (remembered) {
      const storage = getStorage(); const ok = !!storage && forgetView(storage, storageKeyValue);
      setRemembered(false); setSource('url'); setSaveError(!ok);
      if (!ok) setNotice({ kind: 'error', text: 'Could not remove the saved view in this browser.' });
    }
  };
  const commitView = (next: ViewState) => persist(next, 'push');
  const saveShared = () => {
    if (!view) return;
    const storage = getStorage(); const ok = !!storage && saveView(storage, storageKeyValue, view);
    setRemembered(ok); setSource(ok ? 'saved' : 'url'); setSaveError(!ok);
    setNotice(ok ? { kind: 'info', text: 'This view is saved in this browser.' } : { kind: 'error', text: 'Could not save this view in this browser.' });
  };
  const doForget = () => {
    const storage = getStorage(); const ok = !!storage && forgetView(storage, storageKeyValue);
    setRemembered(false); setSource('url'); setSaveError(!ok);
    setNotice(ok ? { kind: 'info', text: 'Saved view forgotten. This visit still uses the current view.' } : { kind: 'error', text: 'Could not remove the saved view in this browser.' });
  };
  const clearFilters = () => {
    if (!view || !data) return;
    const next = makeDefault(data);
    setView(next); setExpanded(new Set()); setColumnPage(0); setConfigurationPage(0);
    clearUrlState();
    // A saved filter must not reappear after clearing the URL and reloading.
    const storage = getStorage();
    const ok = !storage || forgetView(storage, storageKeyValue);
    setRemembered(false); setSource('default'); setSaveError(!ok);
    setNotice(ok ? null : { kind: 'error', text: 'Filters cleared, but the saved view could not be removed from this browser.' });
  };
  const copyShare = async () => {
    if (!view) return;
    try { const url = viewUrl(view); await navigator.clipboard.writeText(url.toString()); setCopied(true); window.setTimeout(() => setCopied(false), 1800); }
    catch { setNotice({ kind: 'error', text: 'Could not copy the share link. Copy the address bar after changing a view.' }); }
  };
  const exportCsv = () => { if (!data || !view) return; void loadEvidence(data).then(full => downloadCsv(full, rows, visibleBenchmarks, view)).catch(() => setNotice({ kind: 'error', text: 'Could not load export evidence. Please try again.' })); };

  if (loadError) return <main className="state-page"><div className="state-card"><h1>All the Benches</h1><p>We couldn’t load the published dataset.</p><p className="state-error">{loadError}</p><Button onClick={() => { setLoadError(null); void loadSnapshots().then(snapshot => { setData(snapshot); const initial = safeInitial(snapshot); setView(initial.view); setSource(initial.source); setRemembered(initial.remembered); setStorageKeyValue(initial.key); if (initial.notice) setNotice({ kind: 'info', text: initial.notice }); }).catch(e => setLoadError(String(e))); }}>Try again</Button></div></main>;
  if (!data || !view) return <main className="state-page"><div className="state-card"><div className="loader-dot"/><h1>All the Benches</h1><p>Loading the reviewed benchmark snapshot…</p></div></main>;
  const frontierPreset = currentFrontierPreset(data);
  const broadPreset = data.catalog.presets.find(x => x.id !== frontierPreset?.id && presetIncludesAllModels(data, x.id));
  const extraPresets = data.catalog.presets.filter(x => x.id !== frontierPreset?.id && x.id !== broadPreset?.id);
  const transposed = transposedLayout;
  const isAllModelsExplore = !view.compare && presetIncludesAllModels(data, view.presetId);
  const benchmarkRowOrder = view.benchmarkRowOrder ?? 'comparable-first';
  const groupLeaderboards = isAllModelsExplore && transposed;
  const isTableEmpty = !rowsBusy && !rowsError && (transposed ? rows.length === 0 : pageRows.length === 0);
  const filterCount = countFilters(view);
  const allColumnIds = view.visibleColumnIds.length ? view.visibleColumnIds : makeDefault(data).visibleColumnIds;
  const unresolved = (context.knownPresetIds && !context.knownPresetIds.has(view.presetId)) || view.visibleColumnIds.some(id => !context.knownColumnIds?.has(id)) || view.selectedConfigurationIds.some(id => !context.knownConfigurationIds?.has(id));
  const activeSummary = summaryFor(view, data);

  const chooseMobileBenchmark = (id: string) => {
    if (visibleBenchmarks.some(benchmark => benchmark.id === id)) {
      commitView({ ...view, portraitBenchmarkId: id });
      return;
    }
    // Open the most focused preset that contains this benchmark, including its
    // reporting models; adding a column to Frontier alone can leave no scores.
    const target = data.catalog.presets.filter(preset => preset.benchmark_ids?.includes(id))
      .sort((a, b) => arr(a.benchmark_ids).length - arr(b.benchmark_ids).length || a.id.localeCompare(b.id))[0];
    const next = target ? viewForPreset(data, view, target.id) : { ...view, visibleColumnIds: [...view.visibleColumnIds, id] };
    commitView({ ...next, search: '', portraitBenchmarkId: id,
      visibleColumnIds: [...new Set([...next.visibleColumnIds, ...view.visibleColumnIds.filter(column => column.startsWith('market:'))])],
    });
  };

  const matrixOrientation = <Select value={view.orientation} onValueChange={orientation => { commitView({ ...view, orientation: orientation as ViewState['orientation'] }); if (mobileView) setPortraitMatrix(true); }}><SelectTrigger className="orientation-select" aria-label="Table orientation"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="models-rows">Model rows</SelectItem><SelectItem value="benchmarks-rows">Benchmark rows</SelectItem></SelectContent></Select>;
  const matrixDensity = <><Button className="header-utility" variant="ghost" size="sm" aria-label={density === 'standard' ? 'Comfortable rows' : 'Compact rows'} title={density === 'standard' ? 'Switch to comfortable rows' : 'Switch to compact rows'} onClick={() => setDensity(density === 'standard' ? 'comfortable' : 'standard')}><ArrowDownUp aria-hidden="true"/><span>{density === 'standard' ? 'Comfortable rows' : 'Compact rows'}</span></Button><Button className="dense-toggle" variant="outline" aria-pressed={denseMatrix} onClick={() => { setDenseMatrix(value => !value); if (mobileView) setPortraitMatrix(true); }}>Dense matrix</Button></>;

  const comparisonControls = <>
    <div className="primary-controls"><section id="table-controls" className="toolbar" aria-label="Table controls"><div className="view-tabs" role="group" aria-label="Model set">{frontierPreset && <Button variant={view.presetId === frontierPreset.id ? 'default' : 'outline'} size="sm" aria-pressed={view.presetId === frontierPreset.id} onClick={() => commitView(viewForPreset(data, view, frontierPreset.id))}>Frontier</Button>}{broadPreset && <Button variant={view.presetId === broadPreset.id ? 'default' : 'outline'} size="sm" aria-pressed={view.presetId === broadPreset.id} onClick={() => commitView(viewForPreset(data, view, broadPreset.id))}>All models</Button>}{extraPresets.length > 0 && <Select value={extraPresets.some(x => x.id === view.presetId) ? view.presetId : ''} onValueChange={id => commitView(viewForPreset(data, view, id))}><SelectTrigger className="preset-select" aria-label="More model sets"><SelectValue placeholder="More views"/></SelectTrigger><SelectContent>{extraPresets.map(preset => <SelectItem value={preset.id} key={preset.id}>{preset.name}</SelectItem>)}</SelectContent></Select>}</div><Button className="choose-models" variant="outline" onClick={() => setPanel({ kind: 'picker' })}>Choose models{view.selectedConfigurationIds.length > 0 ? ` (${view.selectedConfigurationIds.length})` : ''}</Button><Button className="columns-control" variant="outline" onClick={() => setPanel({ kind: 'columns' })}>Choose benchmarks</Button><div className="search-box"><Search aria-hidden="true"/><Input type="search" aria-label="Search models, labs, or benchmarks" placeholder="Search models, labs, or benchmarks" value={view.search} onChange={e => persist({ ...view, search: e.target.value }, 'replace', true)} /></div><Button variant={filterCount ? 'secondary' : 'outline'} onClick={() => setPanel({ kind: 'filters' })}><SlidersHorizontal/>Filters{filterCount > 0 && <Badge variant="default" className="count-badge">{filterCount}</Badge>}</Button>{!mobileView && matrixOrientation}<Button className="header-utility" variant="ghost" aria-label={copied ? 'Link copied' : 'Share'} title={copied ? 'Link copied' : 'Share view'} onClick={() => { void copyShare(); }}><Share2/><span>{copied ? 'Link copied' : 'Share'}</span></Button><Button className="header-utility" variant="ghost" aria-label="Export CSV" title="Export CSV" onClick={exportCsv}><Download/><span>Export CSV</span></Button>{!mobileView && matrixDensity}</section></div>
    {view.selectedConfigurationIds.length > 0 && <div className="selection-strip" aria-label="Selected models">{view.selectedConfigurationIds.map(id => { const config = data.catalog.configurations.find(c => c.id === id); const model = data.catalog.models.find(m => m.id === config?.model_id); return <button key={id} title="Remove configuration" onClick={() => { const ids = view.selectedConfigurationIds.filter(value => value !== id); commitView({ ...view, selectedConfigurationIds: ids, compare: view.compare && ids.length > 0 }); }}><ModelIdentity name={model?.name ?? id} labId={model?.lab_ids[0]} labName={data.catalog.labs.find(lab => lab.id === model?.lab_ids[0])?.name}/><span>{config?.mode ?? 'unknown'}</span><X size={12}/></button>; })}</div>}
    <div className="catalog-toggle"><span className="heat-legend" title="Color and bold weight compare reviewed scores within the same evaluation series on this model page. The series must have at least two scores."><span>Lower performance</span><i aria-hidden="true"/><span>Higher</span><span>· Bold = best within a comparable series</span></span><span className="evidence-hint">{view.presetId === CURRENT_FRONTIER_PRESET_ID && !view.compare ? 'Max marks LiveBench scores at maximum reasoning effort. Reports shows other setups.' : isAllModelsExplore ? 'Labeled scores use the indicated setup. Reports shows other setups.' : 'Scores are for the selected setup. Reports opens evidence from other setups.'}</span>{presetIncludesAllModels(data, view.presetId) && <><Checkbox id="include-unbenchmarked" checked={view.includeUnbenchmarked} onCheckedChange={checked => commitView({ ...view, includeUnbenchmarked: checked === true })}/><label htmlFor="include-unbenchmarked">Include models without scores</label><span className="coverage-policy" title="The primary row uses the configuration with the most numeric scores across selected benchmarks. Expand a model to see its other configurations.">Most-covered configuration shown</span></>}<Checkbox id="hide-empty-page-rows" checked={view.hideEmptyPageRows} onCheckedChange={checked => { setConfigurationPage(0); commitView({ ...view, hideEmptyPageRows: checked === true }); }}/><label htmlFor="hide-empty-page-rows">Hide rows empty on this page</label>
      {transposed && (!mobileView || portraitMatrix) && <>
        {isAllModelsExplore && <Select value={benchmarkRowOrder} onValueChange={order => {
          if (order === 'comparable-first' || order === 'view-order') commitView({ ...view, benchmarkRowOrder: order });
        }}>
          <SelectTrigger className="benchmark-row-order" aria-label="Benchmark row order" title="Order benchmark rows for the current model page"><SelectValue/></SelectTrigger>
          <SelectContent>
            <SelectItem value="comparable-first">Comparable scores first</SelectItem>
            <SelectItem value="view-order">Catalog order</SelectItem>
          </SelectContent>
        </Select>}
        <label className="comparable-page-filter" htmlFor="comparable-page-scores"
          title="Show rows with at least two reviewed scores from the same comparable evaluation series on this model page.">
          <Checkbox id="comparable-page-scores" checked={view.requireComparablePageScores} aria-describedby="comparable-page-scores-description"
            onCheckedChange={checked => commitView({ ...view, requireComparablePageScores: checked === true })}/>
          2+ comparable scores
        </label>
        <span id="comparable-page-scores-description" className="sr-only">Show benchmarks with at least two reviewed scores from the same comparable evaluation series on the current model page.</span>
      </>}
    </div>
    <div className="secondary-controls"><nav className="category-nav" aria-label="Benchmark categories"><Button variant={view.categoryId === null ? 'secondary' : 'ghost'} size="sm" aria-pressed={view.categoryId === null} onClick={() => commitView({ ...view, categoryId: null })}>All categories</Button>{categoryLabels(data.catalog.benchmarks.filter(benchmark => view.visibleColumnIds.includes(benchmark.id))).map(category => <Button key={category} variant={view.categoryId === category ? 'secondary' : 'ghost'} size="sm" aria-pressed={view.categoryId === category} onClick={() => commitView({ ...view, categoryId: view.categoryId === category ? null : category })}>{CATEGORY_LABELS[category] ?? category}</Button>)}</nav><div className="results-caption" aria-live="polite"><span>{rowsBusy ? 'Updating comparison…' : rowsError ? 'Could not update comparison' : <><strong>{!transposed && view.hideEmptyPageRows ? pageRows.length : rows.length}</strong> configurations{!transposed && view.hideEmptyPageRows && pageRows.length < totalConfigurationCount ? ` · ${totalConfigurationCount - pageRows.length} hidden on this page` : ''}</>} · <strong>{visibleBenchmarks.length}</strong> benchmark {groupLeaderboards ? 'variants' : transposed ? (view.requireComparablePageScores ? 'rows selected' : 'rows') : 'columns'}</span></div>{!transposed && pageRows.length > CONFIGURATIONS_PER_PAGE && <nav className="column-pagination row-pagination" aria-label="Table row pages"><span aria-live="polite">Showing rows {firstConfigurationIndex + 1}–{Math.min(firstConfigurationIndex + CONFIGURATIONS_PER_PAGE, pageRows.length)} of {pageRows.length}</span><div><Button variant="outline" size="sm" aria-label="Previous table rows" disabled={safeConfigurationPage === 0} onClick={() => setConfigurationPage(page => Math.max(0, page - 1))}>Previous</Button><span className="column-page-count">Page {safeConfigurationPage + 1} of {configurationPageCount}</span><Button variant="outline" size="sm" aria-label="Next table rows" disabled={safeConfigurationPage >= configurationPageCount - 1} onClick={() => setConfigurationPage(page => Math.min(configurationPageCount - 1, page + 1))}>Next</Button></div></nav>}{!transposed && visibleBenchmarks.length > pageCapacity && <nav className="column-pagination" aria-label="Benchmark column pages"><span aria-live="polite">Showing benchmarks {firstBenchmarkIndex + 1}–{Math.min(firstBenchmarkIndex + pageCapacity, visibleBenchmarks.length)} of {visibleBenchmarks.length}</span><div><Button variant="outline" size="sm" aria-label="Previous benchmark columns" disabled={safeColumnPage === 0} onClick={() => setColumnPage(page => Math.max(0, page - 1))}>Previous</Button><span className="column-page-count">Page {safeColumnPage + 1} of {columnPageCount}</span><Button variant="outline" size="sm" aria-label="Next benchmark columns" disabled={safeColumnPage >= columnPageCount - 1} onClick={() => setColumnPage(page => Math.min(columnPageCount - 1, page + 1))}>Next</Button></div></nav>}</div>
    {(activeSummary.length > 0 || view.selectedConfigurationIds.length > 0 || filterCount > 0) && <div className="applied-row"><div className="applied-summary">{activeSummary.length ? activeSummary.map((summary, i) => <span className="summary-chip" key={`${summary}-${i}`}>{summary}</span>) : <span>No filters applied</span>}{view.compare && <Badge variant="outline">Comparing {view.selectedConfigurationIds.length} configurations</Badge>}{outsideSearch?.suggestedPreset && <span className="summary-chip">No benchmark here matches "{view.search.trim()}" · {outsideSearch.totalCount} in {outsideSearch.suggestedPreset.name} <Button variant="link" size="sm" onClick={() => commitView(viewForPreset(data, view, outsideSearch.suggestedPreset!.id))}>Show {outsideSearch.suggestedPreset.name}</Button></span>}</div><div className="applied-actions">{view.selectedConfigurationIds.length > 0 && <Button variant={view.compare ? 'secondary' : 'outline'} size="sm" onClick={() => commitView({ ...view, compare: !view.compare })}>{view.compare ? 'Show all rows' : `Compare ${view.selectedConfigurationIds.length} selected`}</Button>}{(filterCount > 0 || view.categoryId || view.search || view.compare) && <Button variant="link" size="sm" onClick={clearFilters}>Clear filters</Button>}</div></div>}
  </>;

  return <main className="app-shell" data-mobile-view={mobileView} data-mobile-options={mobileOptions} data-dense={denseMatrix} data-landscape-phone={landscapePhone} data-portrait-phone={portraitPhone} data-portrait-matrix={portraitMatrix} ref={topRef}>
    <div className="workspace-nav"><header className="site-header"><a className="wordmark" href={import.meta.env.BASE_URL} aria-label="All the Benches home"><img className="brand-mark" src={`${import.meta.env.BASE_URL}bench.svg`} width="28" height="28" alt="" aria-hidden="true"/> all the benches</a></header><nav aria-label="Workspace"><Button variant="ghost" aria-pressed={!view.compare} onClick={() => commitView({ ...view, compare: false })}>Explore</Button><Button variant="ghost" aria-pressed={view.compare} onClick={() => setPanel({ kind: 'picker' })}>Compare</Button><a href={routeHref("/models")}>Models</a><a href={routeHref("/benchmarks")}>Benchmarks</a><a href={routeHref("/evidence")}>Evidence</a></nav><Button className="mobile-options-toggle" variant="outline" size="sm" aria-expanded={mobileOptions} aria-haspopup="dialog" onClick={() => setMobileOptions(open => !open)}><SlidersHorizontal/>Options{filterCount > 0 && <Badge>{filterCount}</Badge>}</Button><div className="header-actions"><ThemeToggle /><a className="repository-link" href="https://github.com/katagun/allthebenches" target="_blank" rel="noopener noreferrer" aria-label="All the Benches on GitHub" title="View source on GitHub"><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M12 .75a11.25 11.25 0 0 0-3.558 21.923c.563.104.768-.244.768-.542 0-.267-.01-.974-.015-1.912-3.13.68-3.79-1.508-3.79-1.508-.512-1.3-1.25-1.646-1.25-1.646-1.023-.7.078-.686.078-.686 1.13.08 1.724 1.16 1.724 1.16 1.006 1.723 2.64 1.225 3.283.937.102-.728.393-1.225.715-1.507-2.5-.284-5.129-1.25-5.129-5.562 0-1.228.439-2.233 1.159-3.02-.116-.285-.503-1.43.11-2.98 0 0 .945-.302 3.094 1.154A10.8 10.8 0 0 1 12 6.183c.956.004 1.918.129 2.816.378 2.148-1.456 3.09-1.154 3.09-1.154.616 1.55.229 2.695.113 2.98.722.787 1.157 1.792 1.157 3.02 0 4.323-2.633 5.275-5.141 5.554.404.35.766 1.04.766 2.096 0 1.514-.014 2.735-.014 3.107 0 .3.203.65.774.54A11.251 11.251 0 0 0 12 .75Z"/></svg></a></div></div>
    {mobileView ? <>
      <div className="mobile-search search-box"><Search aria-hidden="true"/><Input type="search" aria-label="Search models, labs, or benchmarks" placeholder="Search models or benchmarks" value={view.search} onChange={e => persist({ ...view, search: e.target.value }, 'replace', true)} /></div>
      <Sheet open={mobileOptions} onOpenChange={setMobileOptions}><SheetContent className="mobile-settings">
        <SheetHeader><SheetTitle>Comparison options</SheetTitle><SheetDescription>Choose models, refine results, or explore the full matrix.</SheetDescription></SheetHeader>
        <div className="drawer-scroll mobile-settings-content">{comparisonControls}
          <details className="mobile-advanced"><summary>Advanced</summary><div className="mobile-advanced-controls">
            <Button variant="outline" onClick={() => { setPortraitMatrix(!portraitMatrix); setMobileOptions(false); }}>{portraitMatrix ? 'Bar view' : 'Matrix view'}</Button>
            {matrixOrientation}{matrixDensity}
          </div></details>
          <nav aria-label="Browse directories"><a href={routeHref('/models')}>Models</a><a href={routeHref('/benchmarks')}>Benchmarks</a><a href={routeHref('/evidence')}>Evidence</a></nav>
        </div><div className="drawer-footer"><Button onClick={() => setMobileOptions(false)}>Done</Button></div>
      </SheetContent></Sheet>
    </> : comparisonControls}
    {notice && <div className={`notice ${notice.kind}`} role="status"><span>{notice.text}</span>{source === 'url' && <Button variant="outline" size="sm" onClick={saveShared}>Save this view on this device</Button>}{source === 'default' && notice.text.toLowerCase().includes('saved view') && <Button variant="ghost" size="sm" onClick={doForget}>Forget saved view</Button>}</div>}
    {unresolved && <div className="notice error" role="status">This view refers to a preset, column, or model configuration that is no longer available. The unresolved condition has been kept and does not match rows.</div>}
    {saveError && <div className="save-status" role="status">Could not save this view in this browser</div>}
    {remembered && source !== 'url' && <div className="save-status">Saved in this browser · <button onClick={doForget}>Forget saved view</button></div>}
    {mobileView && !mobileOptions && outsideSearch?.suggestedPreset && <div className="notice" role="status">
      <span>{outsideSearch.totalCount} benchmarks match “{view.search.trim()}” in {outsideSearch.suggestedPreset.name}.</span>
      <Button variant="outline" size="sm" onClick={() => commitView(viewForPreset(data, view, outsideSearch.suggestedPreset!.id))}>Show {outsideSearch.suggestedPreset.name}</Button>
    </div>}
    {mobileView && view.filters.includeStalePrices && <p className="portrait-status" role="status">Historical price quotes included (48+ hours old).</p>}
    {mobileView && !portraitMatrix && <PortraitComparison rows={rows} benchmarks={visibleBenchmarks} availableBenchmarks={mobileBenchmarkCatalog}
      selectedBenchmarkId={view.portraitBenchmarkId ?? null} hideEmpty={view.hideEmptyPageRows}
      busy={rowsBusy} error={rowsError} rowsForBenchmark={mobileRowsForBenchmark}
      onBenchmarkChange={chooseMobileBenchmark}
      showPrices={view.visibleColumnIds.includes('market:price')}
      onTogglePrices={view.visibleColumnIds.length === 1 && view.visibleColumnIds[0] === 'market:price' ? undefined : () => commitView({ ...view, visibleColumnIds: view.visibleColumnIds.includes('market:price') && view.visibleColumnIds.length > 1 ? view.visibleColumnIds.filter(id => id !== 'market:price') : [...new Set([...view.visibleColumnIds, 'market:price'])] })}
      renderPrices={row => <MobilePriceSummary row={row} asOf={asOf} onOpen={() => setPanel({ kind: 'prices', modelId: row.model.id })}/>}
      renderModel={row => <div><a className="model-link" title={`${row.model.name} · ${shortReasoning(row)} reasoning`} href={routeHref(`/models/${encodeURIComponent(row.model.id)}`)}><ModelIdentity name={row.model.name} labId={row.lab.id} labName={row.lab.name}/></a>{row.id.startsWith('tml_varloop_') && <small>{shortReasoning(row)}</small>}</div>}
      renderScore={(row, benchmark, summary) => <ScoreButton showAlternateSetups={false} summary={summary} data={data} row={row} benchmark={benchmark} filters={view.filters} onOpen={() => setPanel({ kind: 'score', configurationId: row.configuration.id, benchmarkId: benchmark.id })}/>}
      score={(row, benchmark) => exactScore(data, row, benchmark.id, view.filters.saturationStates)}
      comparableSeriesId={(row, benchmark) => comparableScoreSeries(data, row, benchmark.id, view.filters.saturationStates)?.id}
    />}
    <div className="mobile-table-hint">Swipe to compare · Tap scores or Reports for evidence <Button className="portrait-card-toggle" variant="outline" size="sm" onClick={() => setPortraitMatrix(false)}>Bar view</Button></div>
    {(!mobileView || portraitMatrix) && <div className={`table-card ${density}`} ref={tableRef}>{!isTableEmpty && (transposed ? <TransposedTable key={JSON.stringify([view.presetId, view.search, view.filters, view.categoryId, view.compare, view.visibleColumnIds, view.hideEmptyPageRows, view.sort, pageCapacity])} rows={rows} benchmarks={visibleBenchmarks} capacity={pageCapacity} hideEmpty={view.hideEmptyPageRows} requireComparableScores={view.requireComparablePageScores} groupLeaderboards={groupLeaderboards} comparableScoresFirst={isAllModelsExplore && benchmarkRowOrder === 'comparable-first'} data={data} saturationStates={view.filters.saturationStates} marketIds={[...(view.visibleColumnIds.includes('market:price') ? ['price'] : []), ...(view.visibleColumnIds.includes('market:usage') ? ['usage'] : [])]} renderModel={id => { const row = tableRowsById[id]; const cell = row?.getVisibleCells().find(c => c.column.id === 'model'); if (!row || !cell) return null; return flexRender(cell.column.columnDef.cell, cell.getContext()); }} renderMarket={(id, metric) => { const cell = tableRowsById[id]?.getVisibleCells().find(c => c.column.id === metric); return cell ? flexRender(cell.column.columnDef.cell, cell.getContext()) : null; }} renderScore={(row, benchmark, summary) => <ScoreButton summary={summary} data={data} row={row} benchmark={benchmark} filters={view.filters} onOpen={() => setPanel({ kind: 'score', configurationId: row.observations.get(benchmark.id)?.configuration_id ?? row.configuration.id, benchmarkId: benchmark.id })}/>} sort={view.sort} onSort={benchmark => persist({ ...view, sort: { id: benchmark.id, direction: view.sort?.id === benchmark.id ? (view.sort.direction === 'desc' ? 'asc' : 'desc') : (benchmark.direction === 'higher' ? 'desc' : 'asc') } })}/> : <Table containerClassName="model-rows-scroll" style={{ minWidth: MODEL_COLUMN_WIDTH + DATA_COLUMN_WIDTH * (renderedBenchmarks.length + marketColumnCount), '--mobile-columns': renderedBenchmarks.length + marketColumnCount } as CSSProperties} className="benchmark-table" aria-label="Benchmark results" aria-busy={rowsBusy} aria-colcount={totalRenderedColumnCount} aria-rowcount={pageRows.length + 1}><TableHeader><TableRow aria-rowindex={1}>{table.getHeaderGroups().flatMap(group => group.headers).filter(header => header.column.id === 'model' || renderedColumnIds.has(header.column.id)).map(header => <TableHead key={header.id} className={header.column.id === 'model' ? 'sticky-model-head' : ''} aria-colindex={ariaColumnIndex(header.column.id)} aria-sort={header.column.getIsSorted() === 'asc' ? 'ascending' : header.column.getIsSorted() === 'desc' ? 'descending' : 'none'}>{renderedBenchmarks.some(b => b.id === header.column.id) ? <BenchmarkHeading benchmark={renderedBenchmarks.find(b => b.id === header.column.id)!} scored={modelPageScores.get(header.column.id)?.scored ?? 0} configurationCount={modelPageRows.length} direction={header.column.getIsSorted()} onSort={() => header.column.toggleSorting()}/> : <button className={`header-button ${header.column.id === 'model' ? 'model-header-button' : ''}`} onClick={header.column.getToggleSortingHandler()} disabled={!header.column.getCanSort()}>{flexRender(header.column.columnDef.header, header.getContext())}{header.column.getCanSort() && (header.column.getIsSorted() === 'asc' ? <ArrowUp/> : header.column.getIsSorted() === 'desc' ? <ArrowDown/> : <ArrowDownUp className="sort-idle" />)}</button>}</TableHead>)}</TableRow></TableHeader><TableBody>{renderedRows.map((row, rowOffset) => <TableRow key={row.id} aria-rowindex={firstConfigurationIndex + rowOffset + 2}>{row.getVisibleCells().filter(cell => cell.column.id === 'model' || renderedColumnIds.has(cell.column.id)).map(cell => <TableCell key={cell.id} className={cell.column.id === 'model' ? 'sticky-model-cell' : ''} aria-colindex={ariaColumnIndex(cell.column.id)}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</TableCell>)}</TableRow>)}</TableBody></Table>)}{rowsBusy && <div className="table-loading" role="status">Updating comparison…</div>}{rowsError && <div className="empty-state" role="alert"><h2>The comparison could not be updated</h2><p>{rowsError}</p></div>}{!rowsBusy && !rowsError && (transposed ? rows.length === 0 : pageRows.length === 0) && <div className="empty-state"><div className="empty-icon"><Filter/></div><h2>{view.hideEmptyPageRows && totalConfigurationCount > 0 ? 'No rows have results on this benchmark page' : 'No configurations match this view'}</h2><p>{view.hideEmptyPageRows && totalConfigurationCount > 0 ? 'Change benchmark columns or turn off “Hide rows empty on this page”. Other benchmark pages may have results.' : 'Try removing a filter or selecting another benchmark category.'}</p>{outsideSearch?.suggestedPreset && <p>{outsideSearch.totalCount} benchmark{outsideSearch.totalCount === 1 ? '' : 's'} matching "{view.search.trim()}" {outsideSearch.totalCount === 1 ? 'is' : 'are'} in the {outsideSearch.suggestedPreset.name} view.</p>}{outsideSearch?.suggestedPreset && <Button onClick={() => commitView(viewForPreset(data, view, outsideSearch.suggestedPreset!.id))}>Show {outsideSearch.suggestedPreset.name}</Button>}<Button variant="outline" onClick={clearFilters}>Clear filters</Button></div>}</div>}
    <FeedHealth data={data} asOf={asOf}/><footer className="page-footer"><p>{data.manifest.coverage.models} releases · {data.manifest.coverage.benchmarks} benchmark variants · {data.manifest.coverage.observations} reviewed results · Updated {fmtDate(data.catalog.generated_at)}</p><p>Scores keep their published metric, unit, and evaluation setup. A blank cell is not a zero.</p><p>Data snapshot: {data.manifest.snapshot_id} · {data.manifest.coverage.benchmarked_models} releases with reviewed results of {data.manifest.coverage.models} total.</p><p>{data.catalog.coverage_gaps.length} documented coverage gaps · Click any score to open its sources and evaluation setup.</p></footer>

    <Sheet open={panel?.kind === 'picker'} onOpenChange={open => { if (!open) setPanel(null); }}><SheetContent side="right">{panel?.kind === 'picker' && <ModelPicker data={data} selected={view.selectedConfigurationIds} onApply={ids => { commitView({ ...view, presetId: broadPreset?.id ?? view.presetId, search: '', categoryId: null, filters: { ...DEFAULT_VIEW.filters }, selectedConfigurationIds: ids, compare: true, includeUnbenchmarked: true }); setPanel(null); }}/>}</SheetContent></Sheet>
    <Sheet open={panel?.kind === 'filters'} onOpenChange={open => { if (!open) setPanel(null); }}><SheetContent side="right" aria-describedby="filter-description"><FilterPanel data={data} view={view} remembered={remembered} shared={source === 'url'} onCancel={() => setPanel(null)} onApply={applyFilters} onForget={doForget}/></SheetContent></Sheet>
    <Sheet open={panel?.kind === 'columns'} onOpenChange={open => { if (!open) setPanel(null); }}><SheetContent side="right"><SheetHeader><SheetTitle>Choose benchmarks and metrics</SheetTitle><SheetDescription>Each entry is one exact benchmark version and metric, shown on the selected table axis.</SheetDescription></SheetHeader><ColumnPanel data={data} presetId={view.presetId} selected={allColumnIds} onChange={ids => commitView({ ...view, visibleColumnIds: ids })} onClose={() => setPanel(null)}/></SheetContent></Sheet>
    <Sheet open={panel?.kind === 'model'} onOpenChange={open => { if (!open) setPanel(null); }}><SheetContent side="right">{panel?.kind === 'model' && <LazyEvidence data={data}>{full => <ModelPanel data={full} modelId={panel.modelId}/>}</LazyEvidence>}</SheetContent></Sheet>
    <Sheet open={panel?.kind === 'prices'} onOpenChange={open => { if (!open) setPanel(null); }}><SheetContent side="right">{panel?.kind === 'prices' && <LazyEvidence data={data}>{full => <ModelPrices data={full} modelId={panel.modelId} filters={view.filters} asOf={asOf}/>}</LazyEvidence>}</SheetContent></Sheet>
    <Sheet open={panel?.kind === 'score'} onOpenChange={open => { if (!open) setPanel(null); }}><SheetContent side="right">{panel?.kind === 'score' && <LazyEvidence data={data}>{full => <EvidencePanel data={full} configurationId={panel.configurationId} benchmarkId={panel.benchmarkId} filters={view.filters} onConfigurationChange={configurationId => setPanel({ kind: 'score', configurationId, benchmarkId: panel.benchmarkId })}/>}</LazyEvidence>}</SheetContent></Sheet>
  </main>;
}

function ScoreButton({ data, row, benchmark, filters, onOpen, summary, showAlternateSetups = true }: { showAlternateSetups?: boolean; summary?: BenchmarkScoreSummary; data: AppData; row: DisplayRow; benchmark: BenchmarkVariant; filters: ViewState['filters']; onOpen: () => void }) {
  const { saturationStates } = filters;
  const reports = row.observations.get(benchmark.id);
  const cell = cellForSaturation(data, reports, saturationStates);
  const excludedBySaturation = !!reports && !cell;
  const excludedByEvidence = !reports && !!comparisonCell(data, row.configuration.id, benchmark.id);
  const missing = cell || excludedByEvidence ? undefined : data.catalog.missing_cells.find(x => x.configuration_id === row.configuration.id && x.benchmark_id === benchmark.id);
  const multipleSeries = cell?.state === 'multiple_series';
  const multipleReports = !!cell && !multipleSeries && cell.observation_ids.length > 1;
  const value = exactScore(data, row, benchmark.id, saturationStates);
  const hasAlternates = showAlternateSetups && !cell && !saturationStates.length
    && alternateSetupReports(data, row.configuration.id, benchmark.id, filters).length > 0;
  const series = value === null ? undefined : comparableScoreSeries(data, row, benchmark.id, saturationStates);
  const range = series && summary?.ranges.get(series.id);
  const fill = value === null ? undefined : scoreColor(value, range, benchmark.direction);
  const best = value !== null && isBestScore(value, range, benchmark.direction);
  const seriesLabel = series?.protocol || series?.evaluator || series?.id;
  const percentSuffix = ['%', 'percent'].includes(benchmark.unit) ? '%' : '';
  const label = excludedBySaturation ? 'Outside the selected saturation state'
    : hasAlternates ? 'No score for this setup. View reports from other setups'
    : excludedByEvidence ? 'No reports match the evidence filters'
    : !cell ? missing?.reason?.replaceAll('_', ' ') ?? 'No reported result'
    : cell.state === 'disputed' ? 'Disputed result'
    : multipleSeries ? 'Multiple evaluation series'
    : multipleReports ? 'Multiple reports'
    : value === null ? 'No eligible score' : `${value} ${benchmark.unit}`;
  const valsSetup = cell && cell.configuration_id === row.valsSetup?.id;
  const setup = valsSetup ? 'Vals setup' : cell && cell.configuration_id === row.liveBenchSetup?.id ? row.liveBenchSetup.reasoning_label : undefined;
  const title = hasAlternates ? 'View reports for other setups of this model'
    : best ? `Best score in comparable series · ${seriesLabel}. Open for evidence.`
    : multipleSeries ? 'Open reports grouped by evaluation series.'
    : !excludedBySaturation && (multipleReports || cell?.state === 'disputed') ? 'Multiple or disputed reports are unranked. Open for every report and source.'
    : 'Open for sources, evaluation setup, or the reason a score is missing.';
  const text = value !== null ? `${compactScore(value)}${percentSuffix}`
    : excludedBySaturation ? '—'
    : cell?.state === 'disputed' ? 'Disputed'
    : multipleSeries ? 'Multiple series'
    : multipleReports ? 'Multiple reports' : '—';
  return <button type="button" style={fill ? { '--heat-fill': fill } as CSSProperties : undefined}
    data-heat={fill ? 'true' : undefined} data-other-setups={hasAlternates ? 'true' : undefined}
    data-multiple-reports={multipleReports ? 'true' : undefined} data-multiple-series={multipleSeries ? 'true' : undefined} data-best={best ? 'true' : undefined}
    className={`score-button ${value === null ? 'missing' : ''}`}
    aria-label={`${row.model.name}, ${benchmark.name}: ${label}${valsSetup ? ', Vals setup, reasoning effort unreported' : setup ? `, ${setup} reasoning` : ''}${best ? `. Best in comparable series ${seriesLabel} (including ties)` : ''}, show evidence`}
    title={title} onClick={onOpen}>
    {setup && <small className="score-setup">{setup}</small>}
    {hasAlternates ? <><span aria-hidden="true">—</span><span className="alternate-reports-label">Reports</span></> : text}
  </button>;
}

function FilterPanel({ data, view, remembered, shared, onCancel, onApply, onForget }: { data: AppData; view: ViewState; remembered: boolean; shared: boolean; onCancel: () => void; onApply: (next: ViewState, remember: boolean) => void; onForget: () => void }) {
  const [draft, setDraft] = useState(view);
  const [rememberDraft, setRememberDraft] = useState(remembered);
  const benchmarks = data.catalog.benchmarks;
  const labs = data.catalog.labs;
  const countries = [...new Set(labs.flatMap(l => arr(l.hq_country_codes)))].sort();
  const addCondition = () => setDraft(v => ({ ...v, filters: { ...v.filters, scoreConditions: [...v.filters.scoreConditions, { benchmarkId: benchmarks[0]?.id ?? '', operator: '>=' as const, value: 0 }] } }));
  const updateCondition = (index: number, condition: ScoreCondition) => setDraft(v => ({ ...v, filters: { ...v.filters, scoreConditions: v.filters.scoreConditions.map((x, i) => i === index ? condition : x) } }));
  const sizeActive = draft.filters.minActiveParametersB !== null || draft.filters.maxActiveParametersB !== null || draft.filters.minTotalParametersB !== null || draft.filters.maxTotalParametersB !== null;
  const setMulti = (key: 'labIds' | 'countryCodes' | 'accessStates' | 'modalities' | 'reasoningModes', value: string, checked: boolean) => setDraft(v => ({ ...v, filters: { ...v.filters, [key]: checked ? [...new Set([...v.filters[key], value])] : v.filters[key].filter(x => x !== value) } }));
  const numberInput = (key: keyof ViewState['filters'], label: string, unit = '') => <label className="field-label">{label}<div className="field-unit"><Input type="number" min="0" step="any" value={(draft.filters[key] as number | null) ?? ''} placeholder="Any" onChange={e => setDraft(v => ({ ...v, filters: { ...v.filters, [key]: e.target.value === '' ? null : Number(e.target.value) } }))}/>{unit && <span>{unit}</span>}</div></label>;
  return <><SheetHeader><SheetTitle>Refine the comparison</SheetTitle><SheetDescription id="filter-description">Conditions in a group use OR. Groups and score thresholds combine with AND.</SheetDescription></SheetHeader><div className="drawer-scroll">
    <section className="filter-section"><h3>Models</h3><p>Developer headquarters refers to the model’s labs, not a serving provider.</p><div className="filter-grid">{labs.map(lab => <label className="check-option" key={lab.id}><Checkbox checked={draft.filters.labIds.includes(lab.id)} onCheckedChange={checked => setMulti('labIds', lab.id, checked === true)}/><span>{lab.name}</span></label>)}</div><details><summary>More model filters</summary><div className="filter-stack"><div className="facet-block"><span className="facet-label">Release year</span>{[...new Set(data.catalog.models.map(m => m.release_date?.slice(0, 4)).filter((year): year is string => !!year))].sort().reverse().map(year => <label className="check-option" key={year}><Checkbox checked={draft.filters.releaseYears.includes(Number(year))} onCheckedChange={checked => setDraft(v => ({ ...v, filters: { ...v.filters, releaseYears: checked === true ? [...new Set([...v.filters.releaseYears, Number(year)])] : v.filters.releaseYears.filter(x => x !== Number(year)) } }))}/><span>{year}</span></label>)}</div><div className="facet-block"><span className="facet-label">Modalities</span>{[...new Set(data.catalog.models.flatMap(m => arr(m.modalities)))].sort().map(modality => <label className="check-option" key={modality}><Checkbox checked={draft.filters.modalities.includes(modality)} onCheckedChange={checked => setMulti('modalities', modality, checked === true)}/><span>{modality}</span></label>)}</div><div className="facet-block"><span className="facet-label">Developer headquarters</span>{countries.map(code => <label className="check-option" key={code}><Checkbox checked={draft.filters.countryCodes.includes(code)} onCheckedChange={checked => setMulti('countryCodes', code, checked === true)}/><span>{code}</span></label>)}</div><div className="facet-block"><span className="facet-label">Access status</span>{['available','preview','waitlist','unavailable','unknown'].map(value => <label className="check-option" key={value}><Checkbox checked={draft.filters.accessStates.includes(value)} onCheckedChange={checked => setMulti('accessStates', value, checked === true)}/><span>{value}</span></label>)}</div><div className="facet-block"><span className="facet-label">Reasoning setting</span>{[...new Set(data.catalog.configurations.map(c => c.reasoning_label ?? c.mode ?? 'unknown'))].sort().map(value => <label className="check-option" key={value}><Checkbox checked={draft.filters.reasoningModes.includes(value)} onCheckedChange={checked => setMulti('reasoningModes', value, checked === true)}/><span>{value.replaceAll('_', ' ')}</span></label>)}</div><label className="check-option"><Checkbox checked={draft.filters.weightsAvailable === true} onCheckedChange={checked => setDraft(v => ({ ...v, filters: { ...v.filters, weightsAvailable: checked === true ? true : null } }))}/><span>Available weights</span></label><p className="filter-note">Parameter and architecture claims are shown only when reviewed evidence exists. The current snapshot has no selected size claims.</p></div></details>
    {!sizeActive && <Button variant="outline" size="sm" onClick={() => setDraft(v => ({ ...v, filters: { ...v.filters, maxActiveParametersB: 60, includeEstimates: true } }))}>Add parameter limit</Button>}{sizeActive && <><div className="filter-grid two">{numberInput('minActiveParametersB', 'Minimum active parameters', 'B')}{numberInput('maxActiveParametersB', 'Maximum active parameters', 'B')}{numberInput('minTotalParametersB', 'Minimum total parameters', 'B')}{numberInput('maxTotalParametersB', 'Maximum total parameters', 'B')}</div><label className="check-option"><Checkbox checked={draft.filters.includeEstimates} onCheckedChange={checked => setDraft(v => ({ ...v, filters: { ...v.filters, includeEstimates: checked === true } }))}/><span>Include estimates in size filters</span></label><p className="filter-note">Estimates are included initially. A whole estimated range must fit the limit.</p></>}
    </section>
    <section className="filter-section"><h3>Benchmarks</h3><p>Each threshold applies to the same model configuration row.</p><div className="facet-block"><span className="facet-label">Require at least one result from</span>{benchmarks.map(b => <label className="check-option" key={b.id}><Checkbox checked={draft.filters.benchmarkIds.includes(b.id)} onCheckedChange={checked => setDraft(v => ({ ...v, filters: { ...v.filters, benchmarkIds: checked === true ? [...new Set([...v.filters.benchmarkIds, b.id])] : v.filters.benchmarkIds.filter(x => x !== b.id) } }))}/><span>{b.name} <small>{b.version}</small></span></label>)}</div><div className="facet-block saturation-facet"><span className="facet-label">Saturation assessment</span>{[...new Set(data.catalog.saturation.map(x => x.state))].map(state => <label className="check-option" key={state}><Checkbox checked={draft.filters.saturationStates.includes(state)} onCheckedChange={checked => setDraft(v => ({ ...v, filters: { ...v.filters, saturationStates: checked === true ? [...new Set([...v.filters.saturationStates, state])] : v.filters.saturationStates.filter(x => x !== state) } }))}/><span>{saturationLabel(state)}</span></label>)}</div><div className="condition-title"><span>Score conditions · all required</span><Button variant="outline" size="sm" onClick={addCondition}>Add condition</Button></div>{draft.filters.scoreConditions.map((condition, index) => <div className="condition-row" key={`${condition.benchmarkId}-${index}`}><Select value={condition.benchmarkId} onValueChange={benchmarkId => updateCondition(index, { ...condition, benchmarkId })}><SelectTrigger aria-label="Score benchmark"><SelectValue/></SelectTrigger><SelectContent>{benchmarks.map(b => <SelectItem value={b.id} key={b.id}>{cleanBenchmarkName(b)} · {displayVersion(b.version)}</SelectItem>)}</SelectContent></Select><Select value={condition.operator} onValueChange={operator => updateCondition(index, { ...condition, operator: operator as ScoreCondition['operator'] })}><SelectTrigger aria-label="Comparison operator"><SelectValue/></SelectTrigger><SelectContent>{['>=','<=','>','<','='].map(op => <SelectItem key={op} value={op}>{op}</SelectItem>)}</SelectContent></Select><Input aria-label="Threshold value" type="number" step="any" value={condition.value} onChange={e => updateCondition(index, { ...condition, value: Number(e.target.value) })}/><Button variant="ghost" size="icon" aria-label="Remove condition" onClick={() => setDraft(v => ({ ...v, filters: { ...v.filters, scoreConditions: v.filters.scoreConditions.filter((_, i) => i !== index) } }))}><X/></Button></div>)}<p className="filter-note">Missing and disputed scores fail a numeric condition. Scores from two reasoning settings are never combined.</p></section>
    <section className="filter-section"><h3>Evidence</h3><label className="check-option"><Checkbox checked={draft.filters.comparableOnly} onCheckedChange={checked => setDraft(v => ({ ...v, filters: { ...v.filters, comparableOnly: checked === true } }))}/><span>Has comparable evidence</span></label><label className="check-option"><Checkbox checked={draft.filters.independentOnly} onCheckedChange={checked => setDraft(v => ({ ...v, filters: { ...v.filters, independentOnly: checked === true } }))}/><span>Independent evaluations only</span></label><label className="check-option"><Checkbox checked={draft.filters.providerReportedAllowed} onCheckedChange={checked => setDraft(v => ({ ...v, filters: { ...v.filters, providerReportedAllowed: checked === true } }))}/><span>Allow provider-reported results</span></label><label className="check-option"><Checkbox checked={draft.filters.incompleteSetupAllowed} onCheckedChange={checked => setDraft(v => ({ ...v, filters: { ...v.filters, incompleteSetupAllowed: checked === true } }))}/><span>Include results with incomplete setup</span></label><p className="filter-note">Evidence filters apply to reports for the benchmarks in this view. A configuration appears when it has a matching report.</p></section>
    <section className="filter-section"><h3>Cost and usage</h3><p>Price constraints must pass on one available serving route in USD per million tokens. Quotes expire after 48 hours; enable historical quotes to include older observations. Volume is OpenRouter public token volume for a dated UTC period.</p><div className="filter-grid two">{numberInput('maxInputPricePerMillion', 'Maximum input price', '$ / M')}{numberInput('maxOutputPricePerMillion', 'Maximum output price', '$ / M')}</div><label className="field-label">OpenRouter usage<Select value={draft.filters.openRouterUsageAvailable === null ? 'any' : String(draft.filters.openRouterUsageAvailable)} onValueChange={value => setDraft(v => ({ ...v, filters: { ...v.filters, openRouterUsageAvailable: value === 'any' ? null : value === 'true' } }))}><SelectTrigger><SelectValue/></SelectTrigger><SelectContent><SelectItem value="any">Any availability</SelectItem><SelectItem value="true">Available</SelectItem><SelectItem value="false">Unavailable</SelectItem></SelectContent></Select></label>{data.market.routes.length > 0 && <div className="facet-block"><span className="facet-label">Serving route</span>{data.market.routes.map(route => <label className="check-option" key={route.id}><Checkbox checked={draft.filters.routeIds.includes(route.id)} onCheckedChange={checked => setDraft(v => ({ ...v, filters: { ...v.filters, routeIds: checked === true ? [...new Set([...v.filters.routeIds, route.id])] : v.filters.routeIds.filter(x => x !== route.id) } }))}/><span>{route.provider} · {route.upstream_model_id ?? route.model_id}</span></label>)}</div>}<label className="check-option"><Checkbox checked={draft.filters.includeFreeRoutes} onCheckedChange={checked => setDraft(v => ({ ...v, filters: { ...v.filters, includeFreeRoutes: checked === true } }))}/><span>Include free routes</span></label><label className="check-option"><Checkbox checked={draft.filters.includeStalePrices} onCheckedChange={checked => setDraft(v => ({ ...v, filters: { ...v.filters, includeStalePrices: checked === true } }))}/><span>Include stale price quotes (historical)</span></label></section>
    <section className="remember-section"><label className="remember-toggle"><Checkbox checked={rememberDraft} onCheckedChange={checked => setRememberDraft(checked === true)}/><span>{shared ? 'Save this view on this device' : 'Remember this view on this device'}<small>Saved in this browser.</small></span></label>{remembered && <Button variant="link" size="sm" onClick={() => { onForget(); setRememberDraft(false); }}>Forget saved view</Button>}</section>
  </div><div className="drawer-footer"><Button variant="outline" onClick={onCancel}>Cancel</Button><Button onClick={() => onApply(draft, rememberDraft)}>Apply filters</Button></div></>;
}
function ColumnPanel({ data, presetId, selected, onChange, onClose }: { data: AppData; presetId: string; selected: string[]; onChange: (ids: string[]) => void; onClose: () => void }) {
  const [query, setQuery] = useState('');
  const categories = categoryLabels(data.catalog.benchmarks);
  const presetColumns = data.catalog.presets.find(p => p.id === presetId)?.benchmark_ids ?? [];
  const priceRoutes = new Set(data.market.prices.map(price => price.route_id).filter((id): id is string => !!id));
  const priceHint = data.market.prices.length ? `${data.market.prices.length} observed price quotes across ${priceRoutes.size} routes in this snapshot.` : 'No route price observations in this snapshot.';
  const usageHint = data.market.usage.length ? `${data.market.usage.length} daily records including Other. Sorting combines reported variants across all settings.` : 'No public token-volume records in this snapshot.';
  const addRemove = (id: string, checked: boolean) => { if (!checked && selected.length === 1) return; onChange(checked ? [...new Set([...selected, id])] : selected.filter(x => x !== id)); };
  return <><div className="picker-search"><Input aria-label="Find a benchmark" type="search" placeholder="Find a benchmark…" value={query} onChange={event => setQuery(event.target.value)}/></div><div className="drawer-scroll column-picker"><p className="filter-note">Keep at least one benchmark or market metric selected. Changes apply immediately.</p><div className="column-picker-actions"><Button variant="outline" size="sm" onClick={() => onChange(presetColumns)}>Use preset benchmarks</Button></div>{categories.filter(category => data.catalog.benchmarks.some(b => b.category === category && `${b.name} ${b.version ?? ''}`.toLowerCase().includes(query.toLowerCase()))).map(category => <section className="column-group" key={category}><h3>{CATEGORY_LABELS[category] ?? category}</h3>{data.catalog.benchmarks.filter(b => b.category === category && `${b.name} ${b.version ?? ''}`.toLowerCase().includes(query.toLowerCase())).map(b => <label className="column-option" key={b.id}><Checkbox disabled={selected.length === 1 && selected.includes(b.id)} checked={selected.includes(b.id)} onCheckedChange={checked => addRemove(b.id, checked === true)}/><span><a href={routeHref(`/benchmarks/${encodeURIComponent(b.id)}`)}>{cleanBenchmarkName(b)}</a><small>{displayVersion(b.version)} · {b.metric_name} · {b.unit} · {b.direction} is better</small></span></label>)}</section>)}<section className="column-group"><h3>Cost and usage</h3><label className="column-option" key="market:price"><Checkbox disabled={selected.length === 1 && selected.includes('market:price')} checked={selected.includes('market:price')} onCheckedChange={checked => addRemove('market:price', checked === true)}/><span>API price by route<small>{priceHint}</small></span></label><label className="column-option" key="market:usage"><Checkbox disabled={selected.length === 1 && selected.includes('market:usage')} checked={selected.includes('market:usage')} onCheckedChange={checked => addRemove('market:usage', checked === true)}/><span>OpenRouter public token volume<small>{usageHint}</small></span></label></section></div><div className="drawer-footer"><Button onClick={onClose}>Done</Button></div></>;
}
function ModelPanel({ data, modelId }: { data: FullAppData; modelId: string }) {
  const model = data.catalog.models.find(x => x.id === modelId); if (!model) return <p className="drawer-empty">This model is no longer in the current snapshot.</p>;
  const lab = data.catalog.labs.find(x => model.lab_ids.includes(x.id));
  const configs = data.catalog.configurations.filter(c => c.model_id === model.id);
  const modelClaims = data.details.metadata_claims.filter(c => c.entity_id === model.id);
  const routes = data.market.routes.filter(r => r.model_id === model.id);
  const sourceIds = [...new Set([...arr(model.source_ids), ...modelClaims.flatMap(c => arr(c.source_ids))])];
  const priceEvidence = marketPriceEvidence(data.market);
  const relatedMarketIds = [...priceEvidence.filter(p => routes.some(r => r.id === p.route_id)).map(p => p.source_id), ...data.market.usage.filter(u => !u.is_other_bucket && u.upstream_route_id && routes.some(r => r.id.startsWith('openrouter:') && (r.id === u.upstream_route_id || r.upstream_model_id === u.upstream_route_id))).map(u => u.source_id)];
  const sources = [...new Set([...sourceIds, ...arr(lab?.source_ids), ...routes.flatMap(r => arr(r.source_ids)), ...relatedMarketIds])].map(id => data.details.sources.find(s => s.id === id)).filter((s): s is Source => !!s);
  const usage = data.market.usage.filter(u => !u.is_other_bucket && u.upstream_route_id && routes.some(r => r.id.startsWith('openrouter:') && (r.id === u.upstream_route_id || r.upstream_model_id === u.upstream_route_id)));
  return <><SheetHeader><SheetTitle>{model.name}</SheetTitle><SheetDescription>{lab?.name ?? 'Unknown developer'} · model release record</SheetDescription></SheetHeader><div className="drawer-scroll detail-scroll"><div className="model-tags"><Badge variant="muted">{model.access_state ?? 'unknown'} access</Badge><Badge variant="muted">Weights {model.weights_state ?? 'unknown'}</Badge></div><dl className="detail-list"><div><dt>Version</dt><dd>{model.version ?? 'Not stated'}</dd></div><div><dt>Release date</dt><dd>{fmtDate(model.release_date)}</dd></div><div><dt>Developer headquarters</dt><dd>{lab?.hq_country_codes?.join(', ') || 'Unknown'}</dd></div><div><dt>Modalities</dt><dd>{arr(model.modalities).join(', ') || 'Not stated'}</dd></div><div><dt>Reasoning configurations</dt><dd>{configs.map(c => c.reasoning_label ?? c.mode ?? 'Unknown').join(', ') || 'Not stated'}</dd></div><div><dt>Weights availability</dt><dd>{model.weights_state ?? 'Unknown'}{model.weights_state === 'announced' ? ' · announced availability is not current access' : ''}</dd></div></dl><section className="detail-section"><h3>Size claims</h3>{modelClaims.filter(c => c.field.includes('parameter')).length ? modelClaims.filter(c => c.field.includes('parameter')).map(claim => <div className="claim-card" key={claim.id}><strong>{typeof claim.value === 'string' ? claim.value : JSON.stringify(claim.value)} {claim.unit}</strong><p>{claim.basis.replaceAll('_', ' ')} · {claim.confidence_rationale}</p><small>{claim.method ?? 'No method recorded'} · {fmtDate(claim.claimed_at)}</small></div>) : <p>Unknown. No selected parameter estimate is published for this release.</p>}</section><section className="detail-section"><h3>Serving routes and prices</h3>{routes.length ? routes.map(route => <div className="route-card" key={route.id}><strong>{route.provider}</strong><span>{route.availability} · {route.quantization ?? 'quantization unknown'}</span>{priceEvidence.filter(p => p.route_id === route.id).map(price => <small key={price.id}>Input {priceDisplay(price.input_price, price.currency)} / output {priceDisplay(price.output_price, price.currency)} {price.price_unit} · {fmtDate(price.observed_at)} · {priceFreshness(price, Date.now()) === 'stale' ? 'Stale quote (48+ hours old)' : priceFreshness(price, Date.now()) === 'invalid' ? 'Invalid quote date' : 'Quote under 48 hours old'}{price.context_tier ? ` · ${price.context_tier}` : ''}{price.restrictions?.length ? ` · ${price.restrictions.join('; ')}` : ''}</small>)}</div>) : <p>No serving routes or price observations in this snapshot.</p>}</section><section className="detail-section"><h3>OpenRouter public token volume</h3>{usage.length ? usage.map(u => <p key={u.id}>{u.total == null ? 'Outside published top 50 / unavailable' : `${formatNum(u.total, 0)} tokens`} · UTC {u.period_start} · all reasoning settings<br/>{u.platform_variant_id}<br/>Source: OpenRouter (<a href="https://openrouter.ai/rankings">openrouter.ai/rankings</a>), as of {u.source_as_of}.</p>) : <p>No usage record in this snapshot; this is not zero usage.</p>}</section><section className="detail-section"><h3>Sources</h3><SourceList sources={sources}/></section></div></>;
}
function configurationLabel(config?: Configuration) {
  const mode = config?.mode && !['unknown', 'not_applicable'].includes(config.mode) ? config.mode : '';
  const reasoning = [config?.reasoning_label, mode].filter(Boolean).join(' · ');
  const budget = config?.reasoning_budget_tokens == null ? '' : `${formatNum(config.reasoning_budget_tokens)} reasoning tokens`;
  return [reasoning || 'Reasoning not reported', budget, config?.precision].filter(Boolean).join(' · ');
}

function EvidencePanel({ data, configurationId, benchmarkId, filters, onConfigurationChange }: { data: FullAppData; configurationId: string; benchmarkId: string; filters: ViewState['filters']; onConfigurationChange: (id: string) => void }) {
  const config = data.catalog.configurations.find(c => c.id === configurationId);
  const model = data.catalog.models.find(m => m.id === config?.model_id);
  const benchmark = data.catalog.benchmarks.find(b => b.id === benchmarkId);
  const published = comparisonCell(data, configurationId, benchmarkId);
  const result = comparisonCell(data, configurationId, benchmarkId, filters);
  const observationById = new Map(data.details.observations.map(observation => [observation.id, observation]));
  const groups = result ? evaluationSeriesCells(result).map(cell => ({
    cell, observations: cell.observation_ids.flatMap(id => {
      const observation = observationById.get(id);
      return observation ? [observation] : [];
    }),
  })) : [];
  const observations = groups.flatMap(group => group.observations);
  const missing = data.catalog.missing_cells.find(x => x.configuration_id === configurationId && x.benchmark_id === benchmarkId);
  const alternateReports = alternateSetupReports(data, configurationId, benchmarkId, filters);
  const sources = data.details.sources.filter(source => observations.some(o => o.source_id === source.id));
  const series = (id?: string | null) => data.details.series.find(s => s.id === id);
  const summary = result?.state === 'multiple_series' ? 'Multiple evaluation series'
    : result?.state === 'disputed' ? 'Disputed'
    : (result?.observation_ids.length ?? 0) > 1 ? 'Multiple reports'
    : result?.value == null ? '—' : `${formatNum(result.value)} ${result.unit ?? benchmark?.unit ?? ''}`;

  const otherSetups = alternateReports.length > 0 && <section className="detail-section">
    <h3>Reports for other setups ({alternateReports.length})</h3>
    <p>Select a setup to see its published reports and sources.</p>
    {alternateReports.map(({ configuration, cell }) => {
      const evaluators = [...new Set(cell.observation_ids.flatMap(id => {
        const evaluator = observationById.get(id)?.evaluator;
        return evaluator ? [evaluator] : [];
      }))];
      return <Button key={configuration.id} variant="outline" className="alternative-setup" title={configuration.id}
        onClick={() => onConfigurationChange(configuration.id)}>
        {configurationLabel(configuration)}{evaluators.length ? ` · ${evaluators.join(', ')}` : ''}
      </Button>;
    })}
  </section>;

  return <>
    <SheetHeader><SheetTitle>Result evidence</SheetTitle><SheetDescription>{model?.name ?? 'Unknown model'} · {benchmark ? cleanBenchmarkName(benchmark) : 'Unknown benchmark'}</SheetDescription></SheetHeader>
    <div className="drawer-scroll detail-scroll">
      {benchmark && <div className="metric-summary">
        <strong>{summary}</strong>
        <span>{cleanBenchmarkName(benchmark)} {displayVersion(benchmark.version)}{benchmark.subset ? ` · ${benchmark.subset}` : ''}</span>
        <small>{benchmark.metric_name} · {benchmark.unit} · {benchmark.direction} is better</small>
      </div>}
      {!observations.length && <div className="missing-reason">
        <strong>{published ? 'No matching reports' : missing?.reason.replaceAll('_', ' ') ?? 'No reported result'}</strong>
        <p>{published ? 'The active filters exclude the published reports for this setup and benchmark.' : missing?.explanation ?? 'No observation is published for this exact model configuration and benchmark variant in the current snapshot.'}</p>
      </div>}
      {!observations.length && otherSetups}
      {sources.length > 0 && <section className="detail-section"><h3>Sources</h3><SourceList sources={sources}/></section>}
      <dl className="detail-list">
        <div><dt>Configuration</dt><dd>{configurationLabel(config)}</dd></div>
        <div><dt>Benchmark variant</dt><dd>{benchmark ? cleanBenchmarkName(benchmark) : 'Unknown benchmark'} {benchmark ? displayVersion(benchmark.version) : ''}{benchmark?.split ? ` · ${benchmark.split}` : ''}</dd></div>
        {benchmark?.documentation_url && <div><dt>Benchmark documentation</dt><dd><a href={benchmark.documentation_url} target="_blank" rel="noreferrer">Open official definition <ExternalLink/></a></dd></div>}
      </dl>

      {groups.length > 1 && <p className="filter-note">Each series has its own evaluation protocol. The comparison leaves this cell unranked.</p>}
      {groups.map(({ cell, observations: reports }, index) => {
        const evaluation = series(cell.series_id);
        const assessment = data.catalog.saturation.find(a => a.benchmark_id === benchmarkId && a.series_id === (cell.series_id ?? null));
        return <section key={cell.series_id ?? ''} className="detail-section" data-evaluation-series={cell.series_id ?? 'unknown'}>
          {groups.length > 1 && <>
            <h3>Evaluation series {index + 1}</h3>
            <dl className="detail-list">
              <div><dt>Protocol</dt><dd>{evaluation?.protocol ?? 'Unknown protocol'}</dd></div>
              <div><dt>Series ID</dt><dd>{cell.series_id ?? 'Unknown'}</dd></div>
            </dl>
          </>}
          {assessment && <div className="saturation-note">
            <strong>Saturation assessment: {saturationLabel(assessment.state)}</strong>
            <p>{assessment.threshold_formula} · {assessment.distinct_model_count} releases across {assessment.distinct_lab_count} labs. {assessment.ineligible_reasons.join(' ')}</p>
          </div>}
          {cell.state === 'disputed' && <div className="notice error">Reports conflict within this evaluation series.</div>}
          {cell.state !== 'disputed' && groups.length === 1 && reports.length > 1 && <p className="filter-note">Multiple reviewed reports share this series. The comparison leaves this cell unranked.</p>}
          {reports.map(observation => { const source = data.details.sources.find(s => s.id === observation.source_id); const evaluation = series(observation.series_id); return <article className="evidence-record" key={observation.id}>{typeof observation.setup?.review_note === 'string' && <p className="notice">{observation.setup.review_note}</p>}<div className="evidence-value">{formatNum(observation.value)} <small>{observation.unit}</small></div><Badge variant={observation.reporting_relationship === 'self_report' ? 'muted' : 'secondary'}>{observation.reporting_relationship.replaceAll('_', ' ')}</Badge><dl className="detail-list"><div><dt>Evaluator</dt><dd>{observation.evaluator}{source?.original_evaluator ? ` · original evaluator: ${source.original_evaluator}` : ''}</dd></div><div><dt>Review state</dt><dd>{observation.review_state ?? 'candidate'}</dd></div><div><dt>Reported / evaluated</dt><dd>{fmtDate(observation.reported_at)} / {fmtDate(observation.evaluated_at)}</dd></div><div><dt>Evaluation series</dt><dd>{evaluation?.protocol ?? evaluation?.id ?? 'Unknown series'}</dd></div><div><dt>Comparability</dt><dd>{comparabilityLabel(evaluation?.comparability_status)}{evaluation?.comparability ? ` · ${evaluation.comparability}` : ''}</dd></div><div><dt>Sampling and tools</dt><dd>{evaluation?.sampling ?? 'Unknown'} · {evaluation?.tools ?? 'Unknown'}</dd></div><div><dt>Evaluation setup</dt><dd>{setupText(observation.setup)}</dd></div><div><dt>Source locator</dt><dd>{observation.locator || source?.locator || 'Not recorded'}</dd></div></dl>{observations.length > 1 && source && <SourceList sources={[source]}/>}</article>; })}
        </section>;
      })}
      {observations.length > 0 && otherSetups}
    </div>
  </>;
}

function SourceList({ sources }: { sources: Source[] }) { return sources.length ? <ul className="source-list">{sources.map(source => <li key={source.id}><a href={source.url} target="_blank" rel="noreferrer">{source.title} <ExternalLink/></a><span>{source.publisher}{source.version ? ` · ${source.version}` : ''}{source.locator ? ` · ${source.locator}` : ''}</span>{source.attribution && <small>Attribution: {source.attribution}</small>}</li>)}</ul> : <p>No source link is attached to this record.</p>; }

function saturationLabel(value: string) { return value === 'unknown' ? 'Unknown / insufficient coverage' : value === 'not_saturated' ? 'Not saturated' : value === 'ineligible' ? 'Not eligible' : value === 'saturated' ? 'Saturated' : value.replaceAll('_', ' '); }
function comparabilityLabel(value?: string | null) { return value === 'comparable' ? 'Comparable' : value === 'heterogeneous' ? 'Different evaluation protocols' : 'Not assessed'; }
function countFilters(view: ViewState) { const f = view.filters; return f.labIds.length + f.countryCodes.length + f.releaseYears.length + f.accessStates.length + f.modalities.length + f.reasoningModes.length + f.benchmarkIds.length + f.saturationStates.length + f.scoreConditions.length + [f.weightsAvailable !== null, f.minTotalParametersB !== null, f.maxTotalParametersB !== null, f.minActiveParametersB !== null, f.maxActiveParametersB !== null, f.comparableOnly, f.independentOnly, !f.providerReportedAllowed, !f.incompleteSetupAllowed, f.maxInputPricePerMillion !== null, f.maxOutputPricePerMillion !== null, f.openRouterUsageAvailable !== null, f.includeStalePrices].filter(Boolean).length; }
function summaryFor(view: ViewState, data: AppData): string[] { const f = view.filters; const out = [...f.labIds.map(id => data.catalog.labs.find(l => l.id === id)?.name ?? `Unresolved lab: ${id}`), ...f.countryCodes.map(x => `HQ ${x}`), ...f.accessStates, ...f.reasoningModes.map(x => `Reasoning ${x}`), ...f.scoreConditions.map(x => `${data.catalog.benchmarks.find(b => b.id === x.benchmarkId)?.name ?? `Unresolved benchmark ${x.benchmarkId}`} ${x.operator} ${x.value}`), ...f.benchmarkIds.map(id => data.catalog.benchmarks.find(b => b.id === id)?.name ?? `Unresolved benchmark ${id}`), ...f.saturationStates.map(saturationLabel)]; if (f.includeStalePrices) out.push('Historical prices included'); if (f.comparableOnly) out.push('Has comparable evidence'); if (f.independentOnly) out.push('Independent only'); if (!f.providerReportedAllowed) out.push('No provider reports'); if (!f.incompleteSetupAllowed) out.push('Complete setup only'); if (view.search) out.push(`Search: ${view.search}`); if (view.categoryId) out.push(CATEGORY_LABELS[view.categoryId] ?? view.categoryId); if (view.compare) out.push(`Compare ${view.selectedConfigurationIds.length}`); if (f.maxInputPricePerMillion !== null) out.push(`Input ≤ $${f.maxInputPricePerMillion}/M`); if (f.maxOutputPricePerMillion !== null) out.push(`Output ≤ $${f.maxOutputPricePerMillion}/M`); if (f.maxActiveParametersB !== null) { out.push(`Active ≤ ${f.maxActiveParametersB}B`); if (f.includeEstimates) out.push('Estimates included'); } return out; }
function downloadCsv(data: FullAppData, rows: DisplayRow[], benchmarks: BenchmarkVariant[], view: ViewState) {
  const fields = ['model_id','model','lab','release_date','configuration_id','reasoning_label','benchmark_id','benchmark','version','category','value','unit','comparison_value','comparison_eligible','cell_state','missing_reason','observation_id','source_id','source_url','source_locator','evaluator','reporting_relationship','series_id','comparability','setup','route_id','provider','input_price','output_price','price_unit','price_source_id','usage_platform','usage_total','usage_period_start','usage_period_end','usage_coverage','route_quotes','usage_observations'];
  const records: string[][] = [fields];
  const selected = rows.filter(r => !view.compare || view.selectedConfigurationIds.includes(r.configuration.id));
  for (const row of selected) for (const benchmark of benchmarks) {
    const cell = cellForSaturation(data, row.observations.get(benchmark.id), view.filters.saturationStates);
    const wasFiltered = !cell && !!comparisonCell(data, row.configuration.id, benchmark.id);
    const missing = data.catalog.missing_cells.find(m => m.configuration_id === row.configuration.id && m.benchmark_id === benchmark.id);
    const reports = cell?.observation_ids.flatMap(id => {
      const observation = data.details.observations.find(o => o.id === id);
      return observation ? [observation] : [];
    });
    const observations = reports?.length ? reports : [undefined];
    const comparisonValue = exactScore(data, row, benchmark.id, view.filters.saturationStates);
    const missingReason = cell ? '' : wasFiltered ? 'excluded by active filters' : missing?.reason ?? 'not reported in this snapshot';
    for (const observation of observations) {
      const source = observation ? data.details.sources.find(s => s.id === observation.source_id) : undefined; const series = observation ? data.details.series.find(s => s.id === observation.series_id) : undefined;
      const scoreConfiguration = cell && cell.configuration_id !== row.configuration.id
        ? data.catalog.configurations.find(configuration => configuration.id === cell.configuration_id) ?? row.configuration
        : row.configuration;
      const routePrice = row.prices[0]; const route = routePrice ? row.routes.find(r => r.id === routePrice.route_id) : undefined; const usage = row.usage[0];
      const record: Record<string, string> = { model_id: row.model.id, model: row.model.name, lab: row.lab.name, release_date: row.model.release_date ?? '', configuration_id: scoreConfiguration.id, reasoning_label: scoreConfiguration.reasoning_label ?? 'unknown', benchmark_id: benchmark.id, benchmark: cleanBenchmarkName(benchmark), version: displayVersion(benchmark.version), category: benchmark.category, value: observation ? String(observation.value) : cell?.value == null ? '' : String(cell.value), unit: observation?.unit ?? cell?.unit ?? benchmark.unit, comparison_value: comparisonValue?.toString() ?? '', comparison_eligible: String(comparisonValue !== null), cell_state: cell?.state ?? 'missing', missing_reason: missingReason, observation_id: observation?.id ?? '', source_id: observation?.source_id ?? '', source_url: source?.url ?? '', source_locator: observation?.locator ?? source?.locator ?? '', evaluator: observation?.evaluator ?? '', reporting_relationship: observation?.reporting_relationship ?? '', series_id: observation?.series_id ?? '', comparability: series?.comparability ?? 'not established', setup: observation ? JSON.stringify(observation.setup ?? {}) : '', route_id: route?.id ?? '', provider: route?.provider ?? '', input_price: routePrice?.input_price == null ? '' : String(routePrice.input_price), output_price: routePrice?.output_price == null ? '' : String(routePrice.output_price), price_unit: routePrice?.price_unit ?? '', price_source_id: routePrice?.source_id ?? '', usage_platform: usage?.platform ?? '', usage_total: String(usageTotal(row.usage) ?? ''), usage_period_start: usage?.period_start ?? '', usage_period_end: usage?.period_end ?? '', usage_coverage: usage?.coverage ?? (row.usage.length ? 'unknown' : 'outside published top 50 / unavailable'), route_quotes: JSON.stringify(row.prices.map(p => ({ price_id: p.id, route_id: p.route_id, provider: row.routes.find(r => r.id === p.route_id)?.provider, input: p.input_price, output: p.output_price, unit: p.price_unit, source_id: p.source_id, observed_at: p.observed_at }))), usage_observations: JSON.stringify(row.usage.map(u => ({ id: u.id, platform: u.platform, variant: u.platform_variant_id, as_of: u.source_as_of, scope: 'all reasoning settings', total: u.total, rank: u.rank, period_start: u.period_start, period_end: u.period_end, coverage: u.coverage, source_id: u.source_id }))) };
      records.push(fields.map(key => record[key] ?? ''));
    }
  }
  const csv = records.map(row => row.map(csvQuote).join(',')).join('\r\n');
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' }); const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = `allthebenches-${data.manifest.snapshot_id}.csv`; link.click(); URL.revokeObjectURL(url);
}
function csvQuote(value: string | string[]) { const text = Array.isArray(value) ? value.join(',') : value; return `"${text.replaceAll('"', '""')}"`; }
export default App;

function LazyEvidence({ data, children }: { data: AppData; children: (full: FullAppData) => React.ReactNode }) {
  const [full, setFull] = useState<FullAppData | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => { let active = true; setError(false); setFull(null);
    void loadEvidence(data).then(value => { if (active) setFull(value); }).catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [data, attempt]);
  if (full) return children(full);
  return <><SheetHeader><SheetTitle>Result details</SheetTitle><SheetDescription>Sources and evaluation setup</SheetDescription></SheetHeader>{error ? <div role="alert"><p>Could not load evidence. Please retry, or reload for the latest snapshot.</p><Button onClick={() => setAttempt(value => value + 1)}>Retry evidence</Button></div> : <p role="status">Loading evidence…</p>}</>;
}
