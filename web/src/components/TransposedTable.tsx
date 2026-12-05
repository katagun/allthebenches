import { LeaderboardGroupRows, type LeaderboardRowDisplay } from './LeaderboardGroupRows';
import { BenchmarkHeading } from './BenchmarkHeading';
import { useEffect, useMemo, useRef, useState, type ReactNode, type CSSProperties } from 'react';
import type { BenchmarkVariant } from '../generated/dataset';
import type { DisplayRow } from '../data/selectors';
import { hasResultOnBenchmarks } from '../data/selectors';
import { benchmarkScoreSummary, hasComparablePair, type BenchmarkScoreSummary } from '../data/heatmap';
import { groupLeaderboardResults, type LeaderboardGroup } from '../data/leaderboardGroups';
import type { AppData } from '../data/snapshots';
import { Button } from './ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from './ui/table';
import { COMPACT_MODEL_WIDTH, BENCHMARK_LABEL_WIDTH } from '../data/useColumnCapacity';

type Props = {
  rows: DisplayRow[]; benchmarks: BenchmarkVariant[]; capacity: number; hideEmpty: boolean; requireComparableScores: boolean;
  groupLeaderboards: boolean; comparableScoresFirst: boolean; data: AppData; saturationStates: string[];
  marketIds: string[]; renderModel: (id: string) => ReactNode;
  renderScore: (row: DisplayRow, benchmark: BenchmarkVariant, summary: BenchmarkScoreSummary) => ReactNode;
  renderMarket: (id: string, metric: string) => ReactNode;
  sort: { id: string; direction: 'asc' | 'desc' } | null;
  onSort: (benchmark: BenchmarkVariant) => void;
};

export function TransposedTable({ rows, benchmarks, capacity, hideEmpty, requireComparableScores, groupLeaderboards, comparableScoresFirst, data, saturationStates, marketIds, renderModel, renderScore, renderMarket, onSort, sort }: Props) {
  const [modelPage, setModelPage] = useState(0);
  const [metricPage, setMetricPage] = useState(0);
  const [expandedLeaderboardGroups, setExpandedLeaderboardGroups] = useState<Partial<Record<LeaderboardGroup['leaderboard']['id'], boolean>>>({});
  const tableRef = useRef<HTMLTableElement>(null);
  const modelPages = Math.max(1, Math.ceil(rows.length / capacity));
  const safeModelPage = Math.min(modelPage, modelPages - 1);
  const models = useMemo(() => rows.slice(safeModelPage * capacity, (safeModelPage + 1) * capacity), [rows, safeModelPage, capacity]);
  const { metrics, summaries } = useMemo(() => {
    const summaries = new Map<string, BenchmarkScoreSummary>();
    const candidates = hideEmpty && !requireComparableScores
      ? benchmarks.filter(benchmark => models.some(row => hasResultOnBenchmarks(row, [benchmark.id])))
      : benchmarks;
    if (!comparableScoresFirst && !requireComparableScores) return { metrics: candidates, summaries };

    const ranked = candidates.flatMap(benchmark => {
      const summary = benchmarkScoreSummary(data, models, benchmark.id, saturationStates);
      let largestSeries = 0;
      for (const range of summary.ranges.values()) {
        if (hasComparablePair(range)) largestSeries = Math.max(largestSeries, range.count);
      }
      if (requireComparableScores && largestSeries === 0) return [];
      summaries.set(benchmark.id, summary);
      return [{ benchmark, largestSeries, scored: summary.scored }];
    });
    if (comparableScoresFirst) {
      ranked.sort((a, b) => b.largestSeries - a.largestSeries || b.scored - a.scored);
    }
    return { metrics: ranked.map(({ benchmark }) => benchmark), summaries };
  }, [benchmarks, models, hideEmpty, requireComparableScores, comparableScoresFirst, data, saturationStates]);
  const entries = useMemo(() => groupLeaderboards ? groupLeaderboardResults(metrics) : metrics, [metrics, groupLeaderboards]);
  useEffect(() => { setMetricPage(0); }, [requireComparableScores, comparableScoresFirst]);
  const metricPages = Math.max(1, Math.ceil(entries.length / 50));
  const safeMetricPage = Math.min(metricPage, metricPages - 1);
  useEffect(() => {
    const scrollContainer = tableRef.current?.parentElement;
    if (scrollContainer) scrollContainer.scrollTop = 0;
  }, [safeModelPage, safeMetricPage, requireComparableScores, comparableScoresFirst]);
  const shownEntries = entries.slice(safeMetricPage * 50, (safeMetricPage + 1) * 50);
  const benchmarkPageLabel = `Benchmarks ${entries.length ? safeMetricPage * 50 + 1 : 0}–${Math.min((safeMetricPage + 1) * 50, entries.length)} of ${entries.length}`;
  const hiddenLabel = requireComparableScores ? ` · ${benchmarks.length - metrics.length} hidden` : hideEmpty ? ` · ${benchmarks.length - metrics.length} empty hidden` : '';
  function renderBenchmark(benchmark: BenchmarkVariant, display?: LeaderboardRowDisplay) {
    const summary = summaries.get(benchmark.id) ?? benchmarkScoreSummary(data, models, benchmark.id, saturationStates);
    const heading = <BenchmarkHeading
      benchmark={benchmark} scored={summary.scored} configurationCount={models.length}
      direction={sort?.id === benchmark.id ? sort.direction : false} onSort={() => onSort(benchmark)}
      label={display?.label} variantLabel={display?.variantLabel}
    />;
    return <TableRow key={benchmark.id} className={display && !display.disclosure ? 'leaderboard-slice' : undefined} data-leaderboard-group={display?.groupId}>
      <TableCell className="sticky-model-cell">
        {display?.disclosure ? <div className="leaderboard-heading">{display.disclosure}{heading}</div> : heading}
      </TableCell>
      {models.map(row => <TableCell key={row.id}>{renderScore(row, benchmark, summary)}</TableCell>)}
    </TableRow>;
  }

  return <>
    <div className="transpose-pagination">
      <nav aria-label="Model column pages"><Button size="sm" variant="outline" disabled={safeModelPage === 0} onClick={() => { setModelPage(safeModelPage - 1); setMetricPage(0); }} aria-label="Previous models"><span className="pagination-full">Previous models</span><span className="pagination-short" aria-hidden="true">←</span></Button><span>Models {rows.length ? safeModelPage * capacity + 1 : 0}–{Math.min((safeModelPage + 1) * capacity, rows.length)} of {rows.length}</span><Button size="sm" variant="outline" disabled={safeModelPage + 1 >= modelPages} onClick={() => { setModelPage(safeModelPage + 1); setMetricPage(0); }} aria-label="Next models"><span className="pagination-full">Next models</span><span className="pagination-short" aria-hidden="true">→</span></Button></nav>
      <nav aria-label="Benchmark row pages" className={metricPages === 1 ? 'single-page' : undefined}><Button size="sm" variant="outline" disabled={safeMetricPage === 0} onClick={() => setMetricPage(safeMetricPage - 1)} aria-label="Previous benchmarks"><span className="pagination-full">Previous benchmarks</span><span className="pagination-short" aria-hidden="true">←</span></Button><span aria-live="polite">{benchmarkPageLabel}{hiddenLabel}</span><Button size="sm" variant="outline" disabled={safeMetricPage + 1 >= metricPages} onClick={() => setMetricPage(safeMetricPage + 1)} aria-label="Next benchmarks"><span className="pagination-full">Next benchmarks</span><span className="pagination-short" aria-hidden="true">→</span></Button></nav>
    </div>
    <Table ref={tableRef} containerClassName="transposed-scroll" className="benchmark-table transposed-table" aria-label="Benchmark results, benchmarks in rows" style={{ minWidth: BENCHMARK_LABEL_WIDTH + COMPACT_MODEL_WIDTH * models.length, '--mobile-columns': models.length } as CSSProperties}>
      <TableHeader><TableRow><TableHead className="sticky-model-head">Benchmark & metric</TableHead>{models.map(row => <TableHead key={row.id} aria-label={`${row.model.name}, ${row.configuration.reasoning_label ?? row.lab.name}`}>{renderModel(row.id)}</TableHead>)}</TableRow></TableHeader>
      <TableBody>{shownEntries.map(entry => {
        if (!('leaderboard' in entry)) return renderBenchmark(entry);
        const { id } = entry.leaderboard;
        return <LeaderboardGroupRows key={`leaderboard-${id}-${safeModelPage}-${requireComparableScores}-${comparableScoresFirst}`}
          group={entry} expanded={expandedLeaderboardGroups[id] ?? !entry.overall}
          onExpand={expanded => setExpandedLeaderboardGroups(previous => ({ ...previous, [id]: expanded }))}
          configurationCount={models.length} renderBenchmark={renderBenchmark}/>;
      })}{marketIds.map(id => <TableRow key={id}><TableCell className="sticky-model-cell">{id === 'price' ? 'API price ranges by route' : 'OpenRouter public token volume'}</TableCell>{models.map(row => <TableCell key={row.id}>{renderMarket(row.id, id)}</TableCell>)}</TableRow>)}</TableBody>
    </Table>
    {!metrics.length && models.length > 0 && (!marketIds.length || (requireComparableScores && benchmarks.length > 0)) && <p className="empty-state">
      {requireComparableScores && benchmarks.length > 0
        ? 'No benchmarks on this model page have 2+ comparable scores. Try another model page or turn off “2+ comparable scores”.'
        : 'No benchmarks have results for the models on this page. Change model pages or turn off the empty-row filter.'}
    </p>}
  </>;
}
