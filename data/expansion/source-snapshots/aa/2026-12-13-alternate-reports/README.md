# Artificial Analysis alternate reports, December 13, 2026

Four scores from [proposal #46](https://github.com/katagun/allthebenches/pull/46) matched the Artificial Analysis chart archive and the corresponding publisher model pages at full precision. The model UUIDs, labs, release slugs, release dates, effort settings, and suffixes matched the reviewed configurations. [Claude Opus 5.5](https://artificialanalysis.ai/models/claude-opus-5-5) uses Max, Default Fallback. [Grok 4.7](https://artificialanalysis.ai/models/grok-4-7) uses Xhigh.

| Model and setting | Benchmark | October report | December 13 capture |
| --- | --- | ---: | ---: |
| Claude Opus 5.5 Max, Default Fallback | [MLCR-AA](https://artificialanalysis.ai/evaluations/mlcr-aa) | 66.6667% | 27.7778% |
| Grok 4.7 Xhigh | [GDPval-AA v2.1](https://artificialanalysis.ai/evaluations/gdpval-aa) | 1711.07 Elo | 1719.17 Elo |
| Grok 4.7 Xhigh | [Terminal-Bench Science 0.1](https://artificialanalysis.ai/evaluations/terminal-bench-science) | 4.7619% | 11.4286% |
| Grok 4.7 Xhigh | [MLCR-AA](https://artificialanalysis.ai/evaluations/mlcr-aa) | 15.0% | 20.0% |

MLCR-AA uses the overall pass rate for the expert and compound question sets. Terminal-Bench Science uses the 0.1.0 pass rate. Both percentages apply a factor of 100 to the serialized source fractions. GDPval-AA v2.1 retains the recorded Elo. The exact values and field locators are in the [review receipt](report.json).

Each observation has a capture-specific comparison series with unknown comparability. The October observations are retained as published. The capture date identifies when the page was collected. Evaluation date, reporting date, and supersession remain unset.

## Evidence and replay

[The capture manifest](captures.json) records the URLs, timestamps, byte counts, and SHA-256 hashes for the [original chart](raw/baeb6964c8150b670dcbb47383d52e96f04cb40791480d17e44cc882e3e980fb.gz) and the archived corroborating model pages in [raw](raw/). Each hash covers the decompressed response bytes. The [proposal head](https://github.com/katagun/allthebenches/tree/5bc6dff279039127e2967f2a06ac7ef9577ea09a/data/automation/aa) pins the full candidate set. Replaying that capture against the proposed catalog leaves exactly 48 staged observations with zero conflicts. The 44 release-date disagreements and four [SciCode](https://artificialanalysis.ai/evaluations/scicode) observations remain under review.

The [approved fragment](candidate.json) can be reproduced against a temporary copy of the base catalog.

```sh
review=data/expansion/source-snapshots/aa/2026-12-13-alternate-reports
catalog=$(mktemp)
git show 3be7c5c7d64b5a48ec8b6b99ee6a9982d513c36b:data/curated/dataset.json > "$catalog"
uv run --frozen --group collectors python -m pipeline.promote_candidate "$review" \
  --dataset "$catalog" --approve-sha256 cf9cb9190390692e685f4f3ab818389af6229da5f54f827dbcf0d71d8b8efec5
```
