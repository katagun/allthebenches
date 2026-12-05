import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { arenaSnapshot, type ArenaGroup } from '../data/arenaGroups';
import type { BenchmarkVariant } from '../generated/dataset';
import { Button } from './ui/button';
import { TableCell, TableRow } from './ui/table';

const RESULTS_PER_PAGE = 24;

export type ArenaRowDisplay = {
  groupId: ArenaGroup['leaderboard']['id'];
  label: string;
  variantLabel?: string;
  disclosure?: ReactNode;
};

export function ArenaGroupRows({ group, expanded, onExpand, configurationCount, renderBenchmark }: {
  group: ArenaGroup;
  expanded: boolean;
  onExpand: (expanded: boolean) => void;
  configurationCount: number;
  renderBenchmark: (benchmark: BenchmarkVariant, arena?: ArenaRowDisplay) => ReactNode;
}) {
  const [page, setPage] = useState(0);
  const { leaderboard, overall, slices } = group;
  const lastPage = Math.ceil(slices.length / RESULTS_PER_PAGE) - 1;
  const safePage = Math.min(page, lastPage);
  const start = safePage * RESULTS_PER_PAGE;
  const end = Math.min(start + RESULTS_PER_PAGE, slices.length);
  function variantLabel(benchmark: BenchmarkVariant, isOverall = false) {
    return [isOverall && 'Overall', leaderboard.id === 'agent' && benchmark.unit, arenaSnapshot(benchmark)]
      .filter(Boolean).join(' · ') || undefined;
  }

  const disclosure = <Button
    className="arena-disclosure" variant="ghost" size="icon" aria-expanded={expanded}
    aria-label={`${expanded ? 'Collapse' : 'Expand'} ${leaderboard.name} results`}
    onClick={() => { onExpand(!expanded); setPage(0); }}>
    {expanded ? <ChevronDown/> : <ChevronRight/>}
  </Button>;

  return <>
    {overall ? renderBenchmark(overall, {
      groupId: leaderboard.id, label: leaderboard.name,
      variantLabel: variantLabel(overall, true), disclosure,
    }) : <TableRow>
      <TableCell className="sticky-model-cell"><div className="arena-heading">{disclosure}<span>{leaderboard.name}</span></div></TableCell>
      <TableCell colSpan={configurationCount}/>
    </TableRow>}
    {expanded && <>
      {lastPage > 0 && <TableRow>
        <TableCell className="sticky-model-cell">
          <nav className="arena-pagination" aria-label={`${leaderboard.name} result pages`}>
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
        groupId: leaderboard.id, label: benchmark.name.replace(leaderboard.prefix, ''), variantLabel: variantLabel(benchmark),
      }))}
    </>}
  </>;
}
