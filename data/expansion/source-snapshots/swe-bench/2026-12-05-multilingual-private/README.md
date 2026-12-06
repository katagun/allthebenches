# SWE-bench Multilingual and original Pro Private review

The first pass found no accepted catalog matches for these two boards. This follow-up adds three historical releases to All models using their provider references, then promotes six scores checked against the pinned SWE-bench submissions and Scale’s original Pro Private table.

| Release | Exact Multilingual submission model | Multilingual | Original Pro Private label | Private |
| --- | --- | ---: | --- | ---: |
| Claude Opus 4.6 | `claude-opus-4-6` | 72.0% | `claude-opus-4-6 (thinking)*` | 47.10% |
| Claude Opus 4.5 | `claude-opus-4-5-20251101` | 70.7% | `Opus 4.5` | 23.44322344% |
| GPT-5.2 | `gpt-5.2-2025-12-11` | 66.7% | `GPT 5.2` | 23.80952381% |

The checked Multilingual submissions name their endpoints, organizations, dates, and mini-SWE-agent version. GPT-5.2 explicitly reports high effort on that board. Scale’s Private entry directly identifies Opus 4.6. The shorter Opus 4.5 and GPT-5.2 labels were cross-checked with Scale’s Public entries and the provider model references for the named releases. Scale lists the distinct GPT-5.2 Codex release separately. The Private records preserve Scale’s labels and interval margins, and the catalog leaves undocumented endpoint and effort fields unset. [Official Multilingual leaderboard](https://www.swebench.com/) · [Scale original Pro Private](https://labs.scale.com/leaderboard/swe_bench_pro?tab=private) · [Opus 4.6](https://platform.claude.com/docs/en/models/opus-4-6/overview) · [Opus 4.5](https://platform.claude.com/docs/en/models/opus-4-5/overview) · [GPT-5.2](https://developers.openai.com/api/docs/models/gpt-5.2)

Scale’s GPT-4o label leaves the snapshot unresolved. Its Gemini 3 Pro private entry carries a September 19, 2025 record date, before Google’s November 18 launch. Those two private scores were withheld. The remaining unchecked releases and the exact proof for the six accepted scores are recorded in the review. [Gemini 3 Pro launch](https://blog.google/innovation-and-ai/technology/developers-tools/gemini-3-developers/) · [Review receipts](report.json)

The follow-up archive check resolved both withheld identities. See the [archived leaderboard reconciliation](../scale-pro-private-archive-matches/).
