# Agent Arena Praise vs Complaint, December 4, 2026

This batch covers the same eight configurations as the reviewed December 4 Confirmed Success and Steerability snapshots. Each configuration has the same Arena model label and explicitly reported reasoning effort in the reviewed December 3 Praise vs Complaint snapshot. The December 4 scores have their own benchmark, evaluation series, and pinned source. [Staged candidate](https://github.com/katagun/allthebenches/blob/ae1b8e1efd825f4eba16ff103ecbb79c7f3540fc/data/automation/arena/candidate.json)

- The [candidate](candidate.json) preserves Arena’s signed IPS estimates, published 95% confidence intervals, observation and session counts, and ranks. The [review report](report.json) records the zero-based Parquet row indices for both dates, exact configuration and mapping IDs, and links the corresponding December 4 Confirmed Success and Steerability observations by ID.
- The [capture manifest](captures.json) and [raw capture](raw/) preserve the December 4 source bytes. Fresh downloads matched both archived Parquet files and the LFS hashes and byte lengths in the pinned revision trees. [December 4 partition](https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset/blob/64c90b10290ee75663109b4d4e5cecea5b1c0fed/agent_praise_complaint/latest-00000-of-00001.parquet) · [December 3 partition](https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset/blob/c1520cf6165cc53004f972f7907790bb8d0d832e/agent_praise_complaint/latest-00000-of-00001.parquet)
- The report records the hashes of the shared December 4 metadata and the archived December 3 evidence. Arena publishes the dataset under CC BY 4.0. [December 4 capture manifest](../2026-12-04-webdev-overall/captures.json) · [December 3 capture manifest](../2026-11-19-to-12-03/captures.json) · [Pinned dataset card](https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset/blob/64c90b10290ee75663109b4d4e5cecea5b1c0fed/README.md)

Replay the promotion gate from the repository root against a temporary copy of the reviewed catalog.

```sh
batch=data/expansion/source-snapshots/arena/2026-12-04-agent-praise-complaint
arena_review=$(mktemp -d)
arena_base=$(jq -r .catalog_base_commit "$batch/report.json")
arena_sha=$(jq -r .candidate_sha256 "$batch/report.json")
git show "$arena_base:data/curated/dataset.json" > "$arena_review/dataset.json"
uv run --frozen --group collectors python -m pipeline.promote_candidate "$batch" \
  --dataset "$arena_review/dataset.json" --approve-sha256 "$arena_sha"
```
