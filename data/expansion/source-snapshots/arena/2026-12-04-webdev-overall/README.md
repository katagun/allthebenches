# WebDev Arena Overall, December 4, 2026

The batch contains the eight highest-ranked December 4 Overall candidates with explicitly reported reasoning effort and the same exact Arena label, effort, and local configuration in the reviewed December 2 WebDev Overall snapshot. The December 4 ratings, bounds, variance, vote counts, and ranks come directly from Arena. The source card leaves the rating intervals’ confidence level unspecified. Each date has its own benchmark and evaluation series. The other 738 candidates stay staged for review. [Pinned proposal candidate](https://github.com/katagun/allthebenches/blob/c4da841e9ab9e63b9b4cc58a55812c699ca30ac7/data/automation/arena/candidate.json)

- [Report and row receipts](report.json) record both zero-based Parquet row indices, the prior reviewed observation ID, the exact configuration, and the mapping added for the December 4 source. [Approved fragment](candidate.json)
- [Capture manifest](captures.json) records the dataset API response, immutable revision tree, WebDev Parquet partition, and dataset card. The compressed files in [raw](raw/) are named by the SHA-256 of their decompressed bytes. The newly downloaded December 4 Parquet matched the staged capture and the revision tree’s LFS hash and byte length. [December 4 partition](https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset/blob/64c90b10290ee75663109b4d4e5cecea5b1c0fed/webdev/latest-00000-of-00001.parquet)
- The December 2 WebDev Parquet and revision tree are already in the repository. Their hashes and the pinned upstream URL identify the original evidence used to verify the eight configuration mappings. [Prior capture manifest](../2026-11-19-to-12-03/captures.json) · [December 2 partition](https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset/blob/c1520cf6165cc53004f972f7907790bb8d0d832e/webdev/latest-00000-of-00001.parquet)
- The source dataset is by Arena (`lmarena-ai`) under CC BY 4.0. The raw archive preserves Arena’s bytes. The fragment extracts eight rows and attaches local model configurations. [Pinned dataset card](https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset/blob/64c90b10290ee75663109b4d4e5cecea5b1c0fed/README.md) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)

Replay the promotion gate from the repository root against a temporary copy of the reviewed base catalog.

```sh
batch=data/expansion/source-snapshots/arena/2026-12-04-webdev-overall
arena_review=$(mktemp -d)
arena_base=$(python3 -c 'import json, sys; print(json.load(open(sys.argv[1]))["catalog_base_commit"])' "$batch/report.json")
arena_sha=$(python3 -c 'import json, sys; print(json.load(open(sys.argv[1]))["candidate_sha256"])' "$batch/report.json")
git show "$arena_base:data/curated/dataset.json" > "$arena_review/dataset.json"
uv run --frozen --group collectors python -m pipeline.promote_candidate "$batch" \
  --dataset "$arena_review/dataset.json" --approve-sha256 "$arena_sha"
```
