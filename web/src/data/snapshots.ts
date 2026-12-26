import type { CatalogSnapshot, DetailsSnapshot, ManifestSnapshot, MarketSnapshot, RoutePerformance, Observation, ResultsSnapshot } from '../generated/dataset';
export type ObservationIndex = Pick<Observation, 'id' | 'configuration_id' | 'benchmark_id' | 'series_id' | 'review_state' | 'reporting_relationship' | 'setup' | 'value' | 'unit'>;
export type AppData = { catalog: CatalogSnapshot; results: Omit<ResultsSnapshot, 'observations'> & { observations: ObservationIndex[] }; details: Omit<DetailsSnapshot, 'observations'> & { observations: ObservationIndex[] }; market: MarketSnapshot; manifest: ManifestSnapshot };
export type FullAppData = Omit<AppData, 'details' | 'results'> & { details: DetailsSnapshot; results: ResultsSnapshot };
type DisplayCell = ResultsSnapshot['cells'][number];
type ComparisonMetadata = Pick<AppData, 'catalog' | 'market' | 'manifest'> & {
  series: DetailsSnapshot['series'];
  evidence_file: string;
};
type LegacyComparison = ComparisonMetadata & { format?: undefined; cells: DisplayCell[]; observations: ObservationIndex[] };
type IndexedObservation = [
  id: string, configuration: number, benchmark: number, series: number | null,
  reviewState: ObservationIndex['review_state'] | null, relationship: ObservationIndex['reporting_relationship'],
  setup: number, value: number, unit: number,
];
type IndexedCell = number | [
  configuration: number, benchmark: number, series: number | null, state: 'agreed' | 'disputed',
  value: number | null, unit: number | null, observations: number[],
];
type IndexedComparison = ComparisonMetadata & {
  format: 1; cells: IndexedCell[]; observations: IndexedObservation[];
  setups: NonNullable<ObservationIndex['setup']>[]; units: string[];
};
type ColumnarComparison = Omit<IndexedComparison, 'format' | 'observations'> & {
  format: 2 | 3; id_suffixes: string[];
  columns: [
    (string | number)[], number[], number[], (number | null)[],
    IndexedObservation[4][], IndexedObservation[5][], number[], number[], number[],
  ];
};
type ComparisonPayload = LegacyComparison | IndexedComparison | ColumnarComparison;

function decodeColumns({ columns, catalog, id_suffixes }: ColumnarComparison): IndexedObservation[] {
  const [ids, configs, benchmarks, series, reviews, relationships, setups, values, units] = columns;
  if (columns.length !== 9 || columns.some(column => column.length !== ids.length)) {
    throw new Error('Inconsistent comparison columns.');
  }
  return ids.map((key, i) => {
    const config = configs[i], benchmark = benchmarks[i];
    if (typeof key === 'number' && typeof id_suffixes[key] !== 'string') {
      throw new Error('Missing report ID suffix.');
    }
    const id = typeof key === 'string' ? key
      : `o_${catalog.benchmarks[benchmark].id}_${catalog.configurations[config].id}${id_suffixes[key]}`;
    return [id, config, benchmark, series[i], reviews[i], relationships[i], setups[i], values[i], units[i]];
  });
}

function decodeComparison(payload: ComparisonPayload): LegacyComparison {
  // The previous object format can still be served by a browser or CDN cache.
  if (payload.format === undefined) return payload;
  if (payload.format !== 1 && payload.format !== 2 && payload.format !== 3) throw new Error('Unsupported comparison snapshot. Reload the page.');
  const { catalog, series, setups, units } = payload;
  function references(configuration: number, benchmark: number, evaluation: number | null) {
    return {
      configuration_id: catalog.configurations[configuration].id,
      benchmark_id: catalog.benchmarks[benchmark].id,
      series_id: evaluation === null ? null : series[evaluation].id,
    };
  }
  const records = payload.format === 1 ? payload.observations : decodeColumns(payload);
  const observations: ObservationIndex[] = records.map(
    ([id, configuration, benchmark, evaluation, reviewState, relationship, setup, value, unit]) => ({
      id, ...references(configuration, benchmark, evaluation), review_state: reviewState ?? undefined,
      reporting_relationship: relationship, setup: setups[setup], value, unit: units[unit],
    }),
  );
  let indices = payload.cells;
  if (payload.format === 3) {
    const grouped = new Set<number>();
    for (const group of payload.cells) {
      if (typeof group === 'number' || group[6].length < 2) throw new Error('Invalid comparison group.');
      for (const index of group[6]) {
        if (grouped.has(index) || observations[index]?.review_state !== 'reviewed') throw new Error('Invalid grouped report.');
        grouped.add(index);
      }
    }
    indices = [...payload.cells];
    observations.forEach((report, index) => {
      if (report.review_state === 'reviewed' && !grouped.has(index)) indices.push(index);
    });
  }
  const cells: DisplayCell[] = indices.map(cell => {
    if (typeof cell === 'number') {
      const { id, configuration_id, benchmark_id, series_id, value, unit } = observations[cell];
      return {
        configuration_id, benchmark_id, series_id: series_id ?? null, state: 'selected', value, unit,
        observation_ids: [id],
      };
    }
    const [configuration, benchmark, evaluation, state, value, unit, reports] = cell;
    return {
      ...references(configuration, benchmark, evaluation), state, value, unit: unit === null ? null : units[unit],
      observation_ids: reports.map(report => observations[report].id),
    };
  });
  if (payload.format === 3) {
    // Match select_observations' stable ID order, independent of browser locale.
    const compare = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
    cells.sort((a, b) => compare(a.configuration_id, b.configuration_id)
      || compare(a.benchmark_id, b.benchmark_id) || compare(a.series_id ?? '', b.series_id ?? ''));
  }
  return { catalog, series, cells, observations, market: payload.market, manifest: payload.manifest, evidence_file: payload.evidence_file };
}

const pending = new Map<string, Promise<AppData>>();
const fullPending = new WeakMap<AppData, Promise<FullAppData>>();
const evidenceUrls = new WeakMap<AppData, string>();
async function readJson<T>(url: string): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not load published data (${response.status})`);
  return response.json() as Promise<T>;
}
/** Reuse one immutable snapshot across StrictMode mounts and client-side navigation. */
export function loadSnapshots(base = import.meta.env.BASE_URL): Promise<AppData> {
  const root = `${base.endsWith('/') ? base : `${base}/`}data/`;
  const cached = pending.get(root);
  if (cached) return cached;
  const request = readJson<ComparisonPayload>(`${root}comparison.json`).then(encoded => {
    const payload = decodeComparison(encoded);
    const schema_version = payload.manifest.schema_version;
    const data: AppData = { catalog: payload.catalog, market: payload.market, manifest: payload.manifest,
      results: { schema_version, cells: payload.cells, observations: payload.observations.filter(record => record.review_state === 'reviewed') },
      details: { schema_version, observations: payload.observations, series: payload.series, sources: [], external_mappings: [], metadata_claims: payload.catalog.metadata_claims } };
    evidenceUrls.set(data, `${root}${payload.evidence_file}`);
    return data;
  }).catch(error => { pending.delete(root); throw error; });
  pending.set(root, request);
  return request;
}
/** Evidence never blocks the matrix. Content-addressing prevents mixing snapshot versions. */
export function loadEvidence(data: AppData): Promise<FullAppData> {
  const url = evidenceUrls.get(data);
  if (!url) return Promise.reject(new Error('Evidence location is unavailable. Reload the snapshot.'));
  const cached = fullPending.get(data);
  if (cached) return cached;
  const request = readJson<DetailsSnapshot & { route_performance?: RoutePerformance[] }>(url).then(({ route_performance, ...details }) => ({ ...data, details,
    market: { ...data.market, performance: route_performance ?? data.market.performance },
    results: { ...data.results, observations: details.observations.filter(record => record.review_state === 'reviewed') },
  })).catch(error => { fullPending.delete(data); throw error; });
  fullPending.set(data, request);
  return request;
}
export async function loadFullSnapshots(base = import.meta.env.BASE_URL): Promise<FullAppData> {
  return loadEvidence(await loadSnapshots(base));
}

export function clearSnapshotCache(): void { pending.clear(); }
