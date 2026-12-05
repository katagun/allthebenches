import type { BenchmarkVariant } from '../generated/dataset';

const arenaLeaderboards = [
  { id: 'text', name: 'Text Arena', originalOverallId: 'arena_text_overall_bt_20261015', prefix: /^(?:Text Arena (?:· )?|Arena Text (?=Factuality))/ },
  { id: 'vision', name: 'Vision Arena', originalOverallId: 'arena_vision_overall_bt_20261009', prefix: /^Vision Arena (?:· )?/ },
  { id: 'search', name: 'Search Arena', originalOverallId: 'arena_search_overall_bt_20261013', prefix: /^Search Arena (?:· )?/ },
  { id: 'webdev', name: 'WebDev Arena', originalOverallId: 'arena_webdev_overall_bt_20261016', prefix: /^Code Arena:? WebDev (?:· )?/ },
  { id: 'agent', name: 'Agent Arena', originalOverallId: 'arena_agent_net_improvement_20261016', legacyFamily: 'arena_agent_signals', prefix: /^Agent Arena / },
  { id: 'document', name: 'Document Arena', originalOverallId: undefined, prefix: /^Document Arena (?:· )?/ },
] as const;

const leaderboards = [
  ...arenaLeaderboards.map(leaderboard => ({
    ...leaderboard,
    memberFamily: new RegExp(`^arena_hf_${leaderboard.id}_`),
    overallFamily: new RegExp(`^arena_hf_${leaderboard.id}_overall$`),
    newestSlicesFirst: false,
  })),
  {
    id: 'livebench', name: 'LiveBench', originalOverallId: undefined, prefix: /^LiveBench V\d+ · /,
    memberFamily: /^livebench_v\d+_/, overallFamily: /^livebench_v\d+_overall$/, newestSlicesFirst: true,
  },
] as const;

type Leaderboard = (typeof leaderboards)[number];
export type LeaderboardGroup = {
  leaderboard: Leaderboard;
  overall?: BenchmarkVariant;
  slices: BenchmarkVariant[];
};

function leaderboardForBenchmark(benchmark: BenchmarkVariant) {
  return leaderboards.find(leaderboard => benchmark.id === leaderboard.originalOverallId
    || leaderboard.memberFamily.test(benchmark.family_id)
    || ('legacyFamily' in leaderboard && benchmark.family_id === leaderboard.legacyFamily));
}

export function benchmarkLeaderboardName(benchmark: BenchmarkVariant) {
  return leaderboardForBenchmark(benchmark)?.name;
}

export function leaderboardSnapshot(benchmark: BenchmarkVariant): string | undefined {
  return benchmark.version.match(/\b\d{4}-\d{2}-\d{2}\b/)?.[0];
}

function newestSnapshotFirst(a: BenchmarkVariant, b: BenchmarkVariant) {
  return (leaderboardSnapshot(b) ?? '').localeCompare(leaderboardSnapshot(a) ?? '');
}

/** Keep the benchmark order and use each leaderboard's latest eligible overall as its group's anchor. */
export function groupLeaderboardResults(benchmarks: BenchmarkVariant[]): (BenchmarkVariant | LeaderboardGroup)[] {
  const members = new Map<Leaderboard, BenchmarkVariant[]>();
  for (const benchmark of benchmarks) {
    const leaderboard = leaderboardForBenchmark(benchmark);
    if (!leaderboard) continue;
    const group = members.get(leaderboard);
    if (group) group.push(benchmark);
    else members.set(leaderboard, [benchmark]);
  }

  const anchors = new Map<string, LeaderboardGroup>();
  const groupedIds = new Set<string>();
  for (const [leaderboard, variants] of members) {
    const isOverallFamily = (benchmark: BenchmarkVariant) => leaderboard.overallFamily.test(benchmark.family_id);
    const overall = variants.filter(benchmark => benchmark.id === leaderboard.originalOverallId || isOverallFamily(benchmark))
      .sort((a, b) => newestSnapshotFirst(a, b) || Number(isOverallFamily(b)) - Number(isOverallFamily(a))).at(0);
    const slices = variants.filter(benchmark => benchmark !== overall);
    if (leaderboard.newestSlicesFirst) slices.sort(newestSnapshotFirst);
    if (!slices.length) continue;

    // A slice-only search or filter can use a heading where the first matching slice would have appeared.
    anchors.set((overall ?? slices[0]).id, { leaderboard, overall, slices });
    for (const variant of variants) groupedIds.add(variant.id);
  }

  return benchmarks.flatMap((benchmark): (BenchmarkVariant | LeaderboardGroup)[] => {
    const group = anchors.get(benchmark.id);
    if (group) return [group];
    return groupedIds.has(benchmark.id) ? [] : [benchmark];
  });
}
