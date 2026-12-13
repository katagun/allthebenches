# Artificial Analysis review of MiniMax M4 Max

Eight scores from [proposal #46](https://github.com/katagun/allthebenches/pull/46) match the pinned chart and the [Artificial Analysis model page](https://artificialanalysis.ai/models/minimax-m4) at full precision. Both identify the same MiniMax release slug, evaluator UUID, December 3 release date, and Max effort. The model page identifies MiniMax as the provider and lists lower efforts as separate configurations.

[MiniMax's API release notes](https://platform.minimax.io/docs/release-notes/models) and [Vercel's API availability notice](https://vercel.com/changelog/minimax-m4-now-available-on-ai-gateway) date M4 availability to December 3, 2026. MiniMax’s [investor-relations archive](https://ir.minimax.io/news-events/new-releases) dates the research announcement to December 4. The catalog now uses the API release date and retains the announcement sources.

| Benchmark | Value |
| --- | ---: |
| [AA-Omniscience v1.1](https://artificialanalysis.ai/evaluations/omniscience) net score | 16.4 points |
| AA-Omniscience v1.1 accuracy | 40.9667% |
| AA-Omniscience v1.1 hallucination rate | 41.6149% |
| MMMU-Pro | 81.4451% |
| GDP.pdf all-pass rate | 27.4% |
| Terminal-Bench Science 0.1 | 43.3333% |
| AutomationBench-AA objective completion | 70.5899% |
| MLCR-AA overall pass rate | 33.8889% |

The AA-Omniscience v1.1 leaderboard reproduces all three metrics for the same UUID and effort. Its 3,000 questions yield 1,229 correct answers, 737 incorrect answers, and 1,034 abstentions, matching the published net score and rates. Each metric joins its existing v1.1 series. The other five metrics retain separate series with unknown comparability. The [receipt](report.json) contains the exact values, units, and field locators.

## Evidence and replay

The [capture manifest](captures.json) pins the [original chart](../2026-12-13-alternate-reports/raw/baeb6964c8150b670dcbb47383d52e96f04cb40791480d17e44cc882e3e980fb.gz), the model and Omniscience pages, the MiniMax release notes, and the Vercel availability notice. The new captures are in [raw](raw/). Hashes cover decompressed response bytes. The [approved fragment](candidate.json) can be checked against the [base catalog](https://github.com/katagun/allthebenches/blob/0c45dfe014e5819f7c76cc310cf4cccb9b6f17c2/data/curated/dataset.json). The independent release-date correction and its source are recorded in the receipt.

Replaying the pinned chart against the proposed catalog preserves 40 staged candidates with zero conflicts. The remaining cases include 36 release-date disagreements and four [SciCode](https://artificialanalysis.ai/evaluations/scicode) observations whose benchmark is still under review.

```sh
review=data/expansion/source-snapshots/aa/2026-12-13-minimax-m4
catalog=$(mktemp)
git show 0c45dfe014e5819f7c76cc310cf4cccb9b6f17c2:data/curated/dataset.json > "$catalog"
uv run --frozen --group collectors python -m pipeline.promote_candidate "$review" \
  --dataset "$catalog" --approve-sha256 0a772e0cb8a20449f4d05a2cb70fe8de0a68fd9c72201094efdb9010e06d2c89
```
