# Epoch AI refresh, December 15, 2026

The [scheduled proposal](https://github.com/katagun/allthebenches/tree/bde085d5e57bbe96712f0754ab5de162b83df1ab/data/automation/epoch) had advanced since the original #45 description. Its [official archive](https://epoch.ai/benchmarks/use-this-data) produced 1,021 candidate observations and 845 conflicts on the December 13 catalog.

## What changed

| Conflicts | Cause |
| ---: | --- |
| 66 | The source IDs still referred to October 18 even when the CSV or ZIP changed. |
| 768 | Existing run IDs retained their scores. ZIP hashes, CSV locations or ancillary fields changed. |
| 9 | The publisher changed a score under an existing ID. One MirrorCode record also changed reasoning configuration. |
| 2 | WeirdML v3 changed its primary metric from Score to Max performance, affecting both the benchmark and the series. |

A second download had a different archive hash. Its only change among the 1,021 selected rows was a renamed FrontierMath run. The model, configuration, timestamp, run suffix, score and error agreed. The live archive produced 844 conflicts before reconciliation.

## Decisions

The refresh scopes sources, observations and series to the archive digest. It compares measurements before staging. Run identity, model version, configuration, primary metric, uncertainty and relevant tool settings matter. Rank, archive location, cost and training metadata do not distinguish repeated reports. For rows without a publisher ID, the measurement and protocol fields provide the comparison. A renamed timestamped run is skipped only if all other fields agree or the run suffix and measurement agree.

Changed measurements retain earlier evidence. The coverage report flags reused run IDs with changed configurations. WeirdML v3 Max performance has its own benchmark. The original Score series remains intact. Direct results use mean_score and standard error converted from fractions to percentages. Third-party scores retain their original scale.

The refreshed proposal skips 799 reviewed measurements and stages 222 candidates with zero conflicts. Unknown versions, unreviewed metric contracts and inconsistent effort settings remain excluded. Publication requires a separate exact model and metric review.

## Reproduction

At the #45 merge, run the following against a temporary copy. Later promotions reduce the staged count.

```sh
scratch=$(mktemp -d)
cp -R data/automation/epoch "$scratch/epoch"
uv run --frozen --group collectors python -m pipeline.automation --source epoch --output "$scratch/epoch" --offline
cmp data/automation/epoch/candidate.json "$scratch/epoch/candidate.json"
cmp data/automation/epoch/report.json "$scratch/epoch/report.json"
uv run --frozen --group collectors pytest -q tests/test_epoch_import.py
```
