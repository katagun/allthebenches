# Dataset audit

## December 26 · Pricing review and first scores for seven releases

**150 of 150 models scored, 666 configurations, 997 benchmark variants, 19,121 reports.** All 18,227 prior reports are unchanged. The [evidence archive](../data/expansion/source-snapshots/2026-12-26-decisions/) contains the reviewed reports and source captures. Each new comparison is available from **More model sets**.

### Reviewing the 23 pricing gaps

Two exact listings qualify. Each refresh checks the [AIHubMix catalog](https://aihubmix.com/api/v1/models?type=llm&sort_by=order) for a unique active model and matches both prices against the provider’s USD per million token guide. [Llama 3.1 405B Instruct](https://aihubmix.com/model/llama-3.1-405b-instruct/llms.txt) lists $4 input and $4 output. [DeepSeek R1 Distill Qwen 7B](https://aihubmix.com/model/deepseek-ai/DeepSeek-R1-Distill-Qwen-7B/llms.txt) lists $0.01 for each. These are gateway quotes. No paid inference requests were made.

The rehearsal found eligible quotes for 129 releases. [Review decisions and feed hashes](../data/expansion/source-snapshots/2026-12-26-decisions/price-review.json) record the scope. The other 21 models still lack a verified current offer.

| Release group | Reason for withholding current prices |
| --- | --- |
| Grok 3 | [xAI](https://docs.x.ai/developers/migration/may-15-retirement) redirects the retired slug to Grok 4.3. [Requesty](https://www.requesty.ai/models/xai/grok-3) still quotes the slug. A successful response does not verify the original weights. |
| Dots3-Note Preview | The [free listing](https://aihubmix.com/model/dots-3-note-preview-free) showed 0% uptime for each of the three displayed days. The OpenRouter endpoint remains unlisted. |
| Claude 3 Opus and Sonnet, Claude 3.5 Sonnet June, Claude Sonnet 4 | [Anthropic retired all four](https://platform.claude.com/docs/en/about-claude/model-deprecations). Legacy gateway rows for the first two do not establish continued access to those weights. |
| Gemini 1.0 Ultra and Pro, Gemini 1.5 Pro and Flash May, Gemini 2.5 Pro Preview June 5 | No exact current checkpoint listing corroborated by the [Google lifecycle](https://docs.cloud.google.com/gemini/platform/models/model-versions) and reviewed feeds. |
| Qwen3 Base 8B, 14B and 30B A3B, DeepSeek V3 Base, Mistral 7B, Mixtral 8x7B | No exact base-model quote found. Instruction-tuned editions are separate. |
| Qwen AgentWorld 35B A3B, Muse Wonder Full, TML-d24-varloop-research | No separate public token price found. The [TML card](https://thinkingmachines.ai/model-card/tml-d24-varloop-research/) describes local research use. |
| Mistral Large 4 preview | The same upstream ID now identifies the [October release](https://docs.mistral.ai/models/mistral-large-4-0). Preview quotes remain historical. |

### Benchmark evidence

- **DecisionBench** added 310 results for 39 decision models, including both Gemini Decision models, Jev 1.13, 1.14 and 1.16, and Decider V1.3. [DecisionBench](https://www.decisionbench.lol/) publishes the [JSON](https://www.decisionbench.lol/leaderboard.json) and [CSV](https://www.decisionbench.lol/leaderboard.csv) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The December 22 composite is relative to that board. Seven component fractions were scaled to 100. LingDT lacks Sudoku, so both that test and its incomplete composite are omitted.
- **SWE-Decide** added 290 measurements for 29 exact OpenRouter models. The [official API](https://swe-decide.dev/api/leaderboard) is headed v0.7.0. Each selected report identifies v0.5.0. Strict accuracy uses 702 decidable items, excluding 48 missing-context checks. The seven stages have distinct denominators. Pair consistency uses 320 pairs. Lower 10-bin calibration error is better. Reference LLMs and decision models remain in separate series. [Methodology](https://swe-decide.dev/methodology)
- **TML Varloop** added 285 measurements across 57 [publisher charts](https://thinkingmachines.ai/model-card/tml-d24-varloop-research/). Each pass count from one to five has a separate configuration. The two fixed-pass baselines were excluded. PMPP-Hard retains its AUC unit and the five failure rates retain lower-is-better direction.
- **Arena** added nine [Hy4 Flash observations](../data/expansion/source-snapshots/2026-12-26-decisions/arena.json) after the new Tencent release became eligible for matching. Five signed Agent Arena IPS scores and four WebDev ratings were checked against [six original partitions](../data/expansion/source-snapshots/2026-12-26-decisions/arena-captures.json), including dates, bounds, counts and units. Hy4.1 remains separate.

The 35 new releases include 33 decision models plus Hy4 Flash and MiMo V2.6 Flash MOPD. Their first-seen dates come from listings. Launch dates remain unverified. The 44 new OpenRouter routes are restricted to matching, active endpoints. ScaleDown had no active endpoint, Solar Pro 4 Contributor had no usable endpoint payload and Parallel Decisions Fast charges by request. Those three were excluded from this token-priced expansion.

## December 26 · LiveBench identities, SciCode review and OpenRouter coverage

**115 releases, 599 configurations, 922 benchmark variants and 18,227 reviewed reports.** The [review archive](../data/expansion/source-snapshots/2026-12-26-usage/) adds 909 reports. No earlier observation was replaced.

### LiveBench

The [April V1 configuration](https://github.com/LiveBench/LiveBench/blob/fbe3d2c85e8ff2c8771f3a9e21ce787c277beca3/livebench/model/model_configs/deepseek.yml) and [July 28 configuration](https://github.com/LiveBench/LiveBench/blob/010fa61e99f2751032a27434d13ffc01c7995432/livebench/model/model_configs/deepseek.yml) used the undated Flash key before [DeepSeek changed the API on July 31](https://api-docs.deepseek.com/updates/). [LiveBench recorded a separate 0731 board entry](https://github.com/LiveBench/LiveBench/commit/4ef47e30fe4ee4abb723e63bfeec32330e7cd1cc) in August. Both entries appear in the [V1 table](https://livebench.ai/v1/table_2026_06_25.csv).

The 23 undated scores are attributed to the original preview based on that history. The mapping applies solely to the reviewed V1 CSV hash. It is an inference from distinct board identities. Run timestamps and effort remain unknown. The 23 explicit 0731 results remain unchanged. V2 uses the short key for 0731 Max. MiniMax M3 similarly keeps unknown V1 effort separate from V2 Max.

### SciCode

[Artificial Analysis](https://artificialanalysis.ai/evaluations/scicode) marks the dataset under review following an independent audit. Both [Epoch archive](https://epoch.ai/data/benchmark_data.zip) rows retain their original fractions. The [review record](../data/expansion/source-snapshots/2026-12-26-usage/scicode.json) pins the corresponding evaluator UUIDs and values.

| Model | Epoch | Evaluator | Decision |
| --- | ---: | ---: | --- |
| [Beam 1.0](https://artificialanalysis.ai/models/reflection-beam) | 48.4954% | 48.4954% | Confirmed to rounding precision. No duplicate score. Epoch doesn't specify effort. |
| [DeepSeek V4 Flash 0731 Max](https://artificialanalysis.ai/models/deepseek-v4-flash) | 49.8843% | 50.3472% | Separate series and source links. The captures do not establish the reason for the change. |

These scores remain reference-only. Fourteen additional SciCode archive rows carry the same review restriction.

### New reports

- Arena added 518 ratings and 22 signed IPS observations. Each was checked against its Parquet partition, organization, category, date, interval and counts.
- LiveBench added 92 V1 task results including the 23 above, and 21 V2 suite results. Epoch added 221 measurements, including DeepResearch Bench, SWE-bench Verified and Terminal Bench. Rows with missing scores or conflicting effort labels were excluded.
- Artificial Analysis added six Solar Mini 4.5 results and the direct SciCode measurement above. Publisher evaluations added 28 reports from [Upstage](https://www.upstage.ai/blog/en/solar-mini-4-5), [Subquadratic](https://subq.ai/), [Recursive](https://huggingface.co/RecursiveSI/flint-v1.1), [NVIDIA](https://huggingface.co/nvidia/NVIDIA-Nemotron-3.5-Lightning-30B-A3B-BF16) and [Xiaomi](https://huggingface.co/XiaomiMiMo/MiMo-V2.6-Flash-RL). Each publisher series remains outside cross-model rankings.

### Usage and prices

The [expanded catalog](https://openrouter.ai/docs/guides/overview/models) includes decision outputs. Its exact identifiers support 23 additional variant mappings and 103 endpoint records. The December 25 UTC rankings matched all 50 named variants across 49 releases. The Other bucket remained unassigned. Source: [OpenRouter](https://openrouter.ai/rankings), as of 2026-12-26T19:57:47.836Z, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Coverage changes with each release of the rankings.

All 17 new models had an eligible listing during verification. [Gemini Decision 1](https://openrouter.ai/google/gemini-decision-1) closed an existing gap. This brought coverage to 92 of 115 models. The five new decision releases have listing timestamps but unconfirmed public launch dates.

Earlier imports applied some OpenRouter promotions twice. All 87 affected curated quotes were [recomputed from the captured endpoints](../data/expansion/source-snapshots/2026-12-26-usage/discounted-quotes.json), including historical observations and auxiliary charges. Observation dates and source hashes were preserved. See [route pricing](ROUTE_METRICS.md).

## December 26 · OpenRouter daily usage and model discovery

**98 releases, 548 configurations, 897 benchmark variants and 17,318 reviewed reports.** [Archived tables and decisions](../data/expansion/source-snapshots/2026-12-26-discovery/) cover 250 additions. All earlier observations were preserved.

- [Prime Intellect](https://huggingface.co/PrimeIntellect/INTELLECT-4) reports 84 results for six models across 14 tasks. The INTELLECT-4 evaluation preset separates the harnesses, uses the highest reported effort per model and excludes these rows from direct rankings. The two audited PI variants remain distinct. RuneScapeBench uses log-skill and FutureSim uses Brier skill. The remaining values are percentages. [Tencent](https://huggingface.co/tencent/Hy4.1-flash) reports 74.9% task success on OSWorld 2.1. The base model table does not describe the post-trained release.
- [Epoch](https://epoch.ai/data/benchmark_data.zip) adds 40 Beam 1.0 and DeepSeek V4 Flash 0731 reports plus 15 [ForecastBench](https://forecastbench.org/leaderboards/) overall scores. Higher Brier Index is better. Individual model settings and confidence intervals remain in source rows. Two SciCode scores are marked under review. Epoch uses October 5 for Beam. The release catalogue uses [Reflection’s October 16 public weights announcement](https://reflection.ai/blog/beam-is-available).
- Arena contributes 67 ratings and six signed IPS estimates for Reflection’s 501B A23B Beam 1.0. Scores, bounds, dates, organization, rank and counts were checked against ten Parquet partitions. LiveBench adds 23 V1 task scores and 14 V2 suite scores. V1 has two separate Flash rows. Only the explicit 0731 row is mapped. V2 identifies its shorter key as 0731 Max. The 23 ambiguous V1 cells remain unresolved. The original captures are indexed by SHA-256 in [captures.json](../data/expansion/source-snapshots/2026-12-26-discovery/captures.json).
- [OpenRouter rankings](https://openrouter.ai/rankings) now refresh with every Pages deployment. One complete UTC day includes 50 public variants and Other. Only [reviewed exact variants](../data/mappings/openrouter_usage.json) map to model releases. Counts cover all reasoning settings. Each variant is counted once across its serving routes. Free variants and Other stay separate. Reports retain the upstream as-of time and CC BY 4.0 attribution. Failure can reuse a complete snapshot within the original 48-hour window. Older data is omitted.

### Review of the 24 previous pricing gaps

Checked the OpenRouter model and endpoint feeds, models.dev provider catalogues, Vercel AI Gateway, Hugging Face Inference Providers, DeepInfra, Novita, SambaNova and provider notices. Historical price files alone do not establish an active service. The 26 active routes found for the four new releases and the Mistral correction bring fresh price coverage to 74 of 98 releases. Of the original 24 gaps, 23 remain. The retired Mistral preview now has only historical evidence.

| Previously unpriced releases | Decision |
| --- | --- |
| Mistral Large 4 1029 | [Mistral’s lifecycle](https://legal.mistral.ai/ai-governance/models/mistral-large-4/) and [current endpoint](https://docs.mistral.ai/models/mistral-large-4-0) identify the active release. OpenRouter’s listing date predates the active weights. Its current weights link agrees with the publisher. Three October 24 preview quotes and their performance records retain separate historical IDs. |
| Claude 3 Opus, Claude 3 Sonnet, Claude 3.5 Sonnet June, Claude Sonnet 4 | [Anthropic retirement notices](https://platform.claude.com/docs/en/about-claude/model-deprecations) and [Bedrock Sonnet 4](https://docs.aws.amazon.com/bedrock/latest/userguide/model-card-anthropic-claude-sonnet-4.html). Undated aliases cannot verify these checkpoints. |
| Gemini 1.0 Ultra and Pro, Gemini 1.5 Pro and Flash May, Gemini 2.5 Pro Preview June 5 | No active exact edition in the reviewed feeds. [Google model lifecycle](https://docs.cloud.google.com/gemini/platform/models/model-versions). |
| DeepSeek R1 Distill Qwen 7B, Grok 3, Llama 3.1 405B Instruct | [Alibaba](https://www.alibabacloud.com/en/notice/model_studio_notice_on_the_postponed_retirement_of_selected_legacy_models_7d0), [Oracle](https://docs.oracle.com/en-us/iaas/Content/generative-ai/deprecating-on-demand.htm) and [Bedrock](https://docs.aws.amazon.com/bedrock/latest/userguide/model-card-meta-llama-3-1-405b-instruct.html) document retirements. Other leads lacked current exact pricing evidence. |
| Qwen3 Base 30B A3B, 14B and 8B, DeepSeek V3 Base, Mistral 7B, Mixtral 8x7B | Related instruction-tuned models are separate releases. No verified base quote. |
| Qwen AgentWorld 35B A3B, Muse Wonder Full, Gemini Decision 1, TML d24-varloop | No separate, matching token price identified. Public weights or product access alone do not establish a hosted rate. |
| Dots3 Note Preview | The historical free listing remains absent from both OpenRouter feeds. No verified replacement. |

## December 26 · Artificial Analysis, Epoch, Vals and price coverage

The catalogue contains **17,068 observations, 525 configurations, 94 releases and 884 benchmark variants**. The [review decisions](../data/expansion/source-snapshots/2026-12-26-review/decisions.json) map all 150 submitted records to their published IDs. [Reviewed fragment and evidence](../data/expansion/source-snapshots/2026-12-26-review/) include the pre-promotion assessment. Captures already archived under data/automation or the earlier December 26 review are referenced by their decompressed SHA-256. All earlier observations remain intact. Replaying the three submission archives accounts for 257, 1,025 and 475 published reports respectively with no remaining candidates.

- **Artificial Analysis** · [107 reports](https://github.com/katagun/allthebenches/pull/109) checked against chart IDs, effort, field and units. Fifteen are for the [October 29 Mistral release](https://mistral.ai/news/mistral-large-4-oss/). Source-specific dates for Carbon and GLM-5.4 remain in the evidence.
- **Epoch** · [28 reports](https://github.com/katagun/allthebenches/pull/112) checked against the benchmark archive. The MirrorCode Claude Opus 5.5 run has the same ID and start time under both Max and High with different scores. Its new High report is separated and unranked. Provider and harness changes are preserved as alternate evidence. Six Artificial Analysis reports and nine Epoch reports carry the [SciCode review warning](https://artificialanalysis.ai/evaluations/scicode) and remain outside comparisons.
- **Vals** · [15 reports](https://github.com/katagun/allthebenches/pull/110) checked against embedded scores, profiles, harness and versions. Identical archived page content retains its original capture date.
- **Prices** · [86 additional routes](../data/expansion/source-snapshots/2026-12-26-review/route-review.json) match 16 reviewed OpenRouter model IDs. [Eight provider listings](../data/mappings/models_dev_prices.json) use [models.dev provider rates](https://models.dev/api.json?type=all) in USD per million tokens. Retrieval dates establish when the catalogue was read. Availability and exact evaluation costs remain unverified. Eden AI lists the standard 8K GPT-4 API without a checkpoint guarantee. Helicone lists Gemini 3 Pro Preview even though direct access is marked unavailable. Only exact reviewed identities, contexts and flat price fields can refresh. Prices expire independently after 48 hours.
- **Feed review** · Gemini 4 Argon and Mistral Large 4 returned smaller provider sets on repeated checks. Only the [reviewed changes](../data/mappings/reviewed_endpoint_changes.json) pass the collapse guard. DeepSeek R1, GPT-4 and Dots3 Note Preview Free were missing from both OpenRouter APIs. Daily probes continue and old quotes retain their original dates.

At review time 70 releases had eligible fresh quotes. The following 24 remain unknown across the reviewed sources.

| Reason | Releases |
| --- | --- |
| No verified serving match for the exact weights or research system | Qwen AgentWorld 35B A3B, Qwen3 Base (30B A3B, 14B, 8B), DeepSeek V3 Base, DeepSeek R1 Distill Qwen 7B, Llama 3.1 405B Instruct, Mistral 7B, Mixtral 8x7B, Gemini Decision 1, TML d24-varloop |
| Other editions or ambiguous listings | Muse Wonder Full, Mistral Large 4 1029, Grok 3, Claude Sonnet 4 (dated checkpoint) |
| No current matching quote for historical or preview releases | Claude 3 Opus and Sonnet, Claude 3.5 Sonnet June, Gemini 1.0 Ultra and Pro, Gemini 1.5 Pro and Flash May, Gemini 2.5 Pro Preview June 5, Dots3 Note Preview |

## December 26 follow-up · LiveBench, Arena and prices

The catalogue now covers **94 releases, 514 configurations, 884 benchmark variants and 16,918 observations**. There are 92 scored releases. All 12,101 earlier observation records retain their IDs, values and sources.

- **LiveBench** · [Approval and captures](../data/expansion/source-snapshots/2026-12-26-followup/livebench/) · [Identity register](../data/mappings/livebench_20261216.json). All 37 rows × seven suites of the [December table](https://livebench.ai/data/20261216/table.csv) match the archived CSV. Data collection checks display name, publisher, effort, weights link, categories and breakdown. The release key identifies a suite. Some releases appeared after December 16, so the individual report times stay unknown. No composite was inferred from weights. The December preset includes the seven published suites. Newly mapped releases also resolve 115 older V1 scores and 49 older V2 scores.
- **Arena** · [Approval and identity checks](../data/expansion/source-snapshots/2026-12-26-followup/arena/) · [Original proposal](https://github.com/katagun/allthebenches/tree/5be5008b682ed10b77e8f73a7029ead74cd9006c/data/automation/arena). The full 3,741-record proposal is a subset of 4,394 reviewed reports. The other 653 became identifiable with catalogue growth. Verified 4,321 ratings and 73 signed IPS results against 16 Parquet captures, including the dates, labels, efforts, organization, rank, counts, intervals and reported variance. The hashes in review.json refer to compressed captures in data/automation/arena/raw or the preceding December 26 review, hashed after decompression. All 28 ambiguous upstream rows remain excluded. Both collectors replay with zero candidates. Unmatched upstream names remain excluded.
- **Identity correction** · [Qwen3 decision](../data/corrections/qwen3-arena-2026-12-26.json). The two Arena spellings of Qwen3-30B-A3B identify the post-trained checkpoint. The existing configuration ID is preserved for old links. Its 116 earlier observations and 58 newly reviewed results point to the post-trained release. Base remains a separate model.
- **Pricing** · [23 reviewed listings](../data/expansion/source-snapshots/2026-12-26-followup/routes.json) add 140 provider routes. Daily collection covers 64 exact OpenRouter IDs and the reviewed Alibaba quote. Prices expire independently after 48 hours. The 649 recorded routes include historical evidence. Provider listing dates can differ from publisher release dates. Unspecified precision endpoints were excluded for the distinct Nemotron BF16 and NVFP4 releases.

## December 26, 2026 review

The catalog contains **81 releases, 470 configurations, 775 benchmark variants and 12,101 observations**. Of those releases, 79 have scores. All 11,268 prior observations remain intact. See the [decision register](../data/expansion/source-snapshots/2026-12-26/pending.json) for the PR heads and the disposition of every pending ID.

| Source | Pending | Published from queue | Additional reports | Still held from queue |
| --- | ---: | ---: | ---: | ---: |
| Arena #108 | 143 | 143 | 601 | 0 |
| Epoch #112 | 34 | 9 | 4 | 25 |
| Vals #110 | 19 | 4 | 0 | 15 |
| Artificial Analysis #109 | 40 | 6 | 66 | 34 |
| LiveBench #107 | 0 | 0 | 0 | 0 |

[First approval](../data/expansion/source-snapshots/2026-12-26/report.json) and [second approval](../data/expansion/source-snapshots/2026-12-26/aa/report.json) identify the exact promotion inputs. Each adjacent candidate file contains source references. Raw captures use the SHA-256 of decompressed bytes in the review directory or the existing automation archive. The second AA batch was replayed after the first six reports so that the two revised DeepSeek values preserve both series.

- Arena revisions 8e9e86d and 05c3ac2 supplied WebDev and selected overall, agent, vision, document and text leaderboards. Checked each selected Parquet row for unique label, category and date, organization, effort, value, interval, counts, variance and rank. The December 26 replay held 28 ambiguous Qwen rows and left 3,741 other candidates for later review. Use **More views → December releases · Arena** to inspect the newer comparisons. Dated Frontier presets keep their original memberships.
- Epoch adds MazeBench in the source units, including three reported zeros, plus new DTBench and LMCA observations. Verified CSV rows, metric columns, model metadata, dates, publisher and effort. Prior concerns about dates, Qwen checkpoints, reused MirrorCode runs and SciCode still apply.
- The [previous Epoch evidence](../data/expansion/source-snapshots/epoch/2026-12-15/README.md) confirms Claude Fable 5.1 and Grok 4.6 dates. Those dates resolve four Vals holds. The current values match the prior table and embedded measurement receipts. Profile settings remain separate from run settings.
- AA reused a slug for DeepSeek V4.1 Flash 1214. Match the exact UUID, displayed release, and date. Other publication dates must agree with the catalog. Exclude SciCode. Preserve changed chart reports and their source-specific settings.
- LiveBench replayed 653 existing scores on reviewed contracts. Its current frontend references a December 16 release. That release needs separate metric and identity review before ingestion.

[Eight releases](../data/expansion/source-snapshots/2026-12-26/models.json) were checked against publisher pages and listings. Kimi K3.2 Flash uses Moonshot's December 22 announcement, distinct from the December 21 OpenRouter listing. [Sixteen price mappings](../data/expansion/source-snapshots/2026-12-26/route-mappings.json) add 223 exact routes, bringing coverage to 509 recorded routes. Live eligibility varies by timestamp and availability. The Alibaba parser recognizes the December 9 Singapore international table and keeps snapshot, batch, and explicit cache prices separate.

## Historical launch audit

**Snapshot reviewed:** 17 October 2026. **Curation status:** source-backed MVP seed; all observations in the curated seed are manually reviewed, but many are provider-reported and the data does not establish a common leaderboard. The canonical records are in [`data/curated/dataset.json`](../data/curated/dataset.json). Retrieved byte snapshots and hashes are retained as a local audit cache; verify source pages again before publication.

## Coverage

The curated snapshot contains 37 exact model releases, 309 benchmark variants, 663 reviewed observations, 36 serving routes, 36 route-specific price snapshots, and 19 recorded coverage gaps. It includes 67 exact model configurations. It spans all required high-level categories: general text/knowledge work, reasoning, mathematics, coding, agent tasks, and safety. “Vals Index” is broad knowledge-work evidence, not a dedicated instruction-following benchmark. Qwen AgentWorld is a specialized language-world-model evaluation and must not be read as a general assistant result.

The current requested families represented by a scored release are OpenAI (GPT-6 Astra), Anthropic (Opus 5.5 and Fable 5.1), Google (Gemini 4 Argon), Meta (Muse Wonder Full), Mistral (Large 4 preview), and xAI (Grok 4.7). GPT-6.1 Sol, Muse Wonder base, and Muse Spark 1.3 now have exact sourced observations; no scores were inferred from related releases. Qwen and DeepSeek now include historical open-weight releases; DeepSeek headquarters remains unknown in the catalog. BullshitBench V2 adds three separately labeled metrics, each with ten exact scored model releases. These improve broad reliability coverage; the V1 variants and TRACES each have only three matched releases. The current default matrix gap remains explicit because the fourth shared column is not yet supported across the same six releases.

| Category | Evidence in this snapshot | Main limitation |
| --- | --- | --- |
| Text / knowledge work | Vals Index (4 releases); historical MMLU (GPT-4) | Broad current index; GPT-4 MMLU is 5-shot and from 2023 |
| Reasoning | Humanity’s Last Exam with tools (4 releases) | Tool-enabled results; no no-tool column here |
| Mathematics | RiemannBench (4 releases); historical GSM-8K (GPT-4) | Provider/leaderboard reports; GSM-8K result has disclosed training overlap |
| Coding | Terminal-Bench 4.0, DeepSWE v1.1, CursorBench 4.0, FrontierCode v1.1; historical HumanEval (GPT-4) | Reported harnesses and effort settings vary; HumanEval is 0-shot and aggregation details are not stated |
| Agent tasks | AutomationBench, Terminal-Bench Science 0.1 | Some scores are quoted from other providers; production safeguards/fallbacks affect results |
| Safety | Meta CyberBench/RedCode attack-success rates, Mistral B3/KORA, Grok HackerBench | Distinct metrics and test sets; do not combine into a safety rank |

## Source extraction log

| Source ID | Primary source and extraction locator | Included evidence and relationship |
| --- | --- | --- |
| `google_card` | [Gemini 4 Argon model card](https://deepmind.google/models/model-cards/gemini-4-argon/), Results table, HTML lines 187–209 | 11 rows extracted for Gemini 4 Argon plus GPT-6 Astra, Claude Fable 5.1, and Claude Opus 5.5. Relationships are benchmark-specific: external evaluations remain quoted even for Gemini; Google-run peer evaluations use `evaluator_measurement`. |
| `google_method` | [Gemini 4 Argon evaluation methodology](https://deepmind.google/models/evals-methodology/gemini-4-argon), method sections and table page | Confirms highest available thinking settings, source relationships, benchmark-specific harness details, leaderboard sources, and setup differences. Scores cited from the methodology are separately locatable in the model card table. |
| `anthropic_opus55` | [Claude Opus 5.5 release](https://www.anthropic.com/claude-opus-5-5), performance table, HTML lines 37–72, and coding discussion lines 103–120 | Exact rows recorded for Terminal-Bench 4.0, FrontierCode v1.1, CursorBench 4.0, Humanity’s Last Exam with tools, and Terminal-Bench Science 0.1. Anthropic results are provider-reported. Competitor values are `quoted_result`; footnotes identify OpenAI and Zapier reports where specified. The page states adaptive thinking/max by default, special xhigh/high effort for Terminal-Bench 4.0, uncertainty, safeguards, and fallback use. |
| `meta_wonder_card` | [Muse Wonder model card](https://research.meta.ai/static/muse-wonder-model-card), release information p. 1; safety tables pp. 7–9 | Muse Wonder Full only: CyberBench single-turn ASR 0.8% and RedCode single-turn ASR 9.0%. The source marks ASR lower-is-better. These are not capability scores or an overall safety score. |
| `meta_spark13` | [Muse Spark 1.3 release](https://research.meta.ai/blog/introducing-muse-spark-1-3), release, coding, safety, and linked report | Identity, release date, availability, and qualitative claims checked. No numeric benchmark observation was exposed in the linked report during this pass; the record has a specific coverage gap. |
| `mistral_large4` | [Mistral Large 4 announcement](https://mistral.ai/news/mistral-large-4/), “Le Chonk” and “Model Safety” sections, HTML lines 32–36 and 151–161 | Preview status and planned later weights release; B3 attack resistance 93.3%; KORA 1.691 on a reported maximum of 2. Both are provider-reported. The security test source is linked as Lakera’s B3 dataset; the public announcement does not provide complete run settings. |
| `xai_grok47` | [Grok 4.7 announcement](https://x.ai/news/grok-4-7), comparison table and safety section, HTML lines 33–131 and 141–149 | Grok 4.7 and Grok 4.6 values are provider-reported. Peer rows (GPT-5.6 Sol and Claude Fable 5.1) are `quoted_result`. Source labels Grok 4.7 xHigh except DeepSWE v1.1 high effort, Grok 4.6 high effort, and gives a 3.3% HackerBench v0.3 risky-prompt allowance. Competitor harness/effort detail is incomplete. |
| `qwen_agentworld` | [Qwen-AgentWorld official repository](https://github.com/QwenLM/Qwen-AgentWorld/blob/cd0aa83dc7a9c733695eb9c4652e0a68b6e6ecde/README.md), release lines 196–207; performance table lines 217–236; evaluation protocol lines 340–393 | Qwen-AgentWorld-35B-A3B release metadata and its seven domain scores plus overall score. Five-dimensional rubric mean normalized to 0–100. This is a specialized world-model benchmark. README is pinned to commit `cd0aa83dc7a9c733695eb9c4652e0a68b6e6ecde`; its SHA-256 is `9d1998bc98242b63ab640e6905e13672b72dfae3ff7063a85580a23f04dbeeee`. |
| `openai_gpt4_report` | [GPT-4 Technical Report](https://cdn.openai.com/papers/gpt-4.pdf), Table 2, PDF p. 6, MMLU/GSM-8K/HumanEval rows (extracted lines 315–343); method notes lines 351–357 | GPT-4: MMLU 86.4% (5-shot); GSM-8K 92.0% (5-shot chain-of-thought; report discloses partial training-set overlap); HumanEval 67.0% (0-shot; pass@k aggregation not specified). OpenAI self-report, retained as three 2023-era variants. |
| `openai_astra`, `openai_gpt61` | [GPT-6 Astra release](https://openai.com/index/gpt-6-astra/) and [GPT-6.1 Sol release](https://openai.com/index/introducing-gpt-6-1-sol/) | Model identity, availability, and safety/release statements checked. Astra’s number rows in this seed come from the other named publishers’ tables and remain quoted. GPT-6.1 Sol release statements did not provide a complete exact score/setup pair for the reviewed benchmarks; no score inferred from prose or charts. |
| `peaceful_labs_feed` | [Peacefulcoexistance reviewed lab directory](https://peacefulcoexistance.com/labs.json), exact `labs[]` records and embedded evidence links | Exact directory records were matched to the seven curated entities (Google DeepMind alias to Google; Qwen alias to Alibaba). HQ codes are US (OpenAI, Anthropic, Google, Meta, xAI), FR (Mistral), and CN (Qwen/Alibaba). Directory review dates and its downloaded response hash are in the canonical source/lab records; the feed itself includes the evidence URLs behind each country claim. |
| `openrouter_catalog`, `openrouter_endpoints_*` | [OpenRouter model catalog](https://openrouter.ai/api/v1/models) and model-specific `/endpoints` responses | Human-reviewed exact model IDs and names for GPT-6 Astra, GPT-6.1 Sol, GPT-5.6 Sol, Claude Opus 5, Muse Spark 1.3, and GPT-4. Thirty-six listed provider routes have route-specific USD/1M-token baseline prices; any endpoint overrides are retained in price restrictions. The quotes are OpenRouter endpoint listings, not provider-wide guarantees. Response hashes and exact retrieval times are in the source records. |
| `openrouter_rankings_daily` | [OpenRouter daily rankings dataset](https://openrouter.ai/api/v1/datasets/rankings-daily), 2026-09-17 through 2026-10-16 | Snapshot as of `2026-10-17T14:35:36.062Z`: 30 daily rows per model window, with 51 records per day including an aggregate `Other` bucket. None of the mapped exact model IDs appears in the daily rows, so no usage observations are emitted. Absence is censored/unknown, not zero. |

All observation records contain a source ID, exact table/page or row locator, evaluator, reporting relationship, unit, and setup note. Scores are retained in the source’s native reporting unit and numeric precision. Source-table membership alone is never treated as proof of a matched evaluation. The series descriptions explicitly warn where provider settings, task subsets, fallback models, graders, or harnesses vary.

## Preset and interpretation

The Frontier preset includes ten configurations and the full set of 19 benchmark rows in Google’s Gemini 4 Argon evaluation table, including two separate GraphWalks context ranges. It retains the existing GDP.pdf and safety selections (Meta CyberBench and Lakera B3). Google’s reported competitor settings remain labeled with unresolved exact effort where the source does not identify an effort label. The initial view also retains its Meta attack-success and Mistral B3 columns. Historical releases, open-weight releases, Qwen3 base checkpoints, and DeepSeek reasoning are available through More views; each applies its own relevant benchmark columns. All models includes every curated configuration and benchmark, including all Arena leaderboard variants. Unscored models remain optional, and no preset asserts that all its columns share an evaluation protocol. See [`data/presets/`](../data/presets/) for the exact selections.

The table can show several observations for one model and benchmark when sources or setups differ. In particular, some reported benchmark values conflict across official sources (for example source-specific Terminal-Bench 4.0 rows). Keep them as separate evidence records with their own series and reporting relationships; do not select the largest value or paint a common-series winner without a later review decision. The preset does not settle those source conflicts.

## Explicit gaps and next review actions

- **Default matrix:** only three exact variants reach six distinct scored releases. Do not claim the four-column/six-model launch target is met until a fourth comparable or clearly labeled reported variant is curated.
- **Frontier coverage:** all requested families now have numeric evidence. GPT-6.1 core launch-chart values and some Meta safety/Mistral chart-only results remain unresolved; see the frontier review audit.
- **Mistral capability matrix:** Mistral Large 4 remains a preview. Nine explicit capability results are now curated alongside the two safety results; remaining charts and exact inference settings still require review.
- **DeepSeek:** an official 10 September changelog search result showed a V4.1-Flash score block, but direct retrieval timed out and the footnote uses the V4-Flash name. Confirm exact model attribution and units before creating observations.
- **Historical anchors:** GPT-4 now anchors MMLU (86.4%, 5-shot), GSM-8K (92.0%, 5-shot chain-of-thought), and HumanEval (67.0%, 0-shot) from its 2023 technical report. Selected early Claude/Gemini/Llama/Mistral/Mixtral releases are now curated with separate report/protocol variants. Coverage is still partial.
- **Lab headquarters:** seven labs have country codes from exact directory matches; DeepSeek remains unknown because the checked primary sources did not establish headquarters. The country reflects the lab/company headquarters claim in that directory, not the geographic location of all research teams.
- **Prices and OpenRouter usage:** current route prices are captured for six exact mapped releases (36 provider routes). Other curated releases do not have an exact current OpenRouter route in this snapshot. No usage rows are emitted because none of the 13 exact source IDs in the reconciliation proposal appears in the daily ranking feed, which publishes the top 50 variants plus an aggregate `Other` bucket. Omitted and absent rows mean unknown, never zero.
- **Source snapshots:** exact downloaded primary-source bytes are retained under [`data/curated/source_snapshots/`](../data/curated/source_snapshots/), with SHA-256 values where captured; newer manual report extractions retain versioned URLs and exact table locators rather than claiming cached byte hashes. Qwen's README is commit-pinned. These hashes identify retrieved bytes, not necessarily the rendered browser representation used for manual extraction.

## Validation state

The canonical dataset parsed successfully through the current Pydantic `Dataset` contract, including foreign-key, uniqueness, unit, score-bound, model/configuration, and benchmark/series references. The review is data validation, not a statistical replication. Independent reproduction and a wider historical source audit remain outstanding.

## Expanded local snapshot

The local expansion adds 22 releases and 314 observations. Extraction tables and review limits are recorded in [historical audit](../data/expansion/historical-audit.md) and [open-model audit](../data/expansion/open-models-audit.md). These fragments have been integrated; their original category labels are normalized into the six product categories in canonical data. Benchmark variants remain report-specific; 198 variants does not mean 198 unrelated benchmark suites.

Six additional Google-card rows (Vals Finance Agent v2, Harvey Legal Agent, FrontierSWE v2, Vibe Code Bench, PostTrainBench v1.1, and LABBench 2) contribute 24 scores. The Google evaluation methodology supplies the evaluator relationships. Vals/Harvey/Vibe results are attributed to Vals AI; FrontierSWE to Proximal. PostTrainBench and LABBench are Google-run evaluations: Google's own model is self-reported, peers are evaluator measurements. Older Vals Index, AutomationBench, and RiemannBench relationships were corrected to Vals AI, Zapier, and Surge respectively.

Metadata claims add published total parameter counts for eight Qwen/DeepSeek releases, plus explicitly disclosed active counts for three MoE releases. Rounded nominal distilled-model sizes are identified in the claim rationale. DeepSeek's HQ remains unknown rather than inferred from the controlling company's registered address.

## Frontier review update

The local snapshot adds 108 observations and now has numeric evidence for all 37 cataloged releases. See [Frontier review](FRONTIER_REVIEW.md) for source review, attribution corrections, and remaining gaps. Earlier source extraction tables describe the initial seed; the canonical records and latest review supersede those coverage counts.

## Arena collection

The October snapshot adds 10 Arena leaderboard variants with 55 reviewed observations across Text, Vision, Search, WebDev, and Agent Arena, covering eight exact local model configurations. Each Arena rating is a relative Bradley–Terry preference score in its own dated category, never an accuracy percentage. The Agent Arena collection separates Net Improvement from five signal columns; its displayed uncertainties are retained with no confidence level inferred. Three exact rows (Muse Wonder Max, Muse Spark 1.3 Max, and Grok 4.7 xHigh) add 18 observations across the six existing Agent Arena metrics. See [Arena expansion audit](../data/expansion/arena-audit.md) and the [Arena preset](../data/presets/arena_oct2026.json) for sources, exact mapping, and coverage gaps.


## BullshitBench and TRACES integration

The curated snapshot now includes 75 BullshitBench observations from 25 exact model/reasoning rows in the pinned V1 and V2 CSV snapshots, plus 12 TRACES observations for three exact model identities. BullshitBench has six benchmark variants: average grade, clear-pushback rate, and accepted-nonsense rate for each separately versioned suite. V1 maps to three local releases per metric; V2 maps to ten. CSV clear and accepted rates retain their all-attempt denominator, and V1/V2 are not combined. The dedicated [BullshitBench preset](../data/presets/bullshitbench_oct2026.json) and [TRACES preset](../data/presets/traces_oct2026.json) keep each view scoped to its reviewed evidence.

TRACES records four distinct aggregate metrics from Intellicat's full-panel-10x result snapshot. Its three mapped releases are GPT-5.6 Sol, DeepSeek R1 Distill Qwen 32B, and Llama 3.1 8B Instruct. The model reasoning settings and endpoint-level routes are not disclosed, and the interval confidence level is not stated. See the [BullshitBench audit](../data/expansion/bullshit-benchmark-audit.md) and [TRACES audit](../data/expansion/intellicat-audit.md) for pinned source identities, extraction locators, metric meaning, and limitations.

## December 4 model catalog refresh

This pass adds 15 sourced releases and 25 reviewed observations. The **Models** directory includes all 15. The **All models** preset includes the new configurations and benchmarks. Enable **Include models without scores** there to include Gemini Decision 1, GLM-5.4, and TML-d24-varloop-research in the matrix. The October Frontier preset remains a dated comparison cohort.

| Lab | Releases added | Primary release evidence |
| --- | --- | --- |
| Anthropic | Claude Fable 5.2 | [Release and availability](https://www.anthropic.com/claude-fable-and-mythos-5-2) |
| Google DeepMind | Gemini 4 Carbon, Hydrogen, Neon, and Gemini Decision 1 | [Carbon](https://blog.google/innovation-and-ai/models-and-research/gemini-models/gemini-4-carbon-now-available/), [Hydrogen](https://blog.google/innovation-and-ai/models-and-research/gemini-models/introducing-gemini-4-hydrogen/), [Neon](https://blog.google/innovation-and-ai/models-and-research/gemini-models/introducing-gemini-4-neon/), [Decision 1](https://blog.google/innovation-and-ai/technology/developers-tools/gemini-decisions-api/) |
| Amazon | Amazon Ergo 1.0 | [Launch](https://www.aboutamazon.com/amazon-ergo), [weights and Amazon license](https://huggingface.co/Amazon-FMR/Ergo) |
| Thinking Machines Lab | Inkling 2 Small, Inkling 2 Mini, and TML-d24-varloop-research | [Small](https://thinkingmachines.ai/news/inkling-2-small/), [Mini](https://thinkingmachines.ai/news/inkling-2-mini/), [research checkpoint](https://thinkingmachines.ai/model-card/tml-d24-varloop-research/) |
| DeepSeek and Moonshot AI | DeepSeek V4.1 Flash 1017 and Kimi K3.1 Pro | [DeepSeek model card](https://huggingface.co/deepseek-ai/DeepSeek-V4.1-Flash-1017), [Kimi launch](https://forum.moonshot.ai/t/kimi-k3-1-pro-has-launched-start-exploring-now/629), [Kimi model card](https://huggingface.co/moonshotai/Kimi-K3.1-Pro) |
| MiniMax, Alibaba, and Z.ai | MiniMax M3.1 Flash, MiniMax M4, Qwen4-Max, and GLM-5.4 | [M3.1 Flash](https://www.minimax.io/blog/minimax-m31f), [M4](https://www.minimax.io/blog/m4), [Qwen4-Max](https://qwen.ai/blog/qwen4-max), [GLM-5.4](https://z.ai/blog/glm-5.4?lang=en) |

- The December 3 **Vals Index v2.2** overall leaderboard contributes 12 observations in a single series. Each result belongs to its own Vals-reported configuration. The published sector weights and component versions define the series, and reasoning settings remain unreported where the overall score does not specify them. The December 3 table gives Fable 5.2 at 70.06%, Neon at 69.23%, Carbon at 68.83% and Hydrogen at 67.07%. This explicitly versioned leaderboard has its own benchmark record. [Vals AI leaderboard and methodology](https://www.vals.ai/benchmarks/vals_index)
- **Terminal-Bench 4.1** has a distinct benchmark record because the scorer changed. For Hydrogen, Google reports 57.0% from its vision harness, averaged over five attempts. For Neon, Google quotes Artificial Analysis’ 65.2% from Antigravity CLI. These scores have separate series. [Benchmark release](https://www.tbench.ai/news/terminal-bench-4-1) · [Hydrogen setup](https://deepmind.google/models/evals-methodology/gemini-4-hydrogen/) · [Neon setup](https://deepmind.google/models/evals-methodology/gemini-4-neon/)
- The other 11 observations attach to existing exact benchmark versions. DeepSWE v1.1 includes source-specific results from Thinking Machines, DeepSeek, Moonshot and MiniMax. FrontierSWE v2 preserves Proximal’s original evaluator attribution for Fable and Carbon, and Ergo’s scores are Amazon self-reports. We retained the separate series because the available reports document different harnesses or leave setup details open. [FrontierSWE leaderboard](https://www.frontierswe.com/) · [Google Carbon methodology](https://deepmind.google/models/evals-methodology/gemini-4-carbon/) · [MiniMax model card](https://huggingface.co/MiniMaxAI/MiniMax-M3.1-Flash)
- Weights availability records distinguish downloadable checkpoints from announced releases. Ergo’s provider license has commercial terms, and Moonshot lists a Kimi-specific license. MiniMax announced M4’s weights separately from its hosted launch. This refresh includes release metadata and benchmark evidence. Price and serving-route discovery is tracked independently. [Ergo license](https://huggingface.co/Amazon-FMR/Ergo/blob/main/LICENSE.md) · [Kimi model card](https://huggingface.co/moonshotai/Kimi-K3.1-Pro) · [M4 launch](https://www.minimax.io/blog/m4)

### Default Frontier view

Frontier now starts from the December preset. It places the 12 releases with reviewed results from the catalog refresh first, in release-date order. Their exact Vals AI configurations supply scores in the first row, Vals Index v2.2. The preset also includes Terminal-Bench 4.1, the prior benchmark rows, and the October comparison models. The October preset remains available in **More views** and through its saved and shared links. [December Frontier preset](../data/presets/frontier_dec2026.json) · [October Frontier preset](../data/presets/frontier_oct2026.json)

## November 22 Arena Text review

The reviewed Text Overall snapshot adds eight Arena ratings for seven releases using existing exact model and effort mappings. The November partition has a revision-specific source and its own dated benchmark and series. All models includes the new variant. The source's rating points, published bounds, vote counts, and ranks are preserved. The 142 conflicts in the original Arena proposal remain staged for review. [Review records and source captures](../data/expansion/source-snapshots/arena/2026-11-22-text-overall/) · [Arena proposal #47](https://github.com/katagun/allthebenches/pull/47)

## Arena November 19 to December 3 review

The pinned collection adds 2,559 observations and 120 dated benchmark variants. All models includes the new variants and the two reviewed Arena configurations. Bradley–Terry ratings, signed Agent Arena IPS estimates, and their published bounds use the source scales. The 118 formatting aliases and 21 additional mappings were checked against the exact release and Arena effort. The eight previously published Text Overall scores and 19 identical October Bash Recovery Steps scores retain their existing records. [Review and archived evidence](../data/expansion/source-snapshots/arena/2026-11-19-to-12-03/)

## December 4 WebDev Arena Overall review

This batch adds eight ratings from the December 4 `overall` rows, using configurations with the same reported model label and effort in the reviewed December 2 snapshot. The December 4 benchmark and series preserve Arena’s original rating points, published bounds, vote counts, and ranks. All models includes the December 4 snapshot in its WebDev Arena group alongside the earlier snapshots. The other 738 candidates remain in the Arena proposal for review. [Review and archived evidence](../data/expansion/source-snapshots/arena/2026-12-04-webdev-overall/) · [Arena proposal #47](https://github.com/katagun/allthebenches/pull/47)

## December 4 Agent Arena Overall IPS review

The reviewed batch adds six positive and two negative IPS scores from the December 4 Overall partition. All eight use the same explicit Arena model label, effort, and catalog configuration as the reviewed December 3 snapshot. The dated benchmark and series preserve the signed score, published 95% bounds, observation and session counts, and rank. All models includes the December 4 snapshot in the Agent Arena group. The other 730 candidates stay in the Arena proposal for review. [Review and archived evidence](../data/expansion/source-snapshots/arena/2026-12-04-agent-overall/) · [Arena proposal #47](https://github.com/katagun/allthebenches/pull/47)

## December 4 WebDev Arena HTML review

Eight ratings from Arena’s December 4 HTML category retain the source’s rating points, bounds, vote counts, and ranks. Each configuration has the same Arena label and explicitly reported effort in the reviewed December 2 HTML snapshot. The HTML category gets its own dated benchmark and evaluation series. It reuses the existing immutable December 4 WebDev Parquet source. The other 722 candidates stay staged. [Review and archived evidence](../data/expansion/source-snapshots/arena/2026-12-04-webdev-html/) · [Arena proposal #47](https://github.com/katagun/allthebenches/pull/47)

## December 4 Agent Arena Bash Reliability review

Eight December 4 Bash Reliability records retain the source’s signed IPS scores, 95% intervals, observation and session counts, and source ranks. Each has an exact model and effort match in the reviewed December 3 Bash Reliability snapshot. The December 4 signal has its own benchmark, evaluation series, and pinned Parquet source. The other 714 candidates stay staged. [Review and archived evidence](../data/expansion/source-snapshots/arena/2026-12-04-agent-bash-reliability/) · [Arena proposal #47](https://github.com/katagun/allthebenches/pull/47)

## December 4 WebDev Arena React review

Eight ratings from Arena’s December 4 React category retain the original rating points, published bounds, variance, vote counts, and ranks. Each uses the same Arena label, explicitly reported effort, and catalog configuration as the reviewed December 2 React snapshot. The new React slice has a distinct benchmark and evaluation series and reuses the pinned WebDev source and existing mappings. The other 706 candidates stay staged. [Review and archived evidence](../data/expansion/source-snapshots/arena/2026-12-04-webdev-react/) · [Arena proposal #47](https://github.com/katagun/allthebenches/pull/47)

## December 4 Agent Arena Confirmed Success review

Eight December 4 Confirmed Success values retain Arena’s signed IPS scores, published 95% intervals, observation and session counts, and ranks. Each uses an exact Arena label and effort from the reviewed December 3 IPS snapshot. December 4 has its own benchmark, evaluation series, and pinned Parquet source. The historical percentage series remains separate. The other 698 candidates stay staged. [Review and archived evidence](../data/expansion/source-snapshots/arena/2026-12-04-agent-confirmed-success/) · [Arena proposal #47](https://github.com/katagun/allthebenches/pull/47)

## December 4 Agent Arena Steerability review

Eight December 4 Steerability values retain Arena’s signed IPS scores, published 95% confidence intervals, observation and session counts, and ranks. They cover the eight reviewed December 4 Confirmed Success configurations, with exact Arena label and effort matches in the December 3 Steerability snapshot. The December 4 Steerability benchmark has its own series and pinned Parquet source. The other 690 ratings are staged for review. [Review and archived evidence](../data/expansion/source-snapshots/arena/2026-12-04-agent-steerability/) · [Arena proposal #47](https://github.com/katagun/allthebenches/pull/47)

## December 4 Agent Arena Praise vs Complaint review

Eight December 4 Praise vs Complaint values retain Arena’s IPS scores, published 95% confidence intervals, observation and session counts, and ranks. They cover the same December 4 configurations as the Confirmed Success and Steerability batches, with exact model label and effort matches in the December 3 Praise vs Complaint archive. The December 4 benchmark has its own evaluation series and pinned Parquet source. The other 682 candidates stay staged for review. [Review and archived evidence](../data/expansion/source-snapshots/arena/2026-12-04-agent-praise-complaint/) · [Arena proposal #47](https://github.com/katagun/allthebenches/pull/47)
