import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { leaderboardSnapshot, type LeaderboardGroup } from '../data/leaderboardGroups';
import type { BenchmarkVariant } from '../generated/dataset';
import { Button } from './ui/button';
import { TableCell, TableRow } from './ui/table';

const RESULTS_PER_PAGE = 24;

export type LeaderboardRowDisplay = {
  groupId: LeaderboardGroup['leaderboard']['id'];
  label?: string;
  variantLabel?: string;
  disclosure?: ReactNode;
};

export function LeaderboardGroupRows({ group, expanded, onExpand, configurationCount, renderBenchmark }: {
  group: LeaderboardGroup;
  expanded: boolean;
  onExpand: (expanded: boolean) => void;
  configurationCount: number;
  renderBenchmark: (benchmark: BenchmarkVariant, display?: LeaderboardRowDisplay) => ReactNode;
}) {
  const [page, setPage] = useState(0);
  const { leaderboard, overall, slices } = group;
  const keepBenchmarkHeading = !leaderboard.prefix;
  const lastPage = Math.ceil(slices.length / RESULTS_PER_PAGE) - 1;
  const safePage = Math.min(page, lastPage);
  const start = safePage * RESULTS_PER_PAGE;
  const end = Math.min(start + RESULTS_PER_PAGE, slices.length);
  function variantLabel(benchmark: BenchmarkVariant, isOverall = false) {
    const source = 'variantSources' in leaderboard ? leaderboard.variantSources[benchmark.id] : undefined;
    if (source) return [source, benchmark.subset].filter(Boolean).join(' · ');
    const generation = leaderboard.id === 'livebench' ? benchmark.version.match(/\bV\d+\b/)?.[0] : undefined;
    return [isOverall && 'Overall', leaderboard.id === 'agent' && benchmark.unit, generation, leaderboardSnapshot(benchmark)]
      .filter(Boolean).join(' · ') || undefined;
  }

  const disclosure = <Button
    className="leaderboard-disclosure" variant="ghost" size="icon" aria-expanded={expanded}
    aria-label={`${expanded ? 'Collapse' : 'Expand'} ${leaderboard.name} results`}
    onClick={() => { onExpand(!expanded); setPage(0); }}>
    {expanded ? <ChevronDown/> : <ChevronRight/>}
  </Button>;

  return <>
    {overall ? renderBenchmark(overall, {
      groupId: leaderboard.id, label: keepBenchmarkHeading ? undefined : leaderboard.name,
      variantLabel: keepBenchmarkHeading ? undefined : variantLabel(overall, true), disclosure,
    }) : <TableRow>
      <TableCell className="sticky-model-cell"><div className="leaderboard-heading">{disclosure}<span>{leaderboard.name}</span></div></TableCell>
      <TableCell colSpan={configurationCount}/>
    </TableRow>}
    {expanded && <>
      {lastPage > 0 && <TableRow>
        <TableCell className="sticky-model-cell">
          <nav className="leaderboard-pagination" aria-label={`${leaderboard.name} result pages`}>
            <Button size="icon" variant="ghost" disabled={safePage === 0}
              aria-label={`Previous ${leaderboard.name} results`} onClick={() => setPage(safePage - 1)}><ChevronLeft/></Button>
            <span aria-live="polite">{start + 1}–{end} of {slices.length}</span>
            <Button size="icon" variant="ghost" disabled={safePage === lastPage}
              aria-label={`Next ${leaderboard.name} results`} onClick={() => setPage(safePage + 1)}><ChevronRight/></Button>
          </nav>
        </TableCell>
        <TableCell colSpan={configurationCount}/>
      </TableRow>}
      {slices.slice(start, end).map(benchmark => renderBenchmark(benchmark, {
        groupId: leaderboard.id, label: leaderboard.prefix && benchmark.name.replace(leaderboard.prefix, ''),
        variantLabel: variantLabel(benchmark),
      }))}
    </>}
  </>;
}
