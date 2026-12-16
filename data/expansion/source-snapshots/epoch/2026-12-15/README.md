# Epoch AI review, December 15, 2026

The [collector repair](../../../../../docs/EPOCH_REFRESH_2026-12-15.md) separated changes in the [official Epoch archive](https://epoch.ai/benchmarks/use-this-data) from repeated measurements. The [review receipt](report.json) records a decision for every one of the 222 candidates. The [approved fragment](candidate.json) contains 197 reports for 17 releases across 33 benchmarks. No prior result is superseded.

## Evidence

The [pinned ZIP](../../../../automation/epoch/raw/2a27e85b68ccf71e7ea4a15419e8c897a129acde71dafcb9340cbbe2f88dd5a7.gz) has SHA-256 `2a27e85b68ccf71e7ea4a15419e8c897a129acde71dafcb9340cbbe2f88dd5a7` after gzip decompression. The live download is mutable. Every accepted score records the CSV member, logical row including the header, model version, metric, original scale, and run ID where supplied. The [additional captures](captures.json) preserve publisher announcements and the SciCode review status.

Each selected model version matches a unique model_metadata.csv row, the exact reviewed model mapping, the source row's organization and date, and the stated effort where available. The release date was checked against the catalog or these additional records.

- Anthropic lists [Claude Fable 5.1](https://www.anthropic.com/claude/fable) on September 1. The [Grok 4.6 announcement](https://x.ai/news/grok-4-6) is dated August 12. Both match Epoch's identifiers, organizations and release dates.
- The catalog has an exact upstream ID for GPT-5.6 Sol and an explicit dated mapping for Claude 3 Opus 20240229. The latter identifies the checkpoint despite its later public launch date. DeepSeek V4 Pro 0813 has the same August 13 suffix in both records.
- Epoch identifies Mistral Large 4 Preview by its October 6 date and separates the October 29 open-weight version with the `-oss` suffix. [Mistral's release records](https://legal.mistral.ai/ai-governance/models/mistral-large-4/) confirm that distinction. Only the preview entered this batch.
- The Llama mapping explicitly specifies Instruct. Unknown effort remains unknown. A changed MirrorCode setting requires separate run evidence.

All 36 direct measurements use mean_score multiplied by 100, with the same conversion for the standard error. The 161 external measurements preserve the source scale. The new CritPt v2, GeoBench and WeirdML v3 Max performance rows and two Muse Wonder configurations appear in All models. Existing WeirdML Score results and the Epoch Capabilities Index are unchanged. Each published series retains unknown comparability.

## Held reports

| Reason | Reports |
| --- | ---: |
| Release date differs for Kimi K3, GLM-5.3-Flash or DeepSeek V4.1 Flash | 16 |
| Unconfirmed Qwen 3.8 Max checkpoint | 2 |
| [SciCode under review](https://artificialanalysis.ai/evaluations/scicode) | 6 |
| Reused Claude Opus 5.5 MirrorCode run changed from Max to High | 1 |

Each held report is counted once. The 25 held IDs remain in the staged proposal at publication. After promotion the collector recognizes 996 reviewed measurements and reports zero conflicts.

## Verification

The regression test reads the source CSV rows from the pinned archive and verifies scores, setup, model identity, series, hashes and All models membership. To replay the publication gate, use a temporary copy of the catalog immediately before the promotion. The application preset was updated separately to include the new configurations and benchmark IDs.

```sh
review=data/expansion/source-snapshots/epoch/2026-12-15
catalog=$(mktemp)
git show a5a43d0ed6c6cd608d610451b79adc627e4c2159:data/curated/dataset.json > "$catalog"
uv run --frozen --group collectors python -m pipeline.promote_candidate "$review" \
  --dataset "$catalog" --approve-sha256 f7c732105ca061d6b37fc6ac9a1c1702a88514090355790d363fb2d45048046f
uv run --frozen pytest -q tests/test_epoch_december.py
```
