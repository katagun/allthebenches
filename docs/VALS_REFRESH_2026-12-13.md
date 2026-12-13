# Vals refresh, December 13, 2026

The [failed nightly job](https://github.com/katagun/allthebenches/actions/runs/49081955694) expected the old estimated API cost header. [#99](https://github.com/katagun/allthebenches/pull/99) accepts the reviewed six-game column and preserves its denominator. A new download of the 45 pages matched the [#48 archive](https://github.com/katagun/allthebenches/tree/3994a98655a226b7a340295dcc1efcb1856b1462/data/automation/vals) byte for byte. That fixed retrieval but still left 518 conflicts.

## Why the proposals collided

The frozen importer reused 45 page IDs for different captures. Its old series IDs included cost, token counts and timing. Of 476 exact row matches, 473 collided with a previous observation. Only 64 had a different score. Three rows already matched exactly, and 409 changed only in other fields.

The refresh matches the reviewed model label and profile link, page, configuration, metric, unit, harness and search tool. It rejects ambiguous identities. Page and observation IDs include the evidence hash. The reviewed row and the publisher benchmark version identify the new series. Cost, duration, rank and tokens stay in evidence. The original row ID ties back to the frozen contract even when its displayed rank changes.

The refresh accounted for 3,117 displayed rows. It skipped 412 measurements already present, staged 64 changes on seven pages and left the remaining rows outside the reviewed mappings. A changed measurement requires a publisher version. New reports retain their prior observation references and unknown comparability. A profile setting alone cannot establish the settings used in a particular run.

## Verification

Run the following at the merge of #48. A clean replay must match both proposal files and report zero conflicts. Later promotions reduce the number of staged rows.

```sh
scratch=$(mktemp -d)
cp -R data/automation/vals "$scratch/vals"
uv run --frozen --group collectors python -m pipeline.automation --source vals --output "$scratch/vals" --offline
cmp "$scratch/vals/candidate.json" data/automation/vals/candidate.json
cmp "$scratch/vals/report.json" data/automation/vals/report.json
```

The manual benchmark workflow accepts a single source for targeted retry. Its schedule still collects all five. Review the new scores separately against the archived leaderboard tables, embedded model keys, publisher model profiles and catalog releases before promotion.
