# WebDev Arena webdev category, December 4, 2026

This batch covers the eight configurations shared by the reviewed December 4 WebDev Overall and React snapshots. Each has the same Arena label, explicitly reported effort, and catalog configuration in the reviewed December 2 `webdev` category. The December 4 `webdev` category has its own benchmark and evaluation series and reuses the pinned WebDev source and eight reviewed mappings. [Staged candidate](https://github.com/katagun/allthebenches/blob/667b8741b09650549add7e0e3929cbe8109a6899/data/automation/arena/candidate.json)

- The [candidate](candidate.json) retains the exact rating points, reported bounds, variance, vote counts, and ranks. Arena's data card leaves the rating intervals’ confidence level unspecified. The [review report](report.json) records zero-based Parquet row indices for both dates, configuration and mapping IDs, and the corresponding reviewed observations.
- Fresh downloads matched the archived Parquet files, pinned LFS checksums, and exact byte lengths. The review report binds both existing capture manifests and their source files by hash. [December 4 Parquet](https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset/blob/64c90b10290ee75663109b4d4e5cecea5b1c0fed/webdev/latest-00000-of-00001.parquet) · [December 2 Parquet](https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset/blob/c1520cf6165cc53004f972f7907790bb8d0d832e/webdev/latest-00000-of-00001.parquet)
- Arena publishes the data under CC BY 4.0. The capture manifests retain the original Parquet files and revision trees. The December 4 archive also holds the dataset API response and card. [December 4 manifest](../2026-12-04-webdev-overall/captures.json) · [December 2 manifest](../2026-11-19-to-12-03/captures.json) · [Pinned dataset card](https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset/blob/64c90b10290ee75663109b4d4e5cecea5b1c0fed/README.md)

Replay the promotion gate from the repository root against a temporary copy of the reviewed catalog.

```sh
batch=data/expansion/source-snapshots/arena/2026-12-04-webdev-category
arena_review=$(mktemp -d)
arena_base=$(jq -r .catalog_base_commit "$batch/report.json")
arena_sha=$(jq -r .candidate_sha256 "$batch/report.json")
git show "$arena_base:data/curated/dataset.json" > "$arena_review/dataset.json"
uv run --frozen --group collectors python -m pipeline.promote_candidate "$batch" \
  --dataset "$arena_review/dataset.json" --approve-sha256 "$arena_sha"
```
