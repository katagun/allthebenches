import type { BenchmarkVariant } from '../generated/dataset';

const overallFamilies = ['arena_text_preference', 'arena_hf_text_overall'];

export function textArenaSnapshot(benchmark: BenchmarkVariant): string | undefined {
  return benchmark.version.match(/\b\d{4}-\d{2}-\d{2}\b/)?.[0];
}

/** Preserve the individual Arena variants and use the latest selected overall snapshot as the group's score row. */
export function groupTextArenaResults(benchmarks: BenchmarkVariant[]) {
  const members = benchmarks.filter(benchmark =>
    overallFamilies.includes(benchmark.family_id) || benchmark.family_id.startsWith('arena_hf_text_'));
  const overall = members.filter(benchmark => overallFamilies.includes(benchmark.family_id))
    .sort((a, b) => (textArenaSnapshot(b) ?? '').localeCompare(textArenaSnapshot(a) ?? '')).at(0);
  const slices = members.filter(benchmark => benchmark !== overall);
  if (!slices.length) return null;

  // Filters can select only slices. Anchor their disclosure where the first matching slice would appear.
  return { anchor: overall ?? slices[0], overall, slices };
}
