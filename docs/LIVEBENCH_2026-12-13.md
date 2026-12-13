# LiveBench review, December 13, 2026

## Disposition of #71

The original PR description counted 23 scores. The [head before the fix](https://github.com/katagun/allthebenches/tree/033789287abecf6a0c9292ea1e0d03e6d9c42dbd/data/automation/livebench) contained two. The other 21 V2 categories were already [published in #95](LIVEBENCH_FRONTIER_2026-12-12.md). Both the archived proposal and a fresh download reproduced the two remaining values.

| Grok 4.6 xHigh | October capture | December 5 capture |
| --- | ---: | ---: |
| Reasoning | 90.5% | 91.2% |
| Data analysis | 73.9% | 75.3% |

The [archived October CSV](../data/expansion/source-snapshots/livebench/table_2026_09_02.csv) and [relocated CSV](../data/expansion/source-snapshots/livebench/2026-12-12/table.csv) contain a unique row keyed by `grok-4.6` on lines 19 and 33 respectively. The corresponding publisher metadata in both captures identifies xAI, Grok 4.6, xhigh and the same model URL. Both map to the reviewed configuration `livebench_grok46_xhigh`. The [receipts](../data/expansion/source-snapshots/livebench/2026-12-13/report.json) record all four values, evidence hashes, model metadata and category breakdowns. The match is to the public model and effort published by LiveBench. No private serving checkpoint is inferred.

The publisher's [relocated table](https://livebench.ai/data/20261014/table.csv) and [breakdown](https://livebench.ai/data/20261014/breakdown.json) agree with the December archive. Several component scores changed in both categories. No evidence established why the publisher changed them or that the older reports should be withdrawn. The new observations therefore use the existing December 5 series with no supersession or inferred report date. Both reports stay visible in the evidence drawer. The combined cell has no winner. The October Overall remains 74.6% and uses the original seven inputs.

## Root cause and fix

1. The collector emitted the V1 source again with a later retrieval time. Its CSV bytes were identical. The importer now reuses the published source for that release and hash without changing its timestamp.
2. V2 reused the October source ID even when the relocated file had different bytes, URL and locator. Matching the release and SHA-256 resolves it to the previously reviewed December 5 source. Future unseen captures get separate IDs. The importer uses the series recorded for that source and benchmark.
3. Replay formerly examined the first prior value. It now checks every report with the same configuration, benchmark, release key, upstream model key and effort. Different files alone cannot establish a correction. The [collector fix](https://github.com/katagun/allthebenches/pull/71) retained the same-file correction check.
4. The original October CSV URL returned HTTP 404. A [separate link correction](../data/corrections/livebench-source-links-2026-12-13.json) points to the pinned repository archive after verifying the exact SHA-256. The original URL remains recorded.

The review covers the V1 and V2 releases in #71. The 1,365 unmatched numeric cells remain outside the published catalog. They require separate identity review.

## Reproduction

The [approved fragment](../data/expansion/source-snapshots/livebench/2026-12-13/candidate.json) can be promoted against a temporary copy of the original catalog. The link correction is independent of this promotion.

```sh
review=data/expansion/source-snapshots/livebench/2026-12-13
catalog=$(mktemp)
git show 3ebf02944c2263292080ce26d8d31e02e1c768f7:data/curated/dataset.json > "$catalog"
uv run python -m pipeline.promote_candidate "$review" --dataset "$catalog" \
  --approve-sha256 f8440cab50aea309aa50b08131fa23fc4f3f12eacc50af668e3ef7b42bd17e4c
uv run pytest -q tests/test_livebench_import.py tests/test_merge_expansions.py
```

A fresh post-promotion collection matched the offline replay byte for byte. It accounted for 653 existing scores with zero candidates and zero conflicts.
