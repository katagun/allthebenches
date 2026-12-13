# Agent Arena Overall IPS, December 4, 2026

The batch selects the six highest-ranked positive scores for distinct releases and the two highest-ranked negative scores among eligible December 4 Overall candidates. Eligibility requires an explicitly reported reasoning effort and the same Arena label, effort, and catalog configuration in the reviewed December 3 snapshot. Each date has a separate benchmark and evaluation series. The other 730 candidates remain staged. [Pinned proposal candidate](https://github.com/katagun/allthebenches/blob/f41c1ea34ad1d8bab09a4e3ee668441ef06254d0/data/automation/arena/candidate.json)

- [Candidate](candidate.json) preserves the signed IPS estimates, published 95% intervals, observation counts, session counts, and ranks. The [report](report.json) records both zero-based Parquet row indices for each selected model/configuration and links the prior reviewed observation.
- [Capture manifest](captures.json) and [raw capture](raw/) preserve the original December 4 Agent Parquet bytes. The fresh Parquet downloads for both dates matched the archived files and the LFS hashes and byte lengths in their pinned revision trees. [December 4 partition](https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset/blob/64c90b10290ee75663109b4d4e5cecea5b1c0fed/agent/latest-00000-of-00001.parquet) · [December 3 partition](https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset/blob/c1520cf6165cc53004f972f7907790bb8d0d832e/agent/latest-00000-of-00001.parquet)
- The December 4 dataset API response, revision tree, and card are byte-identical to the captures already archived with the WebDev promotion. The December 3 source partition and tree are also in the repository. The report records the manifests and hashes for both sets. [December 4 shared capture manifest](../2026-12-04-webdev-overall/captures.json) · [December 3 capture manifest](../2026-11-19-to-12-03/captures.json)
- The dataset is by Arena (`lmarena-ai`) under CC BY 4.0. The archive preserves Arena’s bytes. The candidate extracts eight rows and attaches reviewed configuration identities. [Pinned dataset card](https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset/blob/64c90b10290ee75663109b4d4e5cecea5b1c0fed/README.md) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)

Replay the promotion gate from the repository root against a temporary copy of the reviewed catalog.

```sh
batch=data/expansion/source-snapshots/arena/2026-12-04-agent-overall
arena_review=$(mktemp -d)
arena_base=$(jq -r .catalog_base_commit "$batch/report.json")
arena_sha=$(jq -r .candidate_sha256 "$batch/report.json")
git show "$arena_base:data/curated/dataset.json" > "$arena_review/dataset.json"
uv run --frozen --group collectors python -m pipeline.promote_candidate "$batch" \
  --dataset "$arena_review/dataset.json" --approve-sha256 "$arena_sha"
```
