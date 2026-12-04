import { readFileSync } from 'node:fs';
import { DEFAULT_VIEW, encodeViewState } from '../../src/state/viewState';

const october = JSON.parse(readFileSync(new URL('../../../data/presets/frontier_oct2026.json', import.meta.url), 'utf8')) as {
  id: string;
  benchmark_ids: string[];
};

export const octoberFrontierUrl = `./#/?v=${encodeViewState({
  ...DEFAULT_VIEW,
  presetId: october.id,
  visibleColumnIds: october.benchmark_ids,
})}`;
