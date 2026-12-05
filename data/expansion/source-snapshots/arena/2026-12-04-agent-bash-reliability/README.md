# Agent Arena Bash Reliability, December 4, 2026

The batch selects the six highest-ranked positive IPS scores for distinct releases and the two highest-ranked negative scores among eligible candidates. Each has the same exact Arena model label, explicitly reported reasoning effort, and catalog configuration in the reviewed December 3 Bash Reliability snapshot. The dated Bash Reliability results have their own benchmark and evaluation series, separate from Agent Arena Overall. [Pinned proposal candidate](https://github.com/katagun/allthebenches/blob/08321d9f4b92c0f125ef763f3e66b8eb72ff86b8/data/automation/arena/candidate.json)

- [Candidate](candidate.json) preserves the signed IPS estimates, published 95% intervals, observation counts, session counts, and ranks. The [review report](report.json) records the zero-based Parquet row indices for both dates, the prior reviewed observations, and the existing alias mapping for the exact dated DeepSeek configuration.
- [Capture manifest](captures.json) and [raw capture](raw/) preserve the original December 4 Bash Reliability Parquet bytes. Fresh Parquet downloads for both dates matched the archived bytes and the LFS hashes and lengths in their revision trees. [December 4 partition](https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset/blob/64c90b10290ee75663109b4d4e5cecea5b1c0fed/agent_bash_reliability/latest-00000-of-00001.parquet) · [December 3 partition](https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset/blob/c1520cf6165cc53004f972f7907790bb8d0d832e/agent_bash_reliability/latest-00000-of-00001.parquet)
- The December 4 dataset API response, revision tree, and dataset card are shared with the WebDev promotion. The December 3 Parquet and revision tree are also archived. The report records both manifest hashes. [December 4 shared capture manifest](../2026-12-04-webdev-overall/captures.json) · [December 3 capture manifest](../2026-11-19-to-12-03/captures.json)
- Arena (`lmarena-ai`) publishes the data under CC BY 4.0. The archive preserves the source bytes. The candidate extracts eight rows and attaches existing catalog configurations. [Pinned dataset card](https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset/blob/64c90b10290ee75663109b4d4e5cecea5b1c0fed/README.md) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)

Replay the promotion gate from the repository root against a temporary copy of the reviewed catalog.

```sh
batch=data/expansion/source-snapshots/arena/2026-12-04-agent-bash-reliability
arena_review=$(mktemp -d)
arena_base=$(jq -r .catalog_base_commit "$batch/report.json")
arena_sha=$(jq -r .candidate_sha256 "$batch/report.json")
git show "$arena_base:data/curated/dataset.json" > "$arena_review/dataset.json"
uv run --frozen --group collectors python -m pipeline.promote_candidate "$batch" \
  --dataset "$arena_review/dataset.json" --approve-sha256 "$arena_sha"
```
