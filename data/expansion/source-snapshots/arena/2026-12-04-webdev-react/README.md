# WebDev Arena React, December 4, 2026

The batch selects the highest-ranked December 4 React candidates for eight distinct releases with the same Arena label, explicitly reported reasoning effort, and catalog configuration in the reviewed December 2 React snapshot. The December 4 React slice has its own benchmark and evaluation series. The batch reuses the pinned December 4 WebDev Parquet source and all eight existing source mappings. [Pinned proposal candidate](https://github.com/katagun/allthebenches/blob/a0c27bf7c016eb587b3c36a2e85fc861fec23007/data/automation/arena/candidate.json)

- [Candidate](candidate.json) preserves the published rating points, bounds, variance, vote counts, and ranks. The source card leaves the rating intervals’ confidence level unspecified. The [review report](report.json) records the exact configurations, reused mappings, zero-based Parquet row indices for both dates, and prior reviewed observations.
- Fresh downloads of both Parquet files matched the archived bytes and the LFS hashes and byte lengths in their pinned revision trees. The December 4 manifest also covers the dataset API response and card. The report records each archive location and manifest hash. [December 4 capture manifest](../2026-12-04-webdev-overall/captures.json) · [December 2 capture manifest](../2026-11-19-to-12-03/captures.json)
- Arena (`lmarena-ai`) publishes the dataset under CC BY 4.0. The archive preserves Arena’s bytes. The candidate extracts eight React rows and attaches existing local configurations. [Pinned dataset card](https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset/blob/64c90b10290ee75663109b4d4e5cecea5b1c0fed/README.md) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)

Replay the promotion gate from the repository root against a temporary copy of the reviewed catalog.

```sh
batch=data/expansion/source-snapshots/arena/2026-12-04-webdev-react
arena_review=$(mktemp -d)
arena_base=$(jq -r .catalog_base_commit "$batch/report.json")
arena_sha=$(jq -r .candidate_sha256 "$batch/report.json")
git show "$arena_base:data/curated/dataset.json" > "$arena_review/dataset.json"
uv run --frozen --group collectors python -m pipeline.promote_candidate "$batch" \
  --dataset "$arena_review/dataset.json" --approve-sha256 "$arena_sha"
```
