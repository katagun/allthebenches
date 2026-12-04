# Arena Text Overall — November 22, 2026

This review selects eight scores from the [Arena proposal](https://github.com/katagun/allthebenches/pull/47) for seven releases with existing reviewed Text Arena identity mappings. The ratings, bounds, vote counts, and ranks come from the November 22 `overall` rows. The source reports these values in Bradley–Terry rating points and leaves the confidence level unstated. The benchmark and series identify the November snapshot.

The November partition has its own revision-specific source ID. The proposal used the October source ID for that partition, even though the pinned URL and file hash differ. The eight November observations reference the new source ID. Their October mappings retain the original source ID and match the same model and effort labels. The 142 conflicts in #47 remain staged for review.

## Evidence and attribution

- [captures.json](captures.json) records the original Hugging Face dataset API response, the trees for the November and October revisions, and the Text Parquet files from both. The [raw captures](raw/) use gzip with filenames derived from the SHA-256 of the decompressed bytes. Each pinned tree gives the SHA-256 and byte length for its Text partition.
- The [pinned dataset card](https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset/blob/c1520cf6165cc53004f972f7907790bb8d0d832e/README.md) records the fields and attribution. The raw captures include its original bytes. The leaderboard dataset is by Arena (`lmarena-ai`) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The captures preserve Arena's bytes. The candidate extracts the selected rows and maps them to local model configurations. [November Text partition](https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset/blob/c1520cf6165cc53004f972f7907790bb8d0d832e/text/latest-00000-of-00001.parquet)
- [report.json](report.json) records the source revision, file and candidate hashes, catalog base, and zero-based Parquet indices for both captures. Each receipt links the original proposal observation, the existing October mapping, and the promoted observation. [candidate.json](candidate.json) contains eight unchanged identity mappings and the eleven new entities checked by the promotion gate.

To replay the promotion gate against the reviewed catalog base, run the following from the repository root. The last command writes to a temporary copy of the base dataset.

```sh
batch=data/expansion/source-snapshots/arena/2026-11-22-text-overall
arena_review=$(mktemp -d)
arena_base=$(python3 -c 'import json, sys; print(json.load(open(sys.argv[1]))["catalog_base_commit"])' "$batch/report.json")
arena_sha=$(python3 -c 'import json, sys; print(json.load(open(sys.argv[1]))["candidate_sha256"])' "$batch/report.json")
git show "$arena_base:data/curated/dataset.json" > "$arena_review/dataset.json"
uv run --frozen --group collectors python -m pipeline.promote_candidate "$batch" \
  --dataset "$arena_review/dataset.json" --approve-sha256 "$arena_sha"
```
