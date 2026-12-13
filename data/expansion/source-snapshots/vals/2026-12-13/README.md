# Vals AI report review, December 13, 2026

The [refresh investigation](../../../../docs/VALS_REFRESH_2026-12-13.md) found 64 changed scores in [#48](https://github.com/katagun/allthebenches/pull/48). The [review receipt](report.json) records the exact publisher model keys, catalog releases, benchmark versions, harnesses, displayed values, embedded measurements, and prior reports. The [capture manifest](captures.json) identifies seven leaderboards and 18 model profiles. File names under [raw](raw/) use the SHA-256 of the decompressed HTML.

## Accepted reports

| Vals benchmark | Version | Reports |
| --- | --- | ---: |
| [Vibe Code Bench](https://www.vals.ai/benchmarks/vibe-code) | 1.1.1 | 10 |
| [HLAB](https://www.vals.ai/benchmarks/hlab) | 1.1 | 8 |
| [Terminal-Bench Science](https://www.vals.ai/benchmarks/terminal-bench-science) | 0.1 | 8 |
| [Legal Research Bench](https://www.vals.ai/benchmarks/legal_research) | 2 | 7 |
| [SAGE](https://www.vals.ai/benchmarks/sage) | 1.1 | 5 |
| [Tax Agent Bench](https://www.vals.ai/benchmarks/tax_agent_bench) | 1 | 4 |
| [Vals Index](https://www.vals.ai/benchmarks/vals_index) | 2.3 | 3 |

Each displayed score matches the corresponding overall measurement rounded to two decimal places. Each row links to a profile with the same publisher model key as the embedded result. The model key, developer, reviewed profile mapping and release date agree for nine releases. Two more have direct identifiers. DeepSeek V4 Pro 0813 carries the August 13 checkpoint in its key and catalog name. GPT-5.6 Sol matches the catalog's upstream ID exactly.

The reports preserve the displayed percentages and retain the earlier values. The series describe the captured version, including Vals Index 2.3 under the general Vals Index row. The separately curated 2.2 results are unchanged. Vals does not establish every run's serving configuration. Profile effort is contextual only, and the comparison status remains unknown. No report supersedes another.

## Held for review

| Profile | Vals date | Catalog date | Reports |
| --- | --- | --- | ---: |
| Claude Opus 5 | July 22 | July 24 | 3 |
| Kimi K3 | July 16 | July 17 | 4 |
| GLM 5.3 | August 18 | August 14 | 4 |
| Muse Spark 1.3 Max | September 5 | September 2 | 2 |
| Qwen 3.8 Max | August 3 | Missing | 2 |
| Claude Fable 5.1 | September 1 | Missing | 2 |
| Grok 4.6 | August 12 | Missing | 2 |

For the last three profiles, no exact dated checkpoint or identical catalog upstream ID was available to resolve the missing date. Replaying after promotion leaves these 19 scores in the proposal, with no conflicts.

## Reproduction

Run the promotion against a temporary copy of the catalog from #48. The checked-in catalog preserves existing JSON key order. Compare the parsed documents.

```sh
review=data/expansion/source-snapshots/vals/2026-12-13
catalog=$(mktemp)
git show e6c1e9ef51ea4b0c9d4abeaa9e64b037a5da2a1a:data/curated/dataset.json > "$catalog"
uv run --frozen --group collectors python -m pipeline.promote_candidate "$review" \
  --dataset "$catalog" --approve-sha256 a138e9bcc84e0fa1493a66ff739d15598ff5c22da6712b38b53d14638c546226
uv run --frozen pytest -q tests/test_vals_december.py
```
