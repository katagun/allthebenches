import { ArrowDown, ArrowDownUp, ArrowUp } from 'lucide-react';
import type { BenchmarkVariant } from '../generated/dataset';
import { routeHref } from '../state/stateRuntime';
import { HeaderTooltip } from './HeaderTooltip';

/** A linked name and a separate sort control, shared by both matrix orientations. */
export function BenchmarkHeading({ benchmark, scored, configurationCount, direction, onSort, label, variantLabel = benchmark.subset }: {
  benchmark: BenchmarkVariant;
  scored: number;
  configurationCount: number;
  direction: 'asc' | 'desc' | false;
  onSort: () => void;
  label?: string;
  variantLabel?: string | null;
}) {
  const version = benchmark.version !== 'unversioned-as-reported'
    && !benchmark.name.toLowerCase().includes(benchmark.version.toLowerCase()) ? benchmark.version : '';
  const details = [benchmark.name, version, benchmark.metric_name, benchmark.unit,
    `${benchmark.direction} is better`, benchmark.subset, benchmark.split,
    `${scored} of ${configurationCount} configurations on this page have a score`].filter(Boolean).join(' · ');
  return <HeaderTooltip text={details}><div className="benchmark-heading-compact">
    <div className="benchmark-heading-copy">
      <a className="benchmark-detail-link" href={routeHref(`/benchmarks/${encodeURIComponent(benchmark.id)}`)}>
        <span>{label ?? (benchmark.name + (version && version.length < 20 ? ` ${version}` : ''))}</span>
        {variantLabel && <small className="benchmark-variant-label">{variantLabel}</small>}
      </a>
      <small className="benchmark-coverage">{scored} of {configurationCount} scored</small>
    </div>
    <button className="benchmark-sort" aria-label={`Sort by ${benchmark.name}`}
      title={`Sort by ${benchmark.name} · ${benchmark.direction} is better`} onClick={onSort}>
      {direction === 'desc' ? <ArrowDown/> : direction === 'asc' ? <ArrowUp/> : <ArrowDownUp className="sort-idle"/>}
    </button>
  </div></HeaderTooltip>;
}
