# Artificial Analysis review, December 13, 2026

The [collector fix](https://github.com/katagun/allthebenches/pull/102) reconciles previously reviewed measurements across chart layouts. Reusing October identifiers for a new capture caused conflicts. The collector now skips unchanged measurements and stages changed values in separate series. This left [52 candidates](https://github.com/katagun/allthebenches/tree/5bc6dff279039127e2967f2a06ac7ef9577ea09a/data/automation/aa). Four were published in [#104](https://github.com/katagun/allthebenches/pull/104). Replaying [#46](https://github.com/katagun/allthebenches/pull/46) after that merge left exactly the 48 held IDs and zero conflicts.

## Published reports

The [archived chart and model pages](../data/expansion/source-snapshots/aa/2026-12-13-alternate-reports/README.md) agree on the publisher model UUID, creator, release slug, name, date, effort, suffix and raw metric. A fresh download also agreed. The chart lives on the Mistral Large 4 page and contains multiple models. Each source locator selects the specific model and field from that chart.

| Publisher configuration | Metric | October | December |
| --- | --- | ---: | ---: |
| [Claude Opus 5.5](https://artificialanalysis.ai/models/claude-opus-5-5) Max, Default Fallback | MLCR-AA | 66.67% | 27.78% |
| [Grok 4.7](https://artificialanalysis.ai/models/grok-4-7) Xhigh | GDPval-AA v2.1 | 1,711.07 Elo | 1,719.17 Elo |
| Grok 4.7 Xhigh | Terminal-Bench Science 0.1 | 4.76% | 11.43% |
| Grok 4.7 Xhigh | MLCR-AA | 15% | 20% |

Percentages are rounded here. The [review receipt](../data/expansion/source-snapshots/aa/2026-12-13-alternate-reports/report.json) preserves full precision. These are capture months. The publisher did not establish that the runs used identical protocols or that the December values replace earlier reports. Each cell therefore opens two evaluation series without ranking them.

## Held for review

- **44 scores** have [release dates that disagree with the catalog](ARTIFICIAL_ANALYSIS_2026-12-12.md). Mistral Large 4 High and Medium account for 18, MiniMax M4 Max for 8, Gemini 4 Carbon High for 10 and GLM-5.4 Max for 8. The chart and publisher pages do not resolve which checkpoint was evaluated. Require an authoritative mapping before publication.
- **Four scores** for Claude Fable 5.2, Kimi K3.1 Pro, Inkling 2 Small and DeepSeek V4.1 Flash 1017 remain staged while the publisher reviews [SciCode](https://artificialanalysis.ai/evaluations/scicode).

## Reproduce the review

At the #46 merge, the pinned chart SHA-256 is `baeb6964c8150b670dcbb47383d52e96f04cb40791480d17e44cc882e3e980fb`. The remaining candidate SHA-256 is `47cdf7fedac5a8eb400882a4168c1606b01bd51f39a5a5b83b0bb505bdf0fe70`. A fresh capture produced the same 48 measurements after accounting for capture-specific source and observation IDs.

```sh
scratch=$(mktemp -d)
cp -R data/automation/aa "$scratch/aa"
uv run --frozen --group collectors python -m pipeline.automation --source aa --output "$scratch/aa" --offline
cmp data/automation/aa/candidate.json "$scratch/aa/candidate.json"
cmp data/automation/aa/report.json "$scratch/aa/report.json"
uv run --frozen --group collectors python scripts/check-proposals.py
uv run --frozen --group collectors pytest -q tests/test_aa_december.py
```
