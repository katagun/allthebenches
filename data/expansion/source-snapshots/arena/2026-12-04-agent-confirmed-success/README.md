# Agent Arena Confirmed Success, December 4, 2026

The batch selects the highest-ranked December 4 Confirmed Success IPS scores for eight distinct releases with an exact Arena label, explicitly reported effort, and catalog configuration match in the reviewed December 3 IPS snapshot. The December 4 snapshot has its own benchmark and evaluation series. The December 3 IPS and historical percentage records retain their series and units. [Pinned proposal candidate](https://github.com/katagun/allthebenches/blob/629f90ae63474b52b299a42dddca10ab6befada2/data/automation/arena/candidate.json)

- [Candidate](candidate.json) preserves the signed IPS estimates, published 95% intervals, observation counts, session counts, and ranks. The [review report](report.json) records the zero-based Parquet row indices for both dates, exact model configurations, and prior reviewed observations.
- [Capture manifest](captures.json) and [raw capture](raw/) preserve Arena’s original December 4 Parquet. Fresh downloads of both Parquet files matched the archived bytes and the published LFS hashes and byte lengths. [December 4 partition](https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset/blob/64c90b10290ee75663109b4d4e5cecea5b1c0fed/agent_task_outcome_explicit/latest-00000-of-00001.parquet) · [December 3 partition](https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset/blob/c1520cf6165cc53004f972f7907790bb8d0d832e/agent_task_outcome_explicit/latest-00000-of-00001.parquet)
- The December 4 API response, revision tree, and card are already archived with the WebDev promotion. The December 3 Parquet and tree are also archived. The report records the manifests and hashes. [December 4 shared capture manifest](../2026-12-04-webdev-overall/captures.json) · [December 3 capture manifest](../2026-11-19-to-12-03/captures.json)
- Arena (`lmarena-ai`) publishes the dataset under CC BY 4.0. The archive preserves the source bytes. The candidate extracts eight rows and attaches existing local configurations. [Pinned dataset card](https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset/blob/64c90b10290ee75663109b4d4e5cecea5b1c0fed/README.md) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)

Replay the promotion gate from the repository root against a temporary copy of the reviewed catalog.

```sh
batch=data/expansion/source-snapshots/arena/2026-12-04-agent-confirmed-success
arena_review=$(mktemp -d)
arena_base=$(jq -r .catalog_base_commit "$batch/report.json")
arena_sha=$(jq -r .candidate_sha256 "$batch/report.json")
git show "$arena_base:data/curated/dataset.json" > "$arena_review/dataset.json"
uv run --frozen --group collectors python -m pipeline.promote_candidate "$batch" \
  --dataset "$arena_review/dataset.json" --approve-sha256 "$arena_sha"
```
