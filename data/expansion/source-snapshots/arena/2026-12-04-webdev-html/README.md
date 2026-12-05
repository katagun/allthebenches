# WebDev Arena HTML, December 4, 2026

This batch selects the eight highest-ranked December 4 HTML candidates with the same exact Arena label, explicitly reported reasoning effort, and catalog configuration in the reviewed December 2 HTML snapshot. The December 4 HTML slice has a distinct benchmark and evaluation series. It reuses the pinned WebDev partition already referenced by the December 4 Overall snapshot. Seven mappings for that source are already reviewed, and the batch adds the mapping for Muse Spark 1.3 (Max). [Pinned proposal candidate](https://github.com/katagun/allthebenches/blob/f85ce89cc3d1a396c378cf0596d37d9044f6cf16/data/automation/arena/candidate.json)

- [Candidate](candidate.json) preserves Arena’s rating points, published bounds, variance, vote counts, and ranks. The source card leaves the rating intervals’ confidence level unspecified. The [review report](report.json) records both zero-based Parquet row indices, the exact configuration and mapping, and the prior reviewed observation for each score.
- Fresh downloads of the December 4 and December 2 Parquet files matched the archived bytes and both pinned revision trees’ LFS hashes and byte lengths. The report records the hashes and archive locations. [December 4 capture manifest](../2026-12-04-webdev-overall/captures.json) · [December 2 capture manifest](../2026-11-19-to-12-03/captures.json)
- The December 4 capture manifest includes the dataset API response, the revision tree, the original Parquet and the dataset card. The dataset is by Arena (`lmarena-ai`) under CC BY 4.0. The raw captures preserve Arena’s bytes. The fragment extracts eight HTML rows and attaches their local model configurations. [Pinned dataset card](https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset/blob/64c90b10290ee75663109b4d4e5cecea5b1c0fed/README.md) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)

Replay the promotion gate from the repository root against a temporary copy of the reviewed catalog.

```sh
batch=data/expansion/source-snapshots/arena/2026-12-04-webdev-html
arena_review=$(mktemp -d)
arena_base=$(jq -r .catalog_base_commit "$batch/report.json")
arena_sha=$(jq -r .candidate_sha256 "$batch/report.json")
git show "$arena_base:data/curated/dataset.json" > "$arena_review/dataset.json"
uv run --frozen --group collectors python -m pipeline.promote_candidate "$batch" \
  --dataset "$arena_review/dataset.json" --approve-sha256 "$arena_sha"
```
