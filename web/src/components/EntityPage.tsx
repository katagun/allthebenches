import { detailScore } from '../data/formatScore';
import { marketPriceEvidence, priceFreshness } from '../data/prices';
import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ExternalLink } from 'lucide-react';
import { loadFullSnapshots, type FullAppData as AppData } from '../data/snapshots';
import { DEFAULT_VIEW } from '../state/viewState';
import { routeHref, viewUrl } from '../state/stateRuntime';
import { fragmentParams } from '../state/catalogState';
import { DirectoryNav } from './DirectoryNav';
import { ModelIdentity } from './ModelIdentity';
import { Button } from './ui/button';
import { Input } from './ui/input';

export type EntityRoute = { kind: 'models' | 'benchmarks'; id: string };
const versionLabel = (version?: string) => version === 'unversioned-as-reported' ? 'Version not specified' : version ?? 'Version unknown';
export const entityHref = (kind: EntityRoute['kind'], id: string) => routeHref(`/${kind}/${encodeURIComponent(id)}`);
const staticPageHref = (route: EntityRoute | null) => route ? `${import.meta.env.BASE_URL}${route.kind}/${encodeURIComponent(route.id)}/` : '#';
const ageLabel = (timestamp: string) => {
  const minutes = Math.max(0, Math.floor((Date.now() - Date.parse(timestamp)) / 60_000));
  return minutes < 1 ? 'under a minute ago' : `${minutes} minute${minutes === 1 ? '' : 's'} ago`;
};
const compactAgeLabel = (timestamp: string) => {
  const minutes = Math.max(0, Math.floor((Date.now() - Date.parse(timestamp)) / 60_000));
  if (minutes < 1) return '<1m ago';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours}h ago` : `${Math.floor(hours / 24)}d ago`;
};

export default function EntityPage({ route }: { route: EntityRoute | null }) {
  const [data, setData] = useState<AppData | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => { let active = true; loadFullSnapshots().then(value => { if (active) setData(value); }).catch(() => { if (active) setError(true); }); return () => { active = false; }; }, []);
  const origin = fragmentParams().get('from');
  const directory = origin === 'models' || origin === 'benchmarks' ? origin : null;
  return <main className="entity-page"><DirectoryNav active={route?.kind}/><a className="entity-back" href={routeHref(directory ? `/${directory}` : '/') }><ArrowLeft size={16}/>{directory ? `Back to ${directory}` : 'Back to comparison matrix'}</a>{error ? <><h1>Unable to load this page</h1><p>The published dataset could not be loaded. Reload to try again.</p></> : !data ? <p role="status">Loading details…</p> : <EntityContent data={data} route={route}/>}</main>;
}

function EntityContent({ data, route }: { data: AppData; route: EntityRoute | null }) {
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const model = route?.kind === 'models' ? data.catalog.models.find(item => item.id === route.id) : undefined;
  const benchmark = route?.kind === 'benchmarks' ? data.catalog.benchmarks.find(item => item.id === route.id) : undefined;
  const title = model?.name ?? benchmark?.name ?? 'Page not found';
  useEffect(() => { document.title = `${title} · All the Benches`; return () => { document.title = 'All the Benches · Model evaluations'; }; }, [title]);
  const configs = useMemo(() => new Map(data.catalog.configurations.map(item => [item.id, item])), [data]);
  const models = useMemo(() => new Map(data.catalog.models.map(item => [item.id, item])), [data]);
  const benchmarks = useMemo(() => new Map(data.catalog.benchmarks.map(item => [item.id, item])), [data]);
  const sources = useMemo(() => new Map(data.details.sources.map(item => [item.id, item])), [data]);
  // Use only observations backing published cells, retaining conflicting reports individually.
  const records = useMemo(() => {
    const ids = new Set(data.results.cells.filter(cell => model ? configs.get(cell.configuration_id)?.model_id === model.id : benchmark && cell.benchmark_id === benchmark.id).flatMap(cell => cell.observation_ids));
    return data.details.observations.filter(item => ids.has(item.id));
  }, [data, configs, model, benchmark]);
  const matching = records.filter(item => `${models.get(configs.get(item.configuration_id)?.model_id ?? '')?.name} ${benchmarks.get(item.benchmark_id)?.name} ${configs.get(item.configuration_id)?.reasoning_label ?? ''}`.toLowerCase().includes(query.toLowerCase()));
  const pages = Math.max(1, Math.ceil(matching.length / 25));
  const currentPage = Math.min(page, pages - 1);
  const sourceIds = [...new Set([...(model?.source_ids ?? []), ...data.details.metadata_claims.filter(claim => claim.entity_id === model?.id).flatMap(claim => claim.source_ids ?? []), ...records.map(item => item.source_id)])];
  const labs = data.catalog.labs.filter(lab => model?.lab_ids.includes(lab.id));
  const allPreset = data.catalog.presets.find(preset => data.catalog.models.every(item => preset.model_configuration_ids?.some(id => configs.get(id)?.model_id === item.id)));
  const publishedConfigurationIds = [...new Set(records.map(record => record.configuration_id))];
  const disputed = new Set(data.results.cells.filter(cell => cell.state === 'disputed').flatMap(cell => cell.observation_ids));
  const matrixView = { ...structuredClone(DEFAULT_VIEW), presetId: allPreset?.id ?? DEFAULT_VIEW.presetId, selectedConfigurationIds: model ? publishedConfigurationIds : [], compare: !!model, includeUnbenchmarked: true, visibleColumnIds: model ? [...new Set(records.map(item => item.benchmark_id))] : benchmark ? [benchmark.id] : [], orientation: 'benchmarks-rows' as const };
  const priceEvidence = model ? marketPriceEvidence(data.market) : [];
  const priceAsOf = Date.now();
  if (!model && !benchmark) return <><h1>Page not found</h1><p>This model or benchmark is not in the current snapshot.</p></>;
  return <>
    <header className="entity-heading"><span className="entity-kind">{model ? 'Model release' : 'Benchmark variant'}</span><h1>{model ? <ModelIdentity name={title} labId={labs[0]?.id} labName={labs[0]?.name}/> : title}</h1><p>{model ? `${labs.map(lab => lab.name).join(' · ')} · ${model.release_date ?? 'Release date unknown'}` : `${benchmark!.category} · ${versionLabel(benchmark!.version)} · ${benchmark!.metric_name}`}</p><a className="entity-matrix-link" href={viewUrl(matrixView).toString()}>View {model ? 'this model' : 'this benchmark'} in the matrix →</a> <a className="entity-matrix-link" href={staticPageHref(route)}>Permanent reference page</a></header>
    <dl className="entity-facts">{model ? <><div><dt>Access</dt><dd>{model.access_state ?? 'Unknown'}</dd></div><div><dt>Weights</dt><dd>{model.weights_state ?? 'Unknown'}</dd></div><div><dt>Modalities</dt><dd>{model.modalities?.join(', ') || 'Unknown'}</dd></div></> : <><div><dt>Metric</dt><dd>{benchmark!.metric_name} ({benchmark!.unit})</dd></div><div><dt>Direction</dt><dd>{benchmark!.direction} is better</dd></div><div><dt>Subset / split</dt><dd>{[benchmark!.subset, benchmark!.split].filter(Boolean).join(' · ') || 'Not specified'}</dd></div></>}<div><dt>Published observations</dt><dd>{records.length}</dd></div>{model && <><div><dt>Benchmark variants</dt><dd>{new Set(records.map(record => record.benchmark_id)).size}</dd></div><div><dt>Configurations with results</dt><dd>{publishedConfigurationIds.length}</dd></div></>}</dl>
    {benchmark?.documentation_url && <a className="entity-documentation" href={benchmark.documentation_url} target="_blank" rel="noreferrer">Official benchmark documentation <ExternalLink size={14}/></a>}
    <section aria-labelledby="entity-scores"><div className="entity-section-heading"><h2 id="entity-scores">Scores</h2><Input aria-label="Search scores" type="search" placeholder={model ? 'Find a benchmark…' : 'Find a model…'} value={query} onChange={event => { setQuery(event.target.value); setPage(0); }}/></div><p className="entity-note">Each published observation keeps its exact configuration and source. The matrix normally shows one configuration per model and only the selected benchmarks. The link above includes every configuration and benchmark shown here. Scores use their published units, not a shared percentage scale.</p>
      <div className="entity-scores">{matching.slice(currentPage * 25, (currentPage + 1) * 25).map(record => { const config = configs.get(record.configuration_id); const release = models.get(config?.model_id ?? ''); const metric = benchmarks.get(record.benchmark_id); const source = sources.get(record.source_id); const series = data.details.series.find(item => item.id === record.series_id); return <article className="entity-score" key={record.id}>
        <div className="entity-score-title"><a href={entityHref(model ? 'benchmarks' : 'models', model ? record.benchmark_id : config?.model_id ?? '')}>{model ? metric?.name : <ModelIdentity name={release?.name ?? 'Unknown model'} labId={release?.lab_ids[0]} labName={data.catalog.labs.find(lab => lab.id === release?.lab_ids[0])?.name}/>}</a><strong>{detailScore(record.value)} <small>{record.unit}</small></strong></div>
        <p className="entity-metric">{metric?.metric_name} · {metric?.direction === 'lower' ? 'Lower' : 'Higher'} is better{metric?.subset ? ` · ${metric.subset}` : ''}</p>{scoreScaleNote(record.unit) && <p className="entity-note">{scoreScaleNote(record.unit)}</p>}{disputed.has(record.id) && <p className="entity-disputed">Disputed result — conflicting evidence retained</p>}<p className="report-relationship">{record.reporting_relationship.replaceAll('_', ' ')}</p><p>{config?.reasoning_label ?? config?.mode ?? 'Unknown reasoning'}{model && ` · ${versionLabel(metric?.version)}`}</p>
        {source && <a className="entity-source-link" href={source.url} target="_blank" rel="noreferrer">{source.title} <ExternalLink size={12}/></a>}
        <details><summary>Evidence & evaluation setup</summary><dl><div><dt>Source value (full precision)</dt><dd>{String(record.value)} {record.unit}</dd></div><div><dt>Evaluator</dt><dd>{record.evaluator} · {record.reporting_relationship.replaceAll('_', ' ')}</dd></div><div><dt>Review status</dt><dd>{record.review_state ?? 'Not specified'}</dd></div><div><dt>Reported / evaluated</dt><dd>{record.reported_at ?? 'Unknown'} / {record.evaluated_at ?? 'Unknown'}</dd></div><div><dt>Source locator</dt><dd>{record.locator || 'Not specified'}</dd></div><div><dt>Protocol</dt><dd>{series?.protocol ?? 'Not specified'} · {series?.comparability_status ?? 'Comparability unknown'}</dd></div>{Object.entries(record.setup ?? {}).map(([key, value]) => <div key={key}><dt>{key.replaceAll('_', ' ')}</dt><dd>{typeof value === 'string' ? value : JSON.stringify(value)}</dd></div>)}</dl></details>
      </article>; })}</div>{matching.length === 0 && <p>{records.length ? 'No scores match your search.' : 'No published scores are available for this entry in the current snapshot.'}</p>}
      {pages > 1 && <nav className="entity-pagination" aria-label="Score pages"><Button variant="outline" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>Previous</Button><span>{currentPage + 1} / {pages}</span><Button variant="outline" disabled={currentPage + 1 === pages} onClick={() => setPage(currentPage + 1)}>Next</Button></nav>}
    </section>
    {model && <details className="entity-metadata"><summary>Model metadata & serving routes</summary><dl className="entity-facts"><div><dt>Version</dt><dd>{model.version ?? 'Not specified'}</dd></div><div><dt>Developer headquarters</dt><dd>{labs.flatMap(lab => lab.hq_country_codes ?? []).join(', ') || 'Unknown'}</dd></div><div><dt>Configurations</dt><dd>{data.catalog.configurations.filter(config => config.model_id === model.id).map(config => config.reasoning_label ?? config.mode ?? 'Unknown').join(' · ')}</dd></div></dl><h3>Size claims</h3>{data.details.metadata_claims.filter(claim => claim.entity_id === model.id && claim.field.includes('parameter')).map(claim => <p key={claim.id}>{claim.field}: {JSON.stringify(claim.value)} {claim.unit} · {claim.basis.replaceAll('_', ' ')} · {claim.confidence_rationale}</p>)}<p>Only recorded claims are shown; an absent size is unknown.</p><h3>Serving routes</h3>{data.market.routes.filter(route => route.model_id === model.id).map(route => {
      const prices = priceEvidence.filter(price => price.route_id === route.id);
      const performance = (data.market.performance ?? []).filter(item => item.route_id === route.id);
      const groups = [...new Map(performance.map(item => [`${item.metric}:${item.workload ?? 'all workloads'}`, item.workload])).entries()];
      const listedPrice = prices.find(price => price.available && priceFreshness(price, priceAsOf) === 'fresh');
      const medianLatency = performance.find(item => item.metric === 'latency' && item.percentile === 'p50' && item.workload == null);
      const medianThroughput = performance.find(item => item.metric === 'throughput' && item.percentile === 'p50' && item.workload == null);
      const latencyLabel = medianLatency ? medianLatency.normalization_basis === 'inferred_ms_scale' ? `≈${medianLatency.value.toLocaleString(undefined, { maximumFractionDigits: 2 })} s (unit inferred)` : `${medianLatency.value.toLocaleString(undefined, { maximumFractionDigits: 2 })} ${medianLatency.unit === 'source_reported' ? '(API-reported unit)' : 's'}` : 'unknown';
      const performanceCapturedAt = performance[0]?.observed_at;
      const performanceWindowSeconds = Math.max(0, ...performance.map(item => item.sample_window_seconds));
      const performanceStale = !!performanceCapturedAt && Date.now() - Date.parse(performanceCapturedAt) > performanceWindowSeconds * 1000;
      return <details className="entity-route" key={route.id}><summary><strong>{route.provider}</strong> · {route.routing_variant ?? 'Provider variant unknown'} · {route.availability} · In {listedPrice?.input_price ?? 'unknown'} / out {listedPrice?.output_price ?? 'unknown'} {listedPrice?.currency ?? 'USD'} per 1M · p50 latency {latencyLabel} · p50 throughput {medianThroughput ? `${medianThroughput.value.toLocaleString()} tokens/s` : 'unknown'}{performanceCapturedAt ? ` · metrics ${compactAgeLabel(performanceCapturedAt)}${performanceStale ? ' · stale' : ''}` : ''}</summary><div>
        <p>{route.quantization ?? 'Quantization unknown'}</p>
        {prices.map(price => { const discountFraction = price.discount_fraction == null ? undefined : Number(price.discount_fraction); return <div key={price.id}><p>Input {price.input_price ?? 'unknown'} / output {price.output_price ?? 'unknown'} {price.price_unit}{discountFraction != null && discountFraction > 0 ? ` after ${(discountFraction * 100).toLocaleString()}% endpoint discount` : ''} · {priceFreshness(price, priceAsOf) === 'stale' ? 'Last-known quote · ' : ''}observed {new Date(price.observed_at).toLocaleString()} · <a href={sources.get(price.source_id)?.url} target="_blank" rel="noreferrer">Source</a></p>
          <p>Cache read {price.cache_read_price ?? 'unknown'} · standard cache write {price.cache_write_price ?? 'unknown'} {price.price_unit}{price.cache_write_1h_price != null ? ` · 1-hour cache write ${price.cache_write_1h_price} ${price.price_unit}` : ''}</p>
          {(price.additional_charges ?? []).map(charge => <p key={charge.name}>{charge.name.replaceAll('_', ' ')}: {charge.amount} {charge.unit === 'source_reported_unit' ? 'USD (billing unit not specified by the API)' : charge.unit}</p>)}
          {(price.restrictions ?? []).map((restriction, index) => <p key={`${price.id}-restriction-${index}`}>{restriction}</p>)}
        </div>; })}
        {performance.length > 0 && <><h4>Observed endpoint performance</h4><p>OpenRouter source snapshot; each metric covers the preceding 30 minutes when collected. Snapshot age is measured from collection time, and values may be stale after that window. The endpoint API does not document latency units. A generic OpenRouter client formatter converts millisecond-scale latency values to seconds, but its use with this specific endpoint field is unconfirmed. We estimate seconds from the current endpoint values' scale and retain the original API value beside each estimate. OpenRouter describes page latency as total round-trip time, while its reasoning-model update describes latency as time to the first reasoning token; the reported metric's event therefore may vary by model. Throughput is tokens per second; on reasoning models it includes reasoning and output tokens.</p>
          {groups.map(([key, workload]) => { const values = performance.filter(item => `${item.metric}:${item.workload ?? 'all workloads'}` === key); const observed = values[0].observed_at; const stale = Date.now() - Date.parse(observed) > Math.max(...values.map(item => item.sample_window_seconds)) * 1000; return <div key={key}><strong>{values[0].metric.replaceAll('_', ' ')} · {workload ?? 'all workloads'}</strong><dl>{values.sort((a, b) => a.percentile.localeCompare(b.percentile)).map(item => <div key={item.id}><dt>{item.percentile}</dt><dd>{item.value.toLocaleString(undefined, { maximumFractionDigits: 3 })} {item.unit === 'tokens_per_second' ? 'tokens/s' : item.normalization_basis === 'inferred_ms_scale' ? 's (unit inferred)' : item.unit === 'source_reported' ? '(API-reported unit)' : 's'}{item.source_value != null ? ` · source ${item.source_value} ${item.source_unit === 'source_reported' ? '(API-reported unit)' : item.source_unit ?? ''}` : ''}</dd></div>)}</dl><p>Collected {new Date(observed).toLocaleString()} ({ageLabel(observed)}){stale ? ' · stale: snapshot is older than its 30-minute sample window' : ''}{values.some(item => item.sample_count != null) ? ` · ${values.find(item => item.sample_count != null)?.sample_count} requests in workload sample` : ''} · <a href={sources.get(values[0].source_id)?.url} target="_blank" rel="noreferrer">Source</a></p></div>; })}
        </>}
        {performance.length === 0 && <p>No endpoint performance observations are published.</p>}
      </div></details>;
    })}</details>}
    <section className="entity-sources"><h2>Sources</h2>{sourceIds.length === 0 ? <p>No source records are attached.</p> : <ul>{sourceIds.map(id => { const source = sources.get(id); return source && <li key={id}><a href={source.url} target="_blank" rel="noreferrer">{source.title} <ExternalLink size={12}/></a><small>{source.publisher}{source.attribution ? ` · ${source.attribution}` : ''}</small></li>; })}</ul>}</section>
    <footer className="entity-footer">Snapshot {data.manifest.snapshot_id} · <a href={routeHref("/")}>Back to comparison matrix</a></footer>
  </>;
}

function scoreScaleNote(unit: string): string | null {
  if (unit === 'Arena rating points' || unit === 'Elo') return 'Rating points, not a percentage; values can exceed 100.';
  if (unit === 'IPS score') return 'Signed IPS score on the source scale, not a percentage; negative values are valid.';
  if (unit === 'fraction') return 'Fraction on a 0–1 scale: 0.80 means 80%.';
  if (unit === 'source score') return 'Source-defined score; no percentage conversion has been assumed. See the linked source for its scale.';
  if (unit === 'points') return 'Index points on this benchmark’s scale; values may be negative.';
  return null;
}
