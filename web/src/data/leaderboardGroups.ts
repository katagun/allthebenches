import type { BenchmarkVariant } from '../generated/dataset';

export const epochCapabilitiesIndexId = 'epoch_capabilities_index_20261205';

const arenaLeaderboards = [
  { id: 'text', name: 'Text Arena', overallId: 'arena_text_overall_bt_20261015', prefix: /^(?:Text Arena (?:· )?|Arena Text (?=Factuality))/ },
  { id: 'vision', name: 'Vision Arena', overallId: 'arena_vision_overall_bt_20261009', prefix: /^Vision Arena (?:· )?/ },
  { id: 'search', name: 'Search Arena', overallId: 'arena_search_overall_bt_20261013', prefix: /^Search Arena (?:· )?/ },
  { id: 'webdev', name: 'WebDev Arena', overallId: 'arena_webdev_overall_bt_20261016', prefix: /^Code Arena:? WebDev (?:· )?/ },
  { id: 'agent', name: 'Agent Arena', overallId: 'arena_agent_net_improvement_20261016', legacyFamily: 'arena_agent_signals', prefix: /^Agent Arena / },
  { id: 'document', name: 'Document Arena', overallId: undefined, prefix: /^Document Arena (?:· )?/ },
] as const;

const leaderboards = [
  {
    id: 'decisionbench', name: 'DecisionBench', overallId: 'decisionbench_overall', prefix: /^DecisionBench · /,
    memberFamily: /^decisionbench$/, overallFamily: undefined, newestSlicesFirst: false,
  },
  {
    id: 'swe-decide', name: 'SWE-Decide', overallId: 'swe_decide_overall', prefix: /^SWE-Decide · /,
    memberFamily: /^swe_decide$/, overallFamily: undefined, newestSlicesFirst: false,
  },
  ...arenaLeaderboards.map(leaderboard => ({
    ...leaderboard,
    memberFamily: new RegExp(`^arena_hf_${leaderboard.id}_`),
    overallFamily: new RegExp(`^arena_hf_${leaderboard.id}_overall$`),
    newestSlicesFirst: false,
  })),
  {
    id: 'livebench', name: 'LiveBench', overallId: undefined, prefix: /^LiveBench V\d+ · /,
    memberFamily: /^livebench_v\d+_/, overallFamily: /^livebench_v\d+_overall$/, newestSlicesFirst: true,
  },
  {
    id: 'terminal-bench', name: 'Terminal-Bench', overallId: 'terminal_bench_4', prefix: undefined,
    memberFamily: /^(?:terminal|terminal_bench|terminal_bench_\d+|terminal_bench_hard|vals_terminal_bench_science)$/,
    overallFamily: undefined, newestSlicesFirst: true, newestFirst: newestTerminalBenchVersionFirst,
    variantSources: {
      terminal_bench_21: 'Publisher reports',
      terminal_bench_41_savant: 'Subquadratic',
      terminal_science_savant: 'Subquadratic',
      spark_terminalbench_21: 'Meta evaluation',
      aa_terminal_hard: 'Artificial Analysis',
      vals_terminal_bench_science_unversioned_as_reported: 'Vals AI',
    } as Readonly<Record<string, string>>,
  },
  {
    id: 'swe-bench', name: 'SWE-bench', overallId: 'swe_bench_pro_v2_full', prefix: undefined,
    memberFamily: /^(?:swe_bench|vals_swe_bench_verified)$/,
    overallFamily: undefined, newestSlicesFirst: false,
    variantSources: {
      vals_swe_bench_verified_unversioned_as_reported: 'Vals AI',
      swe_pro_v2_flint: 'Recursive',
      swe_verified_flint: 'Recursive',
      swe_pro_v2_hard_solar: 'Upstage',
    } as Readonly<Record<string, string>>,
  },
  {
    id: 'vals', name: 'Vals', overallId: 'vals_index_v22', prefix: undefined,
    memberFamily: /^vals(?:_|$)/, overallFamily: undefined, newestSlicesFirst: false,
  },
  {
    id: 'artificial-analysis', name: 'Artificial Analysis', overallId: 'aa_intelligence_index_v432', prefix: undefined,
    memberFamily: undefined, memberOwner: /(?:^| \/ )Artificial Analysis(?: \/ |$)/,
    overallFamily: undefined, newestSlicesFirst: false,
  },
  {
    id: 'epoch-ai', name: 'Epoch AI', overallId: epochCapabilitiesIndexId, prefix: undefined,
    memberFamily: /^epoch_/, overallFamily: undefined, newestSlicesFirst: false,
  },
  {
    id: 'arc-prize', name: 'ARC Prize', overallId: undefined, prefix: undefined,
    memberFamily: /^arc_agi_\d+$/, overallFamily: undefined, overallVariant: /^arc_agi_(?:\d+_standard|[12]_semi_private)$/,
    newestSlicesFirst: true, newestFirst: newestArcGenerationFirst,
  },
] as const;

type Leaderboard = (typeof leaderboards)[number];
export type LeaderboardGroup = {
  leaderboard: Leaderboard;
  overall?: BenchmarkVariant;
  slices: BenchmarkVariant[];
};

function belongsToLeaderboard(benchmark: BenchmarkVariant, leaderboard: Leaderboard) {
  return benchmark.id === leaderboard.overallId
    || leaderboard.memberFamily?.test(benchmark.family_id)
    || ('memberOwner' in leaderboard && leaderboard.memberOwner.test(benchmark.owner ?? ''))
    || ('legacyFamily' in leaderboard && benchmark.family_id === leaderboard.legacyFamily);
}

/** Publisher searches can still find a result assigned to a more specific benchmark group. */
export function benchmarkLeaderboardNames(benchmark: BenchmarkVariant) {
  return leaderboards.filter(leaderboard => belongsToLeaderboard(benchmark, leaderboard)).map(leaderboard => leaderboard.name);
}

export function leaderboardSnapshot(benchmark: BenchmarkVariant): string | undefined {
  return benchmark.version.match(/\b\d{4}-\d{2}-\d{2}\b/)?.[0];
}

function newestSnapshotFirst(a: BenchmarkVariant, b: BenchmarkVariant) {
  return (leaderboardSnapshot(b) ?? '').localeCompare(leaderboardSnapshot(a) ?? '');
}

function newestArcGenerationFirst(a: BenchmarkVariant, b: BenchmarkVariant) {
  const generation = (benchmark: BenchmarkVariant) => Number(benchmark.family_id.slice('arc_agi_'.length));
  return generation(b) - generation(a);
}

function newestTerminalBenchVersionFirst(a: BenchmarkVariant, b: BenchmarkVariant) {
  const version = (benchmark: BenchmarkVariant) => Number(benchmark.version) || 0;
  return version(b) - version(a);
}

/** Keep the benchmark order and use each group's designated result as its anchor. */
export function groupLeaderboardResults(benchmarks: BenchmarkVariant[]): (BenchmarkVariant | LeaderboardGroup)[] {
  const members = new Map<Leaderboard, BenchmarkVariant[]>();
  for (const benchmark of benchmarks) {
    // A benchmark-family group takes priority over a publisher group.
    const leaderboard = leaderboards.find(group => belongsToLeaderboard(benchmark, group));
    if (!leaderboard) continue;
    const group = members.get(leaderboard);
    if (group) group.push(benchmark);
    else members.set(leaderboard, [benchmark]);
  }

  const anchors = new Map<string, LeaderboardGroup>();
  const groupedIds = new Set<string>();
  for (const [leaderboard, variants] of members) {
    const isOverallFamily = (benchmark: BenchmarkVariant) => leaderboard.overallFamily?.test(benchmark.family_id) ?? false;
    const newestFirst = 'newestFirst' in leaderboard ? leaderboard.newestFirst : newestSnapshotFirst;
    const overall = variants.filter(benchmark => benchmark.id === leaderboard.overallId || isOverallFamily(benchmark)
      || ('overallVariant' in leaderboard && leaderboard.overallVariant.test(benchmark.id)))
      .sort((a, b) => newestFirst(a, b) || Number(isOverallFamily(b)) - Number(isOverallFamily(a))).at(0);
    const slices = variants.filter(benchmark => benchmark !== overall);
    if (leaderboard.newestSlicesFirst) slices.sort(newestFirst);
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
