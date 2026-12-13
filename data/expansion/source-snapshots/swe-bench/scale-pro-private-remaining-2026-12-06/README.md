# Original SWE-bench Pro private checkpoint review

Scale's original private leaderboard contains 14 rows. Five were already in the catalog. This review admits six of the nine remaining rows based on agreement between the archived publisher data and official model references.

| Checkpoint | Resolve rate | Scale's published margin | Evidence |
| --- | ---: | ---: | --- |
| `muse-spark-1.1` | 51.5% | ±5.5 | August 14 and December 2 captures specify Muse Spark 1.1. Meta lists one API model with this version, separate from 1.2 and 1.3. |
| `gpt-5.2-codex` | 27.74% | ±5.09 | April 11 and later captures specify GPT 5.2 Codex. OpenAI's model reference lists that ID as its only snapshot. |
| `claude-opus-4-1-20250805` | 17.75% | ±4.51 | October, January, and March captures specify the exact Anthropic ID. The benchmark paper documents extended thinking disabled. |
| `gpt-5-2025-08-07` | 14.86% | ±4.2 | October, January, and March captures specify the exact OpenAI ID. In the paper, this score rounds to the medium-effort entry. |
| `gemini-2.5-pro-preview-06-05` | 10.14% | ±3.56 | October, January, and March captures identify the June 5 Preview. Google's release notes list the same checkpoint with lowercase spelling. |
| `claude-sonnet-4-20250514` | 9.06% | ±3.39 | October, January, and March captures use `claude-4-Sonnet-20250514`. Anthropic's documentation supplies the canonical ordering and casing. |

The remaining three rows lack a confirmed checkpoint.

| Scale row | Resolve rate | Unresolved evidence |
| --- | ---: | --- |
| Muse Spark | 44.7% | Scale uses the initial launch name. Meta's launch material discusses multiple modes and a near-launch evaluation checkpoint. The private result lacks an identifier that ties it to a specific checkpoint. |
| GPT-5.4 (xHigh) | 43.4% | Scale's April 11 archive includes `-pro`. Its April 19 archive and the current board use the base model label for the same score and margin. The archived records do not explain the change. |
| Gemini 3.1 Pro (thinking) | 32.2% | The private row gives the family and thinking mode. Google separately documents the standard and custom-tools Preview endpoints. |

The review matched publisher, score, and reported interval margin across captures. It preserved the archive record timestamps as publisher metadata and left evaluation dates unset. Scale's asterisk places Muse Spark 1.1 in the existing mini-SWE-agent series. The other five results use SWE-agent. Both series retain their existing unknown comparability status. The review covers Scale's leaderboard rows. Table 2 of the paper also lists a rounded GPT-5 high-effort result, 15.7%, which did not appear as a checkpoint-linked leaderboard row in the captures.

The [candidate](candidate.json) and [review report](report.json) contain the selected evaluation rows, raw row fields, capture URLs and hashes, provider references, and withheld evidence. [Current Scale board](https://labs.scale.com/leaderboard/swe_bench_pro?tab=private) · [January archive](https://web.archive.org/web/20260129040419id_/https://scale.com/leaderboard/swe_bench_pro_private) · [April 11 archive](https://web.archive.org/web/20260411152112id_/https://labs.scale.com/leaderboard/swe_bench_pro_private) · [April 19 archive](https://web.archive.org/web/20260419055205id_/https://labs.scale.com/leaderboard/swe_bench_pro_private) · [August 14 archive](https://web.archive.org/web/20260814163558id_/https://labs.scale.com/leaderboard/swe_bench_pro_private) · [Benchmark paper](https://arxiv.org/html/2509.16941v2#S5)
