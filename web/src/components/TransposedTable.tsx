import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { BenchmarkHeading } from './BenchmarkHeading';
import { useEffect, useMemo, useRef, useState, type ReactNode, type CSSProperties } from 'react';
import type { BenchmarkVariant } from '../generated/dataset';
import type { DisplayRow } from '../data/selectors';
import { hasResultOnBenchmarks } from '../data/selectors';
import { benchmarkScoreSummary, hasComparablePair, type BenchmarkScoreSummary } from '../data/heatmap';
import { groupTextArenaResults, textArenaSnapshot } from '../data/textArena';
import type { AppData } from '../data/snapshots';
import { Button } from './ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from './ui/table';
import { COMPACT_MODEL_WIDTH, BENCHMARK_LABEL_WIDTH } from '../data/useColumnCapacity';

const ARENA_RESULTS_PER_PAGE = 24;

type Props = {
  rows: DisplayRow[]; benchmarks: BenchmarkVariant[]; capacity: number; hideEmpty: boolean; requireComparableScores: boolean;
  groupTextArena: boolean; comparableScoresFirst: boolean; data: AppData; saturationStates: string[];
  marketIds: string[]; renderModel: (id: string) => ReactNode;
  renderScore: (row: DisplayRow, benchmark: BenchmarkVariant, summary: BenchmarkScoreSummary) => ReactNode;
  renderMarket: (id: string, metric: string) => ReactNode;
  sort: { id: string; direction: 'asc' | 'desc' } | null;
  onSort: (benchmark: BenchmarkVariant) => void;
};

export function TransposedTable({ rows, benchmarks, capacity, hideEmpty, requireComparableScores, groupTextArena, comparableScoresFirst, data, saturationStates, marketIds, renderModel, renderScore, renderMarket, onSort, sort }: Props) {
  const [modelPage, setModelPage] = useState(0);
  const [metricPage, setMetricPage] = useState(0);
  const [arenaExpanded, setArenaExpanded] = useState<boolean | null>(null);
  const [arenaPage, setArenaPage] = useState(0);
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
  const { arena, entries } = useMemo(() => {
    const group = groupTextArena ? groupTextArenaResults(metrics) : null;
    if (!group) return { arena: null, entries: metrics };
    const childIds = new Set(group.slices.map(benchmark => benchmark.id));
    return { arena: group, entries: metrics.filter(benchmark => benchmark === group.anchor || !childIds.has(benchmark.id)) };
  }, [metrics, groupTextArena]);
  useEffect(() => { setMetricPage(0); setArenaPage(0); }, [requireComparableScores, comparableScoresFirst]);
  const metricPages = Math.max(1, Math.ceil(entries.length / 50));
  const safeMetricPage = Math.min(metricPage, metricPages - 1);
  useEffect(() => {
    const scrollContainer = tableRef.current?.parentElement;
    if (scrollContainer) scrollContainer.scrollTop = 0;
  }, [safeModelPage, safeMetricPage, requireComparableScores, comparableScoresFirst]);
  const shownEntries = entries.slice(safeMetricPage * 50, (safeMetricPage + 1) * 50);
  const benchmarkPageLabel = `Benchmarks ${entries.length ? safeMetricPage * 50 + 1 : 0}–${Math.min((safeMetricPage + 1) * 50, entries.length)} of ${entries.length}`;
  const hiddenLabel = requireComparableScores ? ` · ${benchmarks.length - metrics.length} hidden` : hideEmpty ? ` · ${benchmarks.length - metrics.length} empty hidden` : '';
  const showArena = arenaExpanded ?? !arena?.overall;
  const arenaResultCount = arena?.slices.length ?? 0;
  const lastArenaPage = Math.max(0, Math.ceil(arenaResultCount / ARENA_RESULTS_PER_PAGE) - 1);
  const safeArenaPage = Math.min(arenaPage, lastArenaPage);
  const firstArenaResult = safeArenaPage * ARENA_RESULTS_PER_PAGE;
  const lastArenaResult = Math.min(firstArenaResult + ARENA_RESULTS_PER_PAGE, arenaResultCount);
  const arenaDisclosure = <Button
    className="text-arena-disclosure" variant="ghost" size="icon" aria-expanded={showArena}
    aria-label={showArena ? 'Collapse Text Arena results' : 'Expand Text Arena results'}
    onClick={() => { setArenaExpanded(!showArena); setArenaPage(0); }}>
    {showArena ? <ChevronDown/> : <ChevronRight/>}
  </Button>;

  function renderBenchmark(benchmark: BenchmarkVariant, arenaRole?: 'overall' | 'slice') {
    const summary = summaries.get(benchmark.id) ?? benchmarkScoreSummary(data, models, benchmark.id, saturationStates);
    const snapshot = arenaRole && textArenaSnapshot(benchmark);
    const label = arenaRole === 'overall' ? 'Text Arena' : arenaRole === 'slice'
      ? benchmark.name.replace(/^Text Arena (?:· )?|^Arena Text (?=Factuality)/, '')
      : undefined;
    const heading = <BenchmarkHeading
      benchmark={benchmark} scored={summary.scored} configurationCount={models.length}
      direction={sort?.id === benchmark.id ? sort.direction : false} onSort={() => onSort(benchmark)}
      label={label}
      variantLabel={arenaRole === 'overall' ? ['Overall', snapshot].filter(Boolean).join(' · ') : snapshot || undefined}
    />;
    return <TableRow key={benchmark.id} className={arenaRole === 'slice' ? 'text-arena-slice' : undefined}>
      <TableCell className="sticky-model-cell">
        {arenaRole === 'overall' ? <div className="text-arena-heading">{arenaDisclosure}{heading}</div> : heading}
      </TableCell>
      {models.map(row => <TableCell key={row.id}>{renderScore(row, benchmark, summary)}</TableCell>)}
    </TableRow>;
  }

  return <>
    <div className="transpose-pagination">
      <nav aria-label="Model column pages"><Button size="sm" variant="outline" disabled={safeModelPage === 0} onClick={() => { setModelPage(safeModelPage - 1); setMetricPage(0); setArenaPage(0); }} aria-label="Previous models"><span className="pagination-full">Previous models</span><span className="pagination-short" aria-hidden="true">←</span></Button><span>Models {rows.length ? safeModelPage * capacity + 1 : 0}–{Math.min((safeModelPage + 1) * capacity, rows.length)} of {rows.length}</span><Button size="sm" variant="outline" disabled={safeModelPage + 1 >= modelPages} onClick={() => { setModelPage(safeModelPage + 1); setMetricPage(0); setArenaPage(0); }} aria-label="Next models"><span className="pagination-full">Next models</span><span className="pagination-short" aria-hidden="true">→</span></Button></nav>
      <nav aria-label="Benchmark row pages" className={metricPages === 1 ? 'single-page' : undefined}><Button size="sm" variant="outline" disabled={safeMetricPage === 0} onClick={() => setMetricPage(safeMetricPage - 1)} aria-label="Previous benchmarks"><span className="pagination-full">Previous benchmarks</span><span className="pagination-short" aria-hidden="true">←</span></Button><span aria-live="polite">{benchmarkPageLabel}{hiddenLabel}</span><Button size="sm" variant="outline" disabled={safeMetricPage + 1 >= metricPages} onClick={() => setMetricPage(safeMetricPage + 1)} aria-label="Next benchmarks"><span className="pagination-full">Next benchmarks</span><span className="pagination-short" aria-hidden="true">→</span></Button></nav>
    </div>
    <Table ref={tableRef} containerClassName="transposed-scroll" className="benchmark-table transposed-table" aria-label="Benchmark results, benchmarks in rows" style={{ minWidth: BENCHMARK_LABEL_WIDTH + COMPACT_MODEL_WIDTH * models.length, '--mobile-columns': models.length } as CSSProperties}>
      <TableHeader><TableRow><TableHead className="sticky-model-head">Benchmark & metric</TableHead>{models.map(row => <TableHead key={row.id} aria-label={`${row.model.name}, ${row.configuration.reasoning_label ?? row.lab.name}`}>{renderModel(row.id)}</TableHead>)}</TableRow></TableHeader>
      <TableBody>{shownEntries.flatMap(benchmark => {
        if (!arena || benchmark !== arena.anchor) return renderBenchmark(benchmark);
        const parent = arena.overall ? renderBenchmark(arena.overall, 'overall') : (
          <TableRow key="text-arena-heading">
            <TableCell className="sticky-model-cell"><div className="text-arena-heading">{arenaDisclosure}<span>Text Arena</span></div></TableCell>
            <TableCell colSpan={models.length}/>
          </TableRow>
        );
        if (!showArena) return parent;
        return [
          parent,
          lastArenaPage > 0 && <TableRow key="text-arena-pagination">
            <TableCell className="sticky-model-cell">
              <nav className="text-arena-pagination" aria-label="Text Arena result pages">
                <Button size="icon" variant="ghost" disabled={firstArenaResult === 0}
                  aria-label="Previous Text Arena results" onClick={() => setArenaPage(safeArenaPage - 1)}><ChevronLeft/></Button>
                <span aria-live="polite">{firstArenaResult + 1}–{lastArenaResult} of {arenaResultCount}</span>
                <Button size="icon" variant="ghost" disabled={lastArenaResult === arenaResultCount}
                  aria-label="Next Text Arena results" onClick={() => setArenaPage(safeArenaPage + 1)}><ChevronRight/></Button>
              </nav>
            </TableCell>
            <TableCell colSpan={models.length}/>
          </TableRow>,
          ...arena.slices.slice(firstArenaResult, lastArenaResult).map(slice => renderBenchmark(slice, 'slice')),
        ];
      })}{marketIds.map(id => <TableRow key={id}><TableCell className="sticky-model-cell">{id === 'price' ? 'API price ranges by route' : 'OpenRouter public token volume'}</TableCell>{models.map(row => <TableCell key={row.id}>{renderMarket(row.id, id)}</TableCell>)}</TableRow>)}</TableBody>
    </Table>
    {!metrics.length && models.length > 0 && (!marketIds.length || (requireComparableScores && benchmarks.length > 0)) && <p className="empty-state">
      {requireComparableScores && benchmarks.length > 0
        ? 'No benchmarks on this model page have 2+ comparable scores. Try another model page or turn off “2+ comparable scores”.'
        : 'No benchmarks have results for the models on this page. Change model pages or turn off the empty-row filter.'}
    </p>}
  </>;
}
