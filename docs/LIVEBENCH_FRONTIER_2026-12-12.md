# LiveBench review and Frontier coverage, December 12, 2026

## Evidence

The [pinned collector proposal](https://github.com/katagun/allthebenches/tree/de5e33650ee84853b7109b02b2eaf2f9abfbada3/data/automation/livebench) contained 69 candidate scores. The [review receipt](../data/expansion/source-snapshots/livebench/2026-12-12/report.json) records both fragment hashes, the catalog hash, effort metadata and two exclusions. Promotion of the [reviewed subset](../data/expansion/source-snapshots/livebench/2026-12-12/candidate.json) passed the hash and conflict checks. All 67 scores match individual CSV cells.

| Published model | Source key | Effort | Scores |
| --- | --- | --- | --- |
| GPT-5.2-Codex | gpt-5.2-codex | Unreported | 23 V1 tasks |
| Muse Spark 1.1 | muse-spark-1.1-xhigh | xhigh | 23 V1 tasks |
| DeepSeek V4.1 Flash 1017 | deepseek-v4.1-flash-1017 | max | 7 V2 categories |
| MiniMax M3.1 Flash | minimax-m3.1-flash | max | 7 V2 categories |
| Kimi K3.1 Pro | kimi-k3.1-pro | max | 7 V2 categories |

The [V1 CSV](../data/expansion/source-snapshots/livebench/table_v1_2026_06_25.csv) matches the published source hash. Its retrieval timestamp remains unchanged. The [V2 CSV](../data/expansion/source-snapshots/livebench/2026-12-12/table.csv) was captured December 5 from the [relocated publisher table](https://livebench.ai/data/20261014/table.csv). Its hash differs from the archived October table. The [publisher metadata](https://github.com/katagun/allthebenches/blob/de5e33650ee84853b7109b02b2eaf2f9abfbada3/data/automation/livebench/raw/03e615c6c049089b9a42c4ed233d2bcf2bf021766a2da515d57e190a07cfcd5a.gz) confirms all three V2 names and effort settings. The CSV has separate entries for base DeepSeek V4.1 Flash and the 1017 release.

Grok 4.6 reasoning changed from 90.5 to 91.2 and data analysis from 73.9 to 75.3. The two proposed revisions remain unpublished pending evidence explaining the change. The new capture has a separate source and seven comparison series. The October Overall scores remain unchanged. No overall was inferred from the category scores.

For releases newer than the suite label, the individual report date remains unknown. The collector recognizes a matching undated LiveBench report by configuration, benchmark, release key and exact upstream model key. The replay test checks that it recognizes all 67 rows.

## Frontier behavior

The earlier December preset selected Vals configurations for these releases and omitted LiveBench categories. Importing a score alone could only make another setup available. The December 12 preset keeps Vals Index v2.2 first and places the seven V2 categories directly below it. Older preset URLs retain their original columns.

In a collapsed Frontier column the max label identifies a score from the explicitly included LiveBench configuration. The score keeps its original configuration in the evidence drawer and CSV. Expansion, Compare, and reasoning filters retain separate setups. The mobile picker selects the reporting setup for each benchmark. Coverage and highlighting use the current model page and the exact comparison series. The three paired releases appear together first, then other releases follow in date order. An explicit sort takes precedence.

The source replay, compact dataset, expanded configurations, saved view, Compare, and desktop and mobile evidence tests cover these decisions.
