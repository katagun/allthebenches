import { comparableScoreSeries, exactScore, type DisplayRow } from './selectors';
import type { AppData } from './snapshots';

type ScoreRange = { count: number; min: number; max: number };
export type BenchmarkScoreSummary = { scored: number; ranges: ReadonlyMap<string, ScoreRange> };

/** Count every displayed score and track extrema inside each comparable series. */
export function summarizeScores(
  rows: readonly DisplayRow[],
  score: (row: DisplayRow) => number | null,
  seriesId: (row: DisplayRow) => string | undefined,
): BenchmarkScoreSummary {
  const ranges = new Map<string, ScoreRange>();
  let scored = 0;
  for (const row of rows) {
    const value = score(row);
    if (value === null || !Number.isFinite(value)) continue;
    scored++;
    const id = seriesId(row);
    if (!id) continue;
    const range = ranges.get(id);
    ranges.set(id, range
      ? { count: range.count + 1, min: Math.min(range.min, value), max: Math.max(range.max, value) }
      : { count: 1, min: value, max: value });
  }
  return { scored, ranges };
}

export function benchmarkScoreSummary(data: AppData, rows: readonly DisplayRow[], benchmarkId: string, saturationStates: string[]): BenchmarkScoreSummary {
  return summarizeScores(rows, row => exactScore(data, row, benchmarkId, saturationStates), row => comparableScoreSeries(data, row, benchmarkId, saturationStates)?.id);
}

export function hasComparablePair(range: ScoreRange | undefined): range is ScoreRange {
  return range !== undefined && range.count >= 2;
}

/** Pale amber → pale teal, independently normalized within each comparable series. */
export function scoreColor(value: number, range: ScoreRange | undefined, direction: string): string | undefined {
  if (!hasComparablePair(range) || !Number.isFinite(value)) return undefined;
  const position = range.min === range.max ? 0.5 : Math.max(0, Math.min(1, (value - range.min) / (range.max - range.min)));
  const quality = direction === 'lower' ? 1 - position : position;
  const low = [250, 231, 206], high = [187, 225, 211];
  return `rgb(${low.map((channel, i) => Math.round(channel + (high[i] - channel) * quality)).join(', ')})`;
}

export function isBestScore(value: number, range: ScoreRange | undefined, direction: string): boolean {
  return hasComparablePair(range) && Number.isFinite(value) && value === (direction === 'lower' ? range.min : range.max);
}
