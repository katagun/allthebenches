# Reviewed Arena leaderboard snapshot

This batch adds 2,559 Arena observations across 120 new benchmark variants and the existing November 22 Text Overall variant. It publishes the reviewed records from the [staged Arena proposal](https://github.com/katagun/allthebenches/pull/47) at commit `0e4127ccefa254de1b372076d4679b4454c3a900`. The eight Text Overall ratings previously published in [#64](https://github.com/katagun/allthebenches/pull/64) are exact duplicates of the corresponding staged rows.

The 2,434 Bradley–Terry ratings retain Arena rating points. The 125 Agent Arena measurements retain signed IPS estimates and their published 95% intervals. Row dates range from November 19 to December 3, 2026. Every score, source label, date, bound, rank, and applicable vote or observation count was checked against the pinned Parquet rows. The dated benchmarks and their evaluation series retain each source partition's scope. Eight newly named sources have no promoted observations or mappings. Their captured files remain available for audit.

The review approved 118 aliases whose exact Arena release and reasoning configuration agree with the historical mapping, plus 21 source-specific mappings. The historical mappings are preserved. `Qwen3.8-Max` is a release name with unreported effort in Arena. `DeepSeek-V4-Pro (High, 20260813)` identifies the dated DeepSeek release and reports high effort. The two new Arena configurations are GPT-6.1 Sol (Medium) and Muse Wonder Full (Max). Their effort labels come from Arena. [OpenAI release](https://openai.com/index/introducing-gpt-6-1-sol/) · [Meta model card](https://research.meta.ai/static/muse-wonder-model-card) · [Anthropic release](https://www.anthropic.com/claude-opus-5-5) · [Mistral release](https://mistral.ai/news/mistral-large-4/)

The October 8 Agent Bash Recovery Steps partition has identical bytes in both revisions. Its source and series are reused, and the 19 reviewed records stay attached to the original series. The [triage](triage.json) records the exact partition files and the Parquet row indices for the aliases.

## Reproduce the promotion check

[candidate.json](candidate.json) holds the approved fragment. [report.json](report.json) binds it to the reviewed base catalog. [captures.json](captures.json) lists the active dataset API, revision tree and 26 Parquet partitions, plus the October captures used for the alias and series checks. Raw files use gzip with filenames derived from the SHA-256 of the decompressed bytes. The [pinned Arena dataset card](https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset/blob/c1520cf6165cc53004f972f7907790bb8d0d832e/README.md) describes the fields. The source data is by Arena (`lmarena-ai`) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The fragment extracts reviewed rows and attaches local model identities.

From the repository root, run the following against a temporary copy of the reviewed base.

```sh
batch=data/expansion/source-snapshots/arena/2026-11-19-to-12-03
arena_review=$(mktemp -d)
arena_base=$(python3 -c 'import json, sys; print(json.load(open(sys.argv[1]))["catalog_head"])' "$batch/report.json")
arena_sha=$(python3 -c 'import json, sys; print(json.load(open(sys.argv[1]))["candidate_sha256"])' "$batch/report.json")
git show "$arena_base:data/curated/dataset.json" > "$arena_review/dataset.json"
uv run --frozen --group collectors python -m pipeline.promote_candidate "$batch" \
  --dataset "$arena_review/dataset.json" --approve-sha256 "$arena_sha"
```
